-- Stockly Enterprise Full ERP Supply Chain, Sales, Accounting & Dependencies Migration (Postgres / Supabase)

CREATE SCHEMA IF NOT EXISTS inventory;

ALTER TABLE inventory.warehouses ADD COLUMN IF NOT EXISTS reception_steps VARCHAR(16) NOT NULL DEFAULT '1_step';
ALTER TABLE inventory.warehouses ADD COLUMN IF NOT EXISTS delivery_steps VARCHAR(16) NOT NULL DEFAULT '1_step';
ALTER TABLE inventory.warehouses ADD COLUMN IF NOT EXISTS address TEXT NOT NULL DEFAULT '';

ALTER TABLE inventory.locations ADD COLUMN IF NOT EXISTS parent_id BIGINT REFERENCES inventory.locations(id) ON DELETE SET NULL;
ALTER TABLE inventory.locations ADD COLUMN IF NOT EXISTS removal_strategy VARCHAR(16) NOT NULL DEFAULT 'fifo';
ALTER TABLE inventory.locations ADD COLUMN IF NOT EXISTS max_capacity NUMERIC(14, 2) NOT NULL DEFAULT 0;

ALTER TABLE inventory.stock_pickings ADD COLUMN IF NOT EXISTS partner_name TEXT NOT NULL DEFAULT '';
ALTER TABLE inventory.stock_pickings ADD COLUMN IF NOT EXISTS priority VARCHAR(16) NOT NULL DEFAULT 'normal';
ALTER TABLE inventory.stock_pickings ADD COLUMN IF NOT EXISTS note TEXT NOT NULL DEFAULT '';
ALTER TABLE inventory.stock_pickings ADD COLUMN IF NOT EXISTS backorder_id BIGINT;
ALTER TABLE inventory.stock_pickings ADD COLUMN IF NOT EXISTS batch_id BIGINT;

ALTER TABLE inventory.stock_moves ADD COLUMN IF NOT EXISTS lot_id BIGINT;
ALTER TABLE inventory.stock_moves ADD COLUMN IF NOT EXISTS package_id BIGINT;
ALTER TABLE inventory.stock_moves ADD COLUMN IF NOT EXISTS uom_name VARCHAR(32) NOT NULL DEFAULT 'Units';

ALTER TABLE inventory.purchase_orders ADD COLUMN IF NOT EXISTS receipt_status VARCHAR(16) NOT NULL DEFAULT 'pending';
ALTER TABLE inventory.purchase_orders ADD COLUMN IF NOT EXISTS invoice_status VARCHAR(16) NOT NULL DEFAULT 'no';
ALTER TABLE inventory.purchase_orders ADD COLUMN IF NOT EXISTS payment_terms VARCHAR(64) NOT NULL DEFAULT '';
ALTER TABLE inventory.purchase_orders ADD COLUMN IF NOT EXISTS vendor_ref VARCHAR(80) NOT NULL DEFAULT '';
ALTER TABLE inventory.purchase_orders ADD COLUMN IF NOT EXISTS incoterm VARCHAR(16) NOT NULL DEFAULT '';
ALTER TABLE inventory.purchase_orders ADD COLUMN IF NOT EXISTS agreement_id BIGINT;
ALTER TABLE inventory.purchase_orders ADD COLUMN IF NOT EXISTS approval_required BOOLEAN NOT NULL DEFAULT FALSE;

CREATE TABLE IF NOT EXISTS inventory.uoms (
  id BIGSERIAL PRIMARY KEY,
  name VARCHAR(64) NOT NULL UNIQUE,
  category VARCHAR(40) NOT NULL DEFAULT 'Unit',
  uom_type VARCHAR(16) NOT NULL DEFAULT 'reference',
  ratio NUMERIC(14, 4) NOT NULL DEFAULT 1,
  active BOOLEAN NOT NULL DEFAULT TRUE
);

CREATE TABLE IF NOT EXISTS inventory.product_attributes (
  id BIGSERIAL PRIMARY KEY,
  name VARCHAR(80) NOT NULL UNIQUE,
  create_mode VARCHAR(24) NOT NULL DEFAULT 'always'
);

CREATE TABLE IF NOT EXISTS inventory.product_attribute_values (
  id BIGSERIAL PRIMARY KEY,
  attribute_id BIGINT NOT NULL REFERENCES inventory.product_attributes(id) ON DELETE CASCADE,
  name VARCHAR(80) NOT NULL,
  html_color VARCHAR(16) NOT NULL DEFAULT ''
);

CREATE TABLE IF NOT EXISTS inventory.putaway_rules (
  id BIGSERIAL PRIMARY KEY,
  location_in_id BIGINT NOT NULL REFERENCES inventory.locations(id) ON DELETE CASCADE,
  product_id BIGINT REFERENCES inventory.products(id) ON DELETE CASCADE,
  sku VARCHAR(40) NOT NULL DEFAULT '',
  category_id BIGINT REFERENCES inventory.categories(id) ON DELETE CASCADE,
  location_out_id BIGINT NOT NULL REFERENCES inventory.locations(id) ON DELETE CASCADE,
  active BOOLEAN NOT NULL DEFAULT TRUE
);

