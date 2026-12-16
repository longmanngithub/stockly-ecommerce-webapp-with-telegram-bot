package httpapi

import (
	"crypto/subtle"
	"crypto/tls"
	"encoding/json"
	"fmt"
	"net"
	"net/http"
	"net/url"
	"strings"
	"sync"
	"time"

	"stockly/integrations-go/internal/crypto"
	"stockly/integrations-go/internal/providers"
	"stockly/integrations-go/internal/store"
)

type rateBucket struct {
	tokens     float64
	lastRefill time.Time
}

type vaultRateLimiter struct {
	mu       sync.Mutex
	buckets  map[string]*rateBucket
	ratePerS float64
	burst    float64
}

func newVaultRateLimiter(perMinute int, burst int) *vaultRateLimiter {
	return &vaultRateLimiter{
		buckets:  make(map[string]*rateBucket),
		ratePerS: float64(perMinute) / 60.0,
		burst:    float64(burst),
	}
}

func (rl *vaultRateLimiter) allow(key string) bool {
	now := time.Now()
	rl.mu.Lock()
	defer rl.mu.Unlock()

	if len(rl.buckets) > 2000 {
		for k, b := range rl.buckets {
			if now.Sub(b.lastRefill) > 10*time.Minute {
				delete(rl.buckets, k)
			}
		}
	}

	b, ok := rl.buckets[key]
	if !ok {
		rl.buckets[key] = &rateBucket{tokens: rl.burst - 1, lastRefill: now}
		return true
	}
	elapsed := now.Sub(b.lastRefill).Seconds()
	b.tokens = min(rl.burst, b.tokens+elapsed*rl.ratePerS)
	b.lastRefill = now
	if b.tokens < 1 {
		return false
	}
	b.tokens -= 1
	return true
}

type Handler struct {
	store          store.Store
	internalSecret string
	isProduction   bool
	redisAddr      string
	generalLimiter *vaultRateLimiter
	sensitiveLimiter *vaultRateLimiter
}

func NewHandler(s store.Store, internalSecret string, isProduction bool, redisAddr string) *Handler {
	return &Handler{
		store:            s,
		internalSecret:   strings.TrimSpace(internalSecret),
		isProduction:     isProduction,
		redisAddr:        strings.TrimSpace(redisAddr),
		generalLimiter:   newVaultRateLimiter(120, 60),
		sensitiveLimiter: newVaultRateLimiter(20, 10),
	}
}

func (h *Handler) RegisterRoutes(mux *http.ServeMux) {
	mux.HandleFunc("GET /healthz", func(w http.ResponseWriter, r *http.Request) {
		writeJSON(w, http.StatusOK, map[string]any{"status": "ok", "service": "integrations-go"})
	})
	mux.HandleFunc("GET /readyz", func(w http.ResponseWriter, r *http.Request) {
		if err := h.store.Ping(r.Context()); err != nil {
			writeJSON(w, http.StatusServiceUnavailable, map[string]any{"status": "unready", "service": "integrations-go"})
			return
		}
		writeJSON(w, http.StatusOK, map[string]any{"status": "ready", "service": "integrations-go"})
	})

	// Admin & BFF API endpoints (strictly protected by X-Internal-Secret & rate limits)
	mux.HandleFunc("GET /api/v1/integrations", h.requireSecret(false, h.listIntegrations))
	mux.HandleFunc("GET /api/v1/integrations/credentials", h.requireSecret(false, h.listCredentials))
	mux.HandleFunc("GET /api/v1/integrations/audit", h.requireSecret(false, h.listAudit))
	mux.HandleFunc("POST /api/v1/integrations/reveal", h.requireSecret(true, h.revealCredential))
	mux.HandleFunc("PUT /api/v1/integrations/{provider}", h.requireSecret(false, h.upsertIntegration))
	mux.HandleFunc("DELETE /api/v1/integrations/{provider}", h.requireSecret(false, h.deleteIntegration))
	mux.HandleFunc("POST /api/v1/integrations/{provider}/test", h.requireSecret(true, h.testIntegration))

	// Service-to-service runtime secrets endpoint (explicitly blocked in web BFF proxy)
	mux.HandleFunc("GET /internal/v1/runtime/{provider}", h.requireSecret(false, h.getRuntimeConfig))
}

