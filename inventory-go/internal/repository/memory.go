package repository

import (
	"context"
	"fmt"
	"math"
	"sort"
	"strings"
	"sync"
	"time"

	"stockly/inventory-go/internal/domain"
)

type MemoryRepository struct {
	mu          sync.RWMutex
	categories  map[int64]domain.Category
	products    map[string]domain.Product // keyed by UPPER(SKU)
	productsByID map[int64]string
	warehouses  map[int64]domain.Warehouse
	locations   map[int64]domain.Location
	quants      map[int64]domain.Quant // keyed by ProductID (for internal stock location 1)
	pricelists  map[int64]domain.Pricelist
	pickings    map[int64]domain.Picking
	orderpoints      map[int64]domain.Orderpoint // keyed by ProductID
	idempotency      map[string]domain.IdempotencyRecord
	suppliers        map[int64]domain.Supplier
	productSuppliers map[int64]domain.ProductSupplierInfo
	purchaseOrders   map[int64]domain.PurchaseOrder
	lots             map[int64]domain.StockLot
	scraps           map[int64]domain.StockScrap

	nextCatID       int64
	nextProdID      int64
	nextPickingID   int64
	nextMoveID      int64
	nextQuantID     int64
	nextPricelistID int64
	nextRuleID      int64
	nextOrderpoint  int64
	nextSupplierID  int64
	nextProdSupID   int64
	nextPOID        int64
	nextPOLineID    int64
	nextLotID       int64
	nextScrapID     int64
	nextWarehouseID int64
	nextLocationID  int64
}

func NewMemoryRepository() *MemoryRepository {
	m := &MemoryRepository{
		categories:       make(map[int64]domain.Category),
		products:         make(map[string]domain.Product),
		productsByID:     make(map[int64]string),
		warehouses:       make(map[int64]domain.Warehouse),
		locations:        make(map[int64]domain.Location),
		quants:           make(map[int64]domain.Quant),
		pricelists:       make(map[int64]domain.Pricelist),
		pickings:         make(map[int64]domain.Picking),
		orderpoints:      make(map[int64]domain.Orderpoint),
		idempotency:      make(map[string]domain.IdempotencyRecord),
		suppliers:        make(map[int64]domain.Supplier),
		productSuppliers: make(map[int64]domain.ProductSupplierInfo),
		purchaseOrders:   make(map[int64]domain.PurchaseOrder),
		lots:             make(map[int64]domain.StockLot),
		scraps:           make(map[int64]domain.StockScrap),
		nextCatID:        10,
		nextProdID:       10,
		nextPickingID:    1,
		nextMoveID:       1,
		nextQuantID:      1,
		nextPricelistID:  3,
		nextRuleID:       10,
		nextOrderpoint:   1,
		nextSupplierID:   10,
		nextProdSupID:    20,
		nextPOID:         1,
		nextPOLineID:     1,
		nextLotID:        1,
		nextScrapID:      1,
		nextWarehouseID:  3,
		nextLocationID:   10,
	}
	m.seed()
	return m
}

