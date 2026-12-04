package repository

import (
	"context"
	"encoding/json"
	"fmt"
	"math"
	"sort"
	"strings"
	"time"

	"stockly/inventory-go/internal/domain"
)

func (m *MemoryRepository) seedFullERP() {
	now := time.Now().UTC()
	wh1 := int64(1)
	wh2 := int64(2)

	m.warehouses[1] = domain.Warehouse{
		ID: 1, Code: "WH", Name: "Main Retail Warehouse",
		ReceptionSteps: "1_step", DeliverySteps: "1_step", Address: "410 Mercer St, New York, NY",
	}
	m.warehouses[2] = domain.Warehouse{
		ID: 2, Code: "WH2", Name: "West Coast Distribution Hub",
		ReceptionSteps: "2_step", DeliverySteps: "1_step", Address: "920 Howard St, San Francisco, CA",
	}

	m.locations[7] = domain.Location{ID: 7, Name: "Input", CompleteName: "WH/Input", Usage: domain.LocationInternal, WarehouseID: &wh1, RemovalStrategy: "fifo", Active: true}
	m.locations[8] = domain.Location{ID: 8, Name: "Output", CompleteName: "WH/Output", Usage: domain.LocationInternal, WarehouseID: &wh1, RemovalStrategy: "fifo", Active: true}
	loc1 := int64(1)
	m.locations[9] = domain.Location{ID: 9, Name: "Shelf-A", CompleteName: "WH/Stock/Shelf-A", Usage: domain.LocationInternal, WarehouseID: &wh1, ParentID: &loc1, RemovalStrategy: "fifo", MaxCapacity: 500, Active: true}
	m.locations[10] = domain.Location{ID: 10, Name: "Shelf-B", CompleteName: "WH/Stock/Shelf-B", Usage: domain.LocationInternal, WarehouseID: &wh1, ParentID: &loc1, RemovalStrategy: "fefo", MaxCapacity: 350, Active: true}
	m.locations[11] = domain.Location{ID: 11, Name: "Input", CompleteName: "WH2/Input", Usage: domain.LocationInternal, WarehouseID: &wh2, RemovalStrategy: "fifo", Active: true}
	m.locations[12] = domain.Location{ID: 12, Name: "Transit", CompleteName: "Virtual/Transit", Usage: domain.LocationView, RemovalStrategy: "fifo", Active: true}

	// Units of Measure
	m.uoms[1] = domain.UnitOfMeasure{ID: 1, Name: "Units", Category: "Unit", UoMType: "reference", Ratio: 1, Active: true}
	m.uoms[2] = domain.UnitOfMeasure{ID: 2, Name: "Dozen", Category: "Unit", UoMType: "bigger", Ratio: 12, Active: true}
	m.uoms[3] = domain.UnitOfMeasure{ID: 3, Name: "Box of 24", Category: "Unit", UoMType: "bigger", Ratio: 24, Active: true}
	m.uoms[4] = domain.UnitOfMeasure{ID: 4, Name: "kg", Category: "Weight", UoMType: "reference", Ratio: 1, Active: true}
	m.uoms[5] = domain.UnitOfMeasure{ID: 5, Name: "g", Category: "Weight", UoMType: "smaller", Ratio: 1000, Active: true}
	m.uoms[6] = domain.UnitOfMeasure{ID: 6, Name: "m", Category: "Length", UoMType: "reference", Ratio: 1, Active: true}

	// Attributes
	m.attributes[1] = domain.ProductAttribute{
		ID: 1, Name: "Finish", CreateMode: "always",
		Values: []domain.ProductAttributeValue{
			{ID: 1, AttributeID: 1, Name: "Pink", HTMLColor: "#E8DAE0"},
			{ID: 2, AttributeID: 1, Name: "Black", HTMLColor: "#1E232B"},
			{ID: 3, AttributeID: 1, Name: "White", HTMLColor: "#FBFBFB"},
			{ID: 4, AttributeID: 1, Name: "Silver", HTMLColor: "#D9D9D9"},
			{ID: 5, AttributeID: 1, Name: "Blue", HTMLColor: "#4990C2"},
			{ID: 6, AttributeID: 1, Name: "Yellow", HTMLColor: "#EED723"},
			{ID: 7, AttributeID: 1, Name: "Orange", HTMLColor: "#F9423A"},
			{ID: 8, AttributeID: 1, Name: "Turquoise", HTMLColor: "#009E92"},
			{ID: 9, AttributeID: 1, Name: "Light Green", HTMLColor: "#ABC4C0"},
			{ID: 10, AttributeID: 1, Name: "Dark Grey", HTMLColor: "#2F3234"},
		},
	}
	m.attributes[2] = domain.ProductAttribute{
		ID: 2, Name: "Capacity", CreateMode: "always",
		Values: []domain.ProductAttributeValue{
			{ID: 11, AttributeID: 2, Name: "8+128GB"},
			{ID: 12, AttributeID: 2, Name: "12+256GB"},
			{ID: 13, AttributeID: 2, Name: "16+512GB"},
		},
	}
	m.attributes[3] = domain.ProductAttribute{
		ID: 3, Name: "Plug / Region", CreateMode: "always",
		Values: []domain.ProductAttributeValue{
			{ID: 14, AttributeID: 3, Name: "UK 3-Pin"},
			{ID: 15, AttributeID: 3, Name: "US / Type-A"},
			{ID: 16, AttributeID: 3, Name: "EU / Type-C"},
		},
	}
	m.attributes[4] = domain.ProductAttribute{
		ID: 4, Name: "Band / Fit", CreateMode: "always",
		Values: []domain.ProductAttributeValue{
			{ID: 17, AttributeID: 4, Name: "Liquid Silicone"},
			{ID: 18, AttributeID: 4, Name: "Fluoroelastomer"},
			{ID: 19, AttributeID: 4, Name: "Open-Wear Titanium"},
		},
	}

	// Putaway & Routes
	cat3 := int64(3)
	m.putawayRules[1] = domain.PutawayRule{
		ID: 1, LocationInID: 7, LocationInName: "WH/Input", CategoryID: &cat3, CategoryName: "Audio",
		LocationOutID: 9, LocationOutName: "WH/Stock/Shelf-A", Active: true,
	}
	m.routes[1] = domain.StockRoute{
		ID: 1, Name: "Buy & Receive into Stock", Active: true,
		Rules: []domain.StockRule{
			{ID: 1, RouteID: 1, Name: "Vendors -> WH/Stock", Action: "buy", LocationSrcID: 3, LocationSrcName: "Partners/Vendors", LocationDestID: 1, LocationDestName: "WH/Stock", Sequence: 1},
		},
	}
	m.routes[2] = domain.StockRoute{
		ID: 2, Name: "WH -> WH2 Inter-Warehouse Transit", Active: true,
		Rules: []domain.StockRule{
			{ID: 2, RouteID: 2, Name: "WH/Stock -> WH2/Stock", Action: "push", LocationSrcID: 1, LocationSrcName: "WH/Stock", LocationDestID: 5, LocationDestName: "WH2/Stock", Sequence: 1},
		},
	}

	// Package Types
	m.packageTypes[1] = domain.StockPackageType{ID: 1, Name: "Device Master Carton", MaxWeight: 25, Width: 40, Length: 60, Height: 30}
	m.packageTypes[2] = domain.StockPackageType{ID: 2, Name: "Euro Pallet", MaxWeight: 800, Width: 80, Length: 120, Height: 145}

	// Initial Valuation Layers
	for _, p := range m.products {
		q := m.quants[p.ID]
		if q.Quantity > 0 {
			m.valuations = append(m.valuations, domain.ValuationLayer{
				ID:          m.nextValuationID,
				ProductID:   p.ID,
				SKU:         p.SKU,
				ProductName: p.Name,
				Quantity:    q.Quantity,
				UnitCost:    p.StandardPrice,
				Value:       math.Round(q.Quantity*p.StandardPrice*100) / 100,
				Method:      "avco",
				Reference:   "OPENING-BALANCE",
				CreatedAt:   now,
			})
			m.nextValuationID++
		}
	}
}

