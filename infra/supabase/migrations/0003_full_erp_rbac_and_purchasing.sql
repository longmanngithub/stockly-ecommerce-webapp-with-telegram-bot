-- Stockly Full ERP Supply Chain, RBAC, Onboarding, Invoices & Automation Migration

ALTER TABLE inventory.products
  ADD COLUMN IF NOT EXISTS tags JSONB NOT NULL DEFAULT '[]',
  ADD COLUMN IF NOT EXISTS attributes JSONB NOT NULL DEFAULT '{}',
  ADD COLUMN IF NOT EXISTS weight NUMERIC(10, 3) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS tracking VARCHAR(16) NOT NULL DEFAULT 'none';

CREATE TABLE IF NOT EXISTS inventory.suppliers (
  id BIGSERIAL PRIMARY KEY,
  name TEXT NOT NULL,
  code VARCHAR(32) NOT NULL UNIQUE,
  email TEXT NOT NULL DEFAULT '',
  phone TEXT NOT NULL DEFAULT '',
  country_code VARCHAR(8) NOT NULL DEFAULT 'US',
  city TEXT NOT NULL DEFAULT '',
  lead_time_days INT NOT NULL DEFAULT 5,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  notes TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS inventory.product_supplierinfo (
  id BIGSERIAL PRIMARY KEY,
  product_id BIGINT NOT NULL REFERENCES inventory.products(id) ON DELETE CASCADE,
  supplier_id BIGINT NOT NULL REFERENCES inventory.suppliers(id) ON DELETE CASCADE,
  vendor_code VARCHAR(64) NOT NULL DEFAULT '',
  min_qty NUMERIC(14, 4) NOT NULL DEFAULT 1,
  price NUMERIC(12, 2) NOT NULL DEFAULT 0,
  currency VARCHAR(8) NOT NULL DEFAULT 'USD',
  delay_days INT NOT NULL DEFAULT 5,
  sequence INT NOT NULL DEFAULT 1,
  UNIQUE (product_id, supplier_id)
);

CREATE TABLE IF NOT EXISTS inventory.purchase_orders (
  id BIGSERIAL PRIMARY KEY,
  name VARCHAR(40) NOT NULL UNIQUE,
  supplier_id BIGINT NOT NULL REFERENCES inventory.suppliers(id),
  warehouse_id BIGINT NOT NULL REFERENCES inventory.warehouses(id),
  origin VARCHAR(64) NOT NULL DEFAULT '',
  state VARCHAR(24) NOT NULL DEFAULT 'draft',
  amount_total NUMERIC(14, 2) NOT NULL DEFAULT 0,
  currency VARCHAR(8) NOT NULL DEFAULT 'USD',
  expected_date TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  receipt_picking_id BIGINT REFERENCES inventory.stock_pickings(id) ON DELETE SET NULL,
  notes TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS inventory.purchase_order_lines (
  id BIGSERIAL PRIMARY KEY,
  order_id BIGINT NOT NULL REFERENCES inventory.purchase_orders(id) ON DELETE CASCADE,
  product_id BIGINT NOT NULL REFERENCES inventory.products(id),
  sku VARCHAR(40) NOT NULL,
  product_name TEXT NOT NULL,
  quantity NUMERIC(14, 4) NOT NULL,
  received_qty NUMERIC(14, 4) NOT NULL DEFAULT 0,
  price_unit NUMERIC(12, 2) NOT NULL DEFAULT 0,
  subtotal NUMERIC(14, 2) NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS inventory.stock_lots (
  id BIGSERIAL PRIMARY KEY,
  name VARCHAR(64) NOT NULL UNIQUE,
  product_id BIGINT NOT NULL REFERENCES inventory.products(id) ON DELETE CASCADE,
  sku VARCHAR(40) NOT NULL,
  quantity NUMERIC(14, 4) NOT NULL DEFAULT 0,
  expiration_date TIMESTAMPTZ,
  note TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS inventory.stock_scraps (
  id BIGSERIAL PRIMARY KEY,
  name VARCHAR(40) NOT NULL UNIQUE,
  product_id BIGINT NOT NULL REFERENCES inventory.products(id),
  sku VARCHAR(40) NOT NULL,
  quantity NUMERIC(14, 4) NOT NULL,
  location_id BIGINT NOT NULL REFERENCES inventory.locations(id),
  reason TEXT NOT NULL DEFAULT '',
  state VARCHAR(24) NOT NULL DEFAULT 'done',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_po_state_supplier ON inventory.purchase_orders (state, supplier_id);
CREATE INDEX IF NOT EXISTS idx_lots_sku ON inventory.stock_lots (sku);

-- Orders Schema: RBAC, Platform Settings, Invoices, Quotation Templates, Activities & Scheduled Jobs
CREATE TABLE IF NOT EXISTS orders.roles (
  id BIGSERIAL PRIMARY KEY,
  slug VARCHAR(64) NOT NULL UNIQUE,
  name VARCHAR(100) NOT NULL,
  description TEXT,
  is_system BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS orders.permissions (
  id BIGSERIAL PRIMARY KEY,
  key VARCHAR(64) NOT NULL UNIQUE,
  "group" VARCHAR(40) NOT NULL,
  label VARCHAR(120) NOT NULL,
  description TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS orders.role_permissions (
  id BIGSERIAL PRIMARY KEY,
  role_id BIGINT NOT NULL REFERENCES orders.roles(id) ON DELETE CASCADE,
  permission_id BIGINT NOT NULL REFERENCES orders.permissions(id) ON DELETE CASCADE,
  UNIQUE (role_id, permission_id)
);

CREATE TABLE IF NOT EXISTS orders.user_permission_overrides (
  id BIGSERIAL PRIMARY KEY,
  user_id BIGINT NOT NULL REFERENCES orders.users(id) ON DELETE CASCADE,
  permission_id BIGINT NOT NULL REFERENCES orders.permissions(id) ON DELETE CASCADE,
  effect VARCHAR(16) NOT NULL DEFAULT 'grant',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, permission_id)
);

ALTER TABLE orders.users
  ADD COLUMN IF NOT EXISTS custom_role_id BIGINT REFERENCES orders.roles(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS avatar_url TEXT,
  ADD COLUMN IF NOT EXISTS is_active BOOLEAN NOT NULL DEFAULT TRUE,
  ADD COLUMN IF NOT EXISTS last_login_at TIMESTAMPTZ;

CREATE TABLE IF NOT EXISTS orders.platform_settings (
  id BIGSERIAL PRIMARY KEY,
  company_name VARCHAR(120) NOT NULL DEFAULT 'Stockly Enterprise',
  company_logo_url TEXT,
  currency VARCHAR(8) NOT NULL DEFAULT 'USD',
  default_tax_rate NUMERIC(6, 3) NOT NULL DEFAULT 0,
  country_code VARCHAR(8) NOT NULL DEFAULT 'US',
  timezone VARCHAR(64) NOT NULL DEFAULT 'UTC',
  default_warehouse_code VARCHAR(16) NOT NULL DEFAULT 'WH',
  auto_replenish_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  s3_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  telegram_bot_username VARCHAR(80),
  onboarding_completed_at TIMESTAMPTZ,
  onboarding_completed_by BIGINT REFERENCES orders.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS orders.invoices (
  id BIGSERIAL PRIMARY KEY,
  name VARCHAR(48) NOT NULL UNIQUE,
  sale_order_id BIGINT NOT NULL REFERENCES orders.sale_orders(id) ON DELETE CASCADE,
  partner_id BIGINT NOT NULL REFERENCES orders.partners(id) ON DELETE CASCADE,
  state VARCHAR(24) NOT NULL DEFAULT 'draft',
  amount_untaxed NUMERIC(14, 2) NOT NULL DEFAULT 0,
  amount_tax NUMERIC(14, 2) NOT NULL DEFAULT 0,
  amount_total NUMERIC(14, 2) NOT NULL DEFAULT 0,
  amount_paid NUMERIC(14, 2) NOT NULL DEFAULT 0,
  payment_method VARCHAR(40),
  due_date DATE,
  paid_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE inventory.suppliers ENABLE ROW LEVEL SECURITY;
ALTER TABLE inventory.product_supplierinfo ENABLE ROW LEVEL SECURITY;
ALTER TABLE inventory.purchase_orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE inventory.purchase_order_lines ENABLE ROW LEVEL SECURITY;
ALTER TABLE inventory.stock_lots ENABLE ROW LEVEL SECURITY;
ALTER TABLE inventory.stock_scraps ENABLE ROW LEVEL SECURITY;
ALTER TABLE orders.roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE orders.permissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE orders.role_permissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE orders.user_permission_overrides ENABLE ROW LEVEL SECURITY;
ALTER TABLE orders.platform_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE orders.invoices ENABLE ROW LEVEL SECURITY;
