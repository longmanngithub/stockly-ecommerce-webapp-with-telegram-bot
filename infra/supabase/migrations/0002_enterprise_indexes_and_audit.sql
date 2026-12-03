-- Enterprise Auth, Telegram Sign-In Codes, Audit Logs, and Composite Performance Indexes

ALTER TABLE inventory.products ADD COLUMN IF NOT EXISTS image_url TEXT NOT NULL DEFAULT '';
CREATE INDEX IF NOT EXISTS idx_stock_moves_prod_state ON inventory.stock_moves (product_id, state);
CREATE INDEX IF NOT EXISTS idx_stock_pickings_origin_state ON inventory.stock_pickings (origin, state);
CREATE INDEX IF NOT EXISTS idx_idempotency_created_at ON inventory.idempotency_keys (created_at);

CREATE TABLE IF NOT EXISTS orders.auth_tokens (
  id BIGSERIAL PRIMARY KEY,
  user_id BIGINT NOT NULL,
  name VARCHAR(64) NOT NULL DEFAULT 'web',
  token_hash VARCHAR(64) NOT NULL UNIQUE,
  expires_at TIMESTAMPTZ NOT NULL,
  last_used_at TIMESTAMPTZ,
  revoked_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS idx_auth_tokens_expires ON orders.auth_tokens (expires_at);
CREATE INDEX IF NOT EXISTS idx_auth_tokens_revoked ON orders.auth_tokens (revoked_at);

CREATE TABLE IF NOT EXISTS orders.telegram_login_codes (
  id BIGSERIAL PRIMARY KEY,
  code_hash VARCHAR(64) NOT NULL UNIQUE,
  telegram_chat_id VARCHAR(64) NOT NULL,
  telegram_username VARCHAR(64),
  telegram_name VARCHAR(120),
  expires_at TIMESTAMPTZ NOT NULL,
  used_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS idx_tg_codes_chat ON orders.telegram_login_codes (telegram_chat_id);
CREATE INDEX IF NOT EXISTS idx_tg_codes_expires ON orders.telegram_login_codes (expires_at);

CREATE TABLE IF NOT EXISTS orders.audit_logs (
  id BIGSERIAL PRIMARY KEY,
  actor_user_id BIGINT,
  actor_email VARCHAR(160),
  actor_role VARCHAR(32) NOT NULL DEFAULT 'system',
  action VARCHAR(64) NOT NULL,
  target_type VARCHAR(40),
  target_id VARCHAR(64),
  metadata JSONB,
  ip_address VARCHAR(64),
  request_id VARCHAR(64),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_audit_logs_action ON orders.audit_logs (action);
CREATE INDEX IF NOT EXISTS idx_audit_logs_created ON orders.audit_logs (created_at);

ALTER TABLE orders.auth_tokens ENABLE ROW LEVEL SECURITY;
ALTER TABLE orders.telegram_login_codes ENABLE ROW LEVEL SECURITY;
ALTER TABLE orders.audit_logs ENABLE ROW LEVEL SECURITY;
