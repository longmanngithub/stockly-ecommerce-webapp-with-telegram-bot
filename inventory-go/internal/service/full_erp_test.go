package service

import (
	"context"
	"testing"

	"stockly/inventory-go/internal/domain"
	"stockly/inventory-go/internal/repository"
)

func TestWarehouseMovePartialBackorderAndPutaway(t *testing.T) {
	ctx := context.Background()
	svc := NewInventoryService(repository.NewMemoryRepository(), "")

	beforeProd, err := svc.GetBySKU(ctx, "SKU-1")
	if err != nil {
		t.Fatalf("get SKU-1: %v", err)
	}

	// Internal warehouse transfer WH/Stock (1) -> WH2/Stock (5)
	pk, err := svc.CreatePicking(ctx, domain.CreatePickingInput{
		Origin:         "INT-WH2-001",
		PickingType:    domain.PickingInternal,
		LocationID:     1,
		LocationDestID: 5,
		Priority:       "urgent",
		Lines:          []domain.ReservationLine{{SKU: "SKU-1", Qty: 10}},
	})
	if err != nil {
		t.Fatalf("create internal picking: %v", err)
	}
	if pk.LocationID != 1 || pk.LocationDestID != 5 {
		t.Fatalf("unexpected picking locations: %d -> %d", pk.LocationID, pk.LocationDestID)
	}

	// Partial validation (6 of 10) with backorder creation
	donePk, err := svc.ValidatePickingWithInput(ctx, pk.ID, domain.ValidatePickingInput{
		LineDoneQty:     map[int64]float64{pk.Moves[0].ID: 6},
		CreateBackorder: true,
	})
	if err != nil {
		t.Fatalf("partial validate internal picking: %v", err)
	}
	if donePk.State != domain.StateDone || donePk.Moves[0].DoneQty != 6 {
		t.Fatalf("expected done 6, got state=%s done=%v", donePk.State, donePk.Moves[0].DoneQty)
	}

	quants, err := svc.ListQuants(ctx)
	if err != nil {
		t.Fatalf("list quants: %v", err)
	}
	var qWH1, qWH2 float64
	for _, q := range quants {
		if q.SKU == "SKU-1" && q.LocationID == 1 {
			qWH1 = q.Quantity
		}
		if q.SKU == "SKU-1" && q.LocationID == 5 {
			qWH2 = q.Quantity
		}
	}
	if qWH1 != beforeProd.QtyAvailable-6 || qWH2 != 6 {
		t.Fatalf("quant mismatch after warehouse move: WH=%v WH2=%v", qWH1, qWH2)
	}

	// Backorder must exist with remaining 4 units
	pickings, err := svc.ListPickings(ctx, "INT-WH2-001")
	if err != nil {
		t.Fatalf("list pickings: %v", err)
	}
	foundBackorder := false
	for _, item := range pickings {
		if item.BackorderID != nil && *item.BackorderID == pk.ID {
			foundBackorder = true
			if item.Moves[0].DemandQty != 4 {
				t.Fatalf("expected backorder qty 4, got %v", item.Moves[0].DemandQty)
			}
		}
	}
	if !foundBackorder {
		t.Fatalf("expected backorder picking to be created")
	}

	// Putaway rule redirect: incoming to WH/Input (7) for Hoodie (SKU-4, category 3) redirects to WH/Stock/Shelf-A (9)
	inPk, err := svc.CreatePicking(ctx, domain.CreatePickingInput{
		Origin:         "PUTAWAY-TEST",
		PickingType:    domain.PickingIncoming,
		LocationID:     3,
		LocationDestID: 7,
		Lines:          []domain.ReservationLine{{SKU: "SKU-4", Qty: 8}},
	})
	if err != nil {
		t.Fatalf("create incoming picking: %v", err)
	}
	valIn, err := svc.ValidatePickingWithInput(ctx, inPk.ID, domain.ValidatePickingInput{})
	if err != nil {
		t.Fatalf("validate putaway picking: %v", err)
	}
	if valIn.Moves[0].LocationDestID != 9 {
		t.Fatalf("expected putaway redirect to location 9, got %d", valIn.Moves[0].LocationDestID)
	}
}

