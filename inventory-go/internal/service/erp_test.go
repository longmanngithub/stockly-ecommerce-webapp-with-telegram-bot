package service

import (
	"context"
	"testing"

	"stockly/inventory-go/internal/domain"
	"stockly/inventory-go/internal/repository"
)

func TestReplenishmentPurchaseReceiveAndScrap(t *testing.T) {
	ctx := context.Background()
	repo := repository.NewMemoryRepository()
	svc := NewInventoryService(repo, "")

	before, err := svc.GetBySKU(ctx, "SKU-8")
	if err != nil {
		t.Fatalf("get SKU-8: %v", err)
	}

	res, err := svc.RunAutoReplenishment(ctx)
	if err != nil {
		t.Fatalf("auto replenish: %v", err)
	}
	if res.ItemsOrdered < 1 || len(res.PurchaseOrders) == 0 {
		t.Fatalf("expected auto replenishment to generate POs, got %+v", res)
	}

	var targetPO domain.PurchaseOrder
	for _, candidate := range res.PurchaseOrders {
		for _, ln := range candidate.Lines {
			if ln.SKU == "SKU-8" {
				targetPO = candidate
				break
			}
		}
		if targetPO.ID != 0 {
			break
		}
	}
	if targetPO.ID == 0 {
		t.Fatalf("expected PO containing SKU-8 in auto replenishment, got %+v", res.PurchaseOrders)
	}

	confirmed, err := svc.ConfirmPurchaseOrder(ctx, targetPO.ID)
	if err != nil || confirmed.State != domain.POStatePurchase {
		t.Fatalf("confirm PO failed: state=%v err=%v", confirmed.State, err)
	}

	donePO, err := svc.ReceivePurchaseOrder(ctx, targetPO.ID)
	if err != nil || donePO.State != domain.POStateDone {
		t.Fatalf("receive PO failed: state=%v err=%v", donePO.State, err)
	}

	afterReceive, err := svc.GetBySKU(ctx, "SKU-8")
	if err != nil {
		t.Fatalf("get SKU-8 after receive: %v", err)
	}
	if afterReceive.QtyAvailable <= before.QtyAvailable {
		t.Fatalf("expected SKU-8 stock to increase after receiving PO: before=%v after=%v", before.QtyAvailable, afterReceive.QtyAvailable)
	}

	// Scrap 2 units & verify deduction
	sc, err := svc.CreateScrap(ctx, domain.CreateScrapInput{SKU: "SKU-8", Quantity: 2, Reason: "Cracked glass shell"})
	if err != nil || sc.State != "done" {
		t.Fatalf("scrap failed: %v", err)
	}
	afterScrap, _ := svc.GetBySKU(ctx, "SKU-8")
	if afterScrap.QtyAvailable != afterReceive.QtyAvailable-2 {
		t.Fatalf("expected stock decreased by 2 after scrap: got %v want %v", afterScrap.QtyAvailable, afterReceive.QtyAvailable-2)
	}
}

func TestReturnPickingAndLots(t *testing.T) {
	ctx := context.Background()
	repo := repository.NewMemoryRepository()
	svc := NewInventoryService(repo, "")

	before, _ := svc.GetBySKU(ctx, "SKU-1")
	pk, err := svc.Reserve(ctx, "SO-RET-TEST", []domain.ReservationLine{{SKU: "SKU-1", Qty: 3}})
	if err != nil {
		t.Fatalf("reserve: %v", err)
	}
	if _, err := svc.ValidatePicking(ctx, pk.ID); err != nil {
		t.Fatalf("validate: %v", err)
	}
	afterOut, _ := svc.GetBySKU(ctx, "SKU-1")
	if afterOut.QtyAvailable != before.QtyAvailable-3 {
		t.Fatalf("expected -3 after delivery")
	}

	ret, err := svc.ReturnPicking(ctx, pk.ID)
	if err != nil || ret.State != domain.StateDone {
		t.Fatalf("return picking failed: %v", err)
	}
	afterRet, _ := svc.GetBySKU(ctx, "SKU-1")
	if afterRet.QtyAvailable != before.QtyAvailable {
		t.Fatalf("expected stock restored after return: got %v want %v", afterRet.QtyAvailable, before.QtyAvailable)
	}

	lot, err := svc.CreateLot(ctx, domain.CreateLotInput{SKU: "SKU-1", Quantity: 10, Note: "QC Verified"})
	if err != nil || lot.SKU != "SKU-1" {
		t.Fatalf("create lot failed: %v", err)
	}
}
