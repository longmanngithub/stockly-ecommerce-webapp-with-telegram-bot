-- Stockly Supabase Migration (PostgreSQL 17)
-- Keeps service schemas isolated (`inventory`, `orders`, `reports`) and enforces RLS
-- on every table so Supabase Data API (anon/authenticated) never leaks internal rows.

CREATE SCHEMA IF NOT EXISTS inventory;
CREATE SCHEMA IF NOT EXISTS orders;
CREATE SCHEMA IF NOT EXISTS reports;

-- ============================================================================
-- 1. INVENTORY SCHEMA (owned by inventory-go)
-- ============================================================================
CREATE TABLE IF NOT EXISTS inventory.categories (
  id BIGSERIAL PRIMARY KEY,
  name TEXT NOT NULL,
  parent_id BIGINT REFERENCES inventory.categories(id) ON DELETE SET NULL,
  parent_path TEXT NOT NULL DEFAULT '',
  complete_name TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS inventory.products (
  id BIGSERIAL PRIMARY KEY,
  sku VARCHAR(40) NOT NULL UNIQUE,
  barcode VARCHAR(64) DEFAULT '',
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  type VARCHAR(16) NOT NULL DEFAULT 'consu' CHECK (type IN ('consu', 'service', 'combo')),
  is_storable BOOLEAN NOT NULL DEFAULT TRUE,
  category_id BIGINT REFERENCES inventory.categories(id) ON DELETE SET NULL,
  list_price NUMERIC(12, 2) NOT NULL DEFAULT 0,
  old_price NUMERIC(12, 2) NOT NULL DEFAULT 0,
  standard_price NUMERIC(12, 2) NOT NULL DEFAULT 0,
  uom_name VARCHAR(32) NOT NULL DEFAULT 'Units',
  active BOOLEAN NOT NULL DEFAULT TRUE,
  sale_ok BOOLEAN NOT NULL DEFAULT TRUE,
  image_tag VARCHAR(64) NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS inventory.warehouses (
  id BIGSERIAL PRIMARY KEY,
  code VARCHAR(16) NOT NULL UNIQUE,
  name TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS inventory.locations (
  id BIGSERIAL PRIMARY KEY,
  name TEXT NOT NULL,
  complete_name TEXT NOT NULL,
  usage VARCHAR(20) NOT NULL CHECK (usage IN ('supplier', 'view', 'internal', 'customer', 'inventory', 'production', 'transit')),
  warehouse_id BIGINT REFERENCES inventory.warehouses(id) ON DELETE SET NULL,
  active BOOLEAN NOT NULL DEFAULT TRUE
);

CREATE TABLE IF NOT EXISTS inventory.stock_quants (
  id BIGSERIAL PRIMARY KEY,
  product_id BIGINT NOT NULL REFERENCES inventory.products(id) ON DELETE CASCADE,
  location_id BIGINT NOT NULL REFERENCES inventory.locations(id) ON DELETE CASCADE,
  quantity NUMERIC(14, 4) NOT NULL DEFAULT 0,
  reserved_quantity NUMERIC(14, 4) NOT NULL DEFAULT 0 CHECK (reserved_quantity >= 0),
  in_date TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (product_id, location_id)
);

CREATE TABLE IF NOT EXISTS inventory.pricelists (
  id BIGSERIAL PRIMARY KEY,
  name TEXT NOT NULL,
  currency VARCHAR(8) NOT NULL DEFAULT 'USD',
  active BOOLEAN NOT NULL DEFAULT TRUE,
  sequence INT NOT NULL DEFAULT 10
);

CREATE TABLE IF NOT EXISTS inventory.pricelist_items (
  id BIGSERIAL PRIMARY KEY,
  pricelist_id BIGINT NOT NULL REFERENCES inventory.pricelists(id) ON DELETE CASCADE,
  applied_on VARCHAR(24) NOT NULL CHECK (applied_on IN ('0_product_variant', '1_product', '2_product_category', '3_global')),
  product_id BIGINT REFERENCES inventory.products(id) ON DELETE CASCADE,
  category_id BIGINT REFERENCES inventory.categories(id) ON DELETE CASCADE,
  min_quantity NUMERIC(14, 4) NOT NULL DEFAULT 0,
  compute_price VARCHAR(16) NOT NULL CHECK (compute_price IN ('fixed', 'discount', 'markup')),
  fixed_price NUMERIC(12, 2) NOT NULL DEFAULT 0,
  price_discount NUMERIC(8, 4) NOT NULL DEFAULT 0,
  price_surcharge NUMERIC(12, 2) NOT NULL DEFAULT 0,
  price_round NUMERIC(12, 4) NOT NULL DEFAULT 0,
  price_min_margin NUMERIC(12, 2) NOT NULL DEFAULT 0,
  price_max_margin NUMERIC(12, 2) NOT NULL DEFAULT 0,
  date_start TIMESTAMPTZ,
  date_end TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS inventory.stock_pickings (
  id BIGSERIAL PRIMARY KEY,
  name VARCHAR(40) NOT NULL UNIQUE,
  origin VARCHAR(64) NOT NULL DEFAULT '',
  picking_type VARCHAR(16) NOT NULL CHECK (picking_type IN ('incoming', 'outgoing', 'internal')),
  location_id BIGINT NOT NULL REFERENCES inventory.locations(id),
  location_dest_id BIGINT NOT NULL REFERENCES inventory.locations(id),
  state VARCHAR(24) NOT NULL DEFAULT 'draft',
  scheduled_date TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  date_done TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS inventory.stock_moves (
  id BIGSERIAL PRIMARY KEY,
  picking_id BIGINT REFERENCES inventory.stock_pickings(id) ON DELETE CASCADE,
  product_id BIGINT NOT NULL REFERENCES inventory.products(id),
  sku VARCHAR(40) NOT NULL,
  product_uom_qty NUMERIC(14, 4) NOT NULL CHECK (product_uom_qty > 0),
  reserved_qty NUMERIC(14, 4) NOT NULL DEFAULT 0,
  done_qty NUMERIC(14, 4) NOT NULL DEFAULT 0,
  location_id BIGINT NOT NULL REFERENCES inventory.locations(id),
  location_dest_id BIGINT NOT NULL REFERENCES inventory.locations(id),
  origin VARCHAR(64) NOT NULL DEFAULT '',
  state VARCHAR(24) NOT NULL DEFAULT 'confirmed',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS inventory.stock_orderpoints (
  id BIGSERIAL PRIMARY KEY,
  name VARCHAR(40) NOT NULL,
  product_id BIGINT NOT NULL REFERENCES inventory.products(id) ON DELETE CASCADE,
  location_id BIGINT NOT NULL REFERENCES inventory.locations(id) ON DELETE CASCADE,
  product_min_qty NUMERIC(14, 4) NOT NULL DEFAULT 0,
  product_max_qty NUMERIC(14, 4) NOT NULL DEFAULT 0,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  UNIQUE (product_id, location_id)
);

CREATE TABLE IF NOT EXISTS inventory.idempotency_keys (
  key VARCHAR(128) PRIMARY KEY,
  endpoint VARCHAR(128) NOT NULL,
  status_code INT NOT NULL,
  response_body JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ============================================================================
-- 2. RLS HARDENING (Supabase Defense-in-Depth)
-- Private schemas are NOT exposed to PostgREST by default; enabling RLS with
-- restrictive default policies ensures zero accidental anon/authenticated reads.
-- Backend services connect via Postgres connection string (service credentials).
-- ============================================================================
ALTER TABLE inventory.categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE inventory.products ENABLE ROW LEVEL SECURITY;
ALTER TABLE inventory.warehouses ENABLE ROW LEVEL SECURITY;
ALTER TABLE inventory.locations ENABLE ROW LEVEL SECURITY;
ALTER TABLE inventory.stock_quants ENABLE ROW LEVEL SECURITY;
ALTER TABLE inventory.pricelists ENABLE ROW LEVEL SECURITY;
ALTER TABLE inventory.pricelist_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE inventory.stock_pickings ENABLE ROW LEVEL SECURITY;
ALTER TABLE inventory.stock_moves ENABLE ROW LEVEL SECURITY;
ALTER TABLE inventory.stock_orderpoints ENABLE ROW LEVEL SECURITY;
ALTER TABLE inventory.idempotency_keys ENABLE ROW LEVEL SECURITY;