func (m *MemoryRepository) seed() {
	now := time.Now().UTC()
	m.warehouses[1] = domain.Warehouse{ID: 1, Code: "WH", Name: "Main Retail Warehouse"}
	whID := int64(1)
	m.locations[1] = domain.Location{ID: 1, Name: "Stock", CompleteName: "WH/Stock", Usage: domain.LocationInternal, WarehouseID: &whID, Active: true}
	m.locations[2] = domain.Location{ID: 2, Name: "Customers", CompleteName: "Partners/Customers", Usage: domain.LocationCustomer, Active: true}
	m.locations[3] = domain.Location{ID: 3, Name: "Vendors", CompleteName: "Partners/Vendors", Usage: domain.LocationSupplier, Active: true}
	m.locations[4] = domain.Location{ID: 4, Name: "Inventory adjustment", CompleteName: "Virtual/Inventory adjustment", Usage: domain.LocationInventory, Active: true}

	sd := DefaultSeed()
	for _, c := range sd.Categories {
		m.categories[c.ID] = c
	}
	for _, p := range sd.Products {
		key := strings.ToUpper(p.SKU)
		if cat, ok := m.categories[p.CategoryID]; ok {
			p.CategoryName = cat.Name
			p.CategoryPath = cat.ParentPath
		}
		p.Price = p.ListPrice
		m.products[key] = p
		m.productsByID[p.ID] = key

		qty := sd.Quantities[p.SKU]
		m.quants[p.ID] = domain.Quant{
			ID:                m.nextQuantID,
			ProductID:         p.ID,
			SKU:               p.SKU,
			ProductName:       p.Name,
			LocationID:        1,
			LocationName:      "WH/Stock",
			Quantity:          qty,
			ReservedQuantity:  0,
			AvailableQuantity: qty,
			InDate:            now,
			UpdatedAt:         now,
		}
		m.nextQuantID++
	}

	for _, op := range sd.Orderpoints {
		key := strings.ToUpper(op.SKU)
		p := m.products[key]
		m.orderpoints[p.ID] = domain.Orderpoint{
			ID:            m.nextOrderpoint,
			Name:          fmt.Sprintf("OP/%05d", m.nextOrderpoint),
			ProductID:     p.ID,
			SKU:           p.SKU,
			ProductName:   p.Name,
			LocationID:    1,
			ProductMinQty: op.Min,
			ProductMaxQty: op.Max,
			Active:        true,
		}
		m.nextOrderpoint++
	}

	cat2 := int64(2)
	cat3 := int64(3)
	m.pricelists[1] = domain.Pricelist{
		ID: 1, Name: "Public Retail Pricelist (USD)", Currency: "USD", Active: true, Sequence: 10,
		Items: []domain.PricelistItem{
			{ID: 1, PricelistID: 1, AppliedOn: domain.AppliedOnCategory, CategoryID: &cat2, CategoryPath: "1/2/", MinQuantity: 5, ComputePrice: domain.ComputeDiscount, PriceDiscount: 10},
			{ID: 2, PricelistID: 1, AppliedOn: domain.AppliedOnGlobal, MinQuantity: 10, ComputePrice: domain.ComputeDiscount, PriceDiscount: 15},
		},
	}
	m.pricelists[2] = domain.Pricelist{
		ID: 2, Name: "VIP Wholesale Pricelist (USD)", Currency: "USD", Active: true, Sequence: 20,
		Items: []domain.PricelistItem{
			{ID: 3, PricelistID: 2, AppliedOn: domain.AppliedOnCategory, CategoryID: &cat3, CategoryPath: "1/3/", MinQuantity: 1, ComputePrice: domain.ComputeDiscount, PriceDiscount: 20},
			{ID: 4, PricelistID: 2, AppliedOn: domain.AppliedOnGlobal, MinQuantity: 1, ComputePrice: domain.ComputeDiscount, PriceDiscount: 12},
		},
	}
	m.seedERP()
}

func (m *MemoryRepository) hydrateProductLocked(p domain.Product) domain.Product {
	q := m.quants[p.ID]
	var incoming, outgoing float64
	for _, pk := range m.pickings {
		for _, mv := range pk.Moves {
			if mv.ProductID != p.ID {
				continue
			}
			if mv.State == domain.StateWaiting || mv.State == domain.StateConfirmed || mv.State == domain.StateAssigned || mv.State == domain.StatePartial {
				if pk.PickingType == domain.PickingIncoming {
					incoming += mv.DemandQty
				} else if pk.PickingType == domain.PickingOutgoing {
					outgoing += mv.DemandQty
				}
			}
		}
	}
	free := math.Max(0, q.Quantity-q.ReservedQuantity)
	p.QtyAvailable = q.Quantity
	p.ReservedQty = q.ReservedQuantity
	p.FreeQty = free
	p.Stock = int(math.Floor(free))
	p.IncomingQty = incoming
	p.OutgoingQty = outgoing
	p.VirtualAvailable = q.Quantity + incoming - outgoing
	if p.Price <= 0 {
		p.Price = p.ListPrice
	}
	if op, ok := m.orderpoints[p.ID]; ok && op.Active {
		p.MinQty = op.ProductMinQty
		p.IsLowStock = p.VirtualAvailable < op.ProductMinQty
	}
	return p
}

func (m *MemoryRepository) Ping(_ context.Context) error {
	return nil
}

