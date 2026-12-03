package repository

import (
	"context"
	"errors"
	"fmt"
	"math"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"

	"stockly/inventory-go/internal/domain"
)

func (r *PostgresRepository) ensureERPSeed(ctx context.Context) error {
	// Ensure secondary warehouse & Virtual/Scrap location exist on all DBs
	_, _ = r.pool.Exec(ctx, `
		INSERT INTO inventory.warehouses (id, code, name) VALUES
			(1, 'WH', 'Main Retail Warehouse'),
			(2, 'WH2', 'West Coast Distribution Hub')
		ON CONFLICT (id) DO NOTHING;
		INSERT INTO inventory.locations (id, name, complete_name, usage, warehouse_id, active) VALUES
			(5, 'Stock', 'WH2/Stock', 'internal', 2, true),
			(6, 'Scrap', 'Virtual/Scrap', 'inventory', NULL, true)
		ON CONFLICT (id) DO NOTHING;
		SELECT setval(pg_get_serial_sequence('inventory.warehouses', 'id'), GREATEST((SELECT COALESCE(MAX(id), 1) FROM inventory.warehouses), 1));
		SELECT setval(pg_get_serial_sequence('inventory.locations', 'id'), GREATEST((SELECT COALESCE(MAX(id), 1) FROM inventory.locations), 1));
	`)

	var supCount int
	if err := r.pool.QueryRow(ctx, `SELECT COUNT(*) FROM inventory.suppliers`).Scan(&supCount); err != nil {
		return err
	}
	if supCount == 0 {
		for _, s := range DefaultSuppliers() {
			_, _ = r.pool.Exec(ctx, `
				INSERT INTO inventory.suppliers (id, name, code, email, phone, country_code, city, lead_time_days, active, notes)
				VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) ON CONFLICT (id) DO NOTHING
			`, s.ID, s.Name, s.Code, s.Email, s.Phone, s.CountryCode, s.City, s.LeadTimeDay, s.Active, s.Notes)
		}
		for _, ps := range DefaultProductSuppliers() {
			_, _ = r.pool.Exec(ctx, `
				INSERT INTO inventory.product_supplierinfo (product_id, supplier_id, vendor_code, min_qty, price, currency, delay_days, sequence)
				SELECT p.id, $2, $3, $4, $5, $6, $7, $8 FROM inventory.products p WHERE p.sku = $1
				ON CONFLICT (product_id, supplier_id) DO NOTHING
			`, ps.SKU, ps.SupplierID, ps.VendorCode, ps.MinQty, ps.Price, ps.Currency, ps.DelayDays, ps.Sequence)
		}
		_, _ = r.pool.Exec(ctx, `
			SELECT setval(pg_get_serial_sequence('inventory.suppliers', 'id'), GREATEST((SELECT COALESCE(MAX(id), 1) FROM inventory.suppliers), 1));
		`)
	}

	var lotCount int
	if err := r.pool.QueryRow(ctx, `SELECT COUNT(*) FROM inventory.stock_lots`).Scan(&lotCount); err == nil && lotCount == 0 {
		_, _ = r.pool.Exec(ctx, `
			INSERT INTO inventory.stock_lots (name, product_id, sku, quantity, note)
			SELECT 'LOT-2026-001', id, sku, 118, 'Initial European cotton batch' FROM inventory.products WHERE sku='SKU-1'
			ON CONFLICT (name) DO NOTHING;
			INSERT INTO inventory.stock_lots (name, product_id, sku, quantity, note)
			SELECT 'LOT-2026-002', id, sku, 14, 'Recycled down insulated batch' FROM inventory.products WHERE sku='SKU-8'
			ON CONFLICT (name) DO NOTHING;
		`)
	}
	return nil
}

