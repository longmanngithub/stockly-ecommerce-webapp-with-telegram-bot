package service_test

import (
	"context"
	"errors"
	"fmt"
	"sync"
	"sync/atomic"
	"testing"

	"stockly/inventory-go/internal/domain"
	"stockly/inventory-go/internal/repository"
	"stockly/inventory-go/internal/service"
)

func TestCheckAllParallel(t *testing.T) {
	repo := repository.NewMemoryRepository()
	svc := service.NewInventoryService(repo, "")

	products, err := svc.CheckAll(context.Background(), []string{"SKU-1", "SKU-2", "SKU-3"})
	if err != nil {
		t.Fatalf("CheckAll valid SKUs failed: %v", err)
	}
	if len(products) != 3 {
		t.Fatalf("got %d products, want 3", len(products))
	}

	if _, err := svc.CheckAll(context.Background(), []string{"SKU-1", "MISSING-SKU", "SKU-2"}); !errors.Is(err, domain.ErrNotFound) {
		t.Fatalf("expected ErrNotFound, got %v", err)
	}
}

func TestConcurrentReservationsPreventOversell(t *testing.T) {
	repo := repository.NewMemoryRepository()
	svc := service.NewInventoryService(repo, "")
	ctx := context.Background()

	// SKU-8 starts with 14 units; 25 goroutines each try to reserve 1 unit.
	const workers = 25
	var succeeded atomic.Int32
	var wg sync.WaitGroup
	wg.Add(workers)
	for i := 0; i < workers; i++ {
		idx := i
		go func() {
			defer wg.Done()
			_, err := svc.Reserve(ctx, fmt.Sprintf("SO-CONC-%02d", idx), []domain.ReservationLine{{SKU: "SKU-8", Qty: 1}})
			if err == nil {
				succeeded.Add(1)
			}
		}()
	}
	wg.Wait()

	if succeeded.Load() != 14 {
		t.Fatalf("succeeded = %d, want exactly 14 (no oversell)", succeeded.Load())
	}
	p, err := svc.GetBySKU(ctx, "SKU-8")
	if err != nil {
		t.Fatalf("GetBySKU: %v", err)
	}
	if p.FreeQty != 0 || p.ReservedQty != 14 {
		t.Fatalf("got free=%.0f reserved=%.0f, want free=0 reserved=14", p.FreeQty, p.ReservedQty)
	}
}

func TestReserveReleaseAndOrderpointLowStock(t *testing.T) {
	repo := repository.NewMemoryRepository()
	svc := service.NewInventoryService(repo, "")
	ctx := context.Background()

	// SKU-4 starts at 26 on-hand with min_qty 30. Reserve 6 -> forecast 20.
	pk, err := svc.Reserve(ctx, "SO-TEST-01", []domain.ReservationLine{{SKU: "SKU-4", Qty: 6}})
	if err != nil {
		t.Fatalf("Reserve failed: %v", err)
	}
	if pk.State != domain.StateAssigned {
		t.Fatalf("picking state = %s, want assigned", pk.State)
	}

	low, err := svc.ListOrderpoints(ctx, true)
	if err != nil {
		t.Fatalf("ListOrderpoints failed: %v", err)
	}
	foundSKU4 := false
	for _, op := range low {
		if op.SKU == "SKU-4" {
			foundSKU4 = true
			if op.QtyToOrder <= 0 {
				t.Fatalf("expected positive qty_to_order for SKU-4")
			}
		}
	}
	if !foundSKU4 {
		t.Fatalf("expected SKU-4 in low-stock orderpoints")
	}

	// Cancel / release by origin -> restores free_qty back to 26
	rel, err := svc.ReleaseByOrigin(ctx, "SO-TEST-01")
	if err != nil {
		t.Fatalf("ReleaseByOrigin failed: %v", err)
	}
	if rel.State != domain.StateCancel {
		t.Fatalf("released picking state = %s, want cancel", rel.State)
	}
	p, err := svc.GetBySKU(ctx, "SKU-4")
	if err != nil {
		t.Fatalf("GetBySKU: %v", err)
	}
	if p.FreeQty != 26 || p.ReservedQty != 0 {
		t.Fatalf("after release: free=%.0f reserved=%.0f, want free=26 reserved=0", p.FreeQty, p.ReservedQty)
	}
}