func (h *Handler) requireSecret(sensitive bool, next http.HandlerFunc) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		if r.Body != nil {
			r.Body = http.MaxBytesReader(w, r.Body, 1<<20)
		}
		if h.internalSecret == "" {
			if h.isProduction {
				writeJSON(w, http.StatusServiceUnavailable, map[string]string{
					"error":   "secret_not_configured",
					"message": "INTERNAL_SERVICE_SECRET must be set in production.",
				})
				return
			}
		} else {
			provided := strings.TrimSpace(r.Header.Get("X-Internal-Secret"))
			if subtle.ConstantTimeCompare([]byte(provided), []byte(h.internalSecret)) != 1 {
				writeJSON(w, http.StatusUnauthorized, map[string]string{
					"error":   "unauthorized",
					"message": "Missing or invalid X-Internal-Secret.",
				})
				return
			}
		}
		clientKey := strings.TrimSpace(r.Header.Get("X-Forwarded-For"))
		if clientKey == "" {
			clientKey, _, _ = net.SplitHostPort(r.RemoteAddr)
		}
		if clientKey == "" {
			clientKey = "internal"
		}
		limiter := h.generalLimiter
		if sensitive {
			limiter = h.sensitiveLimiter
		}
		if limiter != nil && !limiter.allow(clientKey) {
			w.Header().Set("Retry-After", "5")
			writeJSON(w, http.StatusTooManyRequests, map[string]string{
				"error":   "rate_limited",
				"message": "Too many vault requests; retry shortly.",
			})
			return
		}
		next(w, r)
	}
}

type ProviderView struct {
	Provider      string                  `json:"provider"`
	Name          string                  `json:"name"`
	Category      string                  `json:"category"`
	Description   string                  `json:"description"`
	Enabled       bool                    `json:"enabled"`
	Status        string                  `json:"status"` // active | standby | error | unconfigured
	Source        string                  `json:"source"` // vault | env | unset
	PublicFields  []providers.FieldSpec   `json:"public_fields"`
	PublicConfig  map[string]string       `json:"public_config"`
	SecretFields  []MaskedSecretFieldView `json:"secret_fields"`
	LastTestedAt  *time.Time              `json:"last_tested_at,omitempty"`
	LastTestOK    *bool                   `json:"last_test_ok,omitempty"`
	LastTestMsg   string                  `json:"last_test_message,omitempty"`
	UpdatedBy     string                  `json:"updated_by,omitempty"`
	UpdatedAt     *time.Time              `json:"updated_at,omitempty"`
}

type MaskedSecretFieldView struct {
	Key         string `json:"key"`
	Label       string `json:"label"`
	EnvKey      string `json:"env_key"`
	Placeholder string `json:"placeholder"`
	Required    bool   `json:"required"`
	MaskedValue string `json:"masked_value"`
	HasValue    bool   `json:"has_value"`
	Source      string `json:"source"` // vault | env | unset
}

type CredentialRow struct {
	EnvKey      string `json:"env_key"`
	Provider    string `json:"provider"`
	ProviderName string `json:"provider_name"`
	FieldKey    string `json:"field_key"`
	Label       string `json:"label"`
	IsSecret    bool   `json:"is_secret"`
	MaskedValue string `json:"masked_value"`
	HasValue    bool   `json:"has_value"`
	Source      string `json:"source"`
}

func (h *Handler) resolveProviderState(spec providers.ProviderSpec, stored *store.StoredProvider) (enabled bool, pub map[string]string, sec map[string]string, source string) {
	envPub, envSec := providers.EnvFallback(spec)
	pub = make(map[string]string, len(spec.PublicFields))
	sec = make(map[string]string, len(spec.SecretFields))

	for k, v := range envPub {
		pub[k] = v
	}
	for k, v := range envSec {
		sec[k] = v
	}

	hasAnyEnv := false
	for _, f := range spec.SecretFields {
		if envSec[f.Key] != "" {
			hasAnyEnv = true
			break
		}
	}

	if stored != nil && stored.HasVaultRow {
		enabled = stored.Enabled
		for k, v := range stored.PublicConfig {
			pub[k] = strings.TrimSpace(v)
		}
		for k, v := range stored.Secrets {
			if strings.TrimSpace(v) != "" {
				sec[k] = v
			}
		}
		source = "vault"
		return
	}

	enabled = hasAnyEnv
	if hasAnyEnv {
		source = "env"
	} else {
		source = "unset"
	}
	return
}

func computeStatus(spec providers.ProviderSpec, enabled bool, pub map[string]string, sec map[string]string, stored *store.StoredProvider) string {
	missingRequired := false
	for _, f := range spec.PublicFields {
		if f.Required && strings.TrimSpace(pub[f.Key]) == "" {
			missingRequired = true
			break
		}
	}
	if !missingRequired {
		for _, f := range spec.SecretFields {
			if f.Required && strings.TrimSpace(sec[f.Key]) == "" {
				missingRequired = true
				break
			}
		}
	}
	if missingRequired {
		return "unconfigured"
	}
	if stored != nil && stored.LastTestOK != nil && !*stored.LastTestOK {
		return "error"
	}
	if !enabled {
		return "standby"
	}
	return "active"
}

