package repository

import (
	"context"

	"stockly/inventory-go/internal/domain"
)

// Repository defines the seam for all inventory & product persistence.
// Implementations: MemoryRepository (fast tests/dev) and PostgresRepository (SELECT ... FOR UPDATE).
type Repository interface {
	// Health
	Ping(ctx context.Context) error

	// Products & Categories
	ListProducts(ctx context.Context, search string, categoryID int64) ([]domain.Product, error)
	GetBySKU(ctx context.Context, sku string) (domain.Product, error)
	CreateProduct(ctx context.Context, in domain.CreateProductInput) (domain.Product, error)
	UpdateProduct(ctx context.Context, sku string, in domain.UpdateProductInput) (domain.Product, error)
	ListCategories(ctx context.Context) ([]domain.Category, error)
	CreateCategory(ctx context.Context, name string, parentID *int64) (domain.Category, error)

	// Pricelists
	ListPricelists(ctx context.Context) ([]domain.Pricelist, error)
	GetPricelist(ctx context.Context, id int64) (domain.Pricelist, error)
	CreatePricelist(ctx context.Context, name, currency string, items []domain.PricelistItem) (domain.Pricelist, error)

	// Stock Quants, Reservations, Pickings & Adjustments
	ListQuants(ctx context.Context) ([]domain.Quant, error)
	ReserveLines(ctx context.Context, origin string, lines []domain.ReservationLine) (domain.Picking, error)
	ReleaseLines(ctx context.Context, sku string, qty float64, origin string) error
	ReleaseByOrigin(ctx context.Context, origin string) (domain.Picking, error)
	ListPickings(ctx context.Context, origin string) ([]domain.Picking, error)
	CreatePicking(ctx context.Context, in domain.CreatePickingInput) (domain.Picking, error)
	ValidatePicking(ctx context.Context, pickingID int64) (domain.Picking, error)
	AdjustStock(ctx context.Context, in domain.AdjustmentInput) (domain.Quant, error)

	// Orderpoints (Reordering / Low-Stock Rules)
	ListOrderpoints(ctx context.Context, onlyLowStock bool) ([]domain.Orderpoint, error)
	UpsertOrderpoint(ctx context.Context, sku string, minQty, maxQty float64) (domain.Orderpoint, error)

	// Multi-Warehouse, Locations, Lots, Scrap, Returns & Full ERP Inventory
	ValidatePickingWithInput(ctx context.Context, pickingID int64, in domain.ValidatePickingInput) (domain.Picking, error)
	CheckPickingAvailability(ctx context.Context, pickingID int64) (domain.Picking, error)
	CancelPicking(ctx context.Context, pickingID int64) (domain.Picking, error)
	ListMoves(ctx context.Context, sku string, locationID int64, state string) ([]domain.Move, error)
	ListWarehouses(ctx context.Context) ([]domain.Warehouse, error)
	CreateWarehouse(ctx context.Context, in domain.CreateWarehouseInput) (domain.Warehouse, error)
	ListLocations(ctx context.Context) ([]domain.Location, error)
	CreateLocation(ctx context.Context, in domain.CreateLocationInput) (domain.Location, error)
	ReturnPicking(ctx context.Context, pickingID int64) (domain.Picking, error)
	ListLots(ctx context.Context, sku string) ([]domain.StockLot, error)
	CreateLot(ctx context.Context, in domain.CreateLotInput) (domain.StockLot, error)
	ListScraps(ctx context.Context) ([]domain.StockScrap, error)
	CreateScrap(ctx context.Context, in domain.CreateScrapInput) (domain.StockScrap, error)
	ListPutawayRules(ctx context.Context) ([]domain.PutawayRule, error)
	CreatePutawayRule(ctx context.Context, in domain.CreatePutawayRuleInput) (domain.PutawayRule, error)
	DeletePutawayRule(ctx context.Context, id int64) error
	ListRoutes(ctx context.Context) ([]domain.StockRoute, error)
	CreateRoute(ctx context.Context, in domain.CreateRouteInput) (domain.StockRoute, error)
	ListPackageTypes(ctx context.Context) ([]domain.StockPackageType, error)
	CreatePackageType(ctx context.Context, in domain.CreatePackageTypeInput) (domain.StockPackageType, error)
	ListPackages(ctx context.Context, locationID int64) ([]domain.StockPackage, error)
	CreatePackage(ctx context.Context, in domain.CreatePackageInput) (domain.StockPackage, error)
	MovePackage(ctx context.Context, id, locationDestID int64) (domain.StockPackage, error)
	ListBatches(ctx context.Context, state string) ([]domain.PickingBatch, error)
	CreateBatch(ctx context.Context, in domain.CreateBatchInput) (domain.PickingBatch, error)
	ValidateBatch(ctx context.Context, id int64) (domain.PickingBatch, error)
	ListValuationLayers(ctx context.Context, sku string) ([]domain.ValuationLayer, error)
	ListLandedCosts(ctx context.Context) ([]domain.LandedCost, error)
	CreateLandedCost(ctx context.Context, in domain.CreateLandedCostInput) (domain.LandedCost, error)
	GetStockForecast(ctx context.Context, sku string) (domain.StockForecast, error)

	// UoM, Attributes, Variants & Pricelist Rules
	ListUoMs(ctx context.Context) ([]domain.UnitOfMeasure, error)
	CreateUoM(ctx context.Context, in domain.CreateUoMInput) (domain.UnitOfMeasure, error)
	ListAttributes(ctx context.Context) ([]domain.ProductAttribute, error)
	CreateAttribute(ctx context.Context, in domain.CreateAttributeInput) (domain.ProductAttribute, error)
	CreateProductVariant(ctx context.Context, parentSKU string, in domain.CreateVariantInput) (domain.Product, error)
	CreatePricelistWithInput(ctx context.Context, in domain.CreatePricelistInput) (domain.Pricelist, error)
	AddPricelistItem(ctx context.Context, pricelistID int64, in domain.CreatePricelistItemInput) (domain.PricelistItem, error)

	// Suppliers, Purchase Orders, Agreements & Replenishment
	ListSuppliers(ctx context.Context, search string) ([]domain.Supplier, error)
	CreateSupplier(ctx context.Context, in domain.CreateSupplierInput) (domain.Supplier, error)
	UpdateSupplier(ctx context.Context, id int64, in domain.CreateSupplierInput) (domain.Supplier, error)
	ListAllProductSuppliers(ctx context.Context) ([]domain.ProductSupplierInfo, error)
	ListProductSuppliers(ctx context.Context, sku string) ([]domain.ProductSupplierInfo, error)
	UpsertProductSupplier(ctx context.Context, sku string, in domain.UpsertProductSupplierInput) (domain.ProductSupplierInfo, error)
	DeleteProductSupplier(ctx context.Context, sku string, id int64) error
	ListPurchaseOrders(ctx context.Context, status string) ([]domain.PurchaseOrder, error)
	CreatePurchaseOrder(ctx context.Context, in domain.CreatePurchaseOrderInput) (domain.PurchaseOrder, error)
	SendPurchaseOrder(ctx context.Context, id int64) (domain.PurchaseOrder, error)
	ApprovePurchaseOrder(ctx context.Context, id int64) (domain.PurchaseOrder, error)
	ConfirmPurchaseOrder(ctx context.Context, id int64) (domain.PurchaseOrder, error)
	ReceivePurchaseOrder(ctx context.Context, id int64) (domain.PurchaseOrder, error)
	ReceivePurchaseOrderWithInput(ctx context.Context, id int64, in domain.ReceivePurchaseOrderInput) (domain.PurchaseOrder, error)
	LockPurchaseOrder(ctx context.Context, id int64, lock bool) (domain.PurchaseOrder, error)
	MarkPurchaseOrderBilled(ctx context.Context, id int64) (domain.PurchaseOrder, error)
	CancelPurchaseOrder(ctx context.Context, id int64) (domain.PurchaseOrder, error)
	RunAutoReplenishment(ctx context.Context) (domain.ReplenishResult, error)
	ReplenishProduct(ctx context.Context, sku string, in domain.ReplenishInput) (domain.PurchaseOrder, error)
	ListPurchaseAgreements(ctx context.Context) ([]domain.PurchaseAgreement, error)
	CreatePurchaseAgreement(ctx context.Context, in domain.CreatePurchaseAgreementInput) (domain.PurchaseAgreement, error)
	CreateRFQFromAgreement(ctx context.Context, id int64) (domain.PurchaseOrder, error)
	SelectTenderWinner(ctx context.Context, agreementID, poID int64) (domain.PurchaseAgreement, error)

	// Idempotency
	GetIdempotency(ctx context.Context, key string) (*domain.IdempotencyRecord, error)
	SaveIdempotency(ctx context.Context, rec domain.IdempotencyRecord) error
}