func (m *MemoryRepository) ListProducts(_ context.Context, search string, categoryID int64) ([]domain.Product, error) {
	m.mu.RLock()
	defer m.mu.RUnlock()

	search = strings.ToLower(strings.TrimSpace(search))
	out := make([]domain.Product, 0, len(m.products))
	for _, p := range m.products {
		if categoryID > 0 && categoryID != 1 && p.CategoryID != categoryID {
			continue
		}
		if search != "" {
			if !strings.Contains(strings.ToLower(p.SKU), search) && !strings.Contains(strings.ToLower(p.Name), search) {
				continue
			}
		}
		out = append(out, m.hydrateProductLocked(p))
	}
	sort.Slice(out, func(i, j int) bool { return out[i].ID < out[j].ID })
	return out, nil
}

func (m *MemoryRepository) GetBySKU(_ context.Context, sku string) (domain.Product, error) {
	m.mu.RLock()
	defer m.mu.RUnlock()

	p, ok := m.products[strings.ToUpper(strings.TrimSpace(sku))]
	if !ok {
		return domain.Product{}, domain.ErrNotFound
	}
	return m.hydrateProductLocked(p), nil
}

func (m *MemoryRepository) CreateProduct(_ context.Context, in domain.CreateProductInput) (domain.Product, error) {
	m.mu.Lock()
	defer m.mu.Unlock()

	key := strings.ToUpper(strings.TrimSpace(in.SKU))
	if _, exists := m.products[key]; exists {
		return domain.Product{}, domain.ErrDuplicateSKU
	}
	catID := in.CategoryID
	if catID <= 0 {
		catID = 2
	}
	cat := m.categories[catID]
	isStorable := true
	if in.IsStorable != nil {
		isStorable = *in.IsStorable
	}
	if in.Type != domain.ProductTypeConsu {
		isStorable = false
	}

	m.nextProdID++
	id := m.nextProdID
	oldPrice := in.OldPrice
	if oldPrice <= 0 {
		oldPrice = in.ListPrice
	}
	var discountPct float64
	if oldPrice > in.ListPrice && oldPrice > 0 {
		discountPct = math.Round(((oldPrice-in.ListPrice)/oldPrice)*100)
	}
	p := domain.Product{
		ID:              id,
		SKU:             strings.TrimSpace(in.SKU),
		Barcode:         in.Barcode,
		Name:            in.Name,
		Description:     in.Description,
		Type:            in.Type,
		IsStorable:      isStorable,
		CategoryID:      catID,
		CategoryName:    cat.Name,
		CategoryPath:    cat.ParentPath,
		Price:           in.ListPrice,
		ListPrice:       in.ListPrice,
		OldPrice:        oldPrice,
		StandardPrice:   in.StandardPrice,
		SaleDiscountPct: discountPct,
		UoMName:         "Units",
		Active:          true,
		SaleOK:          true,
		ImageURL:        strings.TrimSpace(in.ImageURL),
	}
	m.products[key] = p
	m.productsByID[id] = key

	now := time.Now().UTC()
	m.quants[id] = domain.Quant{
		ID:                m.nextQuantID,
		ProductID:         id,
		SKU:               p.SKU,
		ProductName:       p.Name,
		LocationID:        1,
		LocationName:      "WH/Stock",
		Quantity:          in.InitialStock,
		ReservedQuantity:  0,
		AvailableQuantity: in.InitialStock,
		InDate:            now,
		UpdatedAt:         now,
	}
	m.nextQuantID++

	if in.MinQty > 0 || in.MaxQty > 0 {
		m.orderpoints[id] = domain.Orderpoint{
			ID:            m.nextOrderpoint,
			Name:          fmt.Sprintf("OP/%05d", m.nextOrderpoint),
			ProductID:     id,
			SKU:           p.SKU,
			ProductName:   p.Name,
			LocationID:    1,
			ProductMinQty: in.MinQty,
			ProductMaxQty: in.MaxQty,
			Active:        true,
		}
		m.nextOrderpoint++
	}

	return m.hydrateProductLocked(p), nil
}