func (r *PostgresRepository) ListWarehouses(ctx context.Context) ([]domain.Warehouse, error) {
	rows, err := r.pool.Query(ctx, `SELECT id, code, name FROM inventory.warehouses ORDER BY id ASC`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var out []domain.Warehouse
	for rows.Next() {
		var w domain.Warehouse
		if err := rows.Scan(&w.ID, &w.Code, &w.Name); err != nil {
			return nil, err
		}
		out = append(out, w)
	}
	return out, rows.Err()
}

func (r *PostgresRepository) CreateWarehouse(ctx context.Context, in domain.CreateWarehouseInput) (domain.Warehouse, error) {
	code := strings.ToUpper(strings.TrimSpace(in.Code))
	name := strings.TrimSpace(in.Name)
	if code == "" || name == "" {
		return domain.Warehouse{}, domain.ErrInvalidInput
	}
	var id int64
	if err := r.pool.QueryRow(ctx, `INSERT INTO inventory.warehouses (code, name) VALUES ($1, $2) RETURNING id`, code, name).Scan(&id); err != nil {
		return domain.Warehouse{}, err
	}
	_, _ = r.pool.Exec(ctx, `
		INSERT INTO inventory.locations (name, complete_name, usage, warehouse_id, active)
		VALUES ('Stock', $1, 'internal', $2, true)
	`, code+"/Stock", id)
	return domain.Warehouse{ID: id, Code: code, Name: name}, nil
}

func (r *PostgresRepository) ListLocations(ctx context.Context) ([]domain.Location, error) {
	rows, err := r.pool.Query(ctx, `SELECT id, name, complete_name, usage, warehouse_id, active FROM inventory.locations ORDER BY id ASC`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var out []domain.Location
	for rows.Next() {
		var l domain.Location
		var usage string
		if err := rows.Scan(&l.ID, &l.Name, &l.CompleteName, &usage, &l.WarehouseID, &l.Active); err != nil {
			return nil, err
		}
		l.Usage = domain.LocationUsage(usage)
		out = append(out, l)
	}
	return out, rows.Err()
}

func (r *PostgresRepository) CreateLocation(ctx context.Context, in domain.CreateLocationInput) (domain.Location, error) {
	name := strings.TrimSpace(in.Name)
	if name == "" {
		return domain.Location{}, domain.ErrInvalidInput
	}
	complete := name
	if in.WarehouseID != nil {
		var code string
		if err := r.pool.QueryRow(ctx, `SELECT code FROM inventory.warehouses WHERE id=$1`, *in.WarehouseID).Scan(&code); err == nil {
			complete = code + "/" + name
		}
	}
	usage := in.Usage
	if usage == "" {
		usage = domain.LocationInternal
	}
	var id int64
	err := r.pool.QueryRow(ctx, `
		INSERT INTO inventory.locations (name, complete_name, usage, warehouse_id, active)
		VALUES ($1, $2, $3, $4, true) RETURNING id
	`, name, complete, string(usage), in.WarehouseID).Scan(&id)
	if err != nil {
		return domain.Location{}, err
	}
	return domain.Location{ID: id, Name: name, CompleteName: complete, Usage: usage, WarehouseID: in.WarehouseID, Active: true}, nil
}

func (r *PostgresRepository) ReturnPicking(ctx context.Context, pickingID int64) (domain.Picking, error) {
	tx, err := r.pool.Begin(ctx)
	if err != nil {
		return domain.Picking{}, err
	}
	defer func() { _ = tx.Rollback(ctx) }()

	var pkName, pkType, pkState string
	var locID, destID int64
	err = tx.QueryRow(ctx, `SELECT name, picking_type, state, location_id, location_dest_id FROM inventory.stock_pickings WHERE id=$1 FOR UPDATE`, pickingID).
		Scan(&pkName, &pkType, &pkState, &locID, &destID)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return domain.Picking{}, domain.ErrNotFound
		}
		return domain.Picking{}, err
	}
	if pkState != "done" {
		return domain.Picking{}, domain.ErrInvalidState
	}

	rows, err := tx.Query(ctx, `SELECT product_id, sku, GREATEST(done_qty, product_uom_qty)::float8 FROM inventory.stock_moves WHERE picking_id=$1`, pickingID)
	if err != nil {
		return domain.Picking{}, err
	}
	type mvItem struct {
		prodID int64
		sku    string
		qty    float64
	}
	var items []mvItem
	for rows.Next() {
		var it mvItem
		if err := rows.Scan(&it.prodID, &it.sku, &it.qty); err != nil {
			rows.Close()
			return domain.Picking{}, err
		}
		items = append(items, it)
	}
	rows.Close()

	retType := "incoming"
	if pkType == "incoming" {
		retType = "outgoing"
	}
	var retID int64
	tmp := fmt.Sprintf("WH/RET/TMP-%d", time.Now().UnixNano())
	if err := tx.QueryRow(ctx, `
		INSERT INTO inventory.stock_pickings (name, origin, picking_type, location_id, location_dest_id, state, date_done)
		VALUES ($1, $2, $3, $4, $5, 'done', NOW()) RETURNING id
	`, tmp, "RET/"+pkName, retType, destID, locID).Scan(&retID); err != nil {
		return domain.Picking{}, err
	}
	finalName := fmt.Sprintf("WH/RET/%05d", retID)
	_, _ = tx.Exec(ctx, `UPDATE inventory.stock_pickings SET name=$1 WHERE id=$2`, finalName, retID)

	for _, it := range items {
		if retType == "incoming" {
			_, _ = tx.Exec(ctx, `UPDATE inventory.stock_quants SET quantity = quantity + $1, updated_at=NOW() WHERE product_id=$2 AND location_id=1`, it.qty, it.prodID)
		} else {
			_, _ = tx.Exec(ctx, `UPDATE inventory.stock_quants SET quantity = GREATEST(0, quantity - $1), updated_at=NOW() WHERE product_id=$2 AND location_id=1`, it.qty, it.prodID)
		}
		_, _ = tx.Exec(ctx, `
			INSERT INTO inventory.stock_moves (picking_id, product_id, sku, product_uom_qty, reserved_qty, done_qty, location_id, location_dest_id, origin, state)
			VALUES ($1,$2,$3,$4,0,$4,$5,$6,$7,'done')
		`, retID, it.prodID, it.sku, it.qty, destID, locID, "RET/"+pkName)
	}

	if err := tx.Commit(ctx); err != nil {
		return domain.Picking{}, err
	}
	all, err := r.ListPickings(ctx, "RET/"+pkName)
	if err != nil || len(all) == 0 {
		return domain.Picking{ID: retID, Name: finalName, Origin: "RET/" + pkName, State: domain.StateDone}, err
	}
	return all[0], nil
}