func (h *Handler) listIntegrations(w http.ResponseWriter, r *http.Request) {
	storedMap, err := h.store.ListProviders(r.Context())
	if err != nil {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "db_error"})
		return
	}

	views := make([]ProviderView, 0, len(providers.Catalog))
	for _, spec := range providers.Catalog {
		stored := storedMap[spec.Key]
		enabled, pub, sec, source := h.resolveProviderState(spec, stored)
		_, envSec := providers.EnvFallback(spec)

		secretViews := make([]MaskedSecretFieldView, 0, len(spec.SecretFields))
		for _, f := range spec.SecretFields {
			val := sec[f.Key]
			fieldSrc := "unset"
			if stored != nil && strings.TrimSpace(stored.Secrets[f.Key]) != "" {
				fieldSrc = "vault"
			} else if strings.TrimSpace(envSec[f.Key]) != "" {
				fieldSrc = "env"
			}
			secretViews = append(secretViews, MaskedSecretFieldView{
				Key:         f.Key,
				Label:       f.Label,
				EnvKey:      f.EnvKey,
				Placeholder: f.Placeholder,
				Required:    f.Required,
				MaskedValue: crypto.MaskSecret(val),
				HasValue:    strings.TrimSpace(val) != "",
				Source:      fieldSrc,
			})
		}

		v := ProviderView{
			Provider:     spec.Key,
			Name:         spec.Name,
			Category:     spec.Category,
			Description:  spec.Description,
			Enabled:      enabled,
			Status:       computeStatus(spec, enabled, pub, sec, stored),
			Source:       source,
			PublicFields: spec.PublicFields,
			PublicConfig: pub,
			SecretFields: secretViews,
		}
		if stored != nil {
			v.LastTestedAt = stored.LastTestedAt
			v.LastTestOK = stored.LastTestOK
			v.LastTestMsg = stored.LastTestMsg
			v.UpdatedBy = stored.UpdatedBy
			if !stored.UpdatedAt.IsZero() {
				t := stored.UpdatedAt
				v.UpdatedAt = &t
			}
		}
		views = append(views, v)
	}

	writeJSON(w, http.StatusOK, map[string]any{"data": views})
}

func (h *Handler) listCredentials(w http.ResponseWriter, r *http.Request) {
	storedMap, err := h.store.ListProviders(r.Context())
	if err != nil {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "db_error"})
		return
	}

	rows := []CredentialRow{}
	for _, spec := range providers.Catalog {
		stored := storedMap[spec.Key]
		_, pub, sec, _ := h.resolveProviderState(spec, stored)
		envPub, envSec := providers.EnvFallback(spec)

		for _, f := range spec.PublicFields {
			if f.Key == "sandbox_only" {
				continue
			}
			val := pub[f.Key]
			src := "unset"
			if stored != nil && strings.TrimSpace(stored.PublicConfig[f.Key]) != "" {
				src = "vault"
			} else if strings.TrimSpace(envPub[f.Key]) != "" {
				src = "env"
			}
			rows = append(rows, CredentialRow{
				EnvKey:       f.EnvKey,
				Provider:     spec.Key,
				ProviderName: spec.Name,
				FieldKey:     f.Key,
				Label:        f.Label,
				IsSecret:     false,
				MaskedValue:  val,
				HasValue:     strings.TrimSpace(val) != "",
				Source:       src,
			})
		}
		for _, f := range spec.SecretFields {
			val := sec[f.Key]
			src := "unset"
			if stored != nil && strings.TrimSpace(stored.Secrets[f.Key]) != "" {
				src = "vault"
			} else if strings.TrimSpace(envSec[f.Key]) != "" {
				src = "env"
			}
			rows = append(rows, CredentialRow{
				EnvKey:       f.EnvKey,
				Provider:     spec.Key,
				ProviderName: spec.Name,
				FieldKey:     f.Key,
				Label:        f.Label,
				IsSecret:     true,
				MaskedValue:  crypto.MaskSecret(val),
				HasValue:     strings.TrimSpace(val) != "",
				Source:       src,
			})
		}
	}

	writeJSON(w, http.StatusOK, map[string]any{"data": rows})
}