CREATE TABLE IF NOT EXISTS inventory.stock_routes (
  id BIGSERIAL PRIMARY KEY,
  name VARCHAR(120) NOT NULL,
  active BOOLEAN NOT NULL DEFAULT TRUE
);

CREATE TABLE IF NOT EXISTS inventory.stock_rules (
  id BIGSERIAL PRIMARY KEY,
  route_id BIGINT NOT NULL REFERENCES inventory.stock_routes(id) ON DELETE CASCADE,
  name VARCHAR(120) NOT NULL,
  action VARCHAR(16) NOT NULL DEFAULT 'pull',
  location_src_id BIGINT NOT NULL REFERENCES inventory.locations(id),
  location_dest_id BIGINT NOT NULL REFERENCES inventory.locations(id),
  sequence INT NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS inventory.stock_package_types (
  id BIGSERIAL PRIMARY KEY,
  name VARCHAR(80) NOT NULL UNIQUE,
  max_weight NUMERIC(10, 2) NOT NULL DEFAULT 25,
  width NUMERIC(10, 2) NOT NULL DEFAULT 40,
  length NUMERIC(10, 2) NOT NULL DEFAULT 60,
  height NUMERIC(10, 2) NOT NULL DEFAULT 30
);

CREATE TABLE IF NOT EXISTS inventory.stock_packages (
  id BIGSERIAL PRIMARY KEY,
  name VARCHAR(64) NOT NULL UNIQUE,
  package_type_id BIGINT REFERENCES inventory.stock_package_types(id) ON DELETE SET NULL,
  location_id BIGINT NOT NULL REFERENCES inventory.locations(id),
  weight NUMERIC(10, 2) NOT NULL DEFAULT 0,
  contents JSONB NOT NULL DEFAULT '[]',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS inventory.stock_picking_batches (
  id BIGSERIAL PRIMARY KEY,
  name VARCHAR(48) NOT NULL UNIQUE,
  state VARCHAR(24) NOT NULL DEFAULT 'in_progress',
  user_name VARCHAR(80) NOT NULL DEFAULT '',
  picking_ids JSONB NOT NULL DEFAULT '[]',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS inventory.valuation_layers (
  id BIGSERIAL PRIMARY KEY,
  product_id BIGINT NOT NULL REFERENCES inventory.products(id) ON DELETE CASCADE,
  sku VARCHAR(40) NOT NULL,
  product_name TEXT NOT NULL,
  quantity NUMERIC(14, 4) NOT NULL DEFAULT 0,
  unit_cost NUMERIC(12, 2) NOT NULL DEFAULT 0,
  value NUMERIC(14, 2) NOT NULL DEFAULT 0,
  method VARCHAR(16) NOT NULL DEFAULT 'avco',
  reference VARCHAR(64) NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS inventory.landed_costs (
  id BIGSERIAL PRIMARY KEY,
  name VARCHAR(48) NOT NULL UNIQUE,
  picking_id BIGINT NOT NULL REFERENCES inventory.stock_pickings(id) ON DELETE CASCADE,
  picking_ref VARCHAR(48) NOT NULL,
  split_method VARCHAR(24) NOT NULL DEFAULT 'equal',
  total_cost NUMERIC(14, 2) NOT NULL DEFAULT 0,
  lines JSONB NOT NULL DEFAULT '[]',
  state VARCHAR(24) NOT NULL DEFAULT 'posted',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS inventory.purchase_agreements (
  id BIGSERIAL PRIMARY KEY,
  name VARCHAR(48) NOT NULL UNIQUE,
  agreement_type VARCHAR(24) NOT NULL DEFAULT 'blanket',
  supplier_id BIGINT NOT NULL REFERENCES inventory.suppliers(id),
  state VARCHAR(24) NOT NULL DEFAULT 'ongoing',
  start_date VARCHAR(24) NOT NULL DEFAULT '',
  end_date VARCHAR(24) NOT NULL DEFAULT '',
  notes TEXT NOT NULL DEFAULT '',
  po_ids JSONB NOT NULL DEFAULT '[]',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS inventory.purchase_agreement_lines (
  id BIGSERIAL PRIMARY KEY,
  agreement_id BIGINT NOT NULL REFERENCES inventory.purchase_agreements(id) ON DELETE CASCADE,
  product_id BIGINT NOT NULL REFERENCES inventory.products(id),
  sku VARCHAR(40) NOT NULL,
  product_name TEXT NOT NULL,
  quantity NUMERIC(14, 4) NOT NULL DEFAULT 1,
  ordered_qty NUMERIC(14, 4) NOT NULL DEFAULT 0,
  price_unit NUMERIC(12, 2) NOT NULL DEFAULT 0
);

ALTER TABLE public.invoices ENABLE ROW LEVEL SECURITY;
CREATE POLICY IF NOT EXISTS invoices_service_all ON public.invoices FOR ALL USING (true) WITH CHECK (true);
