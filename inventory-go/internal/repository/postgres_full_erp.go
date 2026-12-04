package repository

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"math"
	"sort"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"

	"stockly/inventory-go/internal/domain"
)

func (r *PostgresRepository) ensureFullERPSeed(ctx context.Context) error {
	_, _ = r.pool.Exec(ctx, `
		INSERT INTO inventory.locations (id, name, complete_name, usage, warehouse_id, removal_strategy, active) VALUES
			(7, 'Input', 'WH/Input', 'internal', 1, 'fifo', true),
			(8, 'Output', 'WH/Output', 'internal', 1, 'fifo', true),
			(9, 'Shelf-A', 'WH/Stock/Shelf-A', 'internal', 1, 'fifo', true),
			(10, 'Shelf-B', 'WH/Stock/Shelf-B', 'internal', 1, 'fefo', true),
			(11, 'Input', 'WH2/Input', 'internal', 2, 'fifo', true),
			(12, 'Transit', 'Virtual/Transit', 'view', NULL, 'fifo', true)
		ON CONFLICT (id) DO NOTHING;
		SELECT setval(pg_get_serial_sequence('inventory.locations', 'id'), GREATEST((SELECT COALESCE(MAX(id), 1) FROM inventory.locations), 1));

		INSERT INTO inventory.uoms (id, name, category, uom_type, ratio, active) VALUES
			(1, 'Units', 'Unit', 'reference', 1, true),
			(2, 'Dozen', 'Unit', 'bigger', 12, true),
			(3, 'Box of 24', 'Unit', 'bigger', 24, true),
			(4, 'kg', 'Weight', 'reference', 1, true),
			(5, 'g', 'Weight', 'smaller', 1000, true),
			(6, 'm', 'Length', 'reference', 1, true)
		ON CONFLICT (name) DO NOTHING;
		SELECT setval(pg_get_serial_sequence('inventory.uoms', 'id'), GREATEST((SELECT COALESCE(MAX(id), 1) FROM inventory.uoms), 1));

		INSERT INTO inventory.stock_package_types (id, name, max_weight, width, length, height) VALUES
			(1, 'Device Master Carton', 25, 40, 60, 30),
			(2, 'Euro Pallet', 800, 80, 120, 145)
		ON CONFLICT (name) DO NOTHING;
		SELECT setval(pg_get_serial_sequence('inventory.stock_package_types', 'id'), GREATEST((SELECT COALESCE(MAX(id), 1) FROM inventory.stock_package_types), 1));
	`)

	var attrCount int
	if err := r.pool.QueryRow(ctx, `SELECT COUNT(*) FROM inventory.product_attributes`).Scan(&attrCount); err == nil && attrCount == 0 {
		_, _ = r.pool.Exec(ctx, `
			INSERT INTO inventory.product_attributes (id, name, create_mode) VALUES
				(1, 'Finish', 'always'),
				(2, 'Capacity', 'always'),
				(3, 'Plug / Region', 'always'),
				(4, 'Band / Fit', 'always')
			ON CONFLICT (name) DO NOTHING;
			INSERT INTO inventory.product_attribute_values (attribute_id, name, html_color) VALUES
				(1, 'Pink', '#E8DAE0'),
				(1, 'Black', '#1E232B'),
				(1, 'White', '#FBFBFB'),
				(1, 'Silver', '#D9D9D9'),
				(1, 'Blue', '#4990C2'),
				(1, 'Yellow', '#EED723'),
				(1, 'Orange', '#F9423A'),
				(1, 'Turquoise', '#009E92'),
				(1, 'Light Green', '#ABC4C0'),
				(1, 'Dark Grey', '#2F3234'),
				(2, '8+128GB', ''),
				(2, '12+256GB', ''),
				(2, '16+512GB', ''),
				(3, 'UK 3-Pin', ''),
				(3, 'US / Type-A', ''),
				(3, 'EU / Type-C', ''),
				(4, 'Liquid Silicone', ''),
				(4, 'Fluoroelastomer', ''),
				(4, 'Open-Wear Titanium', '');
			SELECT setval(pg_get_serial_sequence('inventory.product_attributes', 'id'), GREATEST((SELECT COALESCE(MAX(id), 1) FROM inventory.product_attributes), 1));
		`)
	}

	var putCount int
	if err := r.pool.QueryRow(ctx, `SELECT COUNT(*) FROM inventory.putaway_rules`).Scan(&putCount); err == nil && putCount == 0 {
		_, _ = r.pool.Exec(ctx, `
			INSERT INTO inventory.putaway_rules (location_in_id, category_id, location_out_id, active) VALUES (7, 3, 9, true);
		`)
	}

	var rtCount int
	if err := r.pool.QueryRow(ctx, `SELECT COUNT(*) FROM inventory.stock_routes`).Scan(&rtCount); err == nil && rtCount == 0 {
		_, _ = r.pool.Exec(ctx, `
			INSERT INTO inventory.stock_routes (id, name, active) VALUES
				(1, 'Buy & Receive into Stock', true),
				(2, 'WH -> WH2 Inter-Warehouse Transit', true);
			INSERT INTO inventory.stock_rules (route_id, name, action, location_src_id, location_dest_id, sequence) VALUES
				(1, 'Vendors -> WH/Stock', 'buy', 3, 1, 1),
				(2, 'WH/Stock -> WH2/Stock', 'push', 1, 5, 1);
			SELECT setval(pg_get_serial_sequence('inventory.stock_routes', 'id'), GREATEST((SELECT COALESCE(MAX(id), 1) FROM inventory.stock_routes), 1));
		`)
	}

	var valCount int
	if err := r.pool.QueryRow(ctx, `SELECT COUNT(*) FROM inventory.valuation_layers`).Scan(&valCount); err == nil && valCount == 0 {
		_, _ = r.pool.Exec(ctx, `
			INSERT INTO inventory.valuation_layers (product_id, sku, product_name, quantity, unit_cost, value, method, reference)
			SELECT p.id, p.sku, p.name, COALESCE(SUM(sq.quantity),0), p.standard_price,
			       ROUND(COALESCE(SUM(sq.quantity),0) * p.standard_price, 2), 'avco', 'OPENING-BALANCE'
			FROM inventory.products p
			JOIN inventory.stock_quants sq ON sq.product_id = p.id
			GROUP BY p.id, p.sku, p.name, p.standard_price
			HAVING COALESCE(SUM(sq.quantity),0) > 0;
		`)
	}
	return nil
}