func (r *PostgresRepository) ListLots(ctx context.Context, sku string) ([]domain.StockLot, error) {
	query := `
		SELECT l.id, l.name, l.product_id, l.sku, p.name, l.quantity::float8, l.expiration_date, l.note, l.created_at
		FROM inventory.stock_lots l JOIN inventory.products p ON p.id = l.product_id
	`
	var args []any
	if strings.TrimSpace(sku) != "" {
		query += ` WHERE UPPER(l.sku) = UPPER($1)`
		args = append(args, strings.TrimSpace(sku))
	}
	query += ` ORDER BY l.id DESC LIMIT 100`
	rows, err := r.pool.Query(ctx, query, args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var out []domain.StockLot
	for rows.Next() {
		var l domain.StockLot
		if err := rows.Scan(&l.ID, &l.Name, &l.ProductID, &l.SKU, &l.ProductName, &l.Quantity, &l.ExpirationDate, &l.Note, &l.CreatedAt); err != nil {
			return nil, err
		}
		out = append(out, l)
	}
	return out, rows.Err()
}

func (r *PostgresRepository) CreateLot(ctx context.Context, in domain.CreateLotInput) (domain.StockLot, error) {
	var prodID int64
	var prodSKU, prodName string
	if err := r.pool.QueryRow(ctx, `SELECT id, sku, name FROM inventory.products WHERE UPPER(sku)=UPPER($1)`, strings.TrimSpace(in.SKU)).
		Scan(&prodID, &prodSKU, &prodName); err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return domain.StockLot{}, domain.ErrNotFound
		}
		return domain.StockLot{}, err
	}
	name := strings.TrimSpace(in.Name)
	if name == "" {
		name = fmt.Sprintf("LOT-%d", time.Now().Unix())
	}
	var expPtr *time.Time
	if strings.TrimSpace(in.ExpirationDate) != "" {
		if t, err := time.Parse("2006-01-02", strings.TrimSpace(in.ExpirationDate)); err == nil {
			expPtr = &t
		}
	}
	var id int64
	var created time.Time
	if err := r.pool.QueryRow(ctx, `
		INSERT INTO inventory.stock_lots (name, product_id, sku, quantity, expiration_date, note)
		VALUES ($1,$2,$3,$4,$5,$6) RETURNING id, created_at
	`, name, prodID, prodSKU, math.Max(0, in.Quantity), expPtr, strings.TrimSpace(in.Note)).Scan(&id, &created); err != nil {
		return domain.StockLot{}, err
	}
	return domain.StockLot{
		ID: id, Name: name, ProductID: prodID, SKU: prodSKU, ProductName: prodName,
		Quantity: math.Max(0, in.Quantity), ExpirationDate: expPtr, Note: strings.TrimSpace(in.Note), CreatedAt: created,
	}, nil
}

func (r *PostgresRepository) ListScraps(ctx context.Context) ([]domain.StockScrap, error) {
	rows, err := r.pool.Query(ctx, `
		SELECT s.id, s.name, s.product_id, s.sku, p.name, s.quantity::float8, s.location_id, s.reason, s.state, s.created_at
		FROM inventory.stock_scraps s JOIN inventory.products p ON p.id = s.product_id
		ORDER BY s.id DESC LIMIT 100
	`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var out []domain.StockScrap
	for rows.Next() {
		var s domain.StockScrap
		if err := rows.Scan(&s.ID, &s.Name, &s.ProductID, &s.SKU, &s.ProductName, &s.Quantity, &s.LocationID, &s.Reason, &s.State, &s.CreatedAt); err != nil {
			return nil, err
		}
		out = append(out, s)
	}
	return out, rows.Err()
}

func (r *PostgresRepository) CreateScrap(ctx context.Context, in domain.CreateScrapInput) (domain.StockScrap, error) {
	if in.Quantity <= 0 {
		return domain.StockScrap{}, domain.ErrInvalidInput
	}
	tx, err := r.pool.Begin(ctx)
	if err != nil {
		return domain.StockScrap{}, err
	}
	defer func() { _ = tx.Rollback(ctx) }()

	var prodID int64
	var prodSKU, prodName string
	if err := tx.QueryRow(ctx, `SELECT id, sku, name FROM inventory.products WHERE UPPER(sku)=UPPER($1)`, strings.TrimSpace(in.SKU)).
		Scan(&prodID, &prodSKU, &prodName); err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return domain.StockScrap{}, domain.ErrNotFound
		}
		return domain.StockScrap{}, err
	}
	var qty, res float64
	if err := tx.QueryRow(ctx, `SELECT quantity::float8, reserved_quantity::float8 FROM inventory.stock_quants WHERE product_id=$1 AND location_id=1 FOR UPDATE`, prodID).
		Scan(&qty, &res); err != nil {
		return domain.StockScrap{}, err
	}
	if qty-res < in.Quantity {
		return domain.StockScrap{}, domain.ErrInsufficientStock
	}
	if _, err := tx.Exec(ctx, `UPDATE inventory.stock_quants SET quantity = GREATEST(0, quantity - $1), updated_at=NOW() WHERE product_id=$2 AND location_id=1`, in.Quantity, prodID); err != nil {
		return domain.StockScrap{}, err
	}
	var id int64
	var created time.Time
	tmp := fmt.Sprintf("SCRAP/TMP-%d", time.Now().UnixNano())
	if err := tx.QueryRow(ctx, `
		INSERT INTO inventory.stock_scraps (name, product_id, sku, quantity, location_id, reason, state)
		VALUES ($1,$2,$3,$4,1,$5,'done') RETURNING id, created_at
	`, tmp, prodID, prodSKU, in.Quantity, strings.TrimSpace(in.Reason)).Scan(&id, &created); err != nil {
		return domain.StockScrap{}, err
	}
	name := fmt.Sprintf("SCRAP/%05d", id)
	_, _ = tx.Exec(ctx, `UPDATE inventory.stock_scraps SET name=$1 WHERE id=$2`, name, id)
	_, _ = tx.Exec(ctx, `
		INSERT INTO inventory.stock_moves (product_id, sku, product_uom_qty, reserved_qty, done_qty, location_id, location_dest_id, origin, state)
		VALUES ($1,$2,$3,0,$3,1,6,$4,'done')
	`, prodID, prodSKU, in.Quantity, name)
	if err := tx.Commit(ctx); err != nil {
		return domain.StockScrap{}, err
	}
	return domain.StockScrap{
		ID: id, Name: name, ProductID: prodID, SKU: prodSKU, ProductName: prodName,
		Quantity: in.Quantity, LocationID: 1, Reason: strings.TrimSpace(in.Reason), State: "done", CreatedAt: created,
	}, nil
}