func TestFullPurchaseWorkflowAgreementsPackagesBatchesAndUoM(t *testing.T) {
	ctx := context.Background()
	svc := NewInventoryService(repository.NewMemoryRepository(), "")

	// PO workflow: to_approve -> approve -> partial receive -> full receive -> lock
	po, err := svc.CreatePurchaseOrder(ctx, domain.CreatePurchaseOrderInput{
		SupplierID:       1,
		WarehouseID:      2,
		PaymentTerms:     "net_30",
		Incoterm:         "CIF",
		ApprovalRequired: true,
		Lines:            []domain.PurchaseOrderLineInput{{SKU: "SKU-1", Quantity: 10, PriceUnit: 40}},
	})
	if err != nil {
		t.Fatalf("create PO: %v", err)
	}
	if po.State != domain.POStateToApprove {
		t.Fatalf("expected to_approve, got %s", po.State)
	}
	po, err = svc.ApprovePurchaseOrder(ctx, po.ID)
	if err != nil || po.State != domain.POStatePurchase {
		t.Fatalf("approve PO failed: state=%s err=%v", po.State, err)
	}

	// Partial receive 4 of 10
	po, err = svc.ReceivePurchaseOrderWithInput(ctx, po.ID, domain.ReceivePurchaseOrderInput{
		LineQtys: map[int64]float64{po.Lines[0].ID: 4},
	})
	if err != nil || po.ReceiptStatus != "partial" || po.State != domain.POStatePurchase {
		t.Fatalf("partial receive failed: state=%s receipt=%s err=%v", po.State, po.ReceiptStatus, err)
	}
	// Remaining receive
	po, err = svc.ReceivePurchaseOrderWithInput(ctx, po.ID, domain.ReceivePurchaseOrderInput{
		LineQtys: map[int64]float64{po.Lines[0].ID: 6},
	})
	if err != nil || po.ReceiptStatus != "full" || po.State != domain.POStateDone {
		t.Fatalf("full receive failed: state=%s receipt=%s err=%v", po.State, po.ReceiptStatus, err)
	}

	// Agreement -> RFQ -> Winner
	ag, err := svc.CreatePurchaseAgreement(ctx, domain.CreatePurchaseAgreementInput{
		AgreementType: "tender",
		SupplierID:    1,
		StartDate:     "2026-12-01",
		EndDate:       "2026-12-31",
		Lines:         []domain.CreatePurchaseAgreementLineInput{{SKU: "SKU-2", Quantity: 20, PriceUnit: 55}},
	})
	if err != nil {
		t.Fatalf("create agreement: %v", err)
	}
	rfq, err := svc.CreateRFQFromAgreement(ctx, ag.ID)
	if err != nil || rfq.Origin != ag.Name {
		t.Fatalf("create RFQ from agreement failed: %v", err)
	}
	won, err := svc.SelectTenderWinner(ctx, ag.ID, rfq.ID)
	if err != nil || won.State != "done" {
		t.Fatalf("select tender winner failed: %v", err)
	}

	// Package + Batch + Landed Cost + Valuation + Forecast
	pkg, err := svc.CreatePackage(ctx, domain.CreatePackageInput{SKU: "SKU-1", Quantity: 5, LocationID: 1, Weight: 3.5})
	if err != nil {
		t.Fatalf("create package: %v", err)
	}
	movedPkg, err := svc.MovePackage(ctx, pkg.ID, 5)
	if err != nil || movedPkg.LocationID != 5 {
		t.Fatalf("move package failed: %v", err)
	}

	intPk, err := svc.CreatePicking(ctx, domain.CreatePickingInput{
		Origin: "BATCH-SRC", PickingType: domain.PickingInternal, LocationID: 1, LocationDestID: 9,
		Lines: []domain.ReservationLine{{SKU: "SKU-1", Qty: 2}},
	})
	if err != nil {
		t.Fatalf("create picking for batch: %v", err)
	}
	batch, err := svc.CreateBatch(ctx, domain.CreateBatchInput{UserName: "Warehouse Lead", PickingIDs: []int64{intPk.ID}})
	if err != nil {
		t.Fatalf("create batch: %v", err)
	}
	batch, err = svc.ValidateBatch(ctx, batch.ID)
	if err != nil || batch.State != "done" {
		t.Fatalf("validate batch failed: %v", err)
	}

	lc, err := svc.CreateLandedCost(ctx, domain.CreateLandedCostInput{
		PickingID:   *po.ReceiptPickingID,
		SplitMethod: "equal",
		Lines:       []domain.LandedCostLine{{Name: "Air Freight", Amount: 120}},
	})
	if err != nil || lc.TotalCost != 120 {
		t.Fatalf("create landed cost failed: %v", err)
	}
	vals, err := svc.ListValuationLayers(ctx, "SKU-1")
	if err != nil || len(vals) == 0 {
		t.Fatalf("expected valuation layers for SKU-1")
	}

	fc, err := svc.GetStockForecast(ctx, "SKU-1")
	if err != nil || fc.OnHand <= 0 {
		t.Fatalf("stock forecast failed: %v", err)
	}

	// UoM + Variant
	uom, err := svc.CreateUoM(ctx, domain.CreateUoMInput{Name: "Case of 10", Category: "Unit", UoMType: "bigger", Ratio: 10})
	if err != nil || uom.Ratio != 10 {
		t.Fatalf("create uom failed: %v", err)
	}
	variant, err := svc.CreateProductVariant(ctx, "SKU-1", domain.CreateVariantInput{
		SKU:          "SKU-1-RED-M",
		Attributes:   map[string]string{"Color": "Signal Red", "Size": "M"},
		InitialStock: 12,
	})
	if err != nil || variant.Attributes["Color"] != "Signal Red" {
		t.Fatalf("create product variant failed: %v", err)
	}
}