func (r *PostgresRepository) ValidatePickingWithInput(ctx context.Context, pickingID int64, in domain.ValidatePickingInput) (domain.Picking, error) {
	tx, err := r.pool.Begin(ctx)
	if err != nil {
		return domain.Picking{}, err
	}
	defer func() { _ = tx.Rollback(ctx) }()

	var pk domain.Picking
	var pType, state string
	err = tx.QueryRow(ctx, `
		SELECT id, name, origin, picking_type, location_id, location_dest_id, partner_name, priority, state
		FROM inventory.stock_pickings WHERE id=$1 FOR UPDATE
	`, pickingID).Scan(&pk.ID, &pk.Name, &pk.Origin, &pType, &pk.LocationID, &pk.LocationDestID, &pk.PartnerName, &pk.Priority, &state)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return domain.Picking{}, domain.ErrNotFound
		}
		return domain.Picking{}, err
	}
	if state == string(domain.StateDone) || state == string(domain.StateCancel) {
		return domain.Picking{}, domain.ErrInvalidState
	}

	rows, err := tx.Query(ctx, `
		SELECT m.id, m.product_id, m.sku, p.name, p.category_id, p.standard_price::float8, m.product_uom_qty::float8, m.reserved_qty::float8, m.location_id, m.location_dest_id, m.lot_id, m.package_id
		FROM inventory.stock_moves m
		JOIN inventory.products p ON p.id = m.product_id
		WHERE m.picking_id=$1 ORDER BY m.id ASC
	`, pickingID)
	if err != nil {
		return domain.Picking{}, err
	}
	type mv struct {
		id, productID, catID, srcID, dstID int64
		lotID, pkgID                       *int64
		sku, pName                         string
		stdCost, demand, res               float64
	}
	var moves []mv
	for rows.Next() {
		var m mv
		if err := rows.Scan(&m.id, &m.productID, &m.sku, &m.pName, &m.catID, &m.stdCost, &m.demand, &m.res, &m.srcID, &m.dstID, &m.lotID, &m.pkgID); err != nil {
			rows.Close()
			return domain.Picking{}, err
		}
		moves = append(moves, m)
	}
	rows.Close()

	var backorderLines []domain.ReservationLine
	for _, m := range moves {
		doneQty := m.demand
		if qv, ok := in.LineDoneQty[m.id]; ok {
			doneQty = math.Max(0, math.Min(m.demand, qv))
		}
		if m.demand-doneQty > 0.0001 && in.CreateBackorder {
			backorderLines = append(backorderLines, domain.ReservationLine{SKU: m.sku, Qty: m.demand - doneQty, LotID: m.lotID, PackageID: m.pkgID})
		}
		srcID := m.srcID
		if srcID == 0 {
			srcID = pk.LocationID
		}
		dstID := m.dstID
		if dstID == 0 {
			dstID = pk.LocationDestID
		}

		if (pType == string(domain.PickingInternal) || pType == string(domain.PickingOutgoing)) && doneQty > 0 {
			var qty, res float64
			err := tx.QueryRow(ctx, `SELECT quantity::float8, reserved_quantity::float8 FROM inventory.stock_quants WHERE product_id=$1 AND location_id=$2 FOR UPDATE`, m.productID, srcID).Scan(&qty, &res)
			if errors.Is(err, pgx.ErrNoRows) {
				return domain.Picking{}, domain.ErrInsufficientStock
			} else if err != nil {
				return domain.Picking{}, err
			}
			avail := qty
			if pType == string(domain.PickingInternal) {
				avail = math.Max(0, qty-res)
			}
			if avail < doneQty-1e-6 {
				return domain.Picking{}, domain.ErrInsufficientStock
			}
		}

		if pType == string(domain.PickingIncoming) {
			var putDst int64
			if err := tx.QueryRow(ctx, `
				SELECT location_out_id FROM inventory.putaway_rules
				WHERE active = true AND location_in_id = $1 AND (product_id = $2 OR category_id = $3)
				ORDER BY CASE WHEN product_id IS NOT NULL THEN 0 ELSE 1 END, id ASC LIMIT 1
			`, dstID, m.productID, m.catID).Scan(&putDst); err == nil && putDst > 0 {
				dstID = putDst
			}
			_, err = tx.Exec(ctx, `
				INSERT INTO inventory.stock_quants (product_id, location_id, quantity, reserved_quantity)
				VALUES ($1, $2, $3, 0)
				ON CONFLICT (product_id, location_id) DO UPDATE
				SET quantity = inventory.stock_quants.quantity + EXCLUDED.quantity, updated_at = NOW()
			`, m.productID, dstID, doneQty)
			if err != nil {
				return domain.Picking{}, err
			}
			if doneQty > 0 {
				_, _ = tx.Exec(ctx, `
					INSERT INTO inventory.valuation_layers (product_id, sku, product_name, quantity, unit_cost, value, method, reference)
					VALUES ($1, $2, $3, $4, $5, $6, 'avco', $7)
				`, m.productID, m.sku, m.pName, doneQty, m.stdCost, math.Round(doneQty*m.stdCost*100)/100, pk.Name)
			}
		} else if pType == string(domain.PickingOutgoing) {
			_, err = tx.Exec(ctx, `
				UPDATE inventory.stock_quants
				SET reserved_quantity = GREATEST(0, reserved_quantity - $1),
				    quantity = GREATEST(0, quantity - $2),
				    updated_at = NOW()
				WHERE product_id = $3 AND location_id = $4
			`, m.res, doneQty, m.productID, srcID)
			if err != nil {
				return domain.Picking{}, err
			}
			if doneQty > 0 {
				_, _ = tx.Exec(ctx, `
					INSERT INTO inventory.valuation_layers (product_id, sku, product_name, quantity, unit_cost, value, method, reference)
					VALUES ($1, $2, $3, $4, $5, $6, 'avco', $7)
				`, m.productID, m.sku, m.pName, -doneQty, m.stdCost, math.Round(-doneQty*m.stdCost*100)/100, pk.Name)
			}
		} else if pType == string(domain.PickingInternal) {
			_, err = tx.Exec(ctx, `
				UPDATE inventory.stock_quants SET quantity = GREATEST(0, quantity - $1), updated_at = NOW()
				WHERE product_id = $2 AND location_id = $3
			`, doneQty, m.productID, srcID)
			if err != nil {
				return domain.Picking{}, err
			}
			_, err = tx.Exec(ctx, `
				INSERT INTO inventory.stock_quants (product_id, location_id, quantity, reserved_quantity)
				VALUES ($1, $2, $3, 0)
				ON CONFLICT (product_id, location_id) DO UPDATE
				SET quantity = inventory.stock_quants.quantity + EXCLUDED.quantity, updated_at = NOW()
			`, m.productID, dstID, doneQty)
			if err != nil {
				return domain.Picking{}, err
			}
		}

		if _, err := tx.Exec(ctx, `
			UPDATE inventory.stock_moves SET reserved_qty = 0, done_qty = $1, location_dest_id = $2, state = 'done', updated_at = NOW() WHERE id = $3
		`, doneQty, dstID, m.id); err != nil {
			return domain.Picking{}, err
		}
	}

	if _, err := tx.Exec(ctx, `UPDATE inventory.stock_pickings SET state='done', date_done=NOW() WHERE id=$1`, pickingID); err != nil {
		return domain.Picking{}, err
	}

	if len(backorderLines) > 0 {
		prefix := "IN"
		if pType == string(domain.PickingOutgoing) {
			prefix = "OUT"
		} else if pType == string(domain.PickingInternal) {
			prefix = "INT"
		}
		var boID int64
		tmp := fmt.Sprintf("WH/%s/BO-%d", prefix, time.Now().UnixNano())
		if err := tx.QueryRow(ctx, `
			INSERT INTO inventory.stock_pickings (name, origin, picking_type, location_id, location_dest_id, partner_name, priority, backorder_id, state)
			VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'assigned') RETURNING id
		`, tmp, pk.Origin, pType, pk.LocationID, pk.LocationDestID, pk.PartnerName, pk.Priority, pk.ID).Scan(&boID); err == nil {
			_, _ = tx.Exec(ctx, `UPDATE inventory.stock_pickings SET name=$1 WHERE id=$2`, fmt.Sprintf("WH/%s/%05d", prefix, boID), boID)
			for _, bl := range backorderLines {
				_, _ = tx.Exec(ctx, `
					INSERT INTO inventory.stock_moves (picking_id, product_id, sku, product_uom_qty, reserved_qty, done_qty, location_id, location_dest_id, origin, state)
					SELECT $1, id, sku, $2, 0, 0, $3, $4, $5, 'assigned' FROM inventory.products WHERE UPPER(sku)=UPPER($6)
				`, boID, bl.Qty, pk.LocationID, pk.LocationDestID, pk.Origin, bl.SKU)
			}
		}
	}

	if err := tx.Commit(ctx); err != nil {
		return domain.Picking{}, err
	}
	list, err := r.ListPickings(ctx, pk.Origin)
	if err == nil {
		for _, item := range list {
			if item.ID == pickingID {
				return item, nil
			}
		}
	}
	return domain.Picking{ID: pickingID, Name: pk.Name, State: domain.StateDone}, nil
}