func (m *MemoryRepository) locNameLocked(locID int64) string {
	if l, ok := m.locations[locID]; ok {
		return l.CompleteName
	}
	return fmt.Sprintf("LOC-%d", locID)
}

func (m *MemoryRepository) getLocQuantLocked(prodID, locID int64) domain.Quant {
	if locID == 1 || locID == 0 {
		if q, ok := m.quants[prodID]; ok {
			return q
		}
		key := m.productsByID[prodID]
		p := m.products[key]
		return domain.Quant{
			ID:           m.nextQuantID,
			ProductID:    prodID,
			SKU:          p.SKU,
			ProductName:  p.Name,
			LocationID:   1,
			LocationName: m.locNameLocked(1),
			InDate:       time.Now().UTC(),
			UpdatedAt:    time.Now().UTC(),
		}
	}
	k := fmt.Sprintf("%d:%d", prodID, locID)
	if q, ok := m.locQuants[k]; ok {
		return q
	}
	key := m.productsByID[prodID]
	p := m.products[key]
	m.nextQuantID++
	return domain.Quant{
		ID:           m.nextQuantID,
		ProductID:    prodID,
		SKU:          p.SKU,
		ProductName:  p.Name,
		LocationID:   locID,
		LocationName: m.locNameLocked(locID),
		InDate:       time.Now().UTC(),
		UpdatedAt:    time.Now().UTC(),
	}
}

func (m *MemoryRepository) setLocQuantLocked(q domain.Quant) {
	if q.LocationID == 1 || q.LocationID == 0 {
		q.LocationID = 1
		q.LocationName = m.locNameLocked(1)
		m.quants[q.ProductID] = q
		return
	}
	q.LocationName = m.locNameLocked(q.LocationID)
	m.locQuants[fmt.Sprintf("%d:%d", q.ProductID, q.LocationID)] = q
}