func (r *PostgresRepository) ListSuppliers(ctx context.Context, search string) ([]domain.Supplier, error) {
	query := `
		SELECT s.id, s.name, s.code, s.email, s.phone, s.country_code, s.city, s.lead_time_days, s.active, s.notes, s.created_at,
		       COUNT(ps.id)::int AS sku_count
		FROM inventory.suppliers s
		LEFT JOIN inventory.product_supplierinfo ps ON ps.supplier_id = s.id
	`
	var args []any
	if strings.TrimSpace(search) != "" {
		query += ` WHERE LOWER(s.name || ' ' || s.code || ' ' || s.city) LIKE '%' || LOWER($1) || '%'`
		args = append(args, strings.TrimSpace(search))
	}
	query += ` GROUP BY s.id ORDER BY s.id ASC`
	rows, err := r.pool.Query(ctx, query, args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var out []domain.Supplier
	for rows.Next() {
		var s domain.Supplier
		if err := rows.Scan(&s.ID, &s.Name, &s.Code, &s.Email, &s.Phone, &s.CountryCode, &s.City, &s.LeadTimeDay, &s.Active, &s.Notes, &s.CreatedAt, &s.SKUCount); err != nil {
			return nil, err
		}
		out = append(out, s)
	}
	return out, rows.Err()
}

func (r *PostgresRepository) CreateSupplier(ctx context.Context, in domain.CreateSupplierInput) (domain.Supplier, error) {
	if strings.TrimSpace(in.Name) == "" {
		return domain.Supplier{}, domain.ErrInvalidInput
	}
	code := strings.ToUpper(strings.TrimSpace(in.Code))
	if code == "" {
		code = fmt.Sprintf("SUP-%d", time.Now().Unix()%100000)
	}
	lead := in.LeadTimeDay
	if lead <= 0 {
		lead = 5
	}
	cc := strings.ToUpper(strings.TrimSpace(in.CountryCode))
	if cc == "" {
		cc = "US"
	}
	var id int64
	var created time.Time
	err := r.pool.QueryRow(ctx, `
		INSERT INTO inventory.suppliers (name, code, email, phone, country_code, city, lead_time_days, notes)
		VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id, created_at
	`, strings.TrimSpace(in.Name), code, strings.TrimSpace(in.Email), strings.TrimSpace(in.Phone), cc, strings.TrimSpace(in.City), lead, strings.TrimSpace(in.Notes)).
		Scan(&id, &created)
	if err != nil {
		return domain.Supplier{}, err
	}
	return domain.Supplier{
		ID: id, Name: strings.TrimSpace(in.Name), Code: code, Email: strings.TrimSpace(in.Email),
		Phone: strings.TrimSpace(in.Phone), CountryCode: cc, City: strings.TrimSpace(in.City),
		LeadTimeDay: lead, Active: true, Notes: strings.TrimSpace(in.Notes), CreatedAt: created,
	}, nil
}

func (r *PostgresRepository) UpdateSupplier(ctx context.Context, id int64, in domain.CreateSupplierInput) (domain.Supplier, error) {
	_, err := r.pool.Exec(ctx, `
		UPDATE inventory.suppliers
		SET name=COALESCE(NULLIF($2,''), name),
		    email=COALESCE(NULLIF($3,''), email),
		    phone=COALESCE(NULLIF($4,''), phone),
		    country_code=COALESCE(NULLIF($5,''), country_code),
		    city=COALESCE(NULLIF($6,''), city),
		    lead_time_days=CASE WHEN $7 > 0 THEN $7 ELSE lead_time_days END,
		    notes=CASE WHEN $8 <> '' THEN $8 ELSE notes END
		WHERE id=$1
	`, id, strings.TrimSpace(in.Name), strings.TrimSpace(in.Email), strings.TrimSpace(in.Phone), strings.ToUpper(strings.TrimSpace(in.CountryCode)), strings.TrimSpace(in.City), in.LeadTimeDay, strings.TrimSpace(in.Notes))
	if err != nil {
		return domain.Supplier{}, err
	}
	all, err := r.ListSuppliers(ctx, "")
	if err != nil {
		return domain.Supplier{}, err
	}
	for _, s := range all {
		if s.ID == id {
			return s, nil
		}
	}
	return domain.Supplier{}, domain.ErrNotFound
}

func (r *PostgresRepository) ListProductSuppliers(ctx context.Context, sku string) ([]domain.ProductSupplierInfo, error) {
	rows, err := r.pool.Query(ctx, `
		SELECT ps.id, ps.product_id, p.sku, p.name, ps.supplier_id, s.name, ps.vendor_code,
		       ps.min_qty::float8, ps.price::float8, ps.currency, ps.delay_days, ps.sequence
		FROM inventory.product_supplierinfo ps
		JOIN inventory.products p ON p.id = ps.product_id
		JOIN inventory.suppliers s ON s.id = ps.supplier_id
		WHERE UPPER(p.sku) = UPPER($1)
		ORDER BY ps.sequence ASC, ps.id ASC
	`, strings.TrimSpace(sku))
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var out []domain.ProductSupplierInfo
	for rows.Next() {
		var ps domain.ProductSupplierInfo
		if err := rows.Scan(&ps.ID, &ps.ProductID, &ps.SKU, &ps.ProductName, &ps.SupplierID, &ps.SupplierName, &ps.VendorCode, &ps.MinQty, &ps.Price, &ps.Currency, &ps.DelayDays, &ps.Sequence); err != nil {
			return nil, err
		}
		out = append(out, ps)
	}
	return out, rows.Err()
}

func (r *PostgresRepository) UpsertProductSupplier(ctx context.Context, sku string, in domain.UpsertProductSupplierInput) (domain.ProductSupplierInfo, error) {
	var prodID int64
	if err := r.pool.QueryRow(ctx, `SELECT id FROM inventory.products WHERE UPPER(sku)=UPPER($1)`, strings.TrimSpace(sku)).Scan(&prodID); err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return domain.ProductSupplierInfo{}, domain.ErrNotFound
		}
		return domain.ProductSupplierInfo{}, err
	}
	seq := in.Sequence
	if seq <= 0 {
		seq = 1
	}
	minQ := math.Max(1, in.MinQty)
	delay := in.DelayDays
	if delay <= 0 {
		delay = 5
	}
	_, err := r.pool.Exec(ctx, `
		INSERT INTO inventory.product_supplierinfo (product_id, supplier_id, vendor_code, min_qty, price, delay_days, sequence)
		VALUES ($1,$2,$3,$4,$5,$6,$7)
		ON CONFLICT (product_id, supplier_id) DO UPDATE
		SET vendor_code=EXCLUDED.vendor_code, min_qty=EXCLUDED.min_qty, price=EXCLUDED.price, delay_days=EXCLUDED.delay_days, sequence=EXCLUDED.sequence
	`, prodID, in.SupplierID, strings.TrimSpace(in.VendorCode), minQ, in.Price, delay, seq)
	if err != nil {
		return domain.ProductSupplierInfo{}, err
	}
	list, err := r.ListProductSuppliers(ctx, sku)
	if err != nil {
		return domain.ProductSupplierInfo{}, err
	}
	for _, ps := range list {
		if ps.SupplierID == in.SupplierID {
			return ps, nil
		}
	}
	return domain.ProductSupplierInfo{}, domain.ErrNotFound
}

