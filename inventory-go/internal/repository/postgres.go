package repository

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"math"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"stockly/inventory-go/internal/domain"
)

type PostgresRepository struct {
	pool *pgxpool.Pool
}

func NewPostgresRepository(ctx context.Context, databaseURL string) (*PostgresRepository, error) {
	cfg, err := pgxpool.ParseConfig(databaseURL)
	if err != nil {
		return nil, fmt.Errorf("pgxpool.ParseConfig: %w", err)
	}
	cfg.MaxConns = 4
	cfg.MinConns = 0
	cfg.MaxConnLifetime = 5 * time.Minute
	cfg.MaxConnIdleTime = 30 * time.Second
	cfg.ConnConfig.DefaultQueryExecMode = pgx.QueryExecModeSimpleProtocol

	pool, err := pgxpool.NewWithConfig(ctx, cfg)
	if err != nil {
		return nil, fmt.Errorf("pgxpool.NewWithConfig: %w", err)
	}
	if err := pool.Ping(ctx); err != nil {
		pool.Close()
		return nil, fmt.Errorf("postgres ping: %w", err)
	}
	repo := &PostgresRepository{pool: pool}
	if err := repo.EnsureSchemaAndSeed(ctx); err != nil {
		pool.Close()
		return nil, err
	}
	return repo, nil
}

func (r *PostgresRepository) Ping(ctx context.Context) error {
	return r.pool.Ping(ctx)
}

func (r *PostgresRepository) Close() {
	r.pool.Close()
}

func (r *PostgresRepository) EnsureSchemaAndSeed(ctx context.Context) error {
	ddl := `
CREATE SCHEMA IF NOT EXISTS inventory;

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
  type VARCHAR(16) NOT NULL DEFAULT 'consu',
  is_storable BOOLEAN NOT NULL DEFAULT TRUE,
  category_id BIGINT REFERENCES inventory.categories(id) ON DELETE SET NULL,
  list_price NUMERIC(12, 2) NOT NULL DEFAULT 0,
  old_price NUMERIC(12, 2) NOT NULL DEFAULT 0,
  standard_price NUMERIC(12, 2) NOT NULL DEFAULT 0,
  uom_name VARCHAR(32) NOT NULL DEFAULT 'Units',
  active BOOLEAN NOT NULL DEFAULT TRUE,
  sale_ok BOOLEAN NOT NULL DEFAULT TRUE,
  image_tag VARCHAR(64) NOT NULL DEFAULT '',
  image_url TEXT NOT NULL DEFAULT '',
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
  usage VARCHAR(20) NOT NULL,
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
  applied_on VARCHAR(24) NOT NULL,
  product_id BIGINT REFERENCES inventory.products(id) ON DELETE CASCADE,
  category_id BIGINT REFERENCES inventory.categories(id) ON DELETE CASCADE,
  min_quantity NUMERIC(14, 4) NOT NULL DEFAULT 0,
  compute_price VARCHAR(16) NOT NULL,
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
  picking_type VARCHAR(16) NOT NULL,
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
  product_uom_qty NUMERIC(14, 4) NOT NULL,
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

ALTER TABLE inventory.products ADD COLUMN IF NOT EXISTS image_url TEXT NOT NULL DEFAULT '';
ALTER TABLE inventory.products ADD COLUMN IF NOT EXISTS tags JSONB NOT NULL DEFAULT '[]';
ALTER TABLE inventory.products ADD COLUMN IF NOT EXISTS attributes JSONB NOT NULL DEFAULT '{}';
ALTER TABLE inventory.products ADD COLUMN IF NOT EXISTS weight NUMERIC(10, 3) NOT NULL DEFAULT 0;
ALTER TABLE inventory.products ADD COLUMN IF NOT EXISTS tracking VARCHAR(16) NOT NULL DEFAULT 'none';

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

CREATE INDEX IF NOT EXISTS idx_stock_moves_prod_state ON inventory.stock_moves (product_id, state);
CREATE INDEX IF NOT EXISTS idx_stock_pickings_origin_state ON inventory.stock_pickings (origin, state);
CREATE INDEX IF NOT EXISTS idx_idempotency_created_at ON inventory.idempotency_keys (created_at);
CREATE INDEX IF NOT EXISTS idx_po_state_supplier ON inventory.purchase_orders (state, supplier_id);
CREATE INDEX IF NOT EXISTS idx_lots_sku ON inventory.stock_lots (sku);
DELETE FROM inventory.idempotency_keys WHERE created_at < NOW() - INTERVAL '24 hours';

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
`
	if _, err := r.pool.Exec(ctx, ddl); err != nil {
		return fmt.Errorf("apply inventory ddl: %w", err)
	}

	var count int
	if err := r.pool.QueryRow(ctx, `SELECT COUNT(*) FROM inventory.products`).Scan(&count); err != nil {
		return err
	}
	if count > 0 {
		return r.ensureERPSeed(ctx)
	}

	tx, err := r.pool.Begin(ctx)
	if err != nil {
		return err
	}
	defer func() { _ = tx.Rollback(ctx) }()

	// Seed warehouse & locations
	_, err = tx.Exec(ctx, `
		INSERT INTO inventory.warehouses (id, code, name) VALUES (1, 'WH', 'Main Retail Warehouse')
		ON CONFLICT (id) DO NOTHING;
		INSERT INTO inventory.locations (id, name, complete_name, usage, warehouse_id, active) VALUES
			(1, 'Stock', 'WH/Stock', 'internal', 1, true),
			(2, 'Customers', 'Partners/Customers', 'customer', NULL, true),
			(3, 'Vendors', 'Partners/Vendors', 'supplier', NULL, true),
			(4, 'Inventory adjustment', 'Virtual/Inventory adjustment', 'inventory', NULL, true)
		ON CONFLICT (id) DO NOTHING;
	`)
	if err != nil {
		return err
	}

	sd := DefaultSeed()
	for _, c := range sd.Categories {
		_, err = tx.Exec(ctx, `
			INSERT INTO inventory.categories (id, name, parent_id, parent_path, complete_name)
			VALUES ($1, $2, $3, $4, $5) ON CONFLICT (id) DO NOTHING
		`, c.ID, c.Name, c.ParentID, c.ParentPath, c.CompleteName)
		if err != nil {
			return err
		}
	}

	for _, p := range sd.Products {
		tagsJSON, _ := json.Marshal(p.Tags)
		attrsJSON, _ := json.Marshal(p.Attributes)
		track := p.Tracking
		if track == "" {
			track = "none"
		}
		_, err = tx.Exec(ctx, `
			INSERT INTO inventory.products (id, sku, barcode, name, description, type, is_storable, category_id, list_price, old_price, standard_price, uom_name, active, sale_ok, image_tag, image_url, tags, attributes, weight, tracking)
			VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17::jsonb,$18::jsonb,$19,$20)
			ON CONFLICT (sku) DO NOTHING
		`, p.ID, p.SKU, p.Barcode, p.Name, p.Description, string(p.Type), p.IsStorable, p.CategoryID, p.ListPrice, p.OldPrice, p.StandardPrice, p.UoMName, p.Active, p.SaleOK, p.ImageTag, p.ImageURL, string(tagsJSON), string(attrsJSON), p.Weight, track)
		if err != nil {
			return err
		}

		qty := sd.Quantities[p.SKU]
		_, err = tx.Exec(ctx, `
			INSERT INTO inventory.stock_quants (product_id, location_id, quantity, reserved_quantity)
			VALUES ($1, 1, $2, 0)
			ON CONFLICT (product_id, location_id) DO NOTHING
		`, p.ID, qty)
		if err != nil {
			return err
		}
	}

	for idx, op := range sd.Orderpoints {
		_, err = tx.Exec(ctx, `
			INSERT INTO inventory.stock_orderpoints (name, product_id, location_id, product_min_qty, product_max_qty, active)
			SELECT $1, id, 1, $2, $3, true FROM inventory.products WHERE sku = $4
			ON CONFLICT (product_id, location_id) DO NOTHING
		`, fmt.Sprintf("OP/%05d", idx+1), op.Min, op.Max, op.SKU)
		if err != nil {
			return err
		}
	}

	_, err = tx.Exec(ctx, `
		INSERT INTO inventory.pricelists (id, name, currency, active, sequence) VALUES
			(1, 'Public Retail Pricelist (USD)', 'USD', true, 10),
			(2, 'VIP Wholesale Pricelist (USD)', 'USD', true, 20)
		ON CONFLICT (id) DO NOTHING;
		INSERT INTO inventory.pricelist_items (id, pricelist_id, applied_on, category_id, min_quantity, compute_price, price_discount) VALUES
			(1, 1, '2_product_category', 2, 5, 'discount', 10),
			(2, 1, '3_global', NULL, 10, 'discount', 15),
			(3, 2, '2_product_category', 3, 1, 'discount', 20),
			(4, 2, '3_global', NULL, 1, 'discount', 12)
		ON CONFLICT (id) DO NOTHING;
		SELECT setval(pg_get_serial_sequence('inventory.categories', 'id'), GREATEST((SELECT MAX(id) FROM inventory.categories), 1));
		SELECT setval(pg_get_serial_sequence('inventory.products', 'id'), GREATEST((SELECT MAX(id) FROM inventory.products), 1));
		SELECT setval(pg_get_serial_sequence('inventory.pricelists', 'id'), GREATEST((SELECT MAX(id) FROM inventory.pricelists), 1));
		SELECT setval(pg_get_serial_sequence('inventory.pricelist_items', 'id'), GREATEST((SELECT MAX(id) FROM inventory.pricelist_items), 1));
	`)
	if err != nil {
		return err
	}

	if err := tx.Commit(ctx); err != nil {
		return err
	}
	return r.ensureERPSeed(ctx)
}

