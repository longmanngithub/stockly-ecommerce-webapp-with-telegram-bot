package repository

import (
	"context"
	"fmt"
	"math"
	"sort"
	"strings"
	"time"

	"stockly/inventory-go/internal/domain"
)

func (m *MemoryRepository) seedERP() {
	now := time.Now().UTC()
	wh2 := int64(2)
	m.warehouses[2] = domain.Warehouse{ID: 2, Code: "WH2", Name: "West Coast Distribution Hub"}
	m.locations[5] = domain.Location{ID: 5, Name: "Stock", CompleteName: "WH2/Stock", Usage: domain.LocationInternal, WarehouseID: &wh2, Active: true}
	m.locations[6] = domain.Location{ID: 6, Name: "Scrap", CompleteName: "Virtual/Scrap", Usage: domain.LocationInventory, Active: true}

	for _, s := range DefaultSuppliers() {
		s.CreatedAt = now
		m.suppliers[s.ID] = s
	}
	for _, ps := range DefaultProductSuppliers() {
		m.productSuppliers[ps.ID] = ps
	}
	m.lots[1] = domain.StockLot{ID: 1, Name: "LOT-2026-001", ProductID: 1, SKU: "SKU-1", ProductName: "Phone (3a) Pro", Quantity: 118, Note: "Phone (3a) Pro Flagship Launch Batch", CreatedAt: now}
	m.lots[2] = domain.StockLot{ID: 2, Name: "LOT-2026-002", ProductID: 8, SKU: "SKU-8", ProductName: "Phone (2)", Quantity: 14, Note: "Phone (2) Flagship Reserve Batch", CreatedAt: now}
	m.nextLotID = 3
	m.seedFullERP()
}

func (m *MemoryRepository) ListWarehouses(ctx context.Context) ([]domain.Warehouse, error) {
	m.mu.RLock()
	defer m.mu.RUnlock()
	out := make([]domain.Warehouse, 0, len(m.warehouses))
	for _, w := range m.warehouses {
		out = append(out, w)
	}
	sort.Slice(out, func(i, j int) bool { return out[i].ID < out[j].ID })
	return out, nil
}

func (m *MemoryRepository) CreateWarehouse(ctx context.Context, in domain.CreateWarehouseInput) (domain.Warehouse, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	code := strings.ToUpper(strings.TrimSpace(in.Code))
	name := strings.TrimSpace(in.Name)
	if code == "" || name == "" {
		return domain.Warehouse{}, domain.ErrInvalidInput
	}
	for _, w := range m.warehouses {
		if strings.EqualFold(w.Code, code) {
			return domain.Warehouse{}, domain.ErrDuplicateSKU
		}
	}
	id := m.nextWarehouseID
	m.nextWarehouseID++
	wh := domain.Warehouse{ID: id, Code: code, Name: name}
	m.warehouses[id] = wh
	locID := m.nextLocationID
	m.nextLocationID++
	m.locations[locID] = domain.Location{ID: locID, Name: "Stock", CompleteName: code + "/Stock", Usage: domain.LocationInternal, WarehouseID: &id, Active: true}
	return wh, nil
}

func (m *MemoryRepository) ListLocations(ctx context.Context) ([]domain.Location, error) {
	m.mu.RLock()
	defer m.mu.RUnlock()
	out := make([]domain.Location, 0, len(m.locations))
	for _, l := range m.locations {
		out = append(out, l)
	}
	sort.Slice(out, func(i, j int) bool { return out[i].ID < out[j].ID })
	return out, nil
}

func (m *MemoryRepository) CreateLocation(ctx context.Context, in domain.CreateLocationInput) (domain.Location, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	name := strings.TrimSpace(in.Name)
	if name == "" {
		return domain.Location{}, domain.ErrInvalidInput
	}
	complete := name
	if in.WarehouseID != nil {
		if wh, ok := m.warehouses[*in.WarehouseID]; ok {
			complete = wh.Code + "/" + name
		}
	}
	id := m.nextLocationID
	m.nextLocationID++
	loc := domain.Location{ID: id, Name: name, CompleteName: complete, Usage: in.Usage, WarehouseID: in.WarehouseID, Active: true}
	m.locations[id] = loc
	return loc, nil
}