func (r *PostgresRepository) DeleteProductSupplier(ctx context.Context, sku string, id int64) error {
	tag, err := r.pool.Exec(ctx, `DELETE FROM inventory.product_supplierinfo WHERE id=$1`, id)
	if err != nil {
		return err
	}
	if tag.RowsAffected() == 0 {
		return domain.ErrNotFound
	}
	return nil
}

func (r *PostgresRepository) ListPurchaseOrders(ctx context.Context, status string) ([]domain.PurchaseOrder, error) {
	query := `
		SELECT po.id, po.name, po.supplier_id, s.name, po.warehouse_id, w.code, po.origin, po.state,
		       po.amount_total::float8, po.currency, po.expected_date, po.receipt_picking_id, COALESCE(pk.name, ''), po.notes, po.created_at
		FROM inventory.purchase_orders po
		JOIN inventory.suppliers s ON s.id = po.supplier_id
		JOIN inventory.warehouses w ON w.id = po.warehouse_id
		LEFT JOIN inventory.stock_pickings pk ON pk.id = po.receipt_picking_id
	`
	var args []any
	if strings.TrimSpace(status) != "" {
		query += ` WHERE po.state = $1`
		args = append(args, strings.TrimSpace(status))
	}
	query += ` ORDER BY po.id DESC LIMIT 100`
	rows, err := r.pool.Query(ctx, query, args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var orders []domain.PurchaseOrder
	for rows.Next() {
		var po domain.PurchaseOrder
		var st string
		if err := rows.Scan(&po.ID, &po.Name, &po.SupplierID, &po.SupplierName, &po.WarehouseID, &po.WarehouseCode, &po.Origin, &st, &po.AmountTotal, &po.Currency, &po.ExpectedDate, &po.ReceiptPickingID, &po.ReceiptRef, &po.Notes, &po.CreatedAt); err != nil {
			return nil, err
		}
		po.State = domain.PurchaseOrderState(st)
		orders = append(orders, po)
	}
	rows.Close()

	for i := range orders {
		lRows, err := r.pool.Query(ctx, `
			SELECT id, order_id, product_id, sku, product_name, quantity::float8, received_qty::float8, price_unit::float8, subtotal::float8
			FROM inventory.purchase_order_lines WHERE order_id = $1 ORDER BY id ASC
		`, orders[i].ID)
		if err != nil {
			return nil, err
		}
		for lRows.Next() {
			var ln domain.PurchaseOrderLine
			if err := lRows.Scan(&ln.ID, &ln.OrderID, &ln.ProductID, &ln.SKU, &ln.ProductName, &ln.Quantity, &ln.ReceivedQty, &ln.PriceUnit, &ln.Subtotal); err != nil {
				lRows.Close()
				return nil, err
			}
			orders[i].Lines = append(orders[i].Lines, ln)
		}
		lRows.Close()
	}
	return orders, nil
}

func (r *PostgresRepository) CreatePurchaseOrder(ctx context.Context, in domain.CreatePurchaseOrderInput) (domain.PurchaseOrder, error) {
	if len(in.Lines) == 0 {
		return domain.PurchaseOrder{}, domain.ErrInvalidInput
	}
	tx, err := r.pool.Begin(ctx)
	if err != nil {
		return domain.PurchaseOrder{}, err
	}
	defer func() { _ = tx.Rollback(ctx) }()

	var lead int
	if err := tx.QueryRow(ctx, `SELECT lead_time_days FROM inventory.suppliers WHERE id=$1`, in.SupplierID).Scan(&lead); err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return domain.PurchaseOrder{}, domain.ErrNotFound
		}
		return domain.PurchaseOrder{}, err
	}
	whID := in.WarehouseID
	if whID <= 0 {
		whID = 1
	}

	var poID int64
	tmp := fmt.Sprintf("PO-TMP-%d", time.Now().UnixNano())
	expected := time.Now().UTC().AddDate(0, 0, maxInt(lead, 1))
	if err := tx.QueryRow(ctx, `
		INSERT INTO inventory.purchase_orders (name, supplier_id, warehouse_id, origin, state, expected_date, notes)
		VALUES ($1,$2,$3,$4,'draft',$5,$6) RETURNING id
	`, tmp, in.SupplierID, whID, strings.TrimSpace(in.Origin), expected, strings.TrimSpace(in.Notes)).Scan(&poID); err != nil {
		return domain.PurchaseOrder{}, err
	}
	poName := fmt.Sprintf("PO%05d", poID)

	var total float64
	for _, l := range in.Lines {
		var prodID int64
		var pName string
		var stdPrice float64
		if err := tx.QueryRow(ctx, `SELECT id, name, standard_price::float8 FROM inventory.products WHERE UPPER(sku)=UPPER($1)`, strings.TrimSpace(l.SKU)).
			Scan(&prodID, &pName, &stdPrice); err != nil {
			if errors.Is(err, pgx.ErrNoRows) {
				return domain.PurchaseOrder{}, domain.ErrNotFound
			}
			return domain.PurchaseOrder{}, err
		}
		unitPrice := l.PriceUnit
		if unitPrice <= 0 {
			_ = tx.QueryRow(ctx, `SELECT price::float8 FROM inventory.product_supplierinfo WHERE product_id=$1 AND supplier_id=$2`, prodID, in.SupplierID).Scan(&unitPrice)
			if unitPrice <= 0 {
				unitPrice = stdPrice
			}
		}
		sub := math.Round(unitPrice*l.Quantity*100) / 100
		total += sub
		if _, err := tx.Exec(ctx, `
			INSERT INTO inventory.purchase_order_lines (order_id, product_id, sku, product_name, quantity, price_unit, subtotal)
			VALUES ($1,$2,$3,$4,$5,$6,$7)
		`, poID, prodID, strings.ToUpper(strings.TrimSpace(l.SKU)), pName, l.Quantity, unitPrice, sub); err != nil {
			return domain.PurchaseOrder{}, err
		}
	}
	_, _ = tx.Exec(ctx, `UPDATE inventory.purchase_orders SET name=$1, amount_total=$2 WHERE id=$3`, poName, math.Round(total*100)/100, poID)
	if err := tx.Commit(ctx); err != nil {
		return domain.PurchaseOrder{}, err
	}
	if in.AutoConfirm {
		return r.ConfirmPurchaseOrder(ctx, poID)
	}
	all, err := r.ListPurchaseOrders(ctx, "")
	if err != nil {
		return domain.PurchaseOrder{}, err
	}
	for _, po := range all {
		if po.ID == poID {
			return po, nil
		}
	}
	return domain.PurchaseOrder{}, domain.ErrNotFound
}