const productSelectSQL = `
SELECT
  p.id, p.sku, COALESCE(p.barcode, ''), p.name, p.description, p.type, p.is_storable,
  COALESCE(p.category_id, 0), COALESCE(c.name, ''), COALESCE(c.parent_path, ''),
  p.list_price::float8, p.old_price::float8, p.standard_price::float8,
  p.uom_name, p.active, p.sale_ok, p.image_tag, COALESCE(p.image_url, ''),
  COALESCE(p.tags, '[]'::jsonb), COALESCE(p.attributes, '{}'::jsonb),
  COALESCE(p.weight, 0)::float8, COALESCE(p.tracking, 'none'),
  COALESCE(q.quantity, 0)::float8 AS qty_available,
  COALESCE(q.reserved_quantity, 0)::float8 AS reserved_qty,
  COALESCE((
    SELECT SUM(m.product_uom_qty) FROM inventory.stock_moves m
    JOIN inventory.stock_pickings pk ON pk.id = m.picking_id
    WHERE m.product_id = p.id AND pk.picking_type = 'incoming' AND m.state IN ('waiting','confirmed','assigned','partially_available')
  ), 0)::float8 AS incoming_qty,
  COALESCE((
    SELECT SUM(m.product_uom_qty) FROM inventory.stock_moves m
    JOIN inventory.stock_pickings pk ON pk.id = m.picking_id
    WHERE m.product_id = p.id AND pk.picking_type = 'outgoing' AND m.state IN ('waiting','confirmed','assigned','partially_available')
  ), 0)::float8 AS outgoing_qty,
  COALESCE(op.product_min_qty, 0)::float8 AS min_qty
FROM inventory.products p
LEFT JOIN inventory.categories c ON c.id = p.category_id
LEFT JOIN (
  SELECT sq.product_id, SUM(sq.quantity) AS quantity, SUM(sq.reserved_quantity) AS reserved_quantity
  FROM inventory.stock_quants sq
  JOIN inventory.locations l ON l.id = sq.location_id AND l.usage = 'internal'
  GROUP BY sq.product_id
) q ON q.product_id = p.id
LEFT JOIN inventory.stock_orderpoints op ON op.product_id = p.id AND op.location_id = 1 AND op.active = true
`

