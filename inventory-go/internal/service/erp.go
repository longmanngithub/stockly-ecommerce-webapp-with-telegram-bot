package service

import (
	"context"
	"strings"

	"stockly/inventory-go/internal/domain"
)

func (s *InventoryService) ListWarehouses(ctx context.Context) ([]domain.Warehouse, error) {
	return s.repo.ListWarehouses(ctx)
}

func (s *InventoryService) CreateWarehouse(ctx context.Context, in domain.CreateWarehouseInput) (domain.Warehouse, error) {
	if strings.TrimSpace(in.Code) == "" || strings.TrimSpace(in.Name) == "" {
		return domain.Warehouse{}, domain.ErrInvalidInput
	}
	return s.repo.CreateWarehouse(ctx, in)
}

func (s *InventoryService) ListLocations(ctx context.Context) ([]domain.Location, error) {
	return s.repo.ListLocations(ctx)
}

func (s *InventoryService) CreateLocation(ctx context.Context, in domain.CreateLocationInput) (domain.Location, error) {
	if strings.TrimSpace(in.Name) == "" {
		return domain.Location{}, domain.ErrInvalidInput
	}
	return s.repo.CreateLocation(ctx, in)
}

func (s *InventoryService) ReturnPicking(ctx context.Context, pickingID int64) (domain.Picking, error) {
	if pickingID <= 0 {
		return domain.Picking{}, domain.ErrInvalidInput
	}
	return s.repo.ReturnPicking(ctx, pickingID)
}

func (s *InventoryService) ListLots(ctx context.Context, sku string) ([]domain.StockLot, error) {
	return s.repo.ListLots(ctx, strings.TrimSpace(sku))
}

func (s *InventoryService) CreateLot(ctx context.Context, in domain.CreateLotInput) (domain.StockLot, error) {
	if strings.TrimSpace(in.SKU) == "" {
		return domain.StockLot{}, domain.ErrInvalidInput
	}
	return s.repo.CreateLot(ctx, in)
}

func (s *InventoryService) ListScraps(ctx context.Context) ([]domain.StockScrap, error) {
	return s.repo.ListScraps(ctx)
}

func (s *InventoryService) CreateScrap(ctx context.Context, in domain.CreateScrapInput) (domain.StockScrap, error) {
	if strings.TrimSpace(in.SKU) == "" || in.Quantity <= 0 {
		return domain.StockScrap{}, domain.ErrInvalidInput
	}
	return s.repo.CreateScrap(ctx, in)
}

func (s *InventoryService) ListSuppliers(ctx context.Context, search string) ([]domain.Supplier, error) {
	return s.repo.ListSuppliers(ctx, search)
}

func (s *InventoryService) CreateSupplier(ctx context.Context, in domain.CreateSupplierInput) (domain.Supplier, error) {
	if strings.TrimSpace(in.Name) == "" {
		return domain.Supplier{}, domain.ErrInvalidInput
	}
	return s.repo.CreateSupplier(ctx, in)
}

func (s *InventoryService) UpdateSupplier(ctx context.Context, id int64, in domain.CreateSupplierInput) (domain.Supplier, error) {
	if id <= 0 {
		return domain.Supplier{}, domain.ErrInvalidInput
	}
	return s.repo.UpdateSupplier(ctx, id, in)
}

func (s *InventoryService) ListProductSuppliers(ctx context.Context, sku string) ([]domain.ProductSupplierInfo, error) {
	if strings.TrimSpace(sku) == "" {
		return nil, domain.ErrInvalidInput
	}
	return s.repo.ListProductSuppliers(ctx, sku)
}

func (s *InventoryService) UpsertProductSupplier(ctx context.Context, sku string, in domain.UpsertProductSupplierInput) (domain.ProductSupplierInfo, error) {
	if strings.TrimSpace(sku) == "" || in.SupplierID <= 0 {
		return domain.ProductSupplierInfo{}, domain.ErrInvalidInput
	}
	return s.repo.UpsertProductSupplier(ctx, sku, in)
}

func (s *InventoryService) DeleteProductSupplier(ctx context.Context, sku string, id int64) error {
	if strings.TrimSpace(sku) == "" || id <= 0 {
		return domain.ErrInvalidInput
	}
	return s.repo.DeleteProductSupplier(ctx, sku, id)
}

func (s *InventoryService) ListPurchaseOrders(ctx context.Context, status string) ([]domain.PurchaseOrder, error) {
	return s.repo.ListPurchaseOrders(ctx, status)
}

func (s *InventoryService) CreatePurchaseOrder(ctx context.Context, in domain.CreatePurchaseOrderInput) (domain.PurchaseOrder, error) {
	if in.SupplierID <= 0 || len(in.Lines) == 0 {
		return domain.PurchaseOrder{}, domain.ErrInvalidInput
	}
	return s.repo.CreatePurchaseOrder(ctx, in)
}

func (s *InventoryService) ConfirmPurchaseOrder(ctx context.Context, id int64) (domain.PurchaseOrder, error) {
	if id <= 0 {
		return domain.PurchaseOrder{}, domain.ErrInvalidInput
	}
	return s.repo.ConfirmPurchaseOrder(ctx, id)
}

func (s *InventoryService) ReceivePurchaseOrder(ctx context.Context, id int64) (domain.PurchaseOrder, error) {
	if id <= 0 {
		return domain.PurchaseOrder{}, domain.ErrInvalidInput
	}
	return s.repo.ReceivePurchaseOrder(ctx, id)
}

func (s *InventoryService) CancelPurchaseOrder(ctx context.Context, id int64) (domain.PurchaseOrder, error) {
	if id <= 0 {
		return domain.PurchaseOrder{}, domain.ErrInvalidInput
	}
	return s.repo.CancelPurchaseOrder(ctx, id)
}

func (s *InventoryService) RunAutoReplenishment(ctx context.Context) (domain.ReplenishResult, error) {
	return s.repo.RunAutoReplenishment(ctx)
}

func (s *InventoryService) ReplenishProduct(ctx context.Context, sku string, in domain.ReplenishInput) (domain.PurchaseOrder, error) {
	if strings.TrimSpace(sku) == "" {
		return domain.PurchaseOrder{}, domain.ErrInvalidInput
	}
	return s.repo.ReplenishProduct(ctx, sku, in)
}
