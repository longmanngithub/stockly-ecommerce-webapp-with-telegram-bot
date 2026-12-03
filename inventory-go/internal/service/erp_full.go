package service

import (
	"context"

	"stockly/inventory-go/internal/domain"
)

func (s *InventoryService) ValidatePickingWithInput(ctx context.Context, pickingID int64, in domain.ValidatePickingInput) (domain.Picking, error) {
	if pickingID <= 0 {
		return domain.Picking{}, domain.ErrInvalidInput
	}
	return s.repo.ValidatePickingWithInput(ctx, pickingID, in)
}

func (s *InventoryService) CheckPickingAvailability(ctx context.Context, pickingID int64) (domain.Picking, error) {
	if pickingID <= 0 {
		return domain.Picking{}, domain.ErrInvalidInput
	}
	return s.repo.CheckPickingAvailability(ctx, pickingID)
}

func (s *InventoryService) CancelPicking(ctx context.Context, pickingID int64) (domain.Picking, error) {
	if pickingID <= 0 {
		return domain.Picking{}, domain.ErrInvalidInput
	}
	return s.repo.CancelPicking(ctx, pickingID)
}

func (s *InventoryService) ListMoves(ctx context.Context, sku string, locationID int64, state string) ([]domain.Move, error) {
	return s.repo.ListMoves(ctx, sku, locationID, state)
}

func (s *InventoryService) ListPutawayRules(ctx context.Context) ([]domain.PutawayRule, error) {
	return s.repo.ListPutawayRules(ctx)
}

func (s *InventoryService) CreatePutawayRule(ctx context.Context, in domain.CreatePutawayRuleInput) (domain.PutawayRule, error) {
	return s.repo.CreatePutawayRule(ctx, in)
}

func (s *InventoryService) DeletePutawayRule(ctx context.Context, id int64) error {
	return s.repo.DeletePutawayRule(ctx, id)
}

func (s *InventoryService) ListRoutes(ctx context.Context) ([]domain.StockRoute, error) {
	return s.repo.ListRoutes(ctx)
}

func (s *InventoryService) CreateRoute(ctx context.Context, in domain.CreateRouteInput) (domain.StockRoute, error) {
	return s.repo.CreateRoute(ctx, in)
}

func (s *InventoryService) ListPackageTypes(ctx context.Context) ([]domain.StockPackageType, error) {
	return s.repo.ListPackageTypes(ctx)
}

func (s *InventoryService) CreatePackageType(ctx context.Context, in domain.CreatePackageTypeInput) (domain.StockPackageType, error) {
	return s.repo.CreatePackageType(ctx, in)
}

func (s *InventoryService) ListPackages(ctx context.Context, locationID int64) ([]domain.StockPackage, error) {
	return s.repo.ListPackages(ctx, locationID)
}

func (s *InventoryService) CreatePackage(ctx context.Context, in domain.CreatePackageInput) (domain.StockPackage, error) {
	return s.repo.CreatePackage(ctx, in)
}

func (s *InventoryService) MovePackage(ctx context.Context, id, locationDestID int64) (domain.StockPackage, error) {
	return s.repo.MovePackage(ctx, id, locationDestID)
}

func (s *InventoryService) ListBatches(ctx context.Context, state string) ([]domain.PickingBatch, error) {
	return s.repo.ListBatches(ctx, state)
}

func (s *InventoryService) CreateBatch(ctx context.Context, in domain.CreateBatchInput) (domain.PickingBatch, error) {
	return s.repo.CreateBatch(ctx, in)
}

func (s *InventoryService) ValidateBatch(ctx context.Context, id int64) (domain.PickingBatch, error) {
	return s.repo.ValidateBatch(ctx, id)
}

func (s *InventoryService) ListValuationLayers(ctx context.Context, sku string) ([]domain.ValuationLayer, error) {
	return s.repo.ListValuationLayers(ctx, sku)
}

func (s *InventoryService) ListLandedCosts(ctx context.Context) ([]domain.LandedCost, error) {
	return s.repo.ListLandedCosts(ctx)
}