func (m *MemoryRepository) ValidatePickingWithInput(_ context.Context, pickingID int64, in domain.ValidatePickingInput) (domain.Picking, error) {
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
	var backorderLines []domain.ReservationLine

	// Pre-check stock availability on internal & outgoing transfers
	for _, mv := range pk.Moves {
		doneQty := mv.DemandQty
		if qOverride, ok := in.LineDoneQty[mv.ID]; ok {
			doneQty = math.Max(0, math.Min(mv.DemandQty, qOverride))
		}
		if doneQty == 0 {
			continue
		}
		if pk.PickingType == domain.PickingInternal || pk.PickingType == domain.PickingOutgoing {
			srcID := mv.LocationID
			if srcID == 0 {
				srcID = pk.LocationID
			}
			sq := m.getLocQuantLocked(mv.ProductID, srcID)
			avail := sq.Quantity
			if pk.PickingType == domain.PickingInternal {
				avail = math.Max(0, sq.Quantity-sq.ReservedQuantity)
			}
			if avail < doneQty-1e-6 {
				return domain.Picking{}, domain.ErrInsufficientStock
			}
		}
	}

	for i := range pk.Moves {
		mv := &pk.Moves[i]
		doneQty := mv.DemandQty
		if qOverride, ok := in.LineDoneQty[mv.ID]; ok {
			doneQty = math.Max(0, math.Min(mv.DemandQty, qOverride))
		}
		remQty := mv.DemandQty - doneQty
		if remQty > 0.0001 && in.CreateBackorder {
			backorderLines = append(backorderLines, domain.ReservationLine{
				SKU: mv.SKU, Qty: remQty, LotID: mv.LotID, PackageID: mv.PackageID,
			})
		}

		srcID := mv.LocationID
		if srcID == 0 {
			srcID = pk.LocationID
		}
		dstID := mv.LocationDestID
		if dstID == 0 {
			dstID = pk.LocationDestID
		}
		prod := m.products[strings.ToUpper(mv.SKU)]

		if pk.PickingType == domain.PickingIncoming {
			for _, pr := range m.putawayRules {
				if !pr.Active || pr.LocationInID != dstID {
					continue
				}
				if pr.ProductID != nil && *pr.ProductID == mv.ProductID {
					dstID = pr.LocationOutID
					break
				}
				if pr.CategoryID != nil && *pr.CategoryID == prod.CategoryID {
					dstID = pr.LocationOutID
					break
				}
			}
			dq := m.getLocQuantLocked(mv.ProductID, dstID)
			dq.Quantity += doneQty
			dq.AvailableQuantity = math.Max(0, dq.Quantity-dq.ReservedQuantity)
			dq.UpdatedAt = now
			m.setLocQuantLocked(dq)

			if doneQty > 0 {
				m.valuations = append(m.valuations, domain.ValuationLayer{
					ID:          m.nextValuationID,
					ProductID:   mv.ProductID,
					SKU:         mv.SKU,
					ProductName: mv.ProductName,
					Quantity:    doneQty,
					UnitCost:    prod.StandardPrice,
					Value:       math.Round(doneQty*prod.StandardPrice*100) / 100,
					Method:      "avco",
					Reference:   pk.Name,
					CreatedAt:   now,
				})
				m.nextValuationID++
			}
		} else if pk.PickingType == domain.PickingOutgoing {
			sq := m.getLocQuantLocked(mv.ProductID, srcID)
			sq.ReservedQuantity = math.Max(0, sq.ReservedQuantity-mv.ReservedQty)
			sq.Quantity = math.Max(0, sq.Quantity-doneQty)
			sq.AvailableQuantity = math.Max(0, sq.Quantity-sq.ReservedQuantity)
			sq.UpdatedAt = now
			m.setLocQuantLocked(sq)
			mv.ReservedQty = 0
			if doneQty > 0 {
				m.valuations = append(m.valuations, domain.ValuationLayer{
					ID:          m.nextValuationID,
					ProductID:   mv.ProductID,
					SKU:         mv.SKU,
					ProductName: mv.ProductName,
					Quantity:    -doneQty,
					UnitCost:    prod.StandardPrice,
					Value:       math.Round(-doneQty*prod.StandardPrice*100) / 100,
					Method:      "avco",
					Reference:   pk.Name,
					CreatedAt:   now,
				})
				m.nextValuationID++
			}
		} else if pk.PickingType == domain.PickingInternal {
			sq := m.getLocQuantLocked(mv.ProductID, srcID)
			sq.Quantity = math.Max(0, sq.Quantity-doneQty)
			sq.AvailableQuantity = math.Max(0, sq.Quantity-sq.ReservedQuantity)
			sq.UpdatedAt = now
			m.setLocQuantLocked(sq)

			dq := m.getLocQuantLocked(mv.ProductID, dstID)
			dq.Quantity += doneQty
			dq.AvailableQuantity = math.Max(0, dq.Quantity-dq.ReservedQuantity)
			dq.UpdatedAt = now
			m.setLocQuantLocked(dq)
		}

		mv.LocationDestID = dstID
		mv.LocationDestName = m.locNameLocked(dstID)
		mv.DoneQty = doneQty
		mv.State = domain.StateDone
	}

	pk.State = domain.StateDone
	pk.DateDone = &now
	m.pickings[pickingID] = pk

	if len(backorderLines) > 0 {
		boID := m.nextPickingID
		m.nextPickingID++
		prefix := "IN"
		if pk.PickingType == domain.PickingOutgoing {
			prefix = "OUT"
		} else if pk.PickingType == domain.PickingInternal {
			prefix = "INT"
		}
		var boMoves []domain.Move
		for _, bl := range backorderLines {
			p := m.products[strings.ToUpper(bl.SKU)]
			boMoves = append(boMoves, domain.Move{
				ID: m.nextMoveID, PickingID: boID, ProductID: p.ID, SKU: p.SKU, ProductName: p.Name,
				DemandQty: bl.Qty, LocationID: pk.LocationID, LocationName: pk.LocationName,
				LocationDestID: pk.LocationDestID, LocationDestName: pk.LocationDestName,
				Origin: pk.Origin, State: domain.StateAssigned, CreatedAt: now,
			})
			m.nextMoveID++
		}
		parentID := pk.ID
		m.pickings[boID] = domain.Picking{
			ID: boID, Name: fmt.Sprintf("WH/%s/%05d", prefix, boID), Origin: pk.Origin,
			PickingType: pk.PickingType, LocationID: pk.LocationID, LocationName: pk.LocationName,
			LocationDestID: pk.LocationDestID, LocationDestName: pk.LocationDestName,
			PartnerName: pk.PartnerName, Priority: pk.Priority, BackorderID: &parentID,
			State: domain.StateAssigned, ScheduledDate: now, Moves: boMoves,
		}
	}

	return pk, nil
}

func (m *MemoryRepository) CheckPickingAvailability(_ context.Context, pickingID int64) (domain.Picking, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	pk, ok := m.pickings[pickingID]
	if !ok {
		return domain.Picking{}, domain.ErrNotFound
	}
	if pk.State == domain.StateDone || pk.State == domain.StateCancel {
		return domain.Picking{}, domain.ErrInvalidState
	}
	allAvail := true
	anyAvail := false
	for i := range pk.Moves {
		mv := &pk.Moves[i]
		sq := m.getLocQuantLocked(mv.ProductID, mv.LocationID)
		avail := math.Max(0, sq.Quantity-sq.ReservedQuantity)
		if avail >= mv.DemandQty {
			mv.State = domain.StateAssigned
			anyAvail = true
		} else if avail > 0 {
			mv.State = domain.StatePartial
			anyAvail = true
			allAvail = false
		} else {
			mv.State = domain.StateWaiting
			allAvail = false
		}
	}
	if allAvail {
		pk.State = domain.StateAssigned
	} else if anyAvail {
		pk.State = domain.StatePartial
	} else {
		pk.State = domain.StateWaiting
	}
	m.pickings[pickingID] = pk
	return pk, nil
}

