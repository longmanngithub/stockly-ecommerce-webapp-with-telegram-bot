package domain

import "time"

type UnitOfMeasure struct {
	ID       int64   `json:"id"`
	Name     string  `json:"name"`
	Category string  `json:"category"`
	UoMType  string  `json:"uom_type"` // reference | bigger | smaller
	Ratio    float64 `json:"ratio"`
	Active   bool    `json:"active"`
}

type CreateUoMInput struct {
	Name     string  `json:"name"`
	Category string  `json:"category"`
	UoMType  string  `json:"uom_type"`
	Ratio    float64 `json:"ratio"`
}

type ProductAttributeValue struct {
	ID          int64  `json:"id"`
	AttributeID int64  `json:"attribute_id"`
	Name        string `json:"name"`
	HTMLColor   string `json:"html_color,omitempty"`
}

type ProductAttribute struct {
	ID         int64                   `json:"id"`
	Name       string                  `json:"name"`
	CreateMode string                  `json:"create_mode"` // always | dynamic | no_variant
	Values     []ProductAttributeValue `json:"values"`
}

type CreateAttributeInput struct {
	Name       string   `json:"name"`
	CreateMode string   `json:"create_mode"`
	Values     []string `json:"values"`
}

type CreateVariantInput struct {
	SKU           string            `json:"sku"`
	Barcode       string            `json:"barcode"`
	Name          string            `json:"name"`
	Attributes    map[string]string `json:"attributes"`
	ListPrice     float64           `json:"list_price"`
	StandardPrice float64           `json:"standard_price"`
	InitialStock  float64           `json:"initial_stock"`
	ImageURL      string            `json:"image_url"`
}

type PutawayRule struct {
	ID              int64  `json:"id"`
	LocationInID    int64  `json:"location_in_id"`
	LocationInName  string `json:"location_in_name"`
	ProductID       *int64 `json:"product_id,omitempty"`
	SKU             string `json:"sku,omitempty"`
	CategoryID      *int64 `json:"category_id,omitempty"`
	CategoryName    string `json:"category_name,omitempty"`
	LocationOutID   int64  `json:"location_out_id"`
	LocationOutName string `json:"location_out_name"`
	Active          bool   `json:"active"`
}

type CreatePutawayRuleInput struct {
	LocationInID  int64  `json:"location_in_id"`
	SKU           string `json:"sku"`
	CategoryID    *int64 `json:"category_id,omitempty"`
	LocationOutID int64  `json:"location_out_id"`
}

type StockRule struct {
	ID               int64  `json:"id"`
	RouteID          int64  `json:"route_id"`
	Name             string `json:"name"`
	Action           string `json:"action"` // pull | push | buy
	LocationSrcID    int64  `json:"location_src_id"`
	LocationSrcName  string `json:"location_src_name"`
	LocationDestID   int64  `json:"location_dest_id"`
	LocationDestName string `json:"location_dest_name"`
	Sequence         int    `json:"sequence"`
}

type StockRoute struct {
	ID     int64       `json:"id"`
	Name   string      `json:"name"`
	Active bool        `json:"active"`
	Rules  []StockRule `json:"rules"`
}

type CreateRouteRuleInput struct {
	Name           string `json:"name"`
	Action         string `json:"action"`
	LocationSrcID  int64  `json:"location_src_id"`
	LocationDestID int64  `json:"location_dest_id"`
	Sequence       int    `json:"sequence"`
}

type CreateRouteInput struct {
	Name  string                 `json:"name"`
	Rules []CreateRouteRuleInput `json:"rules"`
}

type StockPackageType struct {
	ID        int64   `json:"id"`
	Name      string  `json:"name"`
	MaxWeight float64 `json:"max_weight"`
	Width     float64 `json:"width"`
	Length    float64 `json:"length"`
	Height    float64 `json:"height"`
}

type CreatePackageTypeInput struct {
	Name      string  `json:"name"`
	MaxWeight float64 `json:"max_weight"`
	Width     float64 `json:"width"`
	Length    float64 `json:"length"`
	Height    float64 `json:"height"`
}

type PackageContent struct {
	SKU         string  `json:"sku"`
	ProductName string  `json:"product_name"`
	Quantity    float64 `json:"quantity"`
}

type StockPackage struct {
	ID            int64            `json:"id"`
	Name          string           `json:"name"`
	PackageTypeID *int64           `json:"package_type_id,omitempty"`
	TypeName      string           `json:"type_name,omitempty"`
	LocationID    int64            `json:"location_id"`
	LocationName  string           `json:"location_name"`
	Weight        float64          `json:"weight"`
	Contents      []PackageContent `json:"contents"`
	CreatedAt     time.Time        `json:"created_at"`
}

type CreatePackageInput struct {
	Name          string  `json:"name"`
	PackageTypeID *int64  `json:"package_type_id,omitempty"`
	LocationID    int64   `json:"location_id"`
	SKU           string  `json:"sku"`
	Quantity      float64 `json:"quantity"`
	Weight        float64 `json:"weight"`
}

type MovePackageInput struct {
	LocationDestID int64 `json:"location_dest_id"`
}

