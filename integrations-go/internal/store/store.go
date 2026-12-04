package store

import (
	"context"
	"encoding/json"
	"errors"
	"sync"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
	"stockly/integrations-go/internal/crypto"
)

type StoredProvider struct {
	Provider      string
	Enabled       bool
	PublicConfig  map[string]string
	Secrets       map[string]string
	LastTestedAt  *time.Time
	LastTestOK    *bool
	LastTestMsg   string
	UpdatedBy     string
	UpdatedAt     time.Time
	HasVaultRow   bool
}

type AuditEvent struct {
	ID        int64          `json:"id"`
	Actor     string         `json:"actor"`
	Action    string         `json:"action"`
	Provider  string         `json:"provider"`
	Detail    map[string]any `json:"detail"`
	CreatedAt time.Time      `json:"created_at"`
}

type Store interface {
	Ping(ctx context.Context) error
	GetProvider(ctx context.Context, provider string) (*StoredProvider, error)
	ListProviders(ctx context.Context) (map[string]*StoredProvider, error)
	UpsertProvider(ctx context.Context, provider string, enabled bool, pub map[string]string, secrets map[string]string, actor string) error
	DeleteProvider(ctx context.Context, provider string, actor string) error
	RecordTestResult(ctx context.Context, provider string, ok bool, message string, actor string) error
	RecordAudit(ctx context.Context, actor, action, provider string, detail map[string]any) error
	ListAudit(ctx context.Context, limit int) ([]AuditEvent, error)
	Close()
}

type PostgresStore struct {
	pool  *pgxpool.Pool
	vault *crypto.Vault
}

func NewPostgresStore(ctx context.Context, dsn string, vault *crypto.Vault) (*PostgresStore, error) {
	cfg, err := pgxpool.ParseConfig(dsn)
	if err != nil {
		return nil, err
	}
	cfg.MaxConns = 3
	cfg.MinConns = 0
	cfg.MaxConnLifetime = 5 * time.Minute
	cfg.MaxConnIdleTime = 30 * time.Second
	cfg.ConnConfig.DefaultQueryExecMode = pgx.QueryExecModeSimpleProtocol
	pool, err := pgxpool.NewWithConfig(ctx, cfg)
	if err != nil {
		return nil, err
	}
	if err := pool.Ping(ctx); err != nil {
		pool.Close()
		return nil, err
	}
	s := &PostgresStore{pool: pool, vault: vault}
	if err := s.migrate(ctx); err != nil {
		pool.Close()
		return nil, err
	}
	return s, nil
}

func (s *PostgresStore) migrate(ctx context.Context) error {
	stmts := []string{
		`CREATE SCHEMA IF NOT EXISTS integrations`,
		`CREATE TABLE IF NOT EXISTS integrations.provider_configs (
			provider TEXT PRIMARY KEY,
			enabled BOOLEAN NOT NULL DEFAULT FALSE,
			public_config JSONB NOT NULL DEFAULT '{}'::jsonb,
			encrypted_secrets BYTEA,
			nonce BYTEA,
			key_version INT NOT NULL DEFAULT 1,
			last_tested_at TIMESTAMPTZ,
			last_test_ok BOOLEAN,
			last_test_message TEXT,
			updated_by TEXT,
			updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
		)`,
		`CREATE TABLE IF NOT EXISTS integrations.audit_events (
			id BIGSERIAL PRIMARY KEY,
			actor TEXT NOT NULL,
			action TEXT NOT NULL,
			provider TEXT NOT NULL,
			detail JSONB NOT NULL DEFAULT '{}'::jsonb,
			created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
		)`,
	}
	for _, stmt := range stmts {
		if _, err := s.pool.Exec(ctx, stmt); err != nil {
			return err
		}
	}
	return nil
}

func (s *PostgresStore) Ping(ctx context.Context) error {
	return s.pool.Ping(ctx)
}

func (s *PostgresStore) Close() {
	s.pool.Close()
}

func (s *PostgresStore) GetProvider(ctx context.Context, provider string) (*StoredProvider, error) {
	var (
		enabled     bool
		pubBytes    []byte
		enc         []byte
		nonce       []byte
		testedAt    *time.Time
		testOK      *bool
		testMsg     *string
		updatedBy   *string
		updatedAt   time.Time
	)
	err := s.pool.QueryRow(ctx, `
		SELECT enabled, public_config, encrypted_secrets, nonce, last_tested_at, last_test_ok, last_test_message, updated_by, updated_at
		FROM integrations.provider_configs
		WHERE provider = $1
	`, provider).Scan(&enabled, &pubBytes, &enc, &nonce, &testedAt, &testOK, &testMsg, &updatedBy, &updatedAt)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, nil
		}
		return nil, err
	}

	pub := map[string]string{}
	if len(pubBytes) > 0 {
		_ = json.Unmarshal(pubBytes, &pub)
	}
	sec, err := s.vault.DecryptSecrets(provider, enc, nonce)
	if err != nil {
		return nil, err
	}

	return &StoredProvider{
		Provider:     provider,
		Enabled:      enabled,
		PublicConfig: pub,
		Secrets:      sec,
		LastTestedAt: testedAt,
		LastTestOK:   testOK,
		LastTestMsg:  derefStr(testMsg),
		UpdatedBy:    derefStr(updatedBy),
		UpdatedAt:    updatedAt,
		HasVaultRow:  true,
	}, nil
}