func scanProductRow(row pgx.Row) (domain.Product, error) {
	var p domain.Product
	var typ string
	var tagsRaw, attrsRaw []byte
	err := row.Scan(
		&p.ID, &p.SKU, &p.Barcode, &p.Name, &p.Description, &typ, &p.IsStorable,
		&p.CategoryID, &p.CategoryName, &p.CategoryPath,
		&p.ListPrice, &p.OldPrice, &p.StandardPrice,
		&p.UoMName, &p.Active, &p.SaleOK, &p.ImageTag, &p.ImageURL,
		&tagsRaw, &attrsRaw, &p.Weight, &p.Tracking,
		&p.QtyAvailable, &p.ReservedQty, &p.IncomingQty, &p.OutgoingQty, &p.MinQty,
	)
	if len(tagsRaw) > 0 {
		_ = json.Unmarshal(tagsRaw, &p.Tags)
	}
	if len(attrsRaw) > 0 {
		_ = json.Unmarshal(attrsRaw, &p.Attributes)
	}
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return domain.Product{}, domain.ErrNotFound
		}
		return domain.Product{}, err
	}
	p.Type = domain.ProductType(typ)
	p.Price = p.ListPrice
	if p.OldPrice > p.ListPrice && p.OldPrice > 0 {
		p.SaleDiscountPct = math.Round(((p.OldPrice - p.ListPrice) / p.OldPrice) * 100)
	}
	p.FreeQty = math.Max(0, p.QtyAvailable-p.ReservedQty)
	p.Stock = int(math.Floor(p.FreeQty))
	p.VirtualAvailable = p.QtyAvailable + p.IncomingQty - p.OutgoingQty
	p.IsLowStock = p.MinQty > 0 && p.VirtualAvailable < p.MinQty
	return p, nil
}