func (m *MemoryRepository) ReturnPicking(ctx context.Context, pickingID int64) (domain.Picking, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	pk, ok := m.pickings[pickingID]
	if !ok {
		return domain.Picking{}, domain.ErrNotFound
	}
	if pk.State != domain.StateDone {
		return domain.Picking{}, domain.ErrInvalidState
	}
	now := time.Now().UTC()
	retID := m.nextPickingID
	m.nextPickingID++
	var retMoves []domain.Move
	for _, mv := range pk.Moves {
		qty := mv.DoneQty
		if qty <= 0 {
			qty = mv.DemandQty
		}
		q := m.quants[mv.ProductID]
		if pk.PickingType == domain.PickingOutgoing {
			q.Quantity += qty
		} else if pk.PickingType == domain.PickingIncoming {
			q.Quantity = math.Max(0, q.Quantity-qty)
		}
		q.AvailableQuantity = math.Max(0, q.Quantity-q.ReservedQuantity)
		q.UpdatedAt = now
		m.quants[mv.ProductID] = q
		mvID := m.nextMoveID
		m.nextMoveID++
		retMoves = append(retMoves, domain.Move{
			ID: mvID, PickingID: retID, ProductID: mv.ProductID, SKU: mv.SKU, ProductName: mv.ProductName,
			DemandQty: qty, ReservedQty: 0, DoneQty: qty, LocationID: pk.LocationDestID, LocationDestID: pk.LocationID,
			Origin: "RET/" + pk.Name, State: domain.StateDone, CreatedAt: now,
		})
	}
	retType := domain.PickingIncoming
	if pk.PickingType == domain.PickingIncoming {
		retType = domain.PickingOutgoing
	}
	ret := domain.Picking{
		ID: retID, Name: fmt.Sprintf("WH/RET/%05d", retID), Origin: "RET/" + pk.Name, PickingType: retType,
		LocationID: pk.LocationDestID, LocationDestID: pk.LocationID, State: domain.StateDone,
		ScheduledDate: now, DateDone: &now, Moves: retMoves,
	}
	m.pickings[retID] = ret
	return ret, nil
}

func (m *MemoryRepository) ListLots(ctx context.Context, sku string) ([]domain.StockLot, error) {
	m.mu.RLock()
	defer m.mu.RUnlock()
	var out []domain.StockLot
	for _, l := range m.lots {
		if sku != "" && !strings.EqualFold(l.SKU, strings.TrimSpace(sku)) {
			continue
		}
		out = append(out, l)
	}
	sort.Slice(out, func(i, j int) bool { return out[i].ID > out[j].ID })
	return out, nil
}

func (m *MemoryRepository) CreateLot(ctx context.Context, in domain.CreateLotInput) (domain.StockLot, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	p, ok := m.products[strings.ToUpper(strings.TrimSpace(in.SKU))]
	if !ok {
		return domain.StockLot{}, domain.ErrNotFound
	}
	id := m.nextLotID
	m.nextLotID++
	name := strings.TrimSpace(in.Name)
	if name == "" {
		name = fmt.Sprintf("LOT-2026-%03d", id)
	}
	var expPtr *time.Time
	if strings.TrimSpace(in.ExpirationDate) != "" {
		if t, err := time.Parse("2006-01-02", strings.TrimSpace(in.ExpirationDate)); err == nil {
			expPtr = &t
		}
	}
	lot := domain.StockLot{
		ID: id, Name: name, ProductID: p.ID, SKU: p.SKU, ProductName: p.Name,
		Quantity: math.Max(0, in.Quantity), ExpirationDate: expPtr, Note: strings.TrimSpace(in.Note), CreatedAt: time.Now().UTC(),
	}
	m.lots[id] = lot
	return lot, nil
}