func (m *MemoryRepository) UpdateProduct(_ context.Context, sku string, in domain.UpdateProductInput) (domain.Product, error) {
	m.mu.Lock()
	defer m.mu.Unlock()

	key := strings.ToUpper(strings.TrimSpace(sku))
	p, ok := m.products[key]
	if !ok {
		return domain.Product{}, domain.ErrNotFound
	}
	if in.Name != nil {
		p.Name = strings.TrimSpace(*in.Name)
	}
	if in.Description != nil {
		p.Description = *in.Description
	}
	if in.CategoryID != nil {
		if cat, exists := m.categories[*in.CategoryID]; exists {
			p.CategoryID = cat.ID
			p.CategoryName = cat.Name
			p.CategoryPath = cat.ParentPath
		}
	}
	if in.ListPrice != nil {
		p.ListPrice = *in.ListPrice
		p.Price = *in.ListPrice
	}
	if in.OldPrice != nil {
		p.OldPrice = *in.OldPrice
	}
	if in.StandardPrice != nil {
		p.StandardPrice = *in.StandardPrice
	}
	if in.Active != nil {
		p.Active = *in.Active
	}
	if in.SaleOK != nil {
		p.SaleOK = *in.SaleOK
	}
	if in.ImageURL != nil {
		p.ImageURL = strings.TrimSpace(*in.ImageURL)
	}
	if p.OldPrice > p.ListPrice && p.OldPrice > 0 {
		p.SaleDiscountPct = math.Round(((p.OldPrice - p.ListPrice) / p.OldPrice) * 100)
	} else {
		p.SaleDiscountPct = 0
	}
	m.products[key] = p
	return m.hydrateProductLocked(p), nil
}

func (m *MemoryRepository) ListCategories(_ context.Context) ([]domain.Category, error) {
	m.mu.RLock()
	defer m.mu.RUnlock()

	out := make([]domain.Category, 0, len(m.categories))
	for _, c := range m.categories {
		out = append(out, c)
	}
	sort.Slice(out, func(i, j int) bool { return out[i].ID < out[j].ID })
	return out, nil
}

func (m *MemoryRepository) CreateCategory(_ context.Context, name string, parentID *int64) (domain.Category, error) {
	m.mu.Lock()
	defer m.mu.Unlock()

	m.nextCatID++
	id := m.nextCatID
	parentPath := fmt.Sprintf("%d/", id)
	completeName := name
	if parentID != nil {
		if p, ok := m.categories[*parentID]; ok {
			parentPath = fmt.Sprintf("%s%d/", p.ParentPath, id)
			completeName = fmt.Sprintf("%s / %s", p.CompleteName, name)
		}
	}
	cat := domain.Category{
		ID:           id,
		Name:         name,
		ParentID:     parentID,
		ParentPath:   parentPath,
		CompleteName: completeName,
	}
	m.categories[id] = cat
	return cat, nil
}

func (m *MemoryRepository) ListPricelists(_ context.Context) ([]domain.Pricelist, error) {
	m.mu.RLock()
	defer m.mu.RUnlock()

	out := make([]domain.Pricelist, 0, len(m.pricelists))
	for _, pl := range m.pricelists {
		out = append(out, pl)
	}
	sort.Slice(out, func(i, j int) bool { return out[i].Sequence < out[j].Sequence })
	return out, nil
}

func (m *MemoryRepository) GetPricelist(_ context.Context, id int64) (domain.Pricelist, error) {
	m.mu.RLock()
	defer m.mu.RUnlock()

	pl, ok := m.pricelists[id]
	if !ok {
		return domain.Pricelist{}, domain.ErrNotFound
	}
	return pl, nil
}

func (m *MemoryRepository) CreatePricelist(_ context.Context, name, currency string, items []domain.PricelistItem) (domain.Pricelist, error) {
	m.mu.Lock()
	defer m.mu.Unlock()

	id := m.nextPricelistID
	m.nextPricelistID++
	if currency == "" {
		currency = "USD"
	}
	assigned := make([]domain.PricelistItem, 0, len(items))
	for _, it := range items {
		it.ID = m.nextRuleID
		m.nextRuleID++
		it.PricelistID = id
		assigned = append(assigned, it)
	}
	pl := domain.Pricelist{
		ID:       id,
		Name:     name,
		Currency: currency,
		Active:   true,
		Sequence: int(id * 10),
		Items:    assigned,
	}
	m.pricelists[id] = pl
	return pl, nil
}

func (m *MemoryRepository) ListQuants(_ context.Context) ([]domain.Quant, error) {
	m.mu.RLock()
	defer m.mu.RUnlock()

	out := make([]domain.Quant, 0, len(m.quants))
	for _, q := range m.quants {
		q.AvailableQuantity = math.Max(0, q.Quantity-q.ReservedQuantity)
		out = append(out, q)
	}
	sort.Slice(out, func(i, j int) bool { return out[i].ProductID < out[j].ProductID })
	return out, nil
}