func (r *PostgresRepository) ListProducts(ctx context.Context, search string, categoryID int64) ([]domain.Product, error) {
	query := productSelectSQL + ` WHERE 1=1 `
	args := []any{}
	idx := 1
	if categoryID > 1 {
		query += fmt.Sprintf(` AND p.category_id = $%d `, idx)
		args = append(args, categoryID)
		idx++
	}
	if s := strings.TrimSpace(search); s != "" {
		query += fmt.Sprintf(` AND (LOWER(p.sku) LIKE LOWER($%d) OR LOWER(p.name) LIKE LOWER($%d)) `, idx, idx)
		args = append(args, "%"+s+"%")
		idx++
	}
	query += ` ORDER BY p.id ASC`

	rows, err := r.pool.Query(ctx, query, args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var out []domain.Product
	for rows.Next() {
		p, err := scanProductRow(rows)
		if err != nil {
			return nil, err
		}
		out = append(out, p)
	}
	return out, rows.Err()
}

func (r *PostgresRepository) GetBySKU(ctx context.Context, sku string) (domain.Product, error) {
	row := r.pool.QueryRow(ctx, productSelectSQL+` WHERE UPPER(p.sku) = UPPER($1)`, strings.TrimSpace(sku))
	return scanProductRow(row)
}

func (r *PostgresRepository) CreateProduct(ctx context.Context, in domain.CreateProductInput) (domain.Product, error) {
	tx, err := r.pool.Begin(ctx)
	if err != nil {
		return domain.Product{}, err
	}
	defer func() { _ = tx.Rollback(ctx) }()

	var exists int
	_ = tx.QueryRow(ctx, `SELECT 1 FROM inventory.products WHERE UPPER(sku) = UPPER($1)`, strings.TrimSpace(in.SKU)).Scan(&exists)
	if exists == 1 {
		return domain.Product{}, domain.ErrDuplicateSKU
	}

	catID := in.CategoryID
	if catID <= 0 {
		catID = 2
	}
	isStorable := true
	if in.IsStorable != nil {
		isStorable = *in.IsStorable
	}
	if in.Type != domain.ProductTypeConsu {
		isStorable = false
	}
	oldPrice := in.OldPrice
	if oldPrice <= 0 {
		oldPrice = in.ListPrice
	}

	tracking := strings.TrimSpace(in.Tracking)
	if tracking == "" {
		tracking = "none"
	}
	tagsBytes, _ := json.Marshal(in.Tags)
	if len(in.Tags) == 0 {
		tagsBytes = []byte("[]")
	}
	attrsBytes, _ := json.Marshal(in.Attributes)
	if len(in.Attributes) == 0 {
		attrsBytes = []byte("{}")
	}

	var id int64
	err = tx.QueryRow(ctx, `
		INSERT INTO inventory.products (sku, barcode, name, description, type, is_storable, category_id, list_price, old_price, standard_price, image_url, tags, attributes, weight, tracking)
		VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12::jsonb, $13::jsonb, $14, $15) RETURNING id
	`, strings.TrimSpace(in.SKU), in.Barcode, in.Name, in.Description, string(in.Type), isStorable, catID, in.ListPrice, oldPrice, in.StandardPrice, strings.TrimSpace(in.ImageURL), string(tagsBytes), string(attrsBytes), in.Weight, tracking).Scan(&id)
	if err != nil {
		return domain.Product{}, err
	}

	_, err = tx.Exec(ctx, `
		INSERT INTO inventory.stock_quants (product_id, location_id, quantity, reserved_quantity)
		VALUES ($1, 1, $2, 0)
	`, id, in.InitialStock)
	if err != nil {
		return domain.Product{}, err
	}

	if in.MinQty > 0 || in.MaxQty > 0 {
		_, err = tx.Exec(ctx, `
			INSERT INTO inventory.stock_orderpoints (name, product_id, location_id, product_min_qty, product_max_qty, active)
			VALUES ($1, $2, 1, $3, $4, true)
		`, fmt.Sprintf("OP/%05d", id), id, in.MinQty, in.MaxQty)
		if err != nil {
			return domain.Product{}, err
		}
	}

	if err := tx.Commit(ctx); err != nil {
		return domain.Product{}, err
	}
	return r.GetBySKU(ctx, in.SKU)
}

func (r *PostgresRepository) UpdateProduct(ctx context.Context, sku string, in domain.UpdateProductInput) (domain.Product, error) {
	current, err := r.GetBySKU(ctx, sku)
	if err != nil {
		return domain.Product{}, err
	}
	name := current.Name
	if in.Name != nil {
		name = strings.TrimSpace(*in.Name)
	}
	desc := current.Description
	if in.Description != nil {
		desc = *in.Description
	}
	catID := current.CategoryID
	if in.CategoryID != nil {
		catID = *in.CategoryID
	}
	listPrice := current.ListPrice
	if in.ListPrice != nil {
		listPrice = *in.ListPrice
	}
	oldPrice := current.OldPrice
	if in.OldPrice != nil {
		oldPrice = *in.OldPrice
	}
	stdPrice := current.StandardPrice
	if in.StandardPrice != nil {
		stdPrice = *in.StandardPrice
	}
	active := current.Active
	if in.Active != nil {
		active = *in.Active
	}
	saleOK := current.SaleOK
	if in.SaleOK != nil {
		saleOK = *in.SaleOK
	}
	imageURL := current.ImageURL
	if in.ImageURL != nil {
		imageURL = strings.TrimSpace(*in.ImageURL)
	}
	tags := current.Tags
	if in.Tags != nil {
		tags = *in.Tags
	}
	attrs := current.Attributes
	if in.Attributes != nil {
		attrs = *in.Attributes
	}
	weight := current.Weight
	if in.Weight != nil {
		weight = *in.Weight
	}
	tracking := current.Tracking
	if in.Tracking != nil && strings.TrimSpace(*in.Tracking) != "" {
		tracking = strings.TrimSpace(*in.Tracking)
	}
	tagsBytes, _ := json.Marshal(tags)
	if len(tags) == 0 {
		tagsBytes = []byte("[]")
	}
	attrsBytes, _ := json.Marshal(attrs)
	if len(attrs) == 0 {
		attrsBytes = []byte("{}")
	}

	_, err = r.pool.Exec(ctx, `
		UPDATE inventory.products
		SET name=$1, description=$2, category_id=$3, list_price=$4, old_price=$5, standard_price=$6, active=$7, sale_ok=$8, image_url=$9, tags=$10::jsonb, attributes=$11::jsonb, weight=$12, tracking=$13, updated_at=NOW()
		WHERE id=$14
	`, name, desc, catID, listPrice, oldPrice, stdPrice, active, saleOK, imageURL, string(tagsBytes), string(attrsBytes), weight, tracking, current.ID)
	if err != nil {
		return domain.Product{}, err
	}
	return r.GetBySKU(ctx, current.SKU)
}

func (r *PostgresRepository) ListCategories(ctx context.Context) ([]domain.Category, error) {
	rows, err := r.pool.Query(ctx, `SELECT id, name, parent_id, parent_path, complete_name FROM inventory.categories ORDER BY id`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var out []domain.Category
	for rows.Next() {
		var c domain.Category
		if err := rows.Scan(&c.ID, &c.Name, &c.ParentID, &c.ParentPath, &c.CompleteName); err != nil {
			return nil, err
		}
		out = append(out, c)
	}
	return out, rows.Err()
}

func (r *PostgresRepository) CreateCategory(ctx context.Context, name string, parentID *int64) (domain.Category, error) {
	var id int64
	err := r.pool.QueryRow(ctx, `
		INSERT INTO inventory.categories (name, parent_id, parent_path, complete_name)
		VALUES ($1, $2, '', $1) RETURNING id
	`, name, parentID).Scan(&id)
	if err != nil {
		return domain.Category{}, err
	}
	parentPath := fmt.Sprintf("%d/", id)
	completeName := name
	if parentID != nil {
		var pPath, pComplete string
		if err := r.pool.QueryRow(ctx, `SELECT parent_path, complete_name FROM inventory.categories WHERE id=$1`, *parentID).Scan(&pPath, &pComplete); err == nil {
			parentPath = fmt.Sprintf("%s%d/", pPath, id)
			completeName = fmt.Sprintf("%s / %s", pComplete, name)
		}
	}
	_, err = r.pool.Exec(ctx, `UPDATE inventory.categories SET parent_path=$1, complete_name=$2 WHERE id=$3`, parentPath, completeName, id)
	if err != nil {
		return domain.Category{}, err
	}
	return domain.Category{ID: id, Name: name, ParentID: parentID, ParentPath: parentPath, CompleteName: completeName}, nil
}

func (r *PostgresRepository) ListPricelists(ctx context.Context) ([]domain.Pricelist, error) {
	rows, err := r.pool.Query(ctx, `SELECT id, name, currency, active, sequence FROM inventory.pricelists ORDER BY sequence`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var lists []domain.Pricelist
	for rows.Next() {
		var pl domain.Pricelist
		if err := rows.Scan(&pl.ID, &pl.Name, &pl.Currency, &pl.Active, &pl.Sequence); err != nil {
			return nil, err
		}
		lists = append(lists, pl)
	}
	rows.Close()
	for i := range lists {
		items, err := r.getPricelistItems(ctx, lists[i].ID)
		if err != nil {
			return nil, err
		}
		lists[i].Items = items
	}
	return lists, nil
}

func (r *PostgresRepository) GetPricelist(ctx context.Context, id int64) (domain.Pricelist, error) {
	var pl domain.Pricelist
	err := r.pool.QueryRow(ctx, `SELECT id, name, currency, active, sequence FROM inventory.pricelists WHERE id=$1`, id).
		Scan(&pl.ID, &pl.Name, &pl.Currency, &pl.Active, &pl.Sequence)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return domain.Pricelist{}, domain.ErrNotFound
		}
		return domain.Pricelist{}, err
	}
	items, err := r.getPricelistItems(ctx, id)
	if err != nil {
		return domain.Pricelist{}, err
	}
	pl.Items = items
	return pl, nil
}

func (r *PostgresRepository) getPricelistItems(ctx context.Context, pricelistID int64) ([]domain.PricelistItem, error) {
	rows, err := r.pool.Query(ctx, `
		SELECT pi.id, pi.pricelist_id, pi.applied_on, pi.product_id, pi.category_id, COALESCE(c.parent_path, ''),
		       pi.min_quantity::float8, pi.compute_price, pi.fixed_price::float8, pi.price_discount::float8,
		       pi.price_surcharge::float8, pi.price_round::float8, pi.price_min_margin::float8, pi.price_max_margin::float8,
		       pi.date_start, pi.date_end
		FROM inventory.pricelist_items pi
		LEFT JOIN inventory.categories c ON c.id = pi.category_id
		WHERE pi.pricelist_id = $1
		ORDER BY pi.applied_on ASC, pi.min_quantity DESC, pi.category_id DESC NULLS LAST, pi.id DESC
	`, pricelistID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var items []domain.PricelistItem
	for rows.Next() {
		var it domain.PricelistItem
		var applied, comp string
		if err := rows.Scan(
			&it.ID, &it.PricelistID, &applied, &it.ProductID, &it.CategoryID, &it.CategoryPath,
			&it.MinQuantity, &comp, &it.FixedPrice, &it.PriceDiscount, &it.PriceSurcharge,
			&it.PriceRound, &it.PriceMinMargin, &it.PriceMaxMargin, &it.DateStart, &it.DateEnd,
		); err != nil {
			return nil, err
		}
		it.AppliedOn = domain.PricelistAppliedOn(applied)
		it.ComputePrice = domain.ComputePriceMode(comp)
		items = append(items, it)
	}
	return items, rows.Err()
}

func (r *PostgresRepository) CreatePricelist(ctx context.Context, name, currency string, items []domain.PricelistItem) (domain.Pricelist, error) {
	if currency == "" {
		currency = "USD"
	}
	tx, err := r.pool.Begin(ctx)
	if err != nil {
		return domain.Pricelist{}, err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	var id int64
	if err := tx.QueryRow(ctx, `INSERT INTO inventory.pricelists (name, currency, active, sequence) VALUES ($1,$2,true,30) RETURNING id`, name, currency).Scan(&id); err != nil {
		return domain.Pricelist{}, err
	}
	for _, it := range items {
		_, err := tx.Exec(ctx, `
			INSERT INTO inventory.pricelist_items (pricelist_id, applied_on, product_id, category_id, min_quantity, compute_price, fixed_price, price_discount, price_surcharge, price_round, price_min_margin, price_max_margin)
			VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)
		`, id, string(it.AppliedOn), it.ProductID, it.CategoryID, it.MinQuantity, string(it.ComputePrice), it.FixedPrice, it.PriceDiscount, it.PriceSurcharge, it.PriceRound, it.PriceMinMargin, it.PriceMaxMargin)
		if err != nil {
			return domain.Pricelist{}, err
		}
	}
	if err := tx.Commit(ctx); err != nil {
		return domain.Pricelist{}, err
	}
	return r.GetPricelist(ctx, id)
}

func (r *PostgresRepository) ListQuants(ctx context.Context) ([]domain.Quant, error) {
	rows, err := r.pool.Query(ctx, `
		SELECT q.id, q.product_id, p.sku, p.name, q.location_id, l.complete_name,
		       q.quantity::float8, q.reserved_quantity::float8,
		       GREATEST(0, q.quantity - q.reserved_quantity)::float8,
		       q.in_date, q.updated_at
		FROM inventory.stock_quants q
		JOIN inventory.products p ON p.id = q.product_id
		JOIN inventory.locations l ON l.id = q.location_id
		ORDER BY q.product_id ASC
	`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var out []domain.Quant
	for rows.Next() {
		var q domain.Quant
		if err := rows.Scan(&q.ID, &q.ProductID, &q.SKU, &q.ProductName, &q.LocationID, &q.LocationName, &q.Quantity, &q.ReservedQuantity, &q.AvailableQuantity, &q.InDate, &q.UpdatedAt); err != nil {
			return nil, err
		}
		out = append(out, q)
	}
	return out, rows.Err()
}

func (r *PostgresRepository) ReserveLines(ctx context.Context, origin string, lines []domain.ReservationLine) (domain.Picking, error) {
	tx, err := r.pool.Begin(ctx)
	if err != nil {
		return domain.Picking{}, err
	}
	defer func() { _ = tx.Rollback(ctx) }()

	type resolved struct {
		productID  int64
		sku        string
		name       string
		isStorable bool
		qty        float64
	}
	items := make([]resolved, 0, len(lines))

	for _, line := range lines {
		var it resolved
		err := tx.QueryRow(ctx, `
			SELECT id, sku, name, is_storable FROM inventory.products WHERE UPPER(sku) = UPPER($1)
		`, strings.TrimSpace(line.SKU)).Scan(&it.productID, &it.sku, &it.name, &it.isStorable)
		if err != nil {
			if errors.Is(err, pgx.ErrNoRows) {
				return domain.Picking{}, domain.ErrNotFound
			}
			return domain.Picking{}, err
		}
		it.qty = line.Qty

		if it.isStorable {
			var onHand, reserved float64
			err = tx.QueryRow(ctx, `
				SELECT quantity::float8, reserved_quantity::float8
				FROM inventory.stock_quants
				WHERE product_id = $1 AND location_id = 1
				FOR UPDATE
			`, it.productID).Scan(&onHand, &reserved)
			if err != nil {
				if errors.Is(err, pgx.ErrNoRows) {
					return domain.Picking{}, domain.ErrInsufficientStock
				}
				return domain.Picking{}, err
			}
			if onHand-reserved < it.qty {
				return domain.Picking{}, domain.ErrInsufficientStock
			}
			if _, err := tx.Exec(ctx, `
				UPDATE inventory.stock_quants
				SET reserved_quantity = reserved_quantity + $1, updated_at = NOW()
				WHERE product_id = $2 AND location_id = 1
			`, it.qty, it.productID); err != nil {
				return domain.Picking{}, err
			}
		}
		items = append(items, it)
	}

	var pickingID int64
	tempName := fmt.Sprintf("WH/OUT/TMP-%d", time.Now().UnixNano())
	err = tx.QueryRow(ctx, `
		INSERT INTO inventory.stock_pickings (name, origin, picking_type, location_id, location_dest_id, state)
		VALUES ($1, $2, 'outgoing', 1, 2, 'assigned') RETURNING id
	`, tempName, origin).Scan(&pickingID)
	if err != nil {
		return domain.Picking{}, err
	}
	finalName := fmt.Sprintf("WH/OUT/%05d", pickingID)
	if origin == "" {
		origin = fmt.Sprintf("RES-%05d", pickingID)
	}
	if _, err := tx.Exec(ctx, `UPDATE inventory.stock_pickings SET name=$1, origin=$2 WHERE id=$3`, finalName, origin, pickingID); err != nil {
		return domain.Picking{}, err
	}

	moves := make([]domain.Move, 0, len(items))
	for _, it := range items {
		var mvID int64
		var created time.Time
		err := tx.QueryRow(ctx, `
			INSERT INTO inventory.stock_moves (picking_id, product_id, sku, product_uom_qty, reserved_qty, done_qty, location_id, location_dest_id, origin, state)
			VALUES ($1, $2, $3, $4, $4, 0, 1, 2, $5, 'assigned') RETURNING id, created_at
		`, pickingID, it.productID, it.sku, it.qty, origin).Scan(&mvID, &created)
		if err != nil {
			return domain.Picking{}, err
		}
		moves = append(moves, domain.Move{
			ID: mvID, PickingID: pickingID, ProductID: it.productID, SKU: it.sku, ProductName: it.name,
			DemandQty: it.qty, ReservedQty: it.qty, DoneQty: 0, LocationID: 1, LocationDestID: 2,
			Origin: origin, State: domain.StateAssigned, CreatedAt: created,
		})
	}

	if err := tx.Commit(ctx); err != nil {
		return domain.Picking{}, err
	}
	return domain.Picking{
		ID: pickingID, Name: finalName, Origin: origin, PickingType: domain.PickingOutgoing,
		LocationID: 1, LocationDestID: 2, State: domain.StateAssigned, ScheduledDate: time.Now().UTC(), Moves: moves,
	}, nil
}

func (r *PostgresRepository) ReleaseLines(ctx context.Context, sku string, qty float64, origin string) error {
	tx, err := r.pool.Begin(ctx)
	if err != nil {
		return err
	}
	defer func() { _ = tx.Rollback(ctx) }()

	var productID int64
	if err := tx.QueryRow(ctx, `SELECT id FROM inventory.products WHERE UPPER(sku) = UPPER($1)`, strings.TrimSpace(sku)).Scan(&productID); err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return domain.ErrNotFound
		}
		return err
	}
	if _, err := tx.Exec(ctx, `
		UPDATE inventory.stock_quants
		SET reserved_quantity = GREATEST(0, reserved_quantity - $1), updated_at = NOW()
		WHERE product_id = $2 AND location_id = 1
	`, qty, productID); err != nil {
		return err
	}
	if origin != "" {
		_, _ = tx.Exec(ctx, `
			UPDATE inventory.stock_moves SET reserved_qty = 0, state = 'cancel', updated_at = NOW()
			WHERE origin = $1 AND UPPER(sku) = UPPER($2) AND state != 'done'
		`, origin, sku)
		_, _ = tx.Exec(ctx, `
			UPDATE inventory.stock_pickings SET state = 'cancel'
			WHERE origin = $1 AND state != 'done'
		`, origin)
	}
	return tx.Commit(ctx)
}

func (r *PostgresRepository) ReleaseByOrigin(ctx context.Context, origin string) (domain.Picking, error) {
	tx, err := r.pool.Begin(ctx)
	if err != nil {
		return domain.Picking{}, err
	}
	defer func() { _ = tx.Rollback(ctx) }()

	var pickingID int64
	var state string
	err = tx.QueryRow(ctx, `
		SELECT id, state FROM inventory.stock_pickings WHERE origin = $1 ORDER BY id DESC LIMIT 1 FOR UPDATE
	`, origin).Scan(&pickingID, &state)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return domain.Picking{}, domain.ErrNotFound
		}
		return domain.Picking{}, err
	}
	if state == string(domain.StateDone) {
		return domain.Picking{}, domain.ErrInvalidState
	}
	if state != string(domain.StateCancel) {
		rows, err := tx.Query(ctx, `SELECT id, product_id, reserved_qty::float8 FROM inventory.stock_moves WHERE picking_id=$1 AND state != 'done'`, pickingID)
		if err != nil {
			return domain.Picking{}, err
		}
		type mv struct {
			id        int64
			productID int64
			res       float64
		}
		var moves []mv
		for rows.Next() {
			var m mv
			if err := rows.Scan(&m.id, &m.productID, &m.res); err != nil {
				rows.Close()
				return domain.Picking{}, err
			}
			moves = append(moves, m)
		}
		rows.Close()

		for _, m := range moves {
			if m.res > 0 {
				if _, err := tx.Exec(ctx, `
					UPDATE inventory.stock_quants SET reserved_quantity = GREATEST(0, reserved_quantity - $1), updated_at = NOW()
					WHERE product_id = $2 AND location_id = 1
				`, m.res, m.productID); err != nil {
					return domain.Picking{}, err
				}
			}
			if _, err := tx.Exec(ctx, `UPDATE inventory.stock_moves SET reserved_qty=0, state='cancel', updated_at=NOW() WHERE id=$1`, m.id); err != nil {
				return domain.Picking{}, err
			}
		}
		if _, err := tx.Exec(ctx, `UPDATE inventory.stock_pickings SET state='cancel' WHERE id=$1`, pickingID); err != nil {
			return domain.Picking{}, err
		}
	}
	if err := tx.Commit(ctx); err != nil {
		return domain.Picking{}, err
	}
	list, err := r.ListPickings(ctx, origin)
	if err != nil || len(list) == 0 {
		return domain.Picking{}, err
	}
	return list[0], nil
}