func (m *MemoryRepository) ListScraps(ctx context.Context) ([]domain.StockScrap, error) {
	m.mu.RLock()
	defer m.mu.RUnlock()
	out := make([]domain.StockScrap, 0, len(m.scraps))
	for _, s := range m.scraps {
		out = append(out, s)
	}
	sort.Slice(out, func(i, j int) bool { return out[i].ID > out[j].ID })
	return out, nil
}

func (m *MemoryRepository) CreateScrap(ctx context.Context, in domain.CreateScrapInput) (domain.StockScrap, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	p, ok := m.products[strings.ToUpper(strings.TrimSpace(in.SKU))]
	if !ok {
		return domain.StockScrap{}, domain.ErrNotFound
	}
	if in.Quantity <= 0 {
		return domain.StockScrap{}, domain.ErrInvalidInput
	}
	q := m.quants[p.ID]
	if q.AvailableQuantity < in.Quantity {
		return domain.StockScrap{}, domain.ErrInsufficientStock
	}
	now := time.Now().UTC()
	q.Quantity = math.Max(0, q.Quantity-in.Quantity)
	q.AvailableQuantity = math.Max(0, q.Quantity-q.ReservedQuantity)
	q.UpdatedAt = now
	m.quants[p.ID] = q

	id := m.nextScrapID
	m.nextScrapID++
	locID := in.LocationID
	if locID <= 0 {
		locID = 1
	}
	sc := domain.StockScrap{
		ID: id, Name: fmt.Sprintf("SCRAP/%05d", id), ProductID: p.ID, SKU: p.SKU, ProductName: p.Name,
		Quantity: in.Quantity, LocationID: locID, Reason: strings.TrimSpace(in.Reason), State: "done", CreatedAt: now,
	}
	m.scraps[id] = sc
	return sc, nil
}

func (m *MemoryRepository) ListSuppliers(ctx context.Context, search string) ([]domain.Supplier, error) {
	m.mu.RLock()
	defer m.mu.RUnlock()
	q := strings.ToLower(strings.TrimSpace(search))
	counts := make(map[int64]int)
	for _, ps := range m.productSuppliers {
		counts[ps.SupplierID]++
	}
	var out []domain.Supplier
	for _, s := range m.suppliers {
		if q != "" && !strings.Contains(strings.ToLower(s.Name+" "+s.Code+" "+s.City), q) {
			continue
		}
		s.SKUCount = counts[s.ID]
		out = append(out, s)
	}
	sort.Slice(out, func(i, j int) bool { return out[i].ID < out[j].ID })
	return out, nil
}

func (m *MemoryRepository) CreateSupplier(ctx context.Context, in domain.CreateSupplierInput) (domain.Supplier, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	if strings.TrimSpace(in.Name) == "" {
		return domain.Supplier{}, domain.ErrInvalidInput
	}
	id := m.nextSupplierID
	m.nextSupplierID++
	code := strings.ToUpper(strings.TrimSpace(in.Code))
	if code == "" {
		code = fmt.Sprintf("SUP-%03d", id)
	}
	lead := in.LeadTimeDay
	if lead <= 0 {
		lead = 5
	}
	s := domain.Supplier{
		ID: id, Name: strings.TrimSpace(in.Name), Code: code, Email: strings.TrimSpace(in.Email),
		Phone: strings.TrimSpace(in.Phone), CountryCode: strings.ToUpper(strings.TrimSpace(in.CountryCode)),
		City: strings.TrimSpace(in.City), LeadTimeDay: lead, Active: true, Notes: strings.TrimSpace(in.Notes),
		CreatedAt: time.Now().UTC(),
	}
	m.suppliers[id] = s
	return s, nil
}