type PickingBatch struct {
	ID         int64     `json:"id"`
	Name       string    `json:"name"`
	State      string    `json:"state"` // draft | in_progress | done | cancel
	UserName   string    `json:"user_name,omitempty"`
	PickingIDs []int64   `json:"picking_ids"`
	Pickings   []Picking `json:"pickings,omitempty"`
	CreatedAt  time.Time `json:"created_at"`
}

type CreateBatchInput struct {
	Name       string  `json:"name"`
	UserName   string  `json:"user_name"`
	PickingIDs []int64 `json:"picking_ids"`
}

type ValuationLayer struct {
	ID          int64     `json:"id"`
	ProductID   int64     `json:"product_id"`
	SKU         string    `json:"sku"`
	ProductName string    `json:"product_name"`
	Quantity    float64   `json:"quantity"`
	UnitCost    float64   `json:"unit_cost"`
	Value       float64   `json:"value"`
	Method      string    `json:"method"` // fifo | avco | standard
	Reference   string    `json:"reference"`
	CreatedAt   time.Time `json:"created_at"`
}

type LandedCostLine struct {
	Name   string  `json:"name"`
	Amount float64 `json:"amount"`
}

type LandedCost struct {
	ID          int64            `json:"id"`
	Name        string           `json:"name"`
	PickingID   int64            `json:"picking_id"`
	PickingRef  string           `json:"picking_ref"`
	SplitMethod string           `json:"split_method"` // equal | by_quantity | by_current_cost | by_weight
	TotalCost   float64          `json:"total_cost"`
	Lines       []LandedCostLine `json:"lines"`
	State       string           `json:"state"`
	CreatedAt   time.Time        `json:"created_at"`
}

type CreateLandedCostInput struct {
	PickingID   int64            `json:"picking_id"`
	SplitMethod string           `json:"split_method"`
	Lines       []LandedCostLine `json:"lines"`
}

type ForecastEntry struct {
	DocumentType string    `json:"document_type"` // picking | purchase | sale
	Reference    string    `json:"reference"`
	Direction    string    `json:"direction"` // in | out
	Quantity     float64   `json:"quantity"`
	ScheduledAt  time.Time `json:"scheduled_at"`
	RunningQty   float64   `json:"running_qty"`
}

type StockForecast struct {
	SKU         string          `json:"sku"`
	ProductName string          `json:"product_name"`
	OnHand      float64         `json:"on_hand"`
	Incoming    float64         `json:"incoming"`
	Outgoing    float64         `json:"outgoing"`
	Forecasted  float64         `json:"forecasted"`
	Entries     []ForecastEntry `json:"entries"`
}

type PurchaseAgreementLine struct {
	ID         int64   `json:"id"`
	ProductID  int64   `json:"product_id"`
	SKU        string  `json:"sku"`
	ProductName string `json:"product_name"`
	Quantity   float64 `json:"quantity"`
	OrderedQty float64 `json:"ordered_qty"`
	PriceUnit  float64 `json:"price_unit"`
}

type PurchaseAgreement struct {
	ID            int64                   `json:"id"`
	Name          string                  `json:"name"`
	AgreementType string                  `json:"agreement_type"` // blanket | tender
	SupplierID    int64                   `json:"supplier_id"`
	SupplierName  string                  `json:"supplier_name"`
	State         string                  `json:"state"` // draft | ongoing | done | cancel
	StartDate     string                  `json:"start_date"`
	EndDate       string                  `json:"end_date"`
	Notes         string                  `json:"notes,omitempty"`
	Lines         []PurchaseAgreementLine `json:"lines"`
	POIDs         []int64                 `json:"po_ids"`
	CreatedAt     time.Time               `json:"created_at"`
}

type CreatePurchaseAgreementLineInput struct {
	SKU       string  `json:"sku"`
	Quantity  float64 `json:"quantity"`
	PriceUnit float64 `json:"price_unit"`
}

type CreatePurchaseAgreementInput struct {
	AgreementType string                             `json:"agreement_type"`
	SupplierID    int64                              `json:"supplier_id"`
	StartDate     string                             `json:"start_date"`
	EndDate       string                             `json:"end_date"`
	Notes         string                             `json:"notes"`
	Lines         []CreatePurchaseAgreementLineInput `json:"lines"`
}

type CreatePricelistInput struct {
	Name     string `json:"name"`
	Currency string `json:"currency"`
	Sequence int    `json:"sequence"`
}

type CreatePricelistItemInput struct {
	AppliedOn      PricelistAppliedOn `json:"applied_on"`
	SKU            string             `json:"sku"`
	CategoryID     *int64             `json:"category_id,omitempty"`
	MinQuantity    float64            `json:"min_quantity"`
	ComputePrice   ComputePriceMode   `json:"compute_price"`
	FixedPrice     float64            `json:"fixed_price"`
	PriceDiscount  float64            `json:"price_discount"`
	PriceSurcharge float64            `json:"price_surcharge"`
	PriceRound     float64            `json:"price_round"`
	PriceMinMargin float64            `json:"price_min_margin"`
	PriceMaxMargin float64            `json:"price_max_margin"`
}