func (r *PostgresRepository) ListPickings(ctx context.Context, origin string) ([]domain.Picking, error) {
	query := `
		SELECT pk.id, pk.name, pk.origin, pk.picking_type, pk.location_id, COALESCE(l1.complete_name, ''),
		       pk.location_dest_id, COALESCE(l2.complete_name, ''), COALESCE(pk.partner_name, ''),
		       COALESCE(pk.priority, 'normal'), COALESCE(pk.note, ''), pk.backorder_id, pk.batch_id,
		       pk.state, pk.scheduled_date, pk.date_done
		FROM inventory.stock_pickings pk
		LEFT JOIN inventory.locations l1 ON l1.id = pk.location_id
		LEFT JOIN inventory.locations l2 ON l2.id = pk.location_dest_id
	`
	var args []any
	if origin != "" {
		query += ` WHERE pk.origin = $1`
		args = append(args, origin)
	}
	query += ` ORDER BY pk.id DESC LIMIT 200`
	rows, err := r.pool.Query(ctx, query, args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var pickings []domain.Picking
	for rows.Next() {
		var pk domain.Picking
		var pt, st string
		if err := rows.Scan(&pk.ID, &pk.Name, &pk.Origin, &pt, &pk.LocationID, &pk.LocationName, &pk.LocationDestID, &pk.LocationDestName, &pk.PartnerName, &pk.Priority, &pk.Note, &pk.BackorderID, &pk.BatchID, &st, &pk.ScheduledDate, &pk.DateDone); err != nil {
			return nil, err
		}
		pk.PickingType = domain.PickingType(pt)
		pk.State = domain.MoveState(st)
		pickings = append(pickings, pk)
	}
	rows.Close()

	for i := range pickings {
		mRows, err := r.pool.Query(ctx, `
			SELECT m.id, m.picking_id, m.product_id, m.sku, p.name, m.product_uom_qty::float8, m.reserved_qty::float8, m.done_qty::float8,
			       m.location_id, COALESCE(l1.complete_name, ''), m.location_dest_id, COALESCE(l2.complete_name, ''),
			       m.lot_id, COALESCE(lt.name, ''), m.package_id, COALESCE(pkg.name, ''), COALESCE(m.uom_name, 'Units'),
			       m.origin, m.state, m.created_at
			FROM inventory.stock_moves m
			JOIN inventory.products p ON p.id = m.product_id
			LEFT JOIN inventory.locations l1 ON l1.id = m.location_id
			LEFT JOIN inventory.locations l2 ON l2.id = m.location_dest_id
			LEFT JOIN inventory.stock_lots lt ON lt.id = m.lot_id
			LEFT JOIN inventory.stock_packages pkg ON pkg.id = m.package_id
			WHERE m.picking_id = $1 ORDER BY m.id ASC
		`, pickings[i].ID)
		if err != nil {
			return nil, err
		}
		for mRows.Next() {
			var mv domain.Move
			var mst string
			if err := mRows.Scan(&mv.ID, &mv.PickingID, &mv.ProductID, &mv.SKU, &mv.ProductName, &mv.DemandQty, &mv.ReservedQty, &mv.DoneQty, &mv.LocationID, &mv.LocationName, &mv.LocationDestID, &mv.LocationDestName, &mv.LotID, &mv.LotName, &mv.PackageID, &mv.PackageName, &mv.UoMName, &mv.Origin, &mst, &mv.CreatedAt); err != nil {
				mRows.Close()
				return nil, err
			}
			mv.State = domain.MoveState(mst)
			pickings[i].Moves = append(pickings[i].Moves, mv)
		}
		mRows.Close()
	}
	return pickings, nil
}

func (r *PostgresRepository) CreatePicking(ctx context.Context, in domain.CreatePickingInput) (domain.Picking, error) {
	if in.PickingType == domain.PickingOutgoing && in.LocationID == 0 && in.LocationDestID == 0 {
		return r.ReserveLines(ctx, in.Origin, in.Lines)
	}
	tx, err := r.pool.Begin(ctx)
	if err != nil {
		return domain.Picking{}, err
	}
	defer func() { _ = tx.Rollback(ctx) }()

	prefix := "IN"
	src, dst := in.LocationID, in.LocationDestID
	switch in.PickingType {
	case domain.PickingOutgoing:
		prefix = "OUT"
		if src == 0 {
			src = 1
		}
		if dst == 0 {
			dst = 2
		}
	case domain.PickingInternal:
		prefix = "INT"
		if src == 0 {
			src = 1
		}
		if dst == 0 {
			dst = 5
		}
		if src == dst {
			return domain.Picking{}, domain.ErrInvalidInput
		}
	default:
		if src == 0 {
			src = 3
		}
		if dst == 0 {
			dst = 1
		}
	}
	priority := strings.TrimSpace(in.Priority)
	if priority == "" {
		priority = "normal"
	}
	sched := time.Now().UTC()
	if s := strings.TrimSpace(in.ScheduledDate); s != "" {
		if parsed, err := time.Parse(time.RFC3339, s); err == nil {
			sched = parsed
		} else if parsed, err := time.Parse("2006-01-02", s); err == nil {
			sched = parsed
		}
	}

	var pickingID int64
	tempName := fmt.Sprintf("WH/%s/TMP-%d", prefix, time.Now().UnixNano())
	if err := tx.QueryRow(ctx, `
		INSERT INTO inventory.stock_pickings (name, origin, picking_type, location_id, location_dest_id, partner_name, priority, note, batch_id, scheduled_date, state)
		VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, 'assigned') RETURNING id
	`, tempName, in.Origin, string(in.PickingType), src, dst, strings.TrimSpace(in.PartnerName), priority, strings.TrimSpace(in.Note), in.BatchID, sched).Scan(&pickingID); err != nil {
		return domain.Picking{}, err
	}
	finalName := fmt.Sprintf("WH/%s/%05d", prefix, pickingID)
	if _, err := tx.Exec(ctx, `UPDATE inventory.stock_pickings SET name=$1 WHERE id=$2`, finalName, pickingID); err != nil {
		return domain.Picking{}, err
	}
	for _, l := range in.Lines {
		var prodID int64
		var sku, uomName string
		if err := tx.QueryRow(ctx, `SELECT id, sku, uom_name FROM inventory.products WHERE UPPER(sku)=UPPER($1)`, strings.TrimSpace(l.SKU)).Scan(&prodID, &sku, &uomName); err != nil {
			if errors.Is(err, pgx.ErrNoRows) {
				return domain.Picking{}, domain.ErrNotFound
			}
			return domain.Picking{}, err
		}
		if l.UoMID != nil {
			_ = tx.QueryRow(ctx, `SELECT name FROM inventory.uoms WHERE id=$1`, *l.UoMID).Scan(&uomName)
		}
		if _, err := tx.Exec(ctx, `
			INSERT INTO inventory.stock_moves (picking_id, product_id, sku, product_uom_qty, reserved_qty, done_qty, location_id, location_dest_id, lot_id, package_id, uom_name, origin, state)
			VALUES ($1, $2, $3, $4, 0, 0, $5, $6, $7, $8, $9, $10, 'assigned')
		`, pickingID, prodID, sku, l.Qty, src, dst, l.LotID, l.PackageID, uomName, in.Origin); err != nil {
			return domain.Picking{}, err
		}
	}
	if err := tx.Commit(ctx); err != nil {
		return domain.Picking{}, err
	}
	list, err := r.ListPickings(ctx, in.Origin)
	if err == nil {
		for _, pk := range list {
			if pk.ID == pickingID {
				return pk, nil
			}
		}
	}
	return domain.Picking{ID: pickingID, Name: finalName, Origin: in.Origin, State: domain.StateAssigned}, nil
}

func (r *PostgresRepository) ValidatePicking(ctx context.Context, pickingID int64) (domain.Picking, error) {
	return r.ValidatePickingWithInput(ctx, pickingID, domain.ValidatePickingInput{})
}

func (r *PostgresRepository) AdjustStock(ctx context.Context, in domain.AdjustmentInput) (domain.Quant, error) {
	tx, err := r.pool.Begin(ctx)
	if err != nil {
		return domain.Quant{}, err
	}
	defer func() { _ = tx.Rollback(ctx) }()

	var prodID int64
	var sku, name string
	if err := tx.QueryRow(ctx, `SELECT id, sku, name FROM inventory.products WHERE UPPER(sku)=UPPER($1)`, strings.TrimSpace(in.SKU)).Scan(&prodID, &sku, &name); err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return domain.Quant{}, domain.ErrNotFound
		}
		return domain.Quant{}, err
	}

	locID := in.LocationID
	if locID <= 0 {
		locID = 1
	}
	var locName string
	_ = tx.QueryRow(ctx, `SELECT complete_name FROM inventory.locations WHERE id=$1`, locID).Scan(&locName)
	if locName == "" {
		locName = "WH/Stock"
	}

	var reserved float64
	err = tx.QueryRow(ctx, `SELECT reserved_quantity::float8 FROM inventory.stock_quants WHERE product_id=$1 AND location_id=$2 FOR UPDATE`, prodID, locID).Scan(&reserved)
	if errors.Is(err, pgx.ErrNoRows) {
		reserved = 0
		if _, err := tx.Exec(ctx, `INSERT INTO inventory.stock_quants (product_id, location_id, quantity, reserved_quantity) VALUES ($1, $2, $3, 0)`, prodID, locID, in.NewQuantity); err != nil {
			return domain.Quant{}, err
		}
	} else if err != nil {
		return domain.Quant{}, err
	} else {
		if in.NewQuantity < reserved {
			return domain.Quant{}, domain.ErrInsufficientStock
		}
		if _, err := tx.Exec(ctx, `UPDATE inventory.stock_quants SET quantity=$1, updated_at=NOW() WHERE product_id=$2 AND location_id=$3`, in.NewQuantity, prodID, locID); err != nil {
			return domain.Quant{}, err
		}
	}
	if err := tx.Commit(ctx); err != nil {
		return domain.Quant{}, err
	}
	return domain.Quant{
		ProductID: prodID, SKU: sku, ProductName: name, LocationID: locID, LocationName: locName,
		Quantity: in.NewQuantity, ReservedQuantity: reserved, AvailableQuantity: math.Max(0, in.NewQuantity-reserved),
		UpdatedAt: time.Now().UTC(),
	}, nil
}