func (s *PostgresStore) ListProviders(ctx context.Context) (map[string]*StoredProvider, error) {
	rows, err := s.pool.Query(ctx, `
		SELECT provider, enabled, public_config, encrypted_secrets, nonce, last_tested_at, last_test_ok, last_test_message, updated_by, updated_at
		FROM integrations.provider_configs
	`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	out := map[string]*StoredProvider{}
	for rows.Next() {
		var (
			provider  string
			enabled   bool
			pubBytes  []byte
			enc       []byte
			nonce     []byte
			testedAt  *time.Time
			testOK    *bool
			testMsg   *string
			updatedBy *string
			updatedAt time.Time
		)
		if err := rows.Scan(&provider, &enabled, &pubBytes, &enc, &nonce, &testedAt, &testOK, &testMsg, &updatedBy, &updatedAt); err != nil {
			return nil, err
		}
		pub := map[string]string{}
		if len(pubBytes) > 0 {
			_ = json.Unmarshal(pubBytes, &pub)
		}
		sec, err := s.vault.DecryptSecrets(provider, enc, nonce)
		if err != nil {
			sec = map[string]string{}
		}
		out[provider] = &StoredProvider{
			Provider:     provider,
			Enabled:      enabled,
			PublicConfig: pub,
			Secrets:      sec,
			LastTestedAt: testedAt,
			LastTestOK:   testOK,
			LastTestMsg:  derefStr(testMsg),
			UpdatedBy:    derefStr(updatedBy),
			UpdatedAt:    updatedAt,
			HasVaultRow:  true,
		}
	}
	return out, rows.Err()
}

func (s *PostgresStore) UpsertProvider(ctx context.Context, provider string, enabled bool, pub map[string]string, secrets map[string]string, actor string) error {
	pubJSON, err := json.Marshal(pub)
	if err != nil {
		return err
	}
	enc, nonce, err := s.vault.EncryptSecrets(provider, secrets)
	if err != nil {
		return err
	}

	_, err = s.pool.Exec(ctx, `
		INSERT INTO integrations.provider_configs (provider, enabled, public_config, encrypted_secrets, nonce, key_version, updated_by, updated_at)
		VALUES ($1, $2, $3::jsonb, $4, $5, 1, $6, NOW())
		ON CONFLICT (provider) DO UPDATE SET
			enabled = EXCLUDED.enabled,
			public_config = EXCLUDED.public_config,
			encrypted_secrets = EXCLUDED.encrypted_secrets,
			nonce = EXCLUDED.nonce,
			updated_by = EXCLUDED.updated_by,
			updated_at = NOW()
	`, provider, enabled, string(pubJSON), enc, nonce, actor)
	if err != nil {
		return err
	}
	return s.RecordAudit(ctx, actor, "integration.updated", provider, map[string]any{"enabled": enabled})
}

func (s *PostgresStore) DeleteProvider(ctx context.Context, provider string, actor string) error {
	_, err := s.pool.Exec(ctx, `DELETE FROM integrations.provider_configs WHERE provider = $1`, provider)
	if err != nil {
		return err
	}
	return s.RecordAudit(ctx, actor, "integration.deleted", provider, map[string]any{})
}

func (s *PostgresStore) RecordTestResult(ctx context.Context, provider string, ok bool, message string, actor string) error {
	_, err := s.pool.Exec(ctx, `
		INSERT INTO integrations.provider_configs (provider, enabled, public_config, last_tested_at, last_test_ok, last_test_message, updated_by, updated_at)
		VALUES ($1, FALSE, '{}'::jsonb, NOW(), $2, $3, $4, NOW())
		ON CONFLICT (provider) DO UPDATE SET
			last_tested_at = NOW(),
			last_test_ok = EXCLUDED.last_test_ok,
			last_test_message = EXCLUDED.last_test_message
	`, provider, ok, message, actor)
	if err != nil {
		return err
	}
	return s.RecordAudit(ctx, actor, "integration.tested", provider, map[string]any{"ok": ok, "message": message})
}

func (s *PostgresStore) RecordAudit(ctx context.Context, actor, action, provider string, detail map[string]any) error {
	detailJSON, _ := json.Marshal(detail)
	_, err := s.pool.Exec(ctx, `
		INSERT INTO integrations.audit_events (actor, action, provider, detail)
		VALUES ($1, $2, $3, $4::jsonb)
	`, actor, action, provider, string(detailJSON))
	return err
}

func (s *PostgresStore) ListAudit(ctx context.Context, limit int) ([]AuditEvent, error) {
	if limit <= 0 || limit > 100 {
		limit = 50
	}
	rows, err := s.pool.Query(ctx, `
		SELECT id, actor, action, provider, detail, created_at
		FROM integrations.audit_events
		ORDER BY id DESC
		LIMIT $1
	`, limit)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	events := []AuditEvent{}
	for rows.Next() {
		var ev AuditEvent
		var detailBytes []byte
		if err := rows.Scan(&ev.ID, &ev.Actor, &ev.Action, &ev.Provider, &detailBytes, &ev.CreatedAt); err != nil {
			return nil, err
		}
		ev.Detail = map[string]any{}
		if len(detailBytes) > 0 {
			_ = json.Unmarshal(detailBytes, &ev.Detail)
		}
		events = append(events, ev)
	}
	return events, rows.Err()
}

func derefStr(s *string) string {
	if s == nil {
		return ""
	}
	return *s
}

// MemoryStore is used in tests or when DATABASE_URL is empty in local dev.
type MemoryStore struct {
	mu     sync.RWMutex
	rows   map[string]*StoredProvider
	audits []AuditEvent
	nextID int64
}

func NewMemoryStore() *MemoryStore {
	return &MemoryStore{
		rows:   map[string]*StoredProvider{},
		audits: []AuditEvent{},
		nextID: 1,
	}
}

func (m *MemoryStore) Ping(context.Context) error { return nil }
func (m *MemoryStore) Close()                    {}

func (m *MemoryStore) GetProvider(_ context.Context, provider string) (*StoredProvider, error) {
	m.mu.RLock()
	defer m.mu.RUnlock()
	r, ok := m.rows[provider]
	if !ok {
		return nil, nil
	}
	cp := *r
	cp.PublicConfig = copyMap(r.PublicConfig)
	cp.Secrets = copyMap(r.Secrets)
	return &cp, nil
}

func (m *MemoryStore) ListProviders(_ context.Context) (map[string]*StoredProvider, error) {
	m.mu.RLock()
	defer m.mu.RUnlock()
	out := make(map[string]*StoredProvider, len(m.rows))
	for k, r := range m.rows {
		cp := *r
		cp.PublicConfig = copyMap(r.PublicConfig)
		cp.Secrets = copyMap(r.Secrets)
		out[k] = &cp
	}
	return out, nil
}

func (m *MemoryStore) UpsertProvider(_ context.Context, provider string, enabled bool, pub map[string]string, secrets map[string]string, actor string) error {
	m.mu.Lock()
	defer m.mu.Unlock()
	existing := m.rows[provider]
	now := time.Now()
	row := &StoredProvider{
		Provider:     provider,
		Enabled:      enabled,
		PublicConfig: copyMap(pub),
		Secrets:      copyMap(secrets),
		UpdatedBy:    actor,
		UpdatedAt:    now,
		HasVaultRow:  true,
	}
	if existing != nil {
		row.LastTestedAt = existing.LastTestedAt
		row.LastTestOK = existing.LastTestOK
		row.LastTestMsg = existing.LastTestMsg
	}
	m.rows[provider] = row
	m.appendAuditLocked(actor, "integration.updated", provider, map[string]any{"enabled": enabled})
	return nil
}

func (m *MemoryStore) DeleteProvider(_ context.Context, provider string, actor string) error {
	m.mu.Lock()
	defer m.mu.Unlock()
	delete(m.rows, provider)
	m.appendAuditLocked(actor, "integration.deleted", provider, map[string]any{})
	return nil
}

func (m *MemoryStore) RecordTestResult(_ context.Context, provider string, ok bool, message string, actor string) error {
	m.mu.Lock()
	defer m.mu.Unlock()
	now := time.Now()
	row := m.rows[provider]
	if row == nil {
		row = &StoredProvider{
			Provider:     provider,
			PublicConfig: map[string]string{},
			Secrets:      map[string]string{},
			HasVaultRow:  true,
			UpdatedAt:    now,
		}
		m.rows[provider] = row
	}
	row.LastTestedAt = &now
	okVal := ok
	row.LastTestOK = &okVal
	row.LastTestMsg = message
	m.appendAuditLocked(actor, "integration.tested", provider, map[string]any{"ok": ok})
	return nil
}

func (m *MemoryStore) RecordAudit(_ context.Context, actor, action, provider string, detail map[string]any) error {
	m.mu.Lock()
	defer m.mu.Unlock()
	m.appendAuditLocked(actor, action, provider, detail)
	return nil
}

func (m *MemoryStore) ListAudit(_ context.Context, limit int) ([]AuditEvent, error) {
	m.mu.RLock()
	defer m.mu.RUnlock()
	out := make([]AuditEvent, 0, len(m.audits))
	for i := len(m.audits) - 1; i >= 0 && len(out) < limit; i-- {
		out = append(out, m.audits[i])
	}
	return out, nil
}

func (m *MemoryStore) appendAuditLocked(actor, action, provider string, detail map[string]any) {
	m.audits = append(m.audits, AuditEvent{
		ID:        m.nextID,
		Actor:     actor,
		Action:    action,
		Provider:  provider,
		Detail:    detail,
		CreatedAt: time.Now(),
	})
	m.nextID++
}

func copyMap(src map[string]string) map[string]string {
	out := make(map[string]string, len(src))
	for k, v := range src {
		out[k] = v
	}
	return out
}