func (r *PostgresRepository) ConfirmPurchaseOrder(ctx context.Context, id int64) (domain.PurchaseOrder, error) {
	tx, err := r.pool.Begin(ctx)
	if err != nil {
		return domain.PurchaseOrder{}, err
	}
	defer func() { _ = tx.Rollback(ctx) }()

	var poName, state string
	var whID int64
	if err := tx.QueryRow(ctx, `SELECT name, state, warehouse_id FROM inventory.purchase_orders WHERE id=$1 FOR UPDATE`, id).
		Scan(&poName, &state, &whID); err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return domain.PurchaseOrder{}, domain.ErrNotFound
		}
		return domain.PurchaseOrder{}, err
	}
	if state != "draft" && state != "sent" {
		return domain.PurchaseOrder{}, domain.ErrInvalidState
	}

	var pkID int64
	tmp := fmt.Sprintf("WH/IN/TMP-%d", time.Now().UnixNano())
	if err := tx.QueryRow(ctx, `
		INSERT INTO inventory.stock_pickings (name, origin, picking_type, location_id, location_dest_id, state)
		VALUES ($1,$2,'incoming',3,1,'assigned') RETURNING id
	`, tmp, poName).Scan(&pkID); err != nil {
		return domain.PurchaseOrder{}, err
	}
	pkName := fmt.Sprintf("WH/IN/%05d", pkID)
	_, _ = tx.Exec(ctx, `UPDATE inventory.stock_pickings SET name=$1 WHERE id=$2`, pkName, pkID)

	lRows, err := tx.Query(ctx, `SELECT product_id, sku, quantity::float8 FROM inventory.purchase_order_lines WHERE order_id=$1`, id)
	if err != nil {
		return domain.PurchaseOrder{}, err
	}
	type pol struct {
		prodID int64
		sku    string
		qty    float64
	}
	var lines []pol
	for lRows.Next() {
		var l pol
		if err := lRows.Scan(&l.prodID, &l.sku, &l.qty); err != nil {
			lRows.Close()
			return domain.PurchaseOrder{}, err
		}
		lines = append(lines, l)
	}
	lRows.Close()

	for _, l := range lines {
		if _, err := tx.Exec(ctx, `
			INSERT INTO inventory.stock_moves (picking_id, product_id, sku, product_uom_qty, reserved_qty, done_qty, location_id, location_dest_id, origin, state)
			VALUES ($1,$2,$3,$4,0,0,3,1,$5,'assigned')
		`, pkID, l.prodID, l.sku, l.qty, poName); err != nil {
			return domain.PurchaseOrder{}, err
		}
	}
	_, _ = tx.Exec(ctx, `UPDATE inventory.purchase_orders SET state='purchase', receipt_picking_id=$1 WHERE id=$2`, pkID, id)
	if err := tx.Commit(ctx); err != nil {
		return domain.PurchaseOrder{}, err
	}
	all, err := r.ListPurchaseOrders(ctx, "")
	if err != nil {
		return domain.PurchaseOrder{}, err
	}
	for _, po := range all {
		if po.ID == id {
			return po, nil
		}
	}
	return domain.PurchaseOrder{}, domain.ErrNotFound
}