func (r *PostgresRepository) CheckPickingAvailability(ctx context.Context, pickingID int64) (domain.Picking, error) {
	tx, err := r.pool.Begin(ctx)
	if err != nil {
		return domain.Picking{}, err
	}
	defer func() { _ = tx.Rollback(ctx) }()

	var state, origin string
	if err := tx.QueryRow(ctx, `SELECT state, origin FROM inventory.stock_pickings WHERE id=$1 FOR UPDATE`, pickingID).Scan(&state, &origin); err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return domain.Picking{}, domain.ErrNotFound
		}
		return domain.Picking{}, err
	}
	if state == "done" || state == "cancel" {
		return domain.Picking{}, domain.ErrInvalidState
	}

	rows, err := tx.Query(ctx, `SELECT id, product_id, location_id, product_uom_qty::float8 FROM inventory.stock_moves WHERE picking_id=$1`, pickingID)
	if err != nil {
		return domain.Picking{}, err
	}
	type mv struct {
		id, prodID, locID int64
		demand            float64
	}
	var mvs []mv
	for rows.Next() {
		var m mv
		if err := rows.Scan(&m.id, &m.prodID, &m.locID, &m.demand); err != nil {
			rows.Close()
			return domain.Picking{}, err
		}
		mvs = append(mvs, m)
	}
	rows.Close()

	allAvail := true
	anyAvail := false
	for _, m := range mvs {
		var qty, res float64
		_ = tx.QueryRow(ctx, `SELECT COALESCE(quantity,0)::float8, COALESCE(reserved_quantity,0)::float8 FROM inventory.stock_quants WHERE product_id=$1 AND location_id=$2`, m.prodID, m.locID).Scan(&qty, &res)
		avail := math.Max(0, qty-res)
		mState := "waiting"
		if avail >= m.demand {
			mState = "assigned"
			anyAvail = true
		} else if avail > 0 {
			mState = "partially_available"
			anyAvail = true
			allAvail = false
		} else {
			allAvail = false
		}
		_, _ = tx.Exec(ctx, `UPDATE inventory.stock_moves SET state=$1, updated_at=NOW() WHERE id=$2`, mState, m.id)
	}
	pState := "waiting"
	if allAvail {
		pState = "assigned"
	} else if anyAvail {
		pState = "partially_available"
	}
	_, _ = tx.Exec(ctx, `UPDATE inventory.stock_pickings SET state=$1 WHERE id=$2`, pState, pickingID)
	if err := tx.Commit(ctx); err != nil {
		return domain.Picking{}, err
	}
	list, _ := r.ListPickings(ctx, origin)
	for _, pk := range list {
		if pk.ID == pickingID {
			return pk, nil
		}
	}
	return domain.Picking{ID: pickingID, State: domain.MoveState(pState)}, nil
}

func (r *PostgresRepository) CancelPicking(ctx context.Context, pickingID int64) (domain.Picking, error) {
	tx, err := r.pool.Begin(ctx)
	if err != nil {
		return domain.Picking{}, err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	var state, origin string
	if err := tx.QueryRow(ctx, `SELECT state, origin FROM inventory.stock_pickings WHERE id=$1 FOR UPDATE`, pickingID).Scan(&state, &origin); err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return domain.Picking{}, domain.ErrNotFound
		}
		return domain.Picking{}, err
	}
	if state == "done" {
		return domain.Picking{}, domain.ErrInvalidState
	}
	rows, err := tx.Query(ctx, `SELECT id, product_id, location_id, reserved_qty::float8 FROM inventory.stock_moves WHERE picking_id=$1 AND state!='done'`, pickingID)
	if err == nil {
		type mv struct{ id, prodID, locID int64; res float64 }
		var mvs []mv
		for rows.Next() {
			var m mv
			if err := rows.Scan(&m.id, &m.prodID, &m.locID, &m.res); err == nil {
				mvs = append(mvs, m)
			}
		}
		rows.Close()
		for _, m := range mvs {
			if m.res > 0 {
				_, _ = tx.Exec(ctx, `UPDATE inventory.stock_quants SET reserved_quantity = GREATEST(0, reserved_quantity - $1), updated_at=NOW() WHERE product_id=$2 AND location_id=$3`, m.res, m.prodID, m.locID)
			}
		}
	}
	_, _ = tx.Exec(ctx, `UPDATE inventory.stock_moves SET reserved_qty=0, state='cancel', updated_at=NOW() WHERE picking_id=$1 AND state!='done'`, pickingID)
	_, _ = tx.Exec(ctx, `UPDATE inventory.stock_pickings SET state='cancel' WHERE id=$1`, pickingID)
	if err := tx.Commit(ctx); err != nil {
		return domain.Picking{}, err
	}
	list, _ := r.ListPickings(ctx, origin)
	for _, pk := range list {
		if pk.ID == pickingID {
			return pk, nil
		}
	}
	return domain.Picking{ID: pickingID, State: domain.StateCancel}, nil
}