func (m *MemoryRepository) CancelPicking(_ context.Context, pickingID int64) (domain.Picking, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	pk, ok := m.pickings[pickingID]
	if !ok {
		return domain.Picking{}, domain.ErrNotFound
	}
	if pk.State == domain.StateDone {
		return domain.Picking{}, domain.ErrInvalidState
	}
	for i := range pk.Moves {
		mv := &pk.Moves[i]
		if mv.ReservedQty > 0 {
			sq := m.getLocQuantLocked(mv.ProductID, mv.LocationID)
			sq.ReservedQuantity = math.Max(0, sq.ReservedQuantity-mv.ReservedQty)
			sq.AvailableQuantity = math.Max(0, sq.Quantity-sq.ReservedQuantity)
			m.setLocQuantLocked(sq)
			mv.ReservedQty = 0
		}
		mv.State = domain.StateCancel
	}
	pk.State = domain.StateCancel
	m.pickings[pickingID] = pk
	return pk, nil
}

func (m *MemoryRepository) ListMoves(_ context.Context, sku string, locationID int64, state string) ([]domain.Move, error) {
	m.mu.RLock()
	defer m.mu.RUnlock()
	var out []domain.Move
	for _, pk := range m.pickings {
		for _, mv := range pk.Moves {
			if sku != "" && !strings.EqualFold(mv.SKU, strings.TrimSpace(sku)) {
				continue
			}
			if locationID > 0 && mv.LocationID != locationID && mv.LocationDestID != locationID {
				continue
			}
			if state != "" && string(mv.State) != state {
				continue
			}
			mv.LocationName = m.locNameLocked(mv.LocationID)
			mv.LocationDestName = m.locNameLocked(mv.LocationDestID)
			out = append(out, mv)
		}
	}
	sort.Slice(out, func(i, j int) bool { return out[i].ID > out[j].ID })
	return out, nil
}

func (m *MemoryRepository) ListPutawayRules(_ context.Context) ([]domain.PutawayRule, error) {
	m.mu.RLock()
	defer m.mu.RUnlock()
	out := make([]domain.PutawayRule, 0, len(m.putawayRules))
	for _, pr := range m.putawayRules {
		out = append(out, pr)
	}
	sort.Slice(out, func(i, j int) bool { return out[i].ID < out[j].ID })
	return out, nil
}

func (m *MemoryRepository) CreatePutawayRule(_ context.Context, in domain.CreatePutawayRuleInput) (domain.PutawayRule, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	if in.LocationInID <= 0 || in.LocationOutID <= 0 || in.LocationInID == in.LocationOutID {
		return domain.PutawayRule{}, domain.ErrInvalidInput
	}
	pr := domain.PutawayRule{
		ID:              m.nextPutawayID,
		LocationInID:    in.LocationInID,
		LocationInName:  m.locNameLocked(in.LocationInID),
		LocationOutID:   in.LocationOutID,
		LocationOutName: m.locNameLocked(in.LocationOutID),
		CategoryID:      in.CategoryID,
		Active:          true,
	}
	if s := strings.TrimSpace(in.SKU); s != "" {
		p, ok := m.products[strings.ToUpper(s)]
		if !ok {
			return domain.PutawayRule{}, domain.ErrNotFound
		}
		pr.ProductID = &p.ID
		pr.SKU = p.SKU
	}
	if in.CategoryID != nil {
		if cat, ok := m.categories[*in.CategoryID]; ok {
			pr.CategoryName = cat.Name
		}
	}
	m.nextPutawayID++
	m.putawayRules[pr.ID] = pr
	return pr, nil
}

func (m *MemoryRepository) DeletePutawayRule(_ context.Context, id int64) error {
	m.mu.Lock()
	defer m.mu.Unlock()
	if _, ok := m.putawayRules[id]; !ok {
		return domain.ErrNotFound
	}
	delete(m.putawayRules, id)
	return nil
}

func (m *MemoryRepository) ListRoutes(_ context.Context) ([]domain.StockRoute, error) {
	m.mu.RLock()
	defer m.mu.RUnlock()
	out := make([]domain.StockRoute, 0, len(m.routes))
	for _, r := range m.routes {
		out = append(out, r)
	}
	sort.Slice(out, func(i, j int) bool { return out[i].ID < out[j].ID })
	return out, nil
}

func (m *MemoryRepository) CreateRoute(_ context.Context, in domain.CreateRouteInput) (domain.StockRoute, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	if strings.TrimSpace(in.Name) == "" {
		return domain.StockRoute{}, domain.ErrInvalidInput
	}
	id := m.nextRouteID
	m.nextRouteID++
	var rules []domain.StockRule
	for idx, ri := range in.Rules {
		seq := ri.Sequence
		if seq == 0 {
			seq = idx + 1
		}
		rules = append(rules, domain.StockRule{
			ID:               m.nextStockRuleID,
			RouteID:          id,
			Name:             ri.Name,
			Action:           ri.Action,
			LocationSrcID:    ri.LocationSrcID,
			LocationSrcName:  m.locNameLocked(ri.LocationSrcID),
			LocationDestID:   ri.LocationDestID,
			LocationDestName: m.locNameLocked(ri.LocationDestID),
			Sequence:         seq,
		})
		m.nextStockRuleID++
	}
	rt := domain.StockRoute{ID: id, Name: strings.TrimSpace(in.Name), Active: true, Rules: rules}
	m.routes[id] = rt
	return rt, nil
}

func (m *MemoryRepository) ListPackageTypes(_ context.Context) ([]domain.StockPackageType, error) {
	m.mu.RLock()
	defer m.mu.RUnlock()
	out := make([]domain.StockPackageType, 0, len(m.packageTypes))
	for _, pt := range m.packageTypes {
		out = append(out, pt)
	}
	sort.Slice(out, func(i, j int) bool { return out[i].ID < out[j].ID })
	return out, nil
}

func (m *MemoryRepository) CreatePackageType(_ context.Context, in domain.CreatePackageTypeInput) (domain.StockPackageType, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	if strings.TrimSpace(in.Name) == "" {
		return domain.StockPackageType{}, domain.ErrInvalidInput
	}
	id := m.nextPkgTypeID
	m.nextPkgTypeID++
	pt := domain.StockPackageType{
		ID: id, Name: strings.TrimSpace(in.Name), MaxWeight: in.MaxWeight, Width: in.Width, Length: in.Length, Height: in.Height,
	}
	m.packageTypes[id] = pt
	return pt, nil
}