func (m *MemoryRepository) ReserveLines(_ context.Context, origin string, lines []domain.ReservationLine) (domain.Picking, error) {
	m.mu.Lock()
	defer m.mu.Unlock()

	// Phase 1: Validate all SKUs and availability atomically before mutating anything.
	resolved := make([]struct {
		prod domain.Product
		qty  float64
	}, 0, len(lines))

	for _, line := range lines {
		key := strings.ToUpper(strings.TrimSpace(line.SKU))
		p, ok := m.products[key]
		if !ok {
			return domain.Picking{}, domain.ErrNotFound
		}
		if p.IsStorable {
			q := m.quants[p.ID]
			free := q.Quantity - q.ReservedQuantity
			if free < line.Qty {
				return domain.Picking{}, domain.ErrInsufficientStock
			}
		}
		resolved = append(resolved, struct {
			prod domain.Product
			qty  float64
		}{prod: p, qty: line.Qty})
	}

	// Phase 2: Reserve quants and build outbound stock.picking + stock.move rows.
	now := time.Now().UTC()
	pickingID := m.nextPickingID
	m.nextPickingID++
	if origin == "" {
		origin = fmt.Sprintf("RES-%05d", pickingID)
	}

	moves := make([]domain.Move, 0, len(resolved))
	for _, item := range resolved {
		if item.prod.IsStorable {
			q := m.quants[item.prod.ID]
			q.ReservedQuantity += item.qty
			q.AvailableQuantity = math.Max(0, q.Quantity-q.ReservedQuantity)
			q.UpdatedAt = now
			m.quants[item.prod.ID] = q
		}
		mv := domain.Move{
			ID:             m.nextMoveID,
			PickingID:      pickingID,
			ProductID:      item.prod.ID,
			SKU:            item.prod.SKU,
			ProductName:    item.prod.Name,
			DemandQty:      item.qty,
			ReservedQty:    item.qty,
			DoneQty:        0,
			LocationID:     1,
			LocationDestID: 2,
			Origin:         origin,
			State:          domain.StateAssigned,
			CreatedAt:      now,
		}
		m.nextMoveID++
		moves = append(moves, mv)
	}

	pk := domain.Picking{
		ID:             pickingID,
		Name:           fmt.Sprintf("WH/OUT/%05d", pickingID),
		Origin:         origin,
		PickingType:    domain.PickingOutgoing,
		LocationID:     1,
		LocationDestID: 2,
		State:          domain.StateAssigned,
		ScheduledDate:  now,
		Moves:          moves,
	}
	m.pickings[pickingID] = pk
	return pk, nil
}

func (m *MemoryRepository) ReleaseLines(_ context.Context, sku string, qty float64, origin string) error {
	m.mu.Lock()
	defer m.mu.Unlock()

	key := strings.ToUpper(strings.TrimSpace(sku))
	p, ok := m.products[key]
	if !ok {
		return domain.ErrNotFound
	}
	q := m.quants[p.ID]
	release := math.Min(q.ReservedQuantity, qty)
	q.ReservedQuantity = math.Max(0, q.ReservedQuantity-release)
	q.AvailableQuantity = math.Max(0, q.Quantity-q.ReservedQuantity)
	q.UpdatedAt = time.Now().UTC()
	m.quants[p.ID] = q

	if origin != "" {
		for id, pk := range m.pickings {
			if pk.Origin == origin && pk.State != domain.StateDone && pk.State != domain.StateCancel {
				for i := range pk.Moves {
					if strings.EqualFold(pk.Moves[i].SKU, sku) {
						pk.Moves[i].ReservedQty = math.Max(0, pk.Moves[i].ReservedQty-release)
						pk.Moves[i].State = domain.StateCancel
					}
				}
				pk.State = domain.StateCancel
				m.pickings[id] = pk
			}
		}
	}
	return nil
}