func (s *InventoryService) CreateLandedCost(ctx context.Context, in domain.CreateLandedCostInput) (domain.LandedCost, error) {
	return s.repo.CreateLandedCost(ctx, in)
}

func (s *InventoryService) GetStockForecast(ctx context.Context, sku string) (domain.StockForecast, error) {
	return s.repo.GetStockForecast(ctx, sku)
}

func (s *InventoryService) ListUoMs(ctx context.Context) ([]domain.UnitOfMeasure, error) {
	return s.repo.ListUoMs(ctx)
}

func (s *InventoryService) CreateUoM(ctx context.Context, in domain.CreateUoMInput) (domain.UnitOfMeasure, error) {
	return s.repo.CreateUoM(ctx, in)
}

func (s *InventoryService) ListAttributes(ctx context.Context) ([]domain.ProductAttribute, error) {
	return s.repo.ListAttributes(ctx)
}

func (s *InventoryService) CreateAttribute(ctx context.Context, in domain.CreateAttributeInput) (domain.ProductAttribute, error) {
	return s.repo.CreateAttribute(ctx, in)
}

func (s *InventoryService) CreateProductVariant(ctx context.Context, parentSKU string, in domain.CreateVariantInput) (domain.Product, error) {
	return s.repo.CreateProductVariant(ctx, parentSKU, in)
}

func (s *InventoryService) CreatePricelist(ctx context.Context, in domain.CreatePricelistInput) (domain.Pricelist, error) {
	return s.repo.CreatePricelistWithInput(ctx, in)
}

func (s *InventoryService) AddPricelistItem(ctx context.Context, pricelistID int64, in domain.CreatePricelistItemInput) (domain.PricelistItem, error) {
	return s.repo.AddPricelistItem(ctx, pricelistID, in)
}

func (s *InventoryService) ListAllProductSuppliers(ctx context.Context) ([]domain.ProductSupplierInfo, error) {
	return s.repo.ListAllProductSuppliers(ctx)
}

func (s *InventoryService) SendPurchaseOrder(ctx context.Context, id int64) (domain.PurchaseOrder, error) {
	return s.repo.SendPurchaseOrder(ctx, id)
}

func (s *InventoryService) ApprovePurchaseOrder(ctx context.Context, id int64) (domain.PurchaseOrder, error) {
	return s.repo.ApprovePurchaseOrder(ctx, id)
}

func (s *InventoryService) ReceivePurchaseOrderWithInput(ctx context.Context, id int64, in domain.ReceivePurchaseOrderInput) (domain.PurchaseOrder, error) {
	return s.repo.ReceivePurchaseOrderWithInput(ctx, id, in)
}

func (s *InventoryService) LockPurchaseOrder(ctx context.Context, id int64, lock bool) (domain.PurchaseOrder, error) {
	return s.repo.LockPurchaseOrder(ctx, id, lock)
}

func (s *InventoryService) MarkPurchaseOrderBilled(ctx context.Context, id int64) (domain.PurchaseOrder, error) {
	return s.repo.MarkPurchaseOrderBilled(ctx, id)
}

func (s *InventoryService) ListPurchaseAgreements(ctx context.Context) ([]domain.PurchaseAgreement, error) {
	return s.repo.ListPurchaseAgreements(ctx)
}

func (s *InventoryService) CreatePurchaseAgreement(ctx context.Context, in domain.CreatePurchaseAgreementInput) (domain.PurchaseAgreement, error) {
	return s.repo.CreatePurchaseAgreement(ctx, in)
}

func (s *InventoryService) CreateRFQFromAgreement(ctx context.Context, id int64) (domain.PurchaseOrder, error) {
	return s.repo.CreateRFQFromAgreement(ctx, id)
}

func (s *InventoryService) SelectTenderWinner(ctx context.Context, agreementID, poID int64) (domain.PurchaseAgreement, error) {
	return s.repo.SelectTenderWinner(ctx, agreementID, poID)
}