func (m *MemoryRepository) UpdateSupplier(ctx context.Context, id int64, in domain.CreateSupplierInput) (domain.Supplier, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	s, ok := m.suppliers[id]
	if !ok {
		return domain.Supplier{}, domain.ErrNotFound
	}
	if strings.TrimSpace(in.Name) != "" {
		s.Name = strings.TrimSpace(in.Name)
	}
	if strings.TrimSpace(in.Email) != "" {
		s.Email = strings.TrimSpace(in.Email)
	}
	if strings.TrimSpace(in.Phone) != "" {
		s.Phone = strings.TrimSpace(in.Phone)
	}
	if strings.TrimSpace(in.City) != "" {
		s.City = strings.TrimSpace(in.City)
	}
	if strings.TrimSpace(in.CountryCode) != "" {
		s.CountryCode = strings.ToUpper(strings.TrimSpace(in.CountryCode))
	}
	if in.LeadTimeDay > 0 {
		s.LeadTimeDay = in.LeadTimeDay
	}
	if in.Notes != "" {
		s.Notes = in.Notes
	}
	m.suppliers[id] = s
	return s, nil
}

func (m *MemoryRepository) ListProductSuppliers(ctx context.Context, sku string) ([]domain.ProductSupplierInfo, error) {
	m.mu.RLock()
	defer m.mu.RUnlock()
	p, ok := m.products[strings.ToUpper(strings.TrimSpace(sku))]
	if !ok {
		return nil, domain.ErrNotFound
	}
	var out []domain.ProductSupplierInfo
	for _, ps := range m.productSuppliers {
		if ps.ProductID == p.ID {
			ps.ProductName = p.Name
			if sup, ok := m.suppliers[ps.SupplierID]; ok {
				ps.SupplierName = sup.Name
			}
			out = append(out, ps)
		}
	}
	sort.Slice(out, func(i, j int) bool { return out[i].Sequence < out[j].Sequence })
	return out, nil
}

func (m *MemoryRepository) UpsertProductSupplier(ctx context.Context, sku string, in domain.UpsertProductSupplierInput) (domain.ProductSupplierInfo, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	p, ok := m.products[strings.ToUpper(strings.TrimSpace(sku))]
	if !ok {
		return domain.ProductSupplierInfo{}, domain.ErrNotFound
	}
	sup, ok := m.suppliers[in.SupplierID]
	if !ok {
		return domain.ProductSupplierInfo{}, domain.ErrNotFound
	}
	for id, ps := range m.productSuppliers {
		if ps.ProductID == p.ID && ps.SupplierID == in.SupplierID {
			ps.VendorCode = in.VendorCode
			ps.MinQty = math.Max(1, in.MinQty)
			ps.Price = in.Price
			ps.DelayDays = in.DelayDays
			if in.Sequence > 0 {
				ps.Sequence = in.Sequence
			}
			ps.SupplierName = sup.Name
			ps.ProductName = p.Name
			m.productSuppliers[id] = ps
			return ps, nil
		}
	}
	id := m.nextProdSupID
	m.nextProdSupID++
	ps := domain.ProductSupplierInfo{
		ID: id, ProductID: p.ID, SKU: p.SKU, ProductName: p.Name, SupplierID: sup.ID, SupplierName: sup.Name,
		VendorCode: in.VendorCode, MinQty: math.Max(1, in.MinQty), Price: in.Price, Currency: "USD",
		DelayDays: in.DelayDays, Sequence: maxInt(in.Sequence, 1),
	}
	m.productSuppliers[id] = ps
	return ps, nil
}

func (m *MemoryRepository) DeleteProductSupplier(ctx context.Context, sku string, id int64) error {
	m.mu.Lock()
	defer m.mu.Unlock()
	if _, ok := m.productSuppliers[id]; !ok {
		return domain.ErrNotFound
	}
	delete(m.productSuppliers, id)
	return nil
}