func (m *MemoryRepository) ListPackages(_ context.Context, locationID int64) ([]domain.StockPackage, error) {
	m.mu.RLock()
	defer m.mu.RUnlock()
	out := make([]domain.StockPackage, 0, len(m.packages))
	for _, pkg := range m.packages {
		if locationID > 0 && pkg.LocationID != locationID {
			continue
		}
		out = append(out, pkg)
	}
	sort.Slice(out, func(i, j int) bool { return out[i].ID > out[j].ID })
	return out, nil
}

func (m *MemoryRepository) CreatePackage(_ context.Context, in domain.CreatePackageInput) (domain.StockPackage, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	locID := in.LocationID
	if locID == 0 {
		locID = 1
	}
	id := m.nextPkgID
	m.nextPkgID++
	name := strings.TrimSpace(in.Name)
	if name == "" {
		name = fmt.Sprintf("PACK%05d", id)
	}
	var typeName string
	if in.PackageTypeID != nil {
		if pt, ok := m.packageTypes[*in.PackageTypeID]; ok {
			typeName = pt.Name
		}
	}
	var contents []domain.PackageContent
	if s := strings.TrimSpace(in.SKU); s != "" && in.Quantity > 0 {
		p, ok := m.products[strings.ToUpper(s)]
		if !ok {
			return domain.StockPackage{}, domain.ErrNotFound
		}
		contents = append(contents, domain.PackageContent{SKU: p.SKU, ProductName: p.Name, Quantity: in.Quantity})
	}
	pkg := domain.StockPackage{
		ID: id, Name: name, PackageTypeID: in.PackageTypeID, TypeName: typeName,
		LocationID: locID, LocationName: m.locNameLocked(locID), Weight: in.Weight,
		Contents: contents, CreatedAt: time.Now().UTC(),
	}
	m.packages[id] = pkg
	return pkg, nil
}

func (m *MemoryRepository) MovePackage(_ context.Context, id, locationDestID int64) (domain.StockPackage, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	pkg, ok := m.packages[id]
	if !ok {
		return domain.StockPackage{}, domain.ErrNotFound
	}
	if _, ok := m.locations[locationDestID]; !ok {
		return domain.StockPackage{}, domain.ErrNotFound
	}
	pkg.LocationID = locationDestID
	pkg.LocationName = m.locNameLocked(locationDestID)
	m.packages[id] = pkg
	return pkg, nil
}

func (m *MemoryRepository) ListBatches(_ context.Context, state string) ([]domain.PickingBatch, error) {
	m.mu.RLock()
	defer m.mu.RUnlock()
	out := make([]domain.PickingBatch, 0, len(m.batches))
	for _, b := range m.batches {
		if state != "" && b.State != state {
			continue
		}
		var hydrated []domain.Picking
		for _, pid := range b.PickingIDs {
			if pk, ok := m.pickings[pid]; ok {
				hydrated = append(hydrated, pk)
			}
		}
		b.Pickings = hydrated
		out = append(out, b)
	}
	sort.Slice(out, func(i, j int) bool { return out[i].ID > out[j].ID })
	return out, nil
}

func (m *MemoryRepository) CreateBatch(_ context.Context, in domain.CreateBatchInput) (domain.PickingBatch, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	if len(in.PickingIDs) == 0 {
		return domain.PickingBatch{}, domain.ErrInvalidInput
	}
	id := m.nextBatchID
	m.nextBatchID++
	name := strings.TrimSpace(in.Name)
	if name == "" {
		name = fmt.Sprintf("BATCH/%05d", id)
	}
	b := domain.PickingBatch{
		ID: id, Name: name, State: "in_progress", UserName: strings.TrimSpace(in.UserName),
		PickingIDs: in.PickingIDs, CreatedAt: time.Now().UTC(),
	}
	m.batches[id] = b
	for _, pid := range in.PickingIDs {
		if pk, ok := m.pickings[pid]; ok {
			bid := id
			pk.BatchID = &bid
			m.pickings[pid] = pk
		}
	}
	return b, nil
}

func (m *MemoryRepository) ValidateBatch(ctx context.Context, id int64) (domain.PickingBatch, error) {
	m.mu.RLock()
	b, ok := m.batches[id]
	m.mu.RUnlock()
	if !ok {
		return domain.PickingBatch{}, domain.ErrNotFound
	}
	for _, pid := range b.PickingIDs {
		m.mu.RLock()
		pk, exists := m.pickings[pid]
		m.mu.RUnlock()
		if exists && pk.State != domain.StateDone && pk.State != domain.StateCancel {
			if _, err := m.ValidatePickingWithInput(ctx, pid, domain.ValidatePickingInput{}); err != nil {
				return domain.PickingBatch{}, err
			}
		}
	}
	m.mu.Lock()
	b.State = "done"
	m.batches[id] = b
	m.mu.Unlock()
	return b, nil
}

func (m *MemoryRepository) ListValuationLayers(_ context.Context, sku string) ([]domain.ValuationLayer, error) {
	m.mu.RLock()
	defer m.mu.RUnlock()
	var out []domain.ValuationLayer
	for _, v := range m.valuations {
		if sku != "" && !strings.EqualFold(v.SKU, strings.TrimSpace(sku)) {
			continue
		}
		out = append(out, v)
	}
	sort.Slice(out, func(i, j int) bool { return out[i].ID > out[j].ID })
	return out, nil
}

func (m *MemoryRepository) ListLandedCosts(_ context.Context) ([]domain.LandedCost, error) {
	m.mu.RLock()
	defer m.mu.RUnlock()
	out := make([]domain.LandedCost, 0, len(m.landedCosts))
	for _, lc := range m.landedCosts {
		out = append(out, lc)
	}
	sort.Slice(out, func(i, j int) bool { return out[i].ID > out[j].ID })
	return out, nil
}