func (m *MemoryRepository) ReleaseByOrigin(_ context.Context, origin string) (domain.Picking, error) {
	m.mu.Lock()
	defer m.mu.Unlock()

	now := time.Now().UTC()
	var matched domain.Picking
	found := false
	for id, pk := range m.pickings {
		if pk.Origin != origin {
			continue
		}
		found = true
		if pk.State == domain.StateDone {
			return domain.Picking{}, domain.ErrInvalidState
		}
		if pk.State == domain.StateCancel {
			return pk, nil
		}
		for i := range pk.Moves {
			mv := &pk.Moves[i]
			if mv.State != domain.StateDone && mv.ReservedQty > 0 {
				q := m.quants[mv.ProductID]
				q.ReservedQuantity = math.Max(0, q.ReservedQuantity-mv.ReservedQty)
				q.AvailableQuantity = math.Max(0, q.Quantity-q.ReservedQuantity)
				q.UpdatedAt = now
				m.quants[mv.ProductID] = q
				mv.ReservedQty = 0
			}
			mv.State = domain.StateCancel
		}
		pk.State = domain.StateCancel
		m.pickings[id] = pk
		matched = pk
	}
	if !found {
		return domain.Picking{}, domain.ErrNotFound
	}
	return matched, nil
}

func (m *MemoryRepository) ListPickings(_ context.Context, origin string) ([]domain.Picking, error) {
	m.mu.RLock()
	defer m.mu.RUnlock()

	out := make([]domain.Picking, 0, len(m.pickings))
	for _, pk := range m.pickings {
		if origin != "" && pk.Origin != origin {
			continue
		}
		out = append(out, pk)
	}
	sort.Slice(out, func(i, j int) bool { return out[i].ID > out[j].ID })
	return out, nil
}

func (m *MemoryRepository) CreatePicking(_ context.Context, in domain.CreatePickingInput) (domain.Picking, error) {
	if in.PickingType == domain.PickingOutgoing {
		return m.ReserveLines(context.Background(), in.Origin, in.Lines)
	}
	m.mu.Lock()
	defer m.mu.Unlock()

	now := time.Now().UTC()
	pickingID := m.nextPickingID
	m.nextPickingID++
	prefix := "IN"
	src, dst := int64(3), int64(1)
	if in.PickingType == domain.PickingInternal {
		prefix = "INT"
		src, dst = 1, 1
	}
	moves := make([]domain.Move, 0, len(in.Lines))
	for _, l := range in.Lines {
		p, ok := m.products[strings.ToUpper(strings.TrimSpace(l.SKU))]
		if !ok {
			return domain.Picking{}, domain.ErrNotFound
		}
		moves = append(moves, domain.Move{
			ID:             m.nextMoveID,
			PickingID:      pickingID,
			ProductID:      p.ID,
			SKU:            p.SKU,
			ProductName:    p.Name,
			DemandQty:      l.Qty,
			ReservedQty:    0,
			DoneQty:        0,
			LocationID:     src,
			LocationDestID: dst,
			Origin:         in.Origin,
			State:          domain.StateAssigned,
			CreatedAt:      now,
		})
		m.nextMoveID++
	}
	pk := domain.Picking{
		ID:             pickingID,
		Name:           fmt.Sprintf("WH/%s/%05d", prefix, pickingID),
		Origin:         in.Origin,
		PickingType:    in.PickingType,
		LocationID:     src,
		LocationDestID: dst,
		State:          domain.StateAssigned,
		ScheduledDate:  now,
		Moves:          moves,
	}
	m.pickings[pickingID] = pk
	return pk, nil
}

func (m *MemoryRepository) ValidatePicking(_ context.Context, pickingID int64) (domain.Picking, error) {
	m.mu.Lock()
	defer m.mu.Unlock()

	pk, ok := m.pickings[pickingID]
	if !ok {
		return domain.Picking{}, domain.ErrNotFound
	}
	if pk.State == domain.StateDone || pk.State == domain.StateCancel {
		return domain.Picking{}, domain.ErrInvalidState
	}
	now := time.Now().UTC()
	for i := range pk.Moves {
		mv := &pk.Moves[i]
		q := m.quants[mv.ProductID]
		if pk.PickingType == domain.PickingIncoming {
			q.Quantity += mv.DemandQty
			mv.DoneQty = mv.DemandQty
		} else if pk.PickingType == domain.PickingOutgoing {
			q.ReservedQuantity = math.Max(0, q.ReservedQuantity-mv.ReservedQty)
			q.Quantity = math.Max(0, q.Quantity-mv.DemandQty)
			mv.DoneQty = mv.DemandQty
			mv.ReservedQty = 0
		}
		q.AvailableQuantity = math.Max(0, q.Quantity-q.ReservedQuantity)
		q.UpdatedAt = now
		m.quants[mv.ProductID] = q
		mv.State = domain.StateDone
	}
	pk.State = domain.StateDone
	pk.DateDone = &now
	m.pickings[pickingID] = pk
	return pk, nil
}