func (r *PostgresRepository) ReceivePurchaseOrder(ctx context.Context, id int64) (domain.PurchaseOrder, error) {
	tx, err := r.pool.Begin(ctx)
	if err != nil {
		return domain.PurchaseOrder{}, err
	}
	defer func() { _ = tx.Rollback(ctx) }()

	var state string
	var pkID *int64
	if err := tx.QueryRow(ctx, `SELECT state, receipt_picking_id FROM inventory.purchase_orders WHERE id=$1 FOR UPDATE`, id).
		Scan(&state, &pkID); err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return domain.PurchaseOrder{}, domain.ErrNotFound
		}
		return domain.PurchaseOrder{}, err
	}
	if state != "purchase" {
		return domain.PurchaseOrder{}, domain.ErrInvalidState
	}

	lRows, err := tx.Query(ctx, `SELECT product_id, quantity::float8 FROM inventory.purchase_order_lines WHERE order_id=$1`, id)
	if err != nil {
		return domain.PurchaseOrder{}, err
	}
	type pol struct {
		prodID int64
		qty    float64
	}
	var lines []pol
	for lRows.Next() {
		var l pol
		if err := lRows.Scan(&l.prodID, &l.qty); err != nil {
			lRows.Close()
			return domain.PurchaseOrder{}, err
		}
		lines = append(lines, l)
	}
	lRows.Close()

	for _, l := range lines {
		_, _ = tx.Exec(ctx, `
			INSERT INTO inventory.stock_quants (product_id, location_id, quantity, reserved_quantity)
			VALUES ($1, 1, $2, 0)
			ON CONFLICT (product_id, location_id) DO UPDATE
			SET quantity = inventory.stock_quants.quantity + EXCLUDED.quantity, updated_at = NOW()
		`, l.prodID, l.qty)
	}
	if pkID != nil {
		_, _ = tx.Exec(ctx, `UPDATE inventory.stock_moves SET done_qty = product_uom_qty, state='done', updated_at=NOW() WHERE picking_id=$1`, *pkID)
		_, _ = tx.Exec(ctx, `UPDATE inventory.stock_pickings SET state='done', date_done=NOW() WHERE id=$1`, *pkID)
	}
	_, _ = tx.Exec(ctx, `UPDATE inventory.purchase_order_lines SET received_qty = quantity WHERE order_id=$1`, id)
	_, _ = tx.Exec(ctx, `UPDATE inventory.purchase_orders SET state='done' WHERE id=$1`, id)
	if err := tx.Commit(ctx); err != nil {
		return domain.PurchaseOrder{}, err
	}
	all, err := r.ListPurchaseOrders(ctx, "")
	if err != nil {
		return domain.PurchaseOrder{}, err
	}
	for _, po := range all {
		if po.ID == id {
			return po, nil
		}
	}
	return domain.PurchaseOrder{}, domain.ErrNotFound
}