func (m *MemoryRepository) CreateLandedCost(_ context.Context, in domain.CreateLandedCostInput) (domain.LandedCost, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	pk, ok := m.pickings[in.PickingID]
	if !ok {
		return domain.LandedCost{}, domain.ErrNotFound
	}
	if len(in.Lines) == 0 || len(pk.Moves) == 0 {
		return domain.LandedCost{}, domain.ErrInvalidInput
	}
	var totalCost float64
	for _, l := range in.Lines {
		totalCost += l.Amount
	}
	method := in.SplitMethod
	if method == "" {
		method = "equal"
	}
	id := m.nextLandedCostID
	m.nextLandedCostID++
	now := time.Now().UTC()
	lc := domain.LandedCost{
		ID: id, Name: fmt.Sprintf("LC/%05d", id), PickingID: pk.ID, PickingRef: pk.Name,
		SplitMethod: method, TotalCost: math.Round(totalCost*100) / 100, Lines: in.Lines,
		State: "posted", CreatedAt: now,
	}
	m.landedCosts[id] = lc

	var totalUnits float64
	for _, mv := range pk.Moves {
		totalUnits += math.Max(1, mv.DemandQty)
	}
	for _, mv := range pk.Moves {
		share := totalCost / float64(len(pk.Moves))
		if method == "by_quantity" && totalUnits > 0 {
			share = totalCost * (math.Max(1, mv.DemandQty) / totalUnits)
		}
		qty := math.Max(1, mv.DemandQty)
		m.valuations = append(m.valuations, domain.ValuationLayer{
			ID: m.nextValuationID, ProductID: mv.ProductID, SKU: mv.SKU, ProductName: mv.ProductName,
			Quantity: 0, UnitCost: math.Round((share/qty)*100) / 100, Value: math.Round(share*100) / 100,
			Method: "landed", Reference: lc.Name, CreatedAt: now,
		})
		m.nextValuationID++
	}
	return lc, nil
}

func (m *MemoryRepository) GetStockForecast(_ context.Context, sku string) (domain.StockForecast, error) {
	m.mu.RLock()
	defer m.mu.RUnlock()
	p, ok := m.products[strings.ToUpper(strings.TrimSpace(sku))]
	if !ok {
		return domain.StockForecast{}, domain.ErrNotFound
	}
	hp := m.hydrateProductLocked(p)
	running := hp.QtyAvailable
	var entries []domain.ForecastEntry
	var moves []domain.Move
	for _, pk := range m.pickings {
		if pk.State == domain.StateDone || pk.State == domain.StateCancel {
			continue
		}
		for _, mv := range pk.Moves {
			if mv.ProductID != p.ID {
				continue
			}
			mv.CreatedAt = pk.ScheduledDate
			if pk.PickingType == domain.PickingIncoming {
				mv.Origin = "in:" + pk.Name
			} else if pk.PickingType == domain.PickingOutgoing {
				mv.Origin = "out:" + pk.Name
			} else {
				continue
			}
			moves = append(moves, mv)
		}
	}
	sort.Slice(moves, func(i, j int) bool { return moves[i].CreatedAt.Before(moves[j].CreatedAt) })
	for _, mv := range moves {
		dir := "in"
		delta := mv.DemandQty
		ref := strings.TrimPrefix(mv.Origin, "in:")
		if strings.HasPrefix(mv.Origin, "out:") {
			dir = "out"
			delta = -mv.DemandQty
			ref = strings.TrimPrefix(mv.Origin, "out:")
		}
		running += delta
		entries = append(entries, domain.ForecastEntry{
			DocumentType: "picking", Reference: ref, Direction: dir,
			Quantity: mv.DemandQty, ScheduledAt: mv.CreatedAt, RunningQty: running,
		})
	}
	return domain.StockForecast{
		SKU: hp.SKU, ProductName: hp.Name, OnHand: hp.QtyAvailable,
		Incoming: hp.IncomingQty, Outgoing: hp.OutgoingQty, Forecasted: hp.VirtualAvailable,
		Entries: entries,
	}, nil
}

func (m *MemoryRepository) ListUoMs(_ context.Context) ([]domain.UnitOfMeasure, error) {
	m.mu.RLock()
	defer m.mu.RUnlock()
	out := make([]domain.UnitOfMeasure, 0, len(m.uoms))
	for _, u := range m.uoms {
		out = append(out, u)
	}
	sort.Slice(out, func(i, j int) bool { return out[i].ID < out[j].ID })
	return out, nil
}

func (m *MemoryRepository) CreateUoM(_ context.Context, in domain.CreateUoMInput) (domain.UnitOfMeasure, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	if strings.TrimSpace(in.Name) == "" || in.Ratio <= 0 {
		return domain.UnitOfMeasure{}, domain.ErrInvalidInput
	}
	id := m.nextUoMID
	m.nextUoMID++
	u := domain.UnitOfMeasure{
		ID: id, Name: strings.TrimSpace(in.Name), Category: strings.TrimSpace(in.Category),
		UoMType: in.UoMType, Ratio: in.Ratio, Active: true,
	}
	if u.Category == "" {
		u.Category = "Unit"
	}
	if u.UoMType == "" {
		u.UoMType = "reference"
	}
	m.uoms[id] = u
	return u, nil
}

func (m *MemoryRepository) ListAttributes(_ context.Context) ([]domain.ProductAttribute, error) {
	m.mu.RLock()
	defer m.mu.RUnlock()
	out := make([]domain.ProductAttribute, 0, len(m.attributes))
	for _, a := range m.attributes {
		out = append(out, a)
	}
	sort.Slice(out, func(i, j int) bool { return out[i].ID < out[j].ID })
	return out, nil
}

func (m *MemoryRepository) CreateAttribute(_ context.Context, in domain.CreateAttributeInput) (domain.ProductAttribute, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	if strings.TrimSpace(in.Name) == "" {
		return domain.ProductAttribute{}, domain.ErrInvalidInput
	}
	id := m.nextAttrID
	m.nextAttrID++
	mode := in.CreateMode
	if mode == "" {
		mode = "always"
	}
	var vals []domain.ProductAttributeValue
	for _, v := range in.Values {
		if strings.TrimSpace(v) == "" {
			continue
		}
		vals = append(vals, domain.ProductAttributeValue{ID: m.nextAttrValID, AttributeID: id, Name: strings.TrimSpace(v)})
		m.nextAttrValID++
	}
	a := domain.ProductAttribute{ID: id, Name: strings.TrimSpace(in.Name), CreateMode: mode, Values: vals}
	m.attributes[id] = a
	return a, nil
}