func (m *MemoryRepository) ListPurchaseOrders(ctx context.Context, status string) ([]domain.PurchaseOrder, error) {
	m.mu.RLock()
	defer m.mu.RUnlock()
	var out []domain.PurchaseOrder
	for _, po := range m.purchaseOrders {
		if status != "" && !strings.EqualFold(string(po.State), status) {
			continue
		}
		out = append(out, po)
	}
	sort.Slice(out, func(i, j int) bool { return out[i].ID > out[j].ID })
	return out, nil
}

func (m *MemoryRepository) CreatePurchaseOrder(ctx context.Context, in domain.CreatePurchaseOrderInput) (domain.PurchaseOrder, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	po, err := m.createPOLocked(in)
	if err != nil {
		return domain.PurchaseOrder{}, err
	}
	if in.AutoConfirm {
		return m.confirmPOLocked(po.ID)
	}
	return po, nil
}

func (m *MemoryRepository) createPOLocked(in domain.CreatePurchaseOrderInput) (domain.PurchaseOrder, error) {
	sup, ok := m.suppliers[in.SupplierID]
	if !ok {
		return domain.PurchaseOrder{}, domain.ErrNotFound
	}
	if len(in.Lines) == 0 {
		return domain.PurchaseOrder{}, domain.ErrInvalidInput
	}
	whID := in.WarehouseID
	if whID <= 0 {
		whID = 1
	}
	whCode := "WH"
	if w, ok := m.warehouses[whID]; ok {
		whCode = w.Code
	}
	id := m.nextPOID
	m.nextPOID++
	var total float64
	lines := make([]domain.PurchaseOrderLine, 0, len(in.Lines))
	for _, l := range in.Lines {
		p, ok := m.products[strings.ToUpper(strings.TrimSpace(l.SKU))]
		if !ok || l.Quantity <= 0 {
			return domain.PurchaseOrder{}, domain.ErrInvalidInput
		}
		unitPrice := l.PriceUnit
		if unitPrice <= 0 {
			unitPrice = p.StandardPrice
			for _, ps := range m.productSuppliers {
				if ps.ProductID == p.ID && ps.SupplierID == sup.ID && ps.Price > 0 {
					unitPrice = ps.Price
					break
				}
			}
		}
		sub := math.Round(unitPrice*l.Quantity*100) / 100
		total += sub
		lid := m.nextPOLineID
		m.nextPOLineID++
		lines = append(lines, domain.PurchaseOrderLine{
			ID: lid, OrderID: id, ProductID: p.ID, SKU: p.SKU, ProductName: p.Name,
			Quantity: l.Quantity, PriceUnit: unitPrice, Subtotal: sub,
		})
	}
	now := time.Now().UTC()
	initState := domain.POStateDraft
	if in.ApprovalRequired && !in.AutoConfirm {
		initState = domain.POStateToApprove
	}
	po := domain.PurchaseOrder{
		ID: id, Name: fmt.Sprintf("PO%05d", id), SupplierID: sup.ID, SupplierName: sup.Name,
		WarehouseID: whID, WarehouseCode: whCode, Origin: strings.TrimSpace(in.Origin),
		State: initState, ReceiptStatus: "pending", InvoiceStatus: "no",
		PaymentTerms: strings.TrimSpace(in.PaymentTerms), VendorRef: strings.TrimSpace(in.VendorRef),
		Incoterm: strings.TrimSpace(in.Incoterm), AgreementID: in.AgreementID,
		ApprovalRequired: in.ApprovalRequired, AmountTotal: math.Round(total*100) / 100, Currency: "USD",
		ExpectedDate: now.AddDate(0, 0, sup.LeadTimeDay), Notes: in.Notes, Lines: lines, CreatedAt: now,
	}
	m.purchaseOrders[id] = po
	return po, nil
}

func (m *MemoryRepository) ConfirmPurchaseOrder(ctx context.Context, id int64) (domain.PurchaseOrder, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	return m.confirmPOLocked(id)
}