func (h *Handler) upsertIntegration(w http.ResponseWriter, r *http.Request) {
	provider := r.PathValue("provider")
	spec, ok := providers.FindSpec(provider)
	if !ok {
		writeJSON(w, http.StatusNotFound, map[string]string{"error": "unknown_provider"})
		return
	}

	var req struct {
		Enabled      bool              `json:"enabled"`
		PublicConfig map[string]string `json:"public_config"`
		Secrets      map[string]string `json:"secrets"`
		ClearSecrets []string          `json:"clear_secrets"`
	}
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "invalid_json"})
		return
	}

	existing, err := h.store.GetProvider(r.Context(), provider)
	if err != nil {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "db_error"})
		return
	}

	mergedPub := map[string]string{}
	if existing != nil {
		for k, v := range existing.PublicConfig {
			mergedPub[k] = v
		}
	}
	allowedPub := map[string]bool{}
	for _, f := range spec.PublicFields {
		allowedPub[f.Key] = true
	}
	for k, v := range req.PublicConfig {
		if allowedPub[k] {
			mergedPub[k] = strings.TrimSpace(v)
		}
	}

	mergedSec := map[string]string{}
	if existing != nil {
		for k, v := range existing.Secrets {
			mergedSec[k] = v
		}
	}
	allowedSec := map[string]bool{}
	for _, f := range spec.SecretFields {
		allowedSec[f.Key] = true
	}
	for _, clearKey := range req.ClearSecrets {
		delete(mergedSec, clearKey)
	}
	for k, v := range req.Secrets {
		trimmed := strings.TrimSpace(v)
		if allowedSec[k] && trimmed != "" {
			mergedSec[k] = trimmed
		}
	}

	if err := providers.ValidateConfig(provider, mergedPub, mergedSec); err != nil {
		writeJSON(w, http.StatusUnprocessableEntity, map[string]string{
			"error":   "validation_error",
			"message": err.Error(),
		})
		return
	}

	actor := actorFromReq(r)
	if err := h.store.UpsertProvider(r.Context(), provider, req.Enabled, mergedPub, mergedSec, actor); err != nil {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "save_failed"})
		return
	}
	h.bumpRedisVersion(provider)

	webhookNote := ""
	if provider == "telegram" && req.Enabled {
		_, _, resolvedSec, _ := h.resolveProviderState(spec, &store.StoredProvider{
			Provider:     provider,
			Enabled:      req.Enabled,
			PublicConfig: mergedPub,
			Secrets:      mergedSec,
		})
		if tok := strings.TrimSpace(resolvedSec["bot_token"]); tok != "" {
			webhookNote = strings.TrimSpace(providers.SyncTelegramWebhook(r.Context(), tok, resolvedSec["webhook_secret"]))
		}
	}

	writeJSON(w, http.StatusOK, map[string]any{
		"saved":        true,
		"provider":     provider,
		"webhook_note": webhookNote,
	})
}

func (h *Handler) deleteIntegration(w http.ResponseWriter, r *http.Request) {
	provider := r.PathValue("provider")
	if _, ok := providers.FindSpec(provider); !ok {
		writeJSON(w, http.StatusNotFound, map[string]string{"error": "unknown_provider"})
		return
	}
	if err := h.store.DeleteProvider(r.Context(), provider, actorFromReq(r)); err != nil {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "delete_failed"})
		return
	}
	h.bumpRedisVersion(provider)
	writeJSON(w, http.StatusOK, map[string]any{"deleted": true, "provider": provider})
}

func (h *Handler) testIntegration(w http.ResponseWriter, r *http.Request) {
	provider := r.PathValue("provider")
	spec, ok := providers.FindSpec(provider)
	if !ok {
		writeJSON(w, http.StatusNotFound, map[string]string{"error": "unknown_provider"})
		return
	}

	stored, err := h.store.GetProvider(r.Context(), provider)
	if err != nil {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "db_error"})
		return
	}

	_, pub, sec, _ := h.resolveProviderState(spec, stored)
	res := providers.TestConnection(r.Context(), provider, pub, sec)
	_ = h.store.RecordTestResult(r.Context(), provider, res.OK, res.Message, actorFromReq(r))
	h.bumpRedisVersion(provider)

	writeJSON(w, http.StatusOK, res)
}