func (m *MemoryRepository) CreateProductVariant(ctx context.Context, parentSKU string, in domain.CreateVariantInput) (domain.Product, error) {
	parent, err := m.GetBySKU(ctx, parentSKU)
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
	return m.CreateProduct(ctx, domain.CreateProductInput{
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

func (m *MemoryRepository) CreatePricelistWithInput(_ context.Context, in domain.CreatePricelistInput) (domain.Pricelist, error) {
	if strings.TrimSpace(in.Name) == "" {
		return domain.Pricelist{}, domain.ErrInvalidInput
	}
	curr := strings.ToUpper(strings.TrimSpace(in.Currency))
	if curr == "" {
		curr = "USD"
	}
	return m.CreatePricelist(context.Background(), strings.TrimSpace(in.Name), curr, nil)
}

func (m *MemoryRepository) AddPricelistItem(_ context.Context, pricelistID int64, in domain.CreatePricelistItemInput) (domain.PricelistItem, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	pl, ok := m.pricelists[pricelistID]
	if !ok {
		return domain.PricelistItem{}, domain.ErrNotFound
	}
	item := domain.PricelistItem{
		ID:             m.nextRuleID,
		PricelistID:    pricelistID,
		AppliedOn:      in.AppliedOn,
		CategoryID:     in.CategoryID,
		MinQuantity:    math.Max(1, in.MinQuantity),
		ComputePrice:   in.ComputePrice,
		FixedPrice:     in.FixedPrice,
		PriceDiscount:  in.PriceDiscount,
		PriceSurcharge: in.PriceSurcharge,
		PriceRound:     in.PriceRound,
		PriceMinMargin: in.PriceMinMargin,
		PriceMaxMargin: in.PriceMaxMargin,
	}
	if s := strings.TrimSpace(in.SKU); s != "" {
		p, ok := m.products[strings.ToUpper(s)]
		if !ok {
			return domain.PricelistItem{}, domain.ErrNotFound
		}
		item.ProductID = &p.ID
	}
	if in.CategoryID != nil {
		if cat, ok := m.categories[*in.CategoryID]; ok {
			item.CategoryPath = cat.ParentPath
		}
	}
	m.nextRuleID++
	pl.Items = append(pl.Items, item)
	m.pricelists[pricelistID] = pl
	return item, nil
}

func (m *MemoryRepository) ListAllProductSuppliers(_ context.Context) ([]domain.ProductSupplierInfo, error) {
	m.mu.RLock()
	defer m.mu.RUnlock()
	out := make([]domain.ProductSupplierInfo, 0, len(m.productSuppliers))
	for _, ps := range m.productSuppliers {
		if p, ok := m.products[strings.ToUpper(ps.SKU)]; ok {
			ps.ProductName = p.Name
		}
		if s, ok := m.suppliers[ps.SupplierID]; ok {
			ps.SupplierName = s.Name
		}
		out = append(out, ps)
	}
	sort.Slice(out, func(i, j int) bool { return out[i].ID < out[j].ID })
	return out, nil
}

func (m *MemoryRepository) SendPurchaseOrder(_ context.Context, id int64) (domain.PurchaseOrder, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	po, ok := m.purchaseOrders[id]
	if !ok {
		return domain.PurchaseOrder{}, domain.ErrNotFound
	}
	if po.State != domain.POStateDraft && po.State != domain.POStateSent {
		return domain.PurchaseOrder{}, domain.ErrInvalidState
	}
	po.State = domain.POStateSent
	m.purchaseOrders[id] = po
	return po, nil
}

func (m *MemoryRepository) ApprovePurchaseOrder(ctx context.Context, id int64) (domain.PurchaseOrder, error) {
	m.mu.Lock()
	po, ok := m.purchaseOrders[id]
	if !ok {
		m.mu.Unlock()
		return domain.PurchaseOrder{}, domain.ErrNotFound
	}
	if po.State != domain.POStateToApprove && po.State != domain.POStateDraft && po.State != domain.POStateSent {
		m.mu.Unlock()
		return domain.PurchaseOrder{}, domain.ErrInvalidState
	}
	po.State = domain.POStateDraft
	po.ApprovalRequired = false
	m.purchaseOrders[id] = po
	m.mu.Unlock()
	return m.ConfirmPurchaseOrder(ctx, id)
}

func (m *MemoryRepository) ReceivePurchaseOrderWithInput(ctx context.Context, id int64, in domain.ReceivePurchaseOrderInput) (domain.PurchaseOrder, error) {
	if len(in.LineQtys) == 0 {
		return m.ReceivePurchaseOrder(ctx, id)
	}
	m.mu.Lock()
	po, ok := m.purchaseOrders[id]
	if !ok {
		m.mu.Unlock()
		return domain.PurchaseOrder{}, domain.ErrNotFound
	}
	if po.State != domain.POStatePurchase {
		m.mu.Unlock()
		return domain.PurchaseOrder{}, domain.ErrInvalidState
	}
	allDone := true
	now := time.Now().UTC()
	for i := range po.Lines {
		ln := &po.Lines[i]
		rem := ln.Quantity - ln.ReceivedQty
		if rem <= 0 {
			continue
		}
		recv := rem
		if qv, ok := in.LineQtys[ln.ID]; ok {
			recv = math.Max(0, math.Min(rem, qv))
		}
		if recv > 0 {
			ln.ReceivedQty += recv
			locID := int64(1)
			for _, l := range m.locations {
				if l.WarehouseID != nil && *l.WarehouseID == po.WarehouseID && l.Usage == domain.LocationInternal {
					locID = l.ID
					break
				}
			}
			q := m.getLocQuantLocked(ln.ProductID, locID)
			q.Quantity += recv
			q.AvailableQuantity = math.Max(0, q.Quantity-q.ReservedQuantity)
			q.UpdatedAt = now
			m.setLocQuantLocked(q)
			m.valuations = append(m.valuations, domain.ValuationLayer{
				ID: m.nextValuationID, ProductID: ln.ProductID, SKU: ln.SKU, ProductName: ln.ProductName,
				Quantity: recv, UnitCost: ln.PriceUnit, Value: math.Round(recv*ln.PriceUnit*100) / 100,
				Method: "avco", Reference: po.Name, CreatedAt: now,
			})
			m.nextValuationID++
		}
		if ln.ReceivedQty+0.0001 < ln.Quantity {
			allDone = false
		}
	}
	if allDone {
		po.State = domain.POStateDone
		po.ReceiptStatus = "full"
		if po.InvoiceStatus == "" || po.InvoiceStatus == "no" {
			po.InvoiceStatus = "to_invoice"
		}
	} else {
		po.ReceiptStatus = "partial"
		po.InvoiceStatus = "to_invoice"
	}
	m.purchaseOrders[id] = po
	m.mu.Unlock()
	return po, nil
}

func (m *MemoryRepository) LockPurchaseOrder(_ context.Context, id int64, lock bool) (domain.PurchaseOrder, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	po, ok := m.purchaseOrders[id]
	if !ok {
		return domain.PurchaseOrder{}, domain.ErrNotFound
	}
	if lock {
		if po.State != domain.POStatePurchase && po.State != domain.POStateDone {
			return domain.PurchaseOrder{}, domain.ErrInvalidState
		}
		po.State = domain.POStateDone
	} else {
		if po.State == domain.POStateDone {
			po.State = domain.POStatePurchase
		}
	}
	m.purchaseOrders[id] = po
	return po, nil
}

func (m *MemoryRepository) MarkPurchaseOrderBilled(_ context.Context, id int64) (domain.PurchaseOrder, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	po, ok := m.purchaseOrders[id]
	if !ok {
		return domain.PurchaseOrder{}, domain.ErrNotFound
	}
	po.InvoiceStatus = "invoiced"
	m.purchaseOrders[id] = po
	return po, nil
}

func (m *MemoryRepository) ListPurchaseAgreements(_ context.Context) ([]domain.PurchaseAgreement, error) {
	m.mu.RLock()
	defer m.mu.RUnlock()
	out := make([]domain.PurchaseAgreement, 0, len(m.agreements))
	for _, ag := range m.agreements {
		out = append(out, ag)
	}
	sort.Slice(out, func(i, j int) bool { return out[i].ID > out[j].ID })
	return out, nil
}

func (m *MemoryRepository) CreatePurchaseAgreement(_ context.Context, in domain.CreatePurchaseAgreementInput) (domain.PurchaseAgreement, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	sup, ok := m.suppliers[in.SupplierID]
	if !ok {
		return domain.PurchaseAgreement{}, domain.ErrNotFound
	}
	if len(in.Lines) == 0 {
		return domain.PurchaseAgreement{}, domain.ErrInvalidInput
	}
	id := m.nextAgreementID
	m.nextAgreementID++
	agType := in.AgreementType
	if agType == "" {
		agType = "blanket"
	}
	var lines []domain.PurchaseAgreementLine
	for _, li := range in.Lines {
		p, ok := m.products[strings.ToUpper(strings.TrimSpace(li.SKU))]
		if !ok {
			return domain.PurchaseAgreement{}, domain.ErrNotFound
		}
		lines = append(lines, domain.PurchaseAgreementLine{
			ID: m.nextAgreeLineID, ProductID: p.ID, SKU: p.SKU, ProductName: p.Name,
			Quantity: li.Quantity, PriceUnit: li.PriceUnit,
		})
		m.nextAgreeLineID++
	}
	ag := domain.PurchaseAgreement{
		ID: id, Name: fmt.Sprintf("PA%05d", id), AgreementType: agType,
		SupplierID: sup.ID, SupplierName: sup.Name, State: "ongoing",
		StartDate: in.StartDate, EndDate: in.EndDate, Notes: in.Notes,
		Lines: lines, CreatedAt: time.Now().UTC(),
	}
	m.agreements[id] = ag
	return ag, nil
}

func (m *MemoryRepository) CreateRFQFromAgreement(ctx context.Context, id int64) (domain.PurchaseOrder, error) {
	m.mu.RLock()
	ag, ok := m.agreements[id]
	m.mu.RUnlock()
	if !ok {
		return domain.PurchaseOrder{}, domain.ErrNotFound
	}
	var lines []domain.PurchaseOrderLineInput
	for _, l := range ag.Lines {
		qty := l.Quantity - l.OrderedQty
		if qty <= 0 {
			qty = l.Quantity
		}
		lines = append(lines, domain.PurchaseOrderLineInput{SKU: l.SKU, Quantity: qty, PriceUnit: l.PriceUnit})
	}
	po, err := m.CreatePurchaseOrder(ctx, domain.CreatePurchaseOrderInput{
		SupplierID:  ag.SupplierID,
		WarehouseID: 1,
		Origin:      ag.Name,
		AgreementID: &ag.ID,
		Notes:       "Generated from agreement " + ag.Name,
		Lines:       lines,
	})
	if err != nil {
		return domain.PurchaseOrder{}, err
	}
	m.mu.Lock()
	ag = m.agreements[id]
	ag.POIDs = append(ag.POIDs, po.ID)
	m.agreements[id] = ag
	m.mu.Unlock()
	return po, nil
}

func (m *MemoryRepository) SelectTenderWinner(_ context.Context, agreementID, poID int64) (domain.PurchaseAgreement, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	ag, ok := m.agreements[agreementID]
	if !ok {
		return domain.PurchaseAgreement{}, domain.ErrNotFound
	}
	for _, pid := range ag.POIDs {
		if po, ok := m.purchaseOrders[pid]; ok {
			if pid != poID && po.State == domain.POStateDraft {
				po.State = domain.POStateCancel
				m.purchaseOrders[pid] = po
			}
		}
	}
	ag.State = "done"
	m.agreements[agreementID] = ag
	return ag, nil
}

var _ = json.Marshal