func (m *MemoryRepository) confirmPOLocked(id int64) (domain.PurchaseOrder, error) {
	po, ok := m.purchaseOrders[id]
	if !ok {
		return domain.PurchaseOrder{}, domain.ErrNotFound
	}
	if po.State != domain.POStateDraft && po.State != domain.POStateSent && po.State != domain.POStateToApprove {
		return domain.PurchaseOrder{}, domain.ErrInvalidState
	}
	now := time.Now().UTC()
	pkID := m.nextPickingID
	m.nextPickingID++
	pkName := fmt.Sprintf("%s/IN/%05d", po.WarehouseCode, pkID)
	dstLocID := int64(1)
	for _, l := range m.locations {
		if l.WarehouseID != nil && *l.WarehouseID == po.WarehouseID && l.Usage == domain.LocationInternal && strings.HasSuffix(l.CompleteName, "/Stock") {
			dstLocID = l.ID
			break
		}
	}
	var moves []domain.Move
	for _, l := range po.Lines {
		mvID := m.nextMoveID
		m.nextMoveID++
		moves = append(moves, domain.Move{
			ID: mvID, PickingID: pkID, ProductID: l.ProductID, SKU: l.SKU, ProductName: l.ProductName,
			DemandQty: l.Quantity, ReservedQty: 0, DoneQty: 0, LocationID: 3, LocationDestID: dstLocID,
			Origin: po.Name, State: domain.StateAssigned, CreatedAt: now,
		})
	}
	m.pickings[pkID] = domain.Picking{
		ID: pkID, Name: pkName, Origin: po.Name, PickingType: domain.PickingIncoming,
		LocationID: 3, LocationDestID: dstLocID, State: domain.StateAssigned, ScheduledDate: po.ExpectedDate, Moves: moves,
	}
	po.State = domain.POStatePurchase
	po.ReceiptStatus = "pending"
	if po.InvoiceStatus == "" {
		po.InvoiceStatus = "no"
	}
	po.ReceiptPickingID = &pkID
	po.ReceiptRef = pkName
	m.purchaseOrders[id] = po
	return po, nil
}

func (m *MemoryRepository) ReceivePurchaseOrder(ctx context.Context, id int64) (domain.PurchaseOrder, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	po, ok := m.purchaseOrders[id]
	if !ok {
		return domain.PurchaseOrder{}, domain.ErrNotFound
	}
	if po.State != domain.POStatePurchase {
		return domain.PurchaseOrder{}, domain.ErrInvalidState
	}
	now := time.Now().UTC()
	if po.ReceiptPickingID != nil {
		if pk, ok := m.pickings[*po.ReceiptPickingID]; ok && pk.State != domain.StateDone {
			for i := range pk.Moves {
				mv := &pk.Moves[i]
				mv.DoneQty = mv.DemandQty
				mv.State = domain.StateDone
				q := m.getLocQuantLocked(mv.ProductID, mv.LocationDestID)
				q.Quantity += mv.DoneQty
				q.AvailableQuantity = math.Max(0, q.Quantity-q.ReservedQuantity)
				q.UpdatedAt = now
				m.setLocQuantLocked(q)
				prod := m.products[strings.ToUpper(mv.SKU)]
				m.valuations = append(m.valuations, domain.ValuationLayer{
					ID: m.nextValuationID, ProductID: mv.ProductID, SKU: mv.SKU, ProductName: mv.ProductName,
					Quantity: mv.DoneQty, UnitCost: prod.StandardPrice, Value: math.Round(mv.DoneQty*prod.StandardPrice*100) / 100,
					Method: "avco", Reference: po.Name, CreatedAt: now,
				})
				m.nextValuationID++
			}
			pk.State = domain.StateDone
			pk.DateDone = &now
			m.pickings[*po.ReceiptPickingID] = pk
		}
	}
	for i := range po.Lines {
		po.Lines[i].ReceivedQty = po.Lines[i].Quantity
	}
	po.State = domain.POStateDone
	po.ReceiptStatus = "full"
	if po.InvoiceStatus == "" || po.InvoiceStatus == "no" {
		po.InvoiceStatus = "to_invoice"
	}
	m.purchaseOrders[id] = po
	return po, nil
}