func (r *PostgresRepository) ListOrderpoints(ctx context.Context, onlyLowStock bool) ([]domain.Orderpoint, error) {
	rows, err := r.pool.Query(ctx, `
		SELECT op.id, op.name, op.product_id, p.sku, p.name, op.location_id,
		       op.product_min_qty::float8, op.product_max_qty::float8,
		       COALESCE(q.quantity, 0)::float8 AS on_hand,
		       (COALESCE(q.quantity, 0) - COALESCE((
		         SELECT SUM(m.product_uom_qty) FROM inventory.stock_moves m
		         JOIN inventory.stock_pickings pk ON pk.id = m.picking_id
		         WHERE m.product_id = p.id AND pk.picking_type = 'outgoing' AND m.state IN ('waiting','confirmed','assigned','partially_available')
		       ), 0) + COALESCE((
		         SELECT SUM(m.product_uom_qty) FROM inventory.stock_moves m
		         JOIN inventory.stock_pickings pk ON pk.id = m.picking_id
		         WHERE m.product_id = p.id AND pk.picking_type = 'incoming' AND m.state IN ('waiting','confirmed','assigned','partially_available')
		       ), 0))::float8 AS forecast,
		       op.active
		FROM inventory.stock_orderpoints op
		JOIN inventory.products p ON p.id = op.product_id
		LEFT JOIN inventory.stock_quants q ON q.product_id = op.product_id AND q.location_id = op.location_id
		ORDER BY op.product_id ASC
	`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var out []domain.Orderpoint
	for rows.Next() {
		var op domain.Orderpoint
		if err := rows.Scan(&op.ID, &op.Name, &op.ProductID, &op.SKU, &op.ProductName, &op.LocationID, &op.ProductMinQty, &op.ProductMaxQty, &op.QtyOnHand, &op.QtyForecast, &op.Active); err != nil {
			return nil, err
		}
		op.IsLowStock = op.QtyForecast < op.ProductMinQty
		if op.IsLowStock {
			op.QtyToOrder = math.Max(0, math.Max(op.ProductMinQty, op.ProductMaxQty)-op.QtyForecast)
		}
		if onlyLowStock && !op.IsLowStock {
			continue
		}
		out = append(out, op)
	}
	return out, rows.Err()
}

func (r *PostgresRepository) UpsertOrderpoint(ctx context.Context, sku string, minQty, maxQty float64) (domain.Orderpoint, error) {
	var prodID int64
	if err := r.pool.QueryRow(ctx, `SELECT id FROM inventory.products WHERE UPPER(sku)=UPPER($1)`, strings.TrimSpace(sku)).Scan(&prodID); err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return domain.Orderpoint{}, domain.ErrNotFound
		}
		return domain.Orderpoint{}, err
	}
	_, err := r.pool.Exec(ctx, `
		INSERT INTO inventory.stock_orderpoints (name, product_id, location_id, product_min_qty, product_max_qty, active)
		VALUES ($1, $2, 1, $3, $4, true)
		ON CONFLICT (product_id, location_id) DO UPDATE
		SET product_min_qty = EXCLUDED.product_min_qty, product_max_qty = EXCLUDED.product_max_qty, active = true
	`, fmt.Sprintf("OP/%05d", prodID), prodID, minQty, maxQty)
	if err != nil {
		return domain.Orderpoint{}, err
	}
	all, err := r.ListOrderpoints(ctx, false)
	if err != nil {
		return domain.Orderpoint{}, err
	}
	for _, op := range all {
		if op.ProductID == prodID {
			return op, nil
		}
	}
	return domain.Orderpoint{}, domain.ErrNotFound
}

func (r *PostgresRepository) GetIdempotency(ctx context.Context, key string) (*domain.IdempotencyRecord, error) {
	var rec domain.IdempotencyRecord
	err := r.pool.QueryRow(ctx, `SELECT key, endpoint, status_code, response_body FROM inventory.idempotency_keys WHERE key=$1`, key).
		Scan(&rec.Key, &rec.Endpoint, &rec.StatusCode, &rec.ResponseBody)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, nil
		}
		return nil, err
	}
	return &rec, nil
}

func (r *PostgresRepository) SaveIdempotency(ctx context.Context, rec domain.IdempotencyRecord) error {
	_, err := r.pool.Exec(ctx, `
		INSERT INTO inventory.idempotency_keys (key, endpoint, status_code, response_body)
		VALUES ($1, $2, $3, $4::jsonb)
		ON CONFLICT (key) DO NOTHING
	`, rec.Key, rec.Endpoint, rec.StatusCode, string(rec.ResponseBody))
	return err
}
