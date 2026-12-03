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

	// Multi-Warehouse, Locations, Lots, Scrap & Returns
	ListWarehouses(ctx context.Context) ([]domain.Warehouse, error)
	CreateWarehouse(ctx context.Context, in domain.CreateWarehouseInput) (domain.Warehouse, error)
	ListLocations(ctx context.Context) ([]domain.Location, error)
	CreateLocation(ctx context.Context, in domain.CreateLocationInput) (domain.Location, error)
	ReturnPicking(ctx context.Context, pickingID int64) (domain.Picking, error)
	ListLots(ctx context.Context, sku string) ([]domain.StockLot, error)
	CreateLot(ctx context.Context, in domain.CreateLotInput) (domain.StockLot, error)
	ListScraps(ctx context.Context) ([]domain.StockScrap, error)
	CreateScrap(ctx context.Context, in domain.CreateScrapInput) (domain.StockScrap, error)

	// Suppliers & Procurement / Replenishment
	ListSuppliers(ctx context.Context, search string) ([]domain.Supplier, error)
	CreateSupplier(ctx context.Context, in domain.CreateSupplierInput) (domain.Supplier, error)
	UpdateSupplier(ctx context.Context, id int64, in domain.CreateSupplierInput) (domain.Supplier, error)
	ListProductSuppliers(ctx context.Context, sku string) ([]domain.ProductSupplierInfo, error)
	UpsertProductSupplier(ctx context.Context, sku string, in domain.UpsertProductSupplierInput) (domain.ProductSupplierInfo, error)
	DeleteProductSupplier(ctx context.Context, sku string, id int64) error
	ListPurchaseOrders(ctx context.Context, status string) ([]domain.PurchaseOrder, error)
	CreatePurchaseOrder(ctx context.Context, in domain.CreatePurchaseOrderInput) (domain.PurchaseOrder, error)
	ConfirmPurchaseOrder(ctx context.Context, id int64) (domain.PurchaseOrder, error)
	ReceivePurchaseOrder(ctx context.Context, id int64) (domain.PurchaseOrder, error)
	CancelPurchaseOrder(ctx context.Context, id int64) (domain.PurchaseOrder, error)
	RunAutoReplenishment(ctx context.Context) (domain.ReplenishResult, error)
	ReplenishProduct(ctx context.Context, sku string, in domain.ReplenishInput) (domain.PurchaseOrder, error)

	// Idempotency
	GetIdempotency(ctx context.Context, key string) (*domain.IdempotencyRecord, error)
	SaveIdempotency(ctx context.Context, rec domain.IdempotencyRecord) error
}