func (m *MemoryRepository) CancelPurchaseOrder(ctx context.Context, id int64) (domain.PurchaseOrder, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	po, ok := m.purchaseOrders[id]
	if !ok {
		return domain.PurchaseOrder{}, domain.ErrNotFound
	}
	if po.State == domain.POStateDone {
		return domain.PurchaseOrder{}, domain.ErrInvalidState
	}
	if po.ReceiptPickingID != nil {
		if pk, ok := m.pickings[*po.ReceiptPickingID]; ok {
			pk.State = domain.StateCancel
			m.pickings[*po.ReceiptPickingID] = pk
		}
	}
	po.State = domain.POStateCancel
	m.purchaseOrders[id] = po
	return po, nil
}

func (m *MemoryRepository) RunAutoReplenishment(ctx context.Context) (domain.ReplenishResult, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	bySup := make(map[int64][]domain.PurchaseOrderLineInput)
	count := 0
	for _, op := range m.orderpoints {
		pKey := m.productsByID[op.ProductID]
		prod := m.hydrateProductLocked(m.products[pKey])
		if prod.VirtualAvailable >= op.ProductMinQty {
			continue
		}
		need := math.Max(op.ProductMaxQty-prod.VirtualAvailable, 1)
		var supID int64 = 1
		var unitPrice float64 = prod.StandardPrice
		for _, ps := range m.productSuppliers {
			if ps.ProductID == prod.ID {
				supID = ps.SupplierID
				unitPrice = ps.Price
				break
			}
		}
		bySup[supID] = append(bySup[supID], domain.PurchaseOrderLineInput{SKU: prod.SKU, Quantity: need, PriceUnit: unitPrice})
		count++
	}
	var out []domain.PurchaseOrder
	for supID, lines := range bySup {
		po, err := m.createPOLocked(domain.CreatePurchaseOrderInput{
			SupplierID: supID, WarehouseID: 1, Origin: "AUTO-REPLENISH", AutoConfirm: false, Lines: lines,
		})
		if err != nil {
			return domain.ReplenishResult{}, err
		}
		out = append(out, po)
	}
	return domain.ReplenishResult{PurchaseOrders: out, ItemsOrdered: count}, nil
}

func (m *MemoryRepository) ReplenishProduct(ctx context.Context, sku string, in domain.ReplenishInput) (domain.PurchaseOrder, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	p, ok := m.products[strings.ToUpper(strings.TrimSpace(sku))]
	if !ok {
		return domain.PurchaseOrder{}, domain.ErrNotFound
	}
	qty := in.Quantity
	if qty <= 0 {
		op := m.orderpoints[p.ID]
		hp := m.hydrateProductLocked(p)
		qty = math.Max(op.ProductMaxQty-hp.VirtualAvailable, 20)
	}
	supID := in.SupplierID
	var price float64 = p.StandardPrice
	if supID <= 0 {
		supID = 1
		for _, ps := range m.productSuppliers {
			if ps.ProductID == p.ID {
				supID = ps.SupplierID
				price = ps.Price
				break
			}
		}
	}
	po, err := m.createPOLocked(domain.CreatePurchaseOrderInput{
		SupplierID: supID, WarehouseID: in.WarehouseID, Origin: "REPLENISH/" + p.SKU,
		Lines: []domain.PurchaseOrderLineInput{{SKU: p.SKU, Quantity: qty, PriceUnit: price}},
	})
	if err != nil {
		return domain.PurchaseOrder{}, err
	}
	if in.AutoConfirm {
		return m.confirmPOLocked(po.ID)
	}
	return po, nil
}

func maxInt(a, b int) int {
	if a > b {
		return a
	}
	return b
}