func (r *PostgresRepository) ListMoves(ctx context.Context, sku string, locationID int64, state string) ([]domain.Move, error) {
	query := `
		SELECT m.id, COALESCE(m.picking_id, 0), m.product_id, m.sku, p.name, m.product_uom_qty::float8, m.reserved_qty::float8, m.done_qty::float8,
		       m.location_id, COALESCE(l1.complete_name, ''), m.location_dest_id, COALESCE(l2.complete_name, ''),
		       m.lot_id, COALESCE(lt.name, ''), m.package_id, COALESCE(pkg.name, ''), COALESCE(m.uom_name, 'Units'),
		       m.origin, m.state, m.created_at
		FROM inventory.stock_moves m
		JOIN inventory.products p ON p.id = m.product_id
		LEFT JOIN inventory.locations l1 ON l1.id = m.location_id
		LEFT JOIN inventory.locations l2 ON l2.id = m.location_dest_id
		LEFT JOIN inventory.stock_lots lt ON lt.id = m.lot_id
		LEFT JOIN inventory.stock_packages pkg ON pkg.id = m.package_id
		WHERE 1=1
	`
	var args []any
	idx := 1
	if s := strings.TrimSpace(sku); s != "" {
		query += fmt.Sprintf(` AND UPPER(m.sku) = UPPER($%d)`, idx)
		args = append(args, s)
		idx++
	}
	if locationID > 0 {
		query += fmt.Sprintf(` AND (m.location_id = $%d OR m.location_dest_id = $%d)`, idx, idx)
		args = append(args, locationID)
		idx++
	}
	if st := strings.TrimSpace(state); st != "" {
		query += fmt.Sprintf(` AND m.state = $%d`, idx)
		args = append(args, st)
	}
	query += ` ORDER BY m.id DESC LIMIT 300`
	rows, err := r.pool.Query(ctx, query, args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var out []domain.Move
	for rows.Next() {
		var mv domain.Move
		var mst string
		if err := rows.Scan(&mv.ID, &mv.PickingID, &mv.ProductID, &mv.SKU, &mv.ProductName, &mv.DemandQty, &mv.ReservedQty, &mv.DoneQty, &mv.LocationID, &mv.LocationName, &mv.LocationDestID, &mv.LocationDestName, &mv.LotID, &mv.LotName, &mv.PackageID, &mv.PackageName, &mv.UoMName, &mv.Origin, &mst, &mv.CreatedAt); err != nil {
			return nil, err
		}
		mv.State = domain.MoveState(mst)
		out = append(out, mv)
	}
	return out, rows.Err()
}

func (r *PostgresRepository) ListPutawayRules(ctx context.Context) ([]domain.PutawayRule, error) {
	rows, err := r.pool.Query(ctx, `
		SELECT pr.id, pr.location_in_id, l1.complete_name, pr.product_id, pr.sku, pr.category_id, COALESCE(c.name, ''),
		       pr.location_out_id, l2.complete_name, pr.active
		FROM inventory.putaway_rules pr
		JOIN inventory.locations l1 ON l1.id = pr.location_in_id
		JOIN inventory.locations l2 ON l2.id = pr.location_out_id
		LEFT JOIN inventory.categories c ON c.id = pr.category_id
		ORDER BY pr.id ASC
	`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var out []domain.PutawayRule
	for rows.Next() {
		var pr domain.PutawayRule
		if err := rows.Scan(&pr.ID, &pr.LocationInID, &pr.LocationInName, &pr.ProductID, &pr.SKU, &pr.CategoryID, &pr.CategoryName, &pr.LocationOutID, &pr.LocationOutName, &pr.Active); err != nil {
			return nil, err
		}
		out = append(out, pr)
	}
	return out, rows.Err()
}

func (r *PostgresRepository) CreatePutawayRule(ctx context.Context, in domain.CreatePutawayRuleInput) (domain.PutawayRule, error) {
	if in.LocationInID <= 0 || in.LocationOutID <= 0 || in.LocationInID == in.LocationOutID {
		return domain.PutawayRule{}, domain.ErrInvalidInput
	}
	var prodID *int64
	var sku string
	if s := strings.TrimSpace(in.SKU); s != "" {
		var pid int64
		if err := r.pool.QueryRow(ctx, `SELECT id, sku FROM inventory.products WHERE UPPER(sku)=UPPER($1)`, s).Scan(&pid, &sku); err != nil {
			if errors.Is(err, pgx.ErrNoRows) {
				return domain.PutawayRule{}, domain.ErrNotFound
			}
			return domain.PutawayRule{}, err
		}
		prodID = &pid
	}
	var id int64
	if err := r.pool.QueryRow(ctx, `
		INSERT INTO inventory.putaway_rules (location_in_id, product_id, sku, category_id, location_out_id, active)
		VALUES ($1,$2,$3,$4,$5,true) RETURNING id
	`, in.LocationInID, prodID, sku, in.CategoryID, in.LocationOutID).Scan(&id); err != nil {
		return domain.PutawayRule{}, err
	}
	all, _ := r.ListPutawayRules(ctx)
	for _, pr := range all {
		if pr.ID == id {
			return pr, nil
		}
	}
	return domain.PutawayRule{ID: id}, nil
}

func (r *PostgresRepository) DeletePutawayRule(ctx context.Context, id int64) error {
	tag, err := r.pool.Exec(ctx, `DELETE FROM inventory.putaway_rules WHERE id=$1`, id)
	if err != nil {
		return err
	}
	if tag.RowsAffected() == 0 {
		return domain.ErrNotFound
	}
	return nil
}

func (r *PostgresRepository) ListRoutes(ctx context.Context) ([]domain.StockRoute, error) {
	rows, err := r.pool.Query(ctx, `SELECT id, name, active FROM inventory.stock_routes ORDER BY id ASC`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var routes []domain.StockRoute
	for rows.Next() {
		var rt domain.StockRoute
		if err := rows.Scan(&rt.ID, &rt.Name, &rt.Active); err != nil {
			return nil, err
		}
		routes = append(routes, rt)
	}
	rows.Close()

	for i := range routes {
		rRows, err := r.pool.Query(ctx, `
			SELECT sr.id, sr.route_id, sr.name, sr.action, sr.location_src_id, COALESCE(l1.complete_name,''), sr.location_dest_id, COALESCE(l2.complete_name,''), sr.sequence
			FROM inventory.stock_rules sr
			LEFT JOIN inventory.locations l1 ON l1.id = sr.location_src_id
			LEFT JOIN inventory.locations l2 ON l2.id = sr.location_dest_id
			WHERE sr.route_id = $1 ORDER BY sr.sequence ASC, sr.id ASC
		`, routes[i].ID)
		if err != nil {
			return nil, err
		}
		for rRows.Next() {
			var rl domain.StockRule
			if err := rRows.Scan(&rl.ID, &rl.RouteID, &rl.Name, &rl.Action, &rl.LocationSrcID, &rl.LocationSrcName, &rl.LocationDestID, &rl.LocationDestName, &rl.Sequence); err != nil {
				rRows.Close()
				return nil, err
			}
			routes[i].Rules = append(routes[i].Rules, rl)
		}
		rRows.Close()
	}
	return routes, nil
}

func (r *PostgresRepository) CreateRoute(ctx context.Context, in domain.CreateRouteInput) (domain.StockRoute, error) {
	if strings.TrimSpace(in.Name) == "" {
		return domain.StockRoute{}, domain.ErrInvalidInput
	}
	tx, err := r.pool.Begin(ctx)
	if err != nil {
		return domain.StockRoute{}, err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	var id int64
	if err := tx.QueryRow(ctx, `INSERT INTO inventory.stock_routes (name, active) VALUES ($1, true) RETURNING id`, strings.TrimSpace(in.Name)).Scan(&id); err != nil {
		return domain.StockRoute{}, err
	}
	for idx, ri := range in.Rules {
		seq := ri.Sequence
		if seq == 0 {
			seq = idx + 1
		}
		if _, err := tx.Exec(ctx, `
			INSERT INTO inventory.stock_rules (route_id, name, action, location_src_id, location_dest_id, sequence)
			VALUES ($1,$2,$3,$4,$5,$6)
		`, id, ri.Name, ri.Action, ri.LocationSrcID, ri.LocationDestID, seq); err != nil {
			return domain.StockRoute{}, err
		}
	}
	if err := tx.Commit(ctx); err != nil {
		return domain.StockRoute{}, err
	}
	routes, _ := r.ListRoutes(ctx)
	for _, rt := range routes {
		if rt.ID == id {
			return rt, nil
		}
	}
	return domain.StockRoute{ID: id, Name: strings.TrimSpace(in.Name), Active: true}, nil
}

func (r *PostgresRepository) ListPackageTypes(ctx context.Context) ([]domain.StockPackageType, error) {
	rows, err := r.pool.Query(ctx, `SELECT id, name, max_weight::float8, width::float8, length::float8, height::float8 FROM inventory.stock_package_types ORDER BY id ASC`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var out []domain.StockPackageType
	for rows.Next() {
		var pt domain.StockPackageType
		if err := rows.Scan(&pt.ID, &pt.Name, &pt.MaxWeight, &pt.Width, &pt.Length, &pt.Height); err != nil {
			return nil, err
		}
		out = append(out, pt)
	}
	return out, rows.Err()
}

func (r *PostgresRepository) CreatePackageType(ctx context.Context, in domain.CreatePackageTypeInput) (domain.StockPackageType, error) {
	if strings.TrimSpace(in.Name) == "" {
		return domain.StockPackageType{}, domain.ErrInvalidInput
	}
	var id int64
	if err := r.pool.QueryRow(ctx, `
		INSERT INTO inventory.stock_package_types (name, max_weight, width, length, height)
		VALUES ($1,$2,$3,$4,$5) RETURNING id
	`, strings.TrimSpace(in.Name), in.MaxWeight, in.Width, in.Length, in.Height).Scan(&id); err != nil {
		return domain.StockPackageType{}, err
	}
	return domain.StockPackageType{ID: id, Name: strings.TrimSpace(in.Name), MaxWeight: in.MaxWeight, Width: in.Width, Length: in.Length, Height: in.Height}, nil
}

func (r *PostgresRepository) ListPackages(ctx context.Context, locationID int64) ([]domain.StockPackage, error) {
	query := `
		SELECT p.id, p.name, p.package_type_id, COALESCE(pt.name,''), p.location_id, l.complete_name, p.weight::float8, p.contents, p.created_at
		FROM inventory.stock_packages p
		LEFT JOIN inventory.stock_package_types pt ON pt.id = p.package_type_id
		JOIN inventory.locations l ON l.id = p.location_id
	`
	var args []any
	if locationID > 0 {
		query += ` WHERE p.location_id = $1`
		args = append(args, locationID)
	}
	query += ` ORDER BY p.id DESC LIMIT 200`
	rows, err := r.pool.Query(ctx, query, args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var out []domain.StockPackage
	for rows.Next() {
		var pkg domain.StockPackage
		var raw []byte
		if err := rows.Scan(&pkg.ID, &pkg.Name, &pkg.PackageTypeID, &pkg.TypeName, &pkg.LocationID, &pkg.LocationName, &pkg.Weight, &raw, &pkg.CreatedAt); err != nil {
			return nil, err
		}
		if len(raw) > 0 {
			_ = json.Unmarshal(raw, &pkg.Contents)
		}
		out = append(out, pkg)
	}
	return out, rows.Err()
}

func (r *PostgresRepository) CreatePackage(ctx context.Context, in domain.CreatePackageInput) (domain.StockPackage, error) {
	locID := in.LocationID
	if locID <= 0 {
		locID = 1
	}
	var contents []domain.PackageContent
	if s := strings.TrimSpace(in.SKU); s != "" && in.Quantity > 0 {
		p, err := r.GetBySKU(ctx, s)
		if err != nil {
			return domain.StockPackage{}, err
		}
		contents = append(contents, domain.PackageContent{SKU: p.SKU, ProductName: p.Name, Quantity: in.Quantity})
	}
	cb, _ := json.Marshal(contents)
	if len(contents) == 0 {
		cb = []byte("[]")
	}
	tmp := fmt.Sprintf("PACK-TMP-%d", time.Now().UnixNano())
	var id int64
	if err := r.pool.QueryRow(ctx, `
		INSERT INTO inventory.stock_packages (name, package_type_id, location_id, weight, contents)
		VALUES ($1,$2,$3,$4,$5::jsonb) RETURNING id
	`, tmp, in.PackageTypeID, locID, in.Weight, string(cb)).Scan(&id); err != nil {
		return domain.StockPackage{}, err
	}
	name := strings.TrimSpace(in.Name)
	if name == "" {
		name = fmt.Sprintf("PACK%05d", id)
	}
	_, _ = r.pool.Exec(ctx, `UPDATE inventory.stock_packages SET name=$1 WHERE id=$2`, name, id)
	all, _ := r.ListPackages(ctx, 0)
	for _, pkg := range all {
		if pkg.ID == id {
			return pkg, nil
		}
	}
	return domain.StockPackage{ID: id, Name: name}, nil
}

func (r *PostgresRepository) MovePackage(ctx context.Context, id, locationDestID int64) (domain.StockPackage, error) {
	tag, err := r.pool.Exec(ctx, `UPDATE inventory.stock_packages SET location_id=$1 WHERE id=$2`, locationDestID, id)
	if err != nil {
		return domain.StockPackage{}, err
	}
	if tag.RowsAffected() == 0 {
		return domain.StockPackage{}, domain.ErrNotFound
	}
	all, _ := r.ListPackages(ctx, 0)
	for _, pkg := range all {
		if pkg.ID == id {
			return pkg, nil
		}
	}
	return domain.StockPackage{}, domain.ErrNotFound
}

func (r *PostgresRepository) ListBatches(ctx context.Context, state string) ([]domain.PickingBatch, error) {
	query := `SELECT id, name, state, user_name, picking_ids, created_at FROM inventory.stock_picking_batches`
	var args []any
	if state != "" {
		query += ` WHERE state = $1`
		args = append(args, state)
	}
	query += ` ORDER BY id DESC LIMIT 100`
	rows, err := r.pool.Query(ctx, query, args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var batches []domain.PickingBatch
	for rows.Next() {
		var b domain.PickingBatch
		var raw []byte
		if err := rows.Scan(&b.ID, &b.Name, &b.State, &b.UserName, &raw, &b.CreatedAt); err != nil {
			return nil, err
		}
		if len(raw) > 0 {
			_ = json.Unmarshal(raw, &b.PickingIDs)
		}
		batches = append(batches, b)
	}
	rows.Close()
	allPks, _ := r.ListPickings(ctx, "")
	pkMap := make(map[int64]domain.Picking, len(allPks))
	for _, pk := range allPks {
		pkMap[pk.ID] = pk
	}
	for i := range batches {
		for _, pid := range batches[i].PickingIDs {
			if pk, ok := pkMap[pid]; ok {
				batches[i].Pickings = append(batches[i].Pickings, pk)
			}
		}
	}
	return batches, nil
}

func (r *PostgresRepository) CreateBatch(ctx context.Context, in domain.CreateBatchInput) (domain.PickingBatch, error) {
	if len(in.PickingIDs) == 0 {
		return domain.PickingBatch{}, domain.ErrInvalidInput
	}
	pb, _ := json.Marshal(in.PickingIDs)
	tmp := fmt.Sprintf("BATCH-TMP-%d", time.Now().UnixNano())
	var id int64
	if err := r.pool.QueryRow(ctx, `
		INSERT INTO inventory.stock_picking_batches (name, state, user_name, picking_ids)
		VALUES ($1, 'in_progress', $2, $3::jsonb) RETURNING id
	`, tmp, strings.TrimSpace(in.UserName), string(pb)).Scan(&id); err != nil {
		return domain.PickingBatch{}, err
	}
	name := strings.TrimSpace(in.Name)
	if name == "" {
		name = fmt.Sprintf("BATCH/%05d", id)
	}
	_, _ = r.pool.Exec(ctx, `UPDATE inventory.stock_picking_batches SET name=$1 WHERE id=$2`, name, id)
	for _, pid := range in.PickingIDs {
		_, _ = r.pool.Exec(ctx, `UPDATE inventory.stock_pickings SET batch_id=$1 WHERE id=$2`, id, pid)
	}
	all, _ := r.ListBatches(ctx, "")
	for _, b := range all {
		if b.ID == id {
			return b, nil
		}
	}
	return domain.PickingBatch{ID: id, Name: name, State: "in_progress", PickingIDs: in.PickingIDs}, nil
}

func (r *PostgresRepository) ValidateBatch(ctx context.Context, id int64) (domain.PickingBatch, error) {
	all, err := r.ListBatches(ctx, "")
	if err != nil {
		return domain.PickingBatch{}, err
	}
	var target *domain.PickingBatch
	for i := range all {
		if all[i].ID == id {
			target = &all[i]
			break
		}
	}
	if target == nil {
		return domain.PickingBatch{}, domain.ErrNotFound
	}
	for _, pid := range target.PickingIDs {
		_, _ = r.ValidatePickingWithInput(ctx, pid, domain.ValidatePickingInput{})
	}
	_, _ = r.pool.Exec(ctx, `UPDATE inventory.stock_picking_batches SET state='done' WHERE id=$1`, id)
	target.State = "done"
	return *target, nil
}

func (r *PostgresRepository) ListValuationLayers(ctx context.Context, sku string) ([]domain.ValuationLayer, error) {
	query := `SELECT id, product_id, sku, product_name, quantity::float8, unit_cost::float8, value::float8, method, reference, created_at FROM inventory.valuation_layers`
	var args []any
	if s := strings.TrimSpace(sku); s != "" {
		query += ` WHERE UPPER(sku) = UPPER($1)`
		args = append(args, s)
	}
	query += ` ORDER BY id DESC LIMIT 300`
	rows, err := r.pool.Query(ctx, query, args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var out []domain.ValuationLayer
	for rows.Next() {
		var v domain.ValuationLayer
		if err := rows.Scan(&v.ID, &v.ProductID, &v.SKU, &v.ProductName, &v.Quantity, &v.UnitCost, &v.Value, &v.Method, &v.Reference, &v.CreatedAt); err != nil {
			return nil, err
		}
		out = append(out, v)
	}
	return out, rows.Err()
}

func (r *PostgresRepository) ListLandedCosts(ctx context.Context) ([]domain.LandedCost, error) {
	rows, err := r.pool.Query(ctx, `SELECT id, name, picking_id, picking_ref, split_method, total_cost::float8, lines, state, created_at FROM inventory.landed_costs ORDER BY id DESC LIMIT 100`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var out []domain.LandedCost
	for rows.Next() {
		var lc domain.LandedCost
		var raw []byte
		if err := rows.Scan(&lc.ID, &lc.Name, &lc.PickingID, &lc.PickingRef, &lc.SplitMethod, &lc.TotalCost, &raw, &lc.State, &lc.CreatedAt); err != nil {
			return nil, err
		}
		if len(raw) > 0 {
			_ = json.Unmarshal(raw, &lc.Lines)
		}
		out = append(out, lc)
	}
	return out, rows.Err()
}

func (r *PostgresRepository) CreateLandedCost(ctx context.Context, in domain.CreateLandedCostInput) (domain.LandedCost, error) {
	if len(in.Lines) == 0 {
		return domain.LandedCost{}, domain.ErrInvalidInput
	}
	var pkName string
	if err := r.pool.QueryRow(ctx, `SELECT name FROM inventory.stock_pickings WHERE id=$1`, in.PickingID).Scan(&pkName); err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return domain.LandedCost{}, domain.ErrNotFound
		}
		return domain.LandedCost{}, err
	}
	var totalCost float64
	for _, l := range in.Lines {
		totalCost += l.Amount
	}
	method := strings.TrimSpace(in.SplitMethod)
	if method == "" {
		method = "equal"
	}
	lb, _ := json.Marshal(in.Lines)
	tmp := fmt.Sprintf("LC-TMP-%d", time.Now().UnixNano())
	var id int64
	if err := r.pool.QueryRow(ctx, `
		INSERT INTO inventory.landed_costs (name, picking_id, picking_ref, split_method, total_cost, lines, state)
		VALUES ($1,$2,$3,$4,$5,$6::jsonb,'posted') RETURNING id
	`, tmp, in.PickingID, pkName, method, math.Round(totalCost*100)/100, string(lb)).Scan(&id); err != nil {
		return domain.LandedCost{}, err
	}
	lcName := fmt.Sprintf("LC/%05d", id)
	_, _ = r.pool.Exec(ctx, `UPDATE inventory.landed_costs SET name=$1 WHERE id=$2`, lcName, id)

	mRows, err := r.pool.Query(ctx, `SELECT m.product_id, m.sku, p.name, m.product_uom_qty::float8 FROM inventory.stock_moves m JOIN inventory.products p ON p.id = m.product_id WHERE m.picking_id=$1`, in.PickingID)
	if err == nil {
		type mv struct {
			prodID int64
			sku, name string
			qty float64
		}
		var mvs []mv
		var totalUnits float64
		for mRows.Next() {
			var m mv
			if err := mRows.Scan(&m.prodID, &m.sku, &m.name, &m.qty); err == nil {
				mvs = append(mvs, m)
				totalUnits += math.Max(1, m.qty)
			}
		}
		mRows.Close()
		for _, m := range mvs {
			share := totalCost / float64(maxInt(len(mvs), 1))
			if method == "by_quantity" && totalUnits > 0 {
				share = totalCost * (math.Max(1, m.qty) / totalUnits)
			}
			_, _ = r.pool.Exec(ctx, `
				INSERT INTO inventory.valuation_layers (product_id, sku, product_name, quantity, unit_cost, value, method, reference)
				VALUES ($1,$2,$3,0,$4,$5,'landed',$6)
			`, m.prodID, m.sku, m.name, math.Round((share/math.Max(1, m.qty))*100)/100, math.Round(share*100)/100, lcName)
		}
	}
	all, _ := r.ListLandedCosts(ctx)
	for _, lc := range all {
		if lc.ID == id {
			return lc, nil
		}
	}
	return domain.LandedCost{ID: id, Name: lcName}, nil
}

func (r *PostgresRepository) GetStockForecast(ctx context.Context, sku string) (domain.StockForecast, error) {
	p, err := r.GetBySKU(ctx, sku)
	if err != nil {
		return domain.StockForecast{}, err
	}
	rows, err := r.pool.Query(ctx, `
		SELECT pk.name, pk.picking_type, m.product_uom_qty::float8, pk.scheduled_date
		FROM inventory.stock_moves m
		JOIN inventory.stock_pickings pk ON pk.id = m.picking_id
		WHERE m.product_id = $1 AND pk.state NOT IN ('done','cancel') AND pk.picking_type IN ('incoming','outgoing')
		ORDER BY pk.scheduled_date ASC, pk.id ASC
	`, p.ID)
	if err != nil {
		return domain.StockForecast{}, err
	}
	defer rows.Close()
	running := p.QtyAvailable
	var entries []domain.ForecastEntry
	for rows.Next() {
		var ref, pt string
		var qty float64
		var sched time.Time
		if err := rows.Scan(&ref, &pt, &qty, &sched); err != nil {
			return domain.StockForecast{}, err
		}
		dir := "in"
		delta := qty
		if pt == "outgoing" {
			dir = "out"
			delta = -qty
		}
		running += delta
		entries = append(entries, domain.ForecastEntry{
			DocumentType: "picking", Reference: ref, Direction: dir, Quantity: qty, ScheduledAt: sched, RunningQty: running,
		})
	}
	return domain.StockForecast{
		SKU: p.SKU, ProductName: p.Name, OnHand: p.QtyAvailable, Incoming: p.IncomingQty, Outgoing: p.OutgoingQty, Forecasted: p.VirtualAvailable, Entries: entries,
	}, nil
}

func (r *PostgresRepository) ListUoMs(ctx context.Context) ([]domain.UnitOfMeasure, error) {
	rows, err := r.pool.Query(ctx, `SELECT id, name, category, uom_type, ratio::float8, active FROM inventory.uoms ORDER BY id ASC`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var out []domain.UnitOfMeasure
	for rows.Next() {
		var u domain.UnitOfMeasure
		if err := rows.Scan(&u.ID, &u.Name, &u.Category, &u.UoMType, &u.Ratio, &u.Active); err != nil {
			return nil, err
		}
		out = append(out, u)
	}
	return out, rows.Err()
}

func (r *PostgresRepository) CreateUoM(ctx context.Context, in domain.CreateUoMInput) (domain.UnitOfMeasure, error) {
	if strings.TrimSpace(in.Name) == "" || in.Ratio <= 0 {
		return domain.UnitOfMeasure{}, domain.ErrInvalidInput
	}
	cat := strings.TrimSpace(in.Category)
	if cat == "" {
		cat = "Unit"
	}
	utype := strings.TrimSpace(in.UoMType)
	if utype == "" {
		utype = "reference"
	}
	var id int64
	if err := r.pool.QueryRow(ctx, `
		INSERT INTO inventory.uoms (name, category, uom_type, ratio, active)
		VALUES ($1,$2,$3,$4,true) RETURNING id
	`, strings.TrimSpace(in.Name), cat, utype, in.Ratio).Scan(&id); err != nil {
		return domain.UnitOfMeasure{}, err
	}
	return domain.UnitOfMeasure{ID: id, Name: strings.TrimSpace(in.Name), Category: cat, UoMType: utype, Ratio: in.Ratio, Active: true}, nil
}

func (r *PostgresRepository) ListAttributes(ctx context.Context) ([]domain.ProductAttribute, error) {
	rows, err := r.pool.Query(ctx, `SELECT id, name, create_mode FROM inventory.product_attributes ORDER BY id ASC`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var attrs []domain.ProductAttribute
	for rows.Next() {
		var a domain.ProductAttribute
		if err := rows.Scan(&a.ID, &a.Name, &a.CreateMode); err != nil {
			return nil, err
		}
		attrs = append(attrs, a)
	}
	rows.Close()
	for i := range attrs {
		vRows, err := r.pool.Query(ctx, `SELECT id, attribute_id, name, html_color FROM inventory.product_attribute_values WHERE attribute_id=$1 ORDER BY id ASC`, attrs[i].ID)
		if err != nil {
			return nil, err
		}
		for vRows.Next() {
			var v domain.ProductAttributeValue
			if err := vRows.Scan(&v.ID, &v.AttributeID, &v.Name, &v.HTMLColor); err != nil {
				vRows.Close()
				return nil, err
			}
			attrs[i].Values = append(attrs[i].Values, v)
		}
		vRows.Close()
	}
	return attrs, nil
}

func (r *PostgresRepository) CreateAttribute(ctx context.Context, in domain.CreateAttributeInput) (domain.ProductAttribute, error) {
	if strings.TrimSpace(in.Name) == "" {
		return domain.ProductAttribute{}, domain.ErrInvalidInput
	}
	mode := strings.TrimSpace(in.CreateMode)
	if mode == "" {
		mode = "always"
	}
	var id int64
	if err := r.pool.QueryRow(ctx, `INSERT INTO inventory.product_attributes (name, create_mode) VALUES ($1,$2) RETURNING id`, strings.TrimSpace(in.Name), mode).Scan(&id); err != nil {
		return domain.ProductAttribute{}, err
	}
	for _, v := range in.Values {
		if strings.TrimSpace(v) == "" {
			continue
		}
		_, _ = r.pool.Exec(ctx, `INSERT INTO inventory.product_attribute_values (attribute_id, name) VALUES ($1,$2)`, id, strings.TrimSpace(v))
	}
	all, _ := r.ListAttributes(ctx)
	for _, a := range all {
		if a.ID == id {
			return a, nil
		}
	}
	return domain.ProductAttribute{ID: id, Name: strings.TrimSpace(in.Name), CreateMode: mode}, nil
}

func (r *PostgresRepository) CreateProductVariant(ctx context.Context, parentSKU string, in domain.CreateVariantInput) (domain.Product, error) {
	parent, err := r.GetBySKU(ctx, parentSKU)
	if err != nil {
		return domain.Product{}, err
	}
	sku := strings.TrimSpace(in.SKU)
	if sku == "" {
		return domain.Product{}, domain.ErrInvalidInput
	}
	name := strings.TrimSpace(in.Name)
	if name == "" {
		var parts []string
		for k, v := range in.Attributes {
			parts = append(parts, fmt.Sprintf("%s:%s", k, v))
		}
		sort.Strings(parts)
		name = parent.Name + " (" + strings.Join(parts, ", ") + ")"
	}
	lp := in.ListPrice
	if lp <= 0 {
		lp = parent.ListPrice
	}
	sp := in.StandardPrice
	if sp <= 0 {
		sp = parent.StandardPrice
	}
	isStorable := parent.IsStorable
	attrs := make(map[string]string, len(in.Attributes)+1)
	for k, v := range in.Attributes {
		attrs[k] = v
	}
	if _, ok := attrs["ParentSKU"]; !ok {
		attrs["ParentSKU"] = parent.SKU
	}
	imgURL := strings.TrimSpace(in.ImageURL)
	if imgURL == "" {
		imgURL = parent.ImageURL
	}
	return r.CreateProduct(ctx, domain.CreateProductInput{
		SKU:           sku,
		Barcode:       in.Barcode,
		Name:          name,
		Description:   parent.Description,
		Type:          parent.Type,
		IsStorable:    &isStorable,
		CategoryID:    parent.CategoryID,
		ListPrice:     lp,
		OldPrice:      parent.OldPrice,
		StandardPrice: sp,
		InitialStock:  in.InitialStock,
		ImageURL:      imgURL,
		Tags:          parent.Tags,
		Attributes:    attrs,
		Weight:        parent.Weight,
		Tracking:      parent.Tracking,
	})
}

func (r *PostgresRepository) CreatePricelistWithInput(ctx context.Context, in domain.CreatePricelistInput) (domain.Pricelist, error) {
	if strings.TrimSpace(in.Name) == "" {
		return domain.Pricelist{}, domain.ErrInvalidInput
	}
	curr := strings.ToUpper(strings.TrimSpace(in.Currency))
	if curr == "" {
		curr = "USD"
	}
	return r.CreatePricelist(ctx, strings.TrimSpace(in.Name), curr, nil)
}

func (r *PostgresRepository) AddPricelistItem(ctx context.Context, pricelistID int64, in domain.CreatePricelistItemInput) (domain.PricelistItem, error) {
	var prodID *int64
	if s := strings.TrimSpace(in.SKU); s != "" {
		var pid int64
		if err := r.pool.QueryRow(ctx, `SELECT id FROM inventory.products WHERE UPPER(sku)=UPPER($1)`, s).Scan(&pid); err != nil {
			if errors.Is(err, pgx.ErrNoRows) {
				return domain.PricelistItem{}, domain.ErrNotFound
			}
			return domain.PricelistItem{}, err
		}
		prodID = &pid
	}
	var id int64
	if err := r.pool.QueryRow(ctx, `
		INSERT INTO inventory.pricelist_items (pricelist_id, applied_on, product_id, category_id, min_quantity, compute_price, fixed_price, price_discount, price_surcharge, price_round, price_min_margin, price_max_margin)
		VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) RETURNING id
	`, pricelistID, string(in.AppliedOn), prodID, in.CategoryID, math.Max(1, in.MinQuantity), string(in.ComputePrice), in.FixedPrice, in.PriceDiscount, in.PriceSurcharge, in.PriceRound, in.PriceMinMargin, in.PriceMaxMargin).Scan(&id); err != nil {
		return domain.PricelistItem{}, err
	}
	return domain.PricelistItem{
		ID: id, PricelistID: pricelistID, AppliedOn: in.AppliedOn, ProductID: prodID, CategoryID: in.CategoryID,
		MinQuantity: math.Max(1, in.MinQuantity), ComputePrice: in.ComputePrice, FixedPrice: in.FixedPrice,
		PriceDiscount: in.PriceDiscount, PriceSurcharge: in.PriceSurcharge, PriceRound: in.PriceRound,
		PriceMinMargin: in.PriceMinMargin, PriceMaxMargin: in.PriceMaxMargin,
	}, nil
}

func (r *PostgresRepository) ListAllProductSuppliers(ctx context.Context) ([]domain.ProductSupplierInfo, error) {
	rows, err := r.pool.Query(ctx, `
		SELECT ps.id, ps.product_id, p.sku, p.name, ps.supplier_id, s.name, ps.vendor_code,
		       ps.min_qty::float8, ps.price::float8, ps.currency, ps.delay_days, ps.sequence
		FROM inventory.product_supplierinfo ps
		JOIN inventory.products p ON p.id = ps.product_id
		JOIN inventory.suppliers s ON s.id = ps.supplier_id
		ORDER BY ps.id ASC
	`)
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

func (r *PostgresRepository) SendPurchaseOrder(ctx context.Context, id int64) (domain.PurchaseOrder, error) {
	tag, err := r.pool.Exec(ctx, `UPDATE inventory.purchase_orders SET state='sent' WHERE id=$1 AND state IN ('draft','sent')`, id)
	if err != nil {
		return domain.PurchaseOrder{}, err
	}
	if tag.RowsAffected() == 0 {
		return domain.PurchaseOrder{}, domain.ErrInvalidState
	}
	all, _ := r.ListPurchaseOrders(ctx, "")
	for _, po := range all {
		if po.ID == id {
			return po, nil
		}
	}
	return domain.PurchaseOrder{}, domain.ErrNotFound
}

func (r *PostgresRepository) ApprovePurchaseOrder(ctx context.Context, id int64) (domain.PurchaseOrder, error) {
	return r.ConfirmPurchaseOrder(ctx, id)
}

func (r *PostgresRepository) ReceivePurchaseOrderWithInput(ctx context.Context, id int64, in domain.ReceivePurchaseOrderInput) (domain.PurchaseOrder, error) {
	tx, err := r.pool.Begin(ctx)
	if err != nil {
		return domain.PurchaseOrder{}, err
	}
	defer func() { _ = tx.Rollback(ctx) }()

	var poName, state string
	var whID int64
	var pkID *int64
	if err := tx.QueryRow(ctx, `SELECT name, state, warehouse_id, receipt_picking_id FROM inventory.purchase_orders WHERE id=$1 FOR UPDATE`, id).
		Scan(&poName, &state, &whID, &pkID); err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return domain.PurchaseOrder{}, domain.ErrNotFound
		}
		return domain.PurchaseOrder{}, err
	}
	if state != "purchase" {
		return domain.PurchaseOrder{}, domain.ErrInvalidState
	}

	var dstLocID int64 = 1
	_ = tx.QueryRow(ctx, `SELECT id FROM inventory.locations WHERE warehouse_id=$1 AND usage='internal' AND complete_name LIKE '%/Stock' ORDER BY id ASC LIMIT 1`, whID).Scan(&dstLocID)

	lRows, err := tx.Query(ctx, `SELECT id, product_id, sku, product_name, quantity::float8, received_qty::float8, price_unit::float8 FROM inventory.purchase_order_lines WHERE order_id=$1 ORDER BY id ASC`, id)
	if err != nil {
		return domain.PurchaseOrder{}, err
	}
	type pol struct {
		id, prodID      int64
		sku, name       string
		qty, recv, cost float64
	}
	var lines []pol
	for lRows.Next() {
		var l pol
		if err := lRows.Scan(&l.id, &l.prodID, &l.sku, &l.name, &l.qty, &l.recv, &l.cost); err != nil {
			lRows.Close()
			return domain.PurchaseOrder{}, err
		}
		lines = append(lines, l)
	}
	lRows.Close()

	allDone := true
	for _, l := range lines {
		rem := l.qty - l.recv
		if rem <= 0 {
			continue
		}
		recvNow := rem
		if len(in.LineQtys) > 0 {
			if qv, ok := in.LineQtys[l.id]; ok {
				recvNow = math.Max(0, math.Min(rem, qv))
			} else {
				recvNow = 0
			}
		}
		if recvNow > 0 {
			_, _ = tx.Exec(ctx, `
				INSERT INTO inventory.stock_quants (product_id, location_id, quantity, reserved_quantity)
				VALUES ($1, $2, $3, 0)
				ON CONFLICT (product_id, location_id) DO UPDATE
				SET quantity = inventory.stock_quants.quantity + EXCLUDED.quantity, updated_at = NOW()
			`, l.prodID, dstLocID, recvNow)
			_, _ = tx.Exec(ctx, `UPDATE inventory.purchase_order_lines SET received_qty = received_qty + $1 WHERE id=$2`, recvNow, l.id)
			_, _ = tx.Exec(ctx, `
				INSERT INTO inventory.valuation_layers (product_id, sku, product_name, quantity, unit_cost, value, method, reference)
				VALUES ($1,$2,$3,$4,$5,$6,'avco',$7)
			`, l.prodID, l.sku, l.name, recvNow, l.cost, math.Round(recvNow*l.cost*100)/100, poName)
		}
		if l.recv+recvNow+0.0001 < l.qty {
			allDone = false
		}
	}

	if allDone {
		if pkID != nil {
			_, _ = tx.Exec(ctx, `UPDATE inventory.stock_moves SET done_qty = product_uom_qty, state='done', updated_at=NOW() WHERE picking_id=$1`, *pkID)
			_, _ = tx.Exec(ctx, `UPDATE inventory.stock_pickings SET state='done', date_done=NOW() WHERE id=$1`, *pkID)
		}
		_, _ = tx.Exec(ctx, `UPDATE inventory.purchase_orders SET state='done', receipt_status='full', invoice_status=CASE WHEN invoice_status='no' THEN 'to_invoice' ELSE invoice_status END WHERE id=$1`, id)
	} else {
		_, _ = tx.Exec(ctx, `UPDATE inventory.purchase_orders SET receipt_status='partial', invoice_status=CASE WHEN invoice_status='no' THEN 'to_invoice' ELSE invoice_status END WHERE id=$1`, id)
	}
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

func (r *PostgresRepository) LockPurchaseOrder(ctx context.Context, id int64, lock bool) (domain.PurchaseOrder, error) {
	newState := "purchase"
	if lock {
		newState = "done"
	}
	tag, err := r.pool.Exec(ctx, `UPDATE inventory.purchase_orders SET state=$1 WHERE id=$2 AND state IN ('purchase','done')`, newState, id)
	if err != nil {
		return domain.PurchaseOrder{}, err
	}
	if tag.RowsAffected() == 0 {
		return domain.PurchaseOrder{}, domain.ErrInvalidState
	}
	all, _ := r.ListPurchaseOrders(ctx, "")
	for _, po := range all {
		if po.ID == id {
			return po, nil
		}
	}
	return domain.PurchaseOrder{}, domain.ErrNotFound
}

func (r *PostgresRepository) MarkPurchaseOrderBilled(ctx context.Context, id int64) (domain.PurchaseOrder, error) {
	tag, err := r.pool.Exec(ctx, `UPDATE inventory.purchase_orders SET invoice_status='invoiced' WHERE id=$1`, id)
	if err != nil {
		return domain.PurchaseOrder{}, err
	}
	if tag.RowsAffected() == 0 {
		return domain.PurchaseOrder{}, domain.ErrNotFound
	}
	all, _ := r.ListPurchaseOrders(ctx, "")
	for _, po := range all {
		if po.ID == id {
			return po, nil
		}
	}
	return domain.PurchaseOrder{}, domain.ErrNotFound
}

func (r *PostgresRepository) ListPurchaseAgreements(ctx context.Context) ([]domain.PurchaseAgreement, error) {
	rows, err := r.pool.Query(ctx, `
		SELECT pa.id, pa.name, pa.agreement_type, pa.supplier_id, s.name, pa.state, pa.start_date, pa.end_date, pa.notes, pa.po_ids, pa.created_at
		FROM inventory.purchase_agreements pa
		JOIN inventory.suppliers s ON s.id = pa.supplier_id
		ORDER BY pa.id DESC LIMIT 100
	`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var ags []domain.PurchaseAgreement
	for rows.Next() {
		var ag domain.PurchaseAgreement
		var raw []byte
		if err := rows.Scan(&ag.ID, &ag.Name, &ag.AgreementType, &ag.SupplierID, &ag.SupplierName, &ag.State, &ag.StartDate, &ag.EndDate, &ag.Notes, &raw, &ag.CreatedAt); err != nil {
			return nil, err
		}
		if len(raw) > 0 {
			_ = json.Unmarshal(raw, &ag.POIDs)
		}
		ags = append(ags, ag)
	}
	rows.Close()
	for i := range ags {
		lRows, err := r.pool.Query(ctx, `SELECT id, product_id, sku, product_name, quantity::float8, ordered_qty::float8, price_unit::float8 FROM inventory.purchase_agreement_lines WHERE agreement_id=$1 ORDER BY id ASC`, ags[i].ID)
		if err != nil {
			return nil, err
		}
		for lRows.Next() {
			var ln domain.PurchaseAgreementLine
			if err := lRows.Scan(&ln.ID, &ln.ProductID, &ln.SKU, &ln.ProductName, &ln.Quantity, &ln.OrderedQty, &ln.PriceUnit); err != nil {
				lRows.Close()
				return nil, err
			}
			ags[i].Lines = append(ags[i].Lines, ln)
		}
		lRows.Close()
	}
	return ags, nil
}

func (r *PostgresRepository) CreatePurchaseAgreement(ctx context.Context, in domain.CreatePurchaseAgreementInput) (domain.PurchaseAgreement, error) {
	if len(in.Lines) == 0 {
		return domain.PurchaseAgreement{}, domain.ErrInvalidInput
	}
	tx, err := r.pool.Begin(ctx)
	if err != nil {
		return domain.PurchaseAgreement{}, err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	agType := strings.TrimSpace(in.AgreementType)
	if agType == "" {
		agType = "blanket"
	}
	tmp := fmt.Sprintf("PA-TMP-%d", time.Now().UnixNano())
	var id int64
	if err := tx.QueryRow(ctx, `
		INSERT INTO inventory.purchase_agreements (name, agreement_type, supplier_id, state, start_date, end_date, notes)
		VALUES ($1,$2,$3,'ongoing',$4,$5,$6) RETURNING id
	`, tmp, agType, in.SupplierID, strings.TrimSpace(in.StartDate), strings.TrimSpace(in.EndDate), strings.TrimSpace(in.Notes)).Scan(&id); err != nil {
		return domain.PurchaseAgreement{}, err
	}
	name := fmt.Sprintf("PA%05d", id)
	_, _ = tx.Exec(ctx, `UPDATE inventory.purchase_agreements SET name=$1 WHERE id=$2`, name, id)
	for _, li := range in.Lines {
		var prodID int64
		var pName string
		if err := tx.QueryRow(ctx, `SELECT id, name FROM inventory.products WHERE UPPER(sku)=UPPER($1)`, strings.TrimSpace(li.SKU)).Scan(&prodID, &pName); err != nil {
			if errors.Is(err, pgx.ErrNoRows) {
				return domain.PurchaseAgreement{}, domain.ErrNotFound
			}
			return domain.PurchaseAgreement{}, err
		}
		_, _ = tx.Exec(ctx, `
			INSERT INTO inventory.purchase_agreement_lines (agreement_id, product_id, sku, product_name, quantity, price_unit)
			VALUES ($1,$2,$3,$4,$5,$6)
		`, id, prodID, strings.ToUpper(strings.TrimSpace(li.SKU)), pName, li.Quantity, li.PriceUnit)
	}
	if err := tx.Commit(ctx); err != nil {
		return domain.PurchaseAgreement{}, err
	}
	all, _ := r.ListPurchaseAgreements(ctx)
	for _, ag := range all {
		if ag.ID == id {
			return ag, nil
		}
	}
	return domain.PurchaseAgreement{ID: id, Name: name}, nil
}

func (r *PostgresRepository) CreateRFQFromAgreement(ctx context.Context, id int64) (domain.PurchaseOrder, error) {
	all, err := r.ListPurchaseAgreements(ctx)
	if err != nil {
		return domain.PurchaseOrder{}, err
	}
	var target *domain.PurchaseAgreement
	for i := range all {
		if all[i].ID == id {
			target = &all[i]
			break
		}
	}
	if target == nil {
		return domain.PurchaseOrder{}, domain.ErrNotFound
	}
	var lines []domain.PurchaseOrderLineInput
	for _, l := range target.Lines {
		qty := l.Quantity - l.OrderedQty
		if qty <= 0 {
			qty = l.Quantity
		}
		lines = append(lines, domain.PurchaseOrderLineInput{SKU: l.SKU, Quantity: qty, PriceUnit: l.PriceUnit})
	}
	po, err := r.CreatePurchaseOrder(ctx, domain.CreatePurchaseOrderInput{
		SupplierID:  target.SupplierID,
		WarehouseID: 1,
		Origin:      target.Name,
		AgreementID: &target.ID,
		Notes:       "Generated from agreement " + target.Name,
		Lines:       lines,
	})
	if err != nil {
		return domain.PurchaseOrder{}, err
	}
	poIDs := append(target.POIDs, po.ID)
	pb, _ := json.Marshal(poIDs)
	_, _ = r.pool.Exec(ctx, `UPDATE inventory.purchase_agreements SET po_ids=$1::jsonb WHERE id=$2`, string(pb), id)
	return po, nil
}

func (r *PostgresRepository) SelectTenderWinner(ctx context.Context, agreementID, poID int64) (domain.PurchaseAgreement, error) {
	all, err := r.ListPurchaseAgreements(ctx)
	if err != nil {
		return domain.PurchaseAgreement{}, err
	}
	var target *domain.PurchaseAgreement
	for i := range all {
		if all[i].ID == agreementID {
			target = &all[i]
			break
		}
	}
	if target == nil {
		return domain.PurchaseAgreement{}, domain.ErrNotFound
	}
	for _, pid := range target.POIDs {
		if pid != poID {
			_, _ = r.pool.Exec(ctx, `UPDATE inventory.purchase_orders SET state='cancel' WHERE id=$1 AND state='draft'`, pid)
		}
	}
	_, _ = r.pool.Exec(ctx, `UPDATE inventory.purchase_agreements SET state='done' WHERE id=$1`, agreementID)
	target.State = "done"
	return *target, nil
}