func (m *MemoryRepository) AdjustStock(_ context.Context, in domain.AdjustmentInput) (domain.Quant, error) {
	m.mu.Lock()
	defer m.mu.Unlock()

	key := strings.ToUpper(strings.TrimSpace(in.SKU))
	p, ok := m.products[key]
	if !ok {
		return domain.Quant{}, domain.ErrNotFound
	}
	q := m.quants[p.ID]
	if in.NewQuantity < q.ReservedQuantity {
		return domain.Quant{}, domain.ErrInsufficientStock
	}
	q.Quantity = in.NewQuantity
	q.AvailableQuantity = math.Max(0, q.Quantity-q.ReservedQuantity)
	q.UpdatedAt = time.Now().UTC()
	m.quants[p.ID] = q
	return q, nil
}

func (m *MemoryRepository) ListOrderpoints(_ context.Context, onlyLowStock bool) ([]domain.Orderpoint, error) {
	m.mu.RLock()
	defer m.mu.RUnlock()

	out := make([]domain.Orderpoint, 0, len(m.orderpoints))
	for _, op := range m.orderpoints {
		key := m.productsByID[op.ProductID]
		hydrated := m.hydrateProductLocked(m.products[key])
		op.QtyOnHand = hydrated.QtyAvailable
		op.QtyForecast = hydrated.VirtualAvailable
		op.IsLowStock = hydrated.VirtualAvailable < op.ProductMinQty
		if op.IsLowStock {
			target := math.Max(op.ProductMinQty, op.ProductMaxQty)
			op.QtyToOrder = math.Max(0, target-op.QtyForecast)
		}
		if onlyLowStock && !op.IsLowStock {
			continue
		}
		out = append(out, op)
	}
	sort.Slice(out, func(i, j int) bool { return out[i].ProductID < out[j].ProductID })
	return out, nil
}

func (m *MemoryRepository) UpsertOrderpoint(_ context.Context, sku string, minQty, maxQty float64) (domain.Orderpoint, error) {
	m.mu.Lock()
	defer m.mu.Unlock()

	key := strings.ToUpper(strings.TrimSpace(sku))
	p, ok := m.products[key]
	if !ok {
		return domain.Orderpoint{}, domain.ErrNotFound
	}
	op, exists := m.orderpoints[p.ID]
	if !exists {
		op = domain.Orderpoint{
			ID:          m.nextOrderpoint,
			Name:        fmt.Sprintf("OP/%05d", m.nextOrderpoint),
			ProductID:   p.ID,
			SKU:         p.SKU,
			ProductName: p.Name,
			LocationID:  1,
			Active:      true,
		}
		m.nextOrderpoint++
	}
	op.ProductMinQty = minQty
	op.ProductMaxQty = maxQty
	m.orderpoints[p.ID] = op

	hydrated := m.hydrateProductLocked(p)
	op.QtyOnHand = hydrated.QtyAvailable
	op.QtyForecast = hydrated.VirtualAvailable
	op.IsLowStock = hydrated.VirtualAvailable < op.ProductMinQty
	if op.IsLowStock {
		op.QtyToOrder = math.Max(0, math.Max(op.ProductMinQty, op.ProductMaxQty)-op.QtyForecast)
	}
	return op, nil
}

func (m *MemoryRepository) GetIdempotency(_ context.Context, key string) (*domain.IdempotencyRecord, error) {
	m.mu.RLock()
	defer m.mu.RUnlock()

	rec, ok := m.idempotency[key]
	if !ok {
		return nil, nil
	}
	return &rec, nil
}

func (m *MemoryRepository) SaveIdempotency(_ context.Context, rec domain.IdempotencyRecord) error {
	m.mu.Lock()
	defer m.mu.Unlock()

	m.idempotency[rec.Key] = rec
	return nil
}