func (r *PostgresRepository) CancelPurchaseOrder(ctx context.Context, id int64) (domain.PurchaseOrder, error) {
	tx, err := r.pool.Begin(ctx)
	if err != nil {
		return domain.PurchaseOrder{}, err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	var state string
	var pkID *int64
	if err := tx.QueryRow(ctx, `SELECT state, receipt_picking_id FROM inventory.purchase_orders WHERE id=$1 FOR UPDATE`, id).
		Scan(&state, &pkID); err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return domain.PurchaseOrder{}, domain.ErrNotFound
		}
		return domain.PurchaseOrder{}, err
	}
	if state == "done" {
		return domain.PurchaseOrder{}, domain.ErrInvalidState
	}
	if pkID != nil {
		_, _ = tx.Exec(ctx, `UPDATE inventory.stock_moves SET state='cancel', updated_at=NOW() WHERE picking_id=$1 AND state!='done'`, *pkID)
		_, _ = tx.Exec(ctx, `UPDATE inventory.stock_pickings SET state='cancel' WHERE id=$1 AND state!='done'`, *pkID)
	}
	_, _ = tx.Exec(ctx, `UPDATE inventory.purchase_orders SET state='cancel' WHERE id=$1`, id)
	if err := tx.Commit(ctx); err != nil {
		return domain.PurchaseOrder{}, err
	}
	all, err := r.ListPurchaseOrders(ctx, "")
	if err != nil {
		return domain.PurchaseOrder{}, err
	}
	for _, po := range all {
		if po.ID == id {
			return po, nil
		}
	}
	return domain.PurchaseOrder{}, domain.ErrNotFound
}

func (r *PostgresRepository) RunAutoReplenishment(ctx context.Context) (domain.ReplenishResult, error) {
	lowOps, err := r.ListOrderpoints(ctx, true)
	if err != nil {
		return domain.ReplenishResult{}, err
	}
	bySup := make(map[int64][]domain.PurchaseOrderLineInput)
	for _, op := range lowOps {
		need := math.Max(op.QtyToOrder, 1)
		sups, _ := r.ListProductSuppliers(ctx, op.SKU)
		var supID int64 = 1
		var price float64
		if len(sups) > 0 {
			supID = sups[0].SupplierID
			price = sups[0].Price
		}
		bySup[supID] = append(bySup[supID], domain.PurchaseOrderLineInput{SKU: op.SKU, Quantity: need, PriceUnit: price})
	}
	var pos []domain.PurchaseOrder
	for supID, lines := range bySup {
		po, err := r.CreatePurchaseOrder(ctx, domain.CreatePurchaseOrderInput{
			SupplierID: supID, WarehouseID: 1, Origin: "AUTO-REPLENISH", Lines: lines,
		})
		if err != nil {
			return domain.ReplenishResult{}, err
		}
		pos = append(pos, po)
	}
	return domain.ReplenishResult{PurchaseOrders: pos, ItemsOrdered: len(lowOps)}, nil
}

func (r *PostgresRepository) ReplenishProduct(ctx context.Context, sku string, in domain.ReplenishInput) (domain.PurchaseOrder, error) {
	prod, err := r.GetBySKU(ctx, sku)
	if err != nil {
		return domain.PurchaseOrder{}, err
	}
	qty := in.Quantity
	if qty <= 0 {
		qty = math.Max(20, prod.MinQty*2-prod.VirtualAvailable)
		ops, _ := r.ListOrderpoints(ctx, false)
		for _, op := range ops {
			if strings.EqualFold(op.SKU, prod.SKU) && op.ProductMaxQty > prod.VirtualAvailable {
				qty = op.ProductMaxQty - prod.VirtualAvailable
				break
			}
		}
	}
	supID := in.SupplierID
	var price float64 = prod.StandardPrice
	if supID <= 0 {
		sups, _ := r.ListProductSuppliers(ctx, prod.SKU)
		if len(sups) > 0 {
			supID = sups[0].SupplierID
			price = sups[0].Price
		} else {
			supID = 1
		}
	}
	return r.CreatePurchaseOrder(ctx, domain.CreatePurchaseOrderInput{
		SupplierID:  supID,
		WarehouseID: in.WarehouseID,
		Origin:      "REPLENISH/" + prod.SKU,
		AutoConfirm: in.AutoConfirm,
		Lines:       []domain.PurchaseOrderLineInput{{SKU: prod.SKU, Quantity: qty, PriceUnit: price}},
	})
}