func (h *Handler) revealCredential(w http.ResponseWriter, r *http.Request) {
	var req struct {
		Provider string `json:"provider"`
		Key      string `json:"key"`
	}
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "invalid_json"})
		return
	}
	spec, ok := providers.FindSpec(req.Provider)
	if !ok {
		writeJSON(w, http.StatusNotFound, map[string]string{"error": "unknown_provider"})
		return
	}

	stored, err := h.store.GetProvider(r.Context(), req.Provider)
	if err != nil {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "db_error"})
		return
	}
	_, pub, sec, _ := h.resolveProviderState(spec, stored)

	val := ""
	found := false
	for _, f := range spec.SecretFields {
		if f.Key == req.Key {
			val = sec[f.Key]
			found = true
			break
		}
	}
	if !found {
		for _, f := range spec.PublicFields {
			if f.Key == req.Key {
				val = pub[f.Key]
				found = true
				break
			}
		}
	}
	if !found {
		writeJSON(w, http.StatusNotFound, map[string]string{"error": "unknown_key"})
		return
	}

	_ = h.store.RecordAudit(r.Context(), actorFromReq(r), "secret.revealed", req.Provider, map[string]any{"field_key": req.Key})
	writeJSON(w, http.StatusOK, map[string]string{"value": val})
}

func (h *Handler) listAudit(w http.ResponseWriter, r *http.Request) {
	events, err := h.store.ListAudit(r.Context(), 50)
	if err != nil {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "db_error"})
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"data": events})
}

func (h *Handler) getRuntimeConfig(w http.ResponseWriter, r *http.Request) {
	provider := r.PathValue("provider")
	spec, ok := providers.FindSpec(provider)
	if !ok {
		writeJSON(w, http.StatusNotFound, map[string]string{"error": "unknown_provider"})
		return
	}

	stored, err := h.store.GetProvider(r.Context(), provider)
	if err != nil {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "db_error"})
		return
	}

	enabled, pub, sec, source := h.resolveProviderState(spec, stored)
	writeJSON(w, http.StatusOK, map[string]any{
		"provider":      provider,
		"enabled":       enabled,
		"source":        source,
		"public_config": pub,
		"secrets":       sec,
	})
}

func encodeRESP(args ...string) []byte {
	var b strings.Builder
	b.WriteString(fmt.Sprintf("*%d\r\n", len(args)))
	for _, arg := range args {
		b.WriteString(fmt.Sprintf("$%d\r\n%s\r\n", len(arg), arg))
	}
	return []byte(b.String())
}

func (h *Handler) bumpRedisVersion(provider string) {
	if h.redisAddr == "" {
		return
	}
	payloadBytes, _ := json.Marshal(map[string]string{
		"type":     "integration.updated",
		"provider": provider,
		"ts":       time.Now().UTC().Format(time.RFC3339),
	})
	go func() {
		conn, authArgs, err := dialRedisTarget(h.redisAddr, 1200*time.Millisecond)
		if err != nil {
			return
		}
		defer conn.Close()
		_ = conn.SetDeadline(time.Now().Add(1200 * time.Millisecond))
		if len(authArgs) > 0 {
			_, _ = conn.Write(encodeRESP(authArgs...))
		}
		_, _ = conn.Write(encodeRESP("INCR", "stockly:integrations:ver"))
		if len(payloadBytes) > 0 {
			_, _ = conn.Write(encodeRESP("PUBLISH", "stockly:events", string(payloadBytes)))
		}
	}()
}

func dialRedisTarget(target string, timeout time.Duration) (net.Conn, []string, error) {
	raw := strings.TrimSpace(target)
	if strings.HasPrefix(raw, "redis://") || strings.HasPrefix(raw, "rediss://") {
		u, err := url.Parse(raw)
		if err != nil {
			return nil, nil, err
		}
		host := u.Host
		if !strings.Contains(host, ":") {
			host += ":6379"
		}
		var authArgs []string
		if u.User != nil {
			user := u.User.Username()
			pass, hasPass := u.User.Password()
			if hasPass && pass != "" {
				if user != "" && user != "default" {
					authArgs = []string{"AUTH", user, pass}
				} else {
					authArgs = []string{"AUTH", pass}
				}
			}
		}
		if u.Scheme == "rediss" {
			dialer := &net.Dialer{Timeout: timeout}
			conn, err := tls.DialWithDialer(dialer, "tcp", host, &tls.Config{
				MinVersion: tls.VersionTLS12,
				ServerName: u.Hostname(),
			})
			return conn, authArgs, err
		}
		conn, err := net.DialTimeout("tcp", host, timeout)
		return conn, authArgs, err
	}
	conn, err := net.DialTimeout("tcp", raw, timeout)
	return conn, nil, err
}

func actorFromReq(r *http.Request) string {
	actor := strings.TrimSpace(r.Header.Get("X-Actor-Email"))
	if actor == "" {
		actor = "internal-service"
	}
	return actor
}

func writeJSON(w http.ResponseWriter, status int, payload any) {
	w.Header().Set("Content-Type", "application/json")
	w.Header().Set("Cache-Control", "no-store")
	w.Header().Set("X-Content-Type-Options", "nosniff")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(payload)
}
