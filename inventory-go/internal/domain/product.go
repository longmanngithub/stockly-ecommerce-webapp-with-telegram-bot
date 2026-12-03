package domain

import "time"

// ProductType matches Odoo 20 product.template.type selection.
type ProductType string

const (
	ProductTypeConsu   ProductType = "consu"
	ProductTypeService ProductType = "service"
	ProductTypeCombo   ProductType = "combo"
)

// Category mirrors Odoo product.category with parent_path for fast tree matching.
type Category struct {
	ID           int64  `json:"id"`
	Name         string `json:"name"`
	ParentID     *int64 `json:"parent_id,omitempty"`
	ParentPath   string `json:"parent_path"`
	CompleteName string `json:"complete_name"`
}

// Product merges Odoo 20 product.template + product.product + stock computed quantities.
// Notice the Lab 1 top-level JSON fields (`sku`, `stock`, `price`) are preserved for compatibility.
type Product struct {
	ID              int64       `json:"id"`
	SKU             string      `json:"sku"`
	Barcode         string      `json:"barcode,omitempty"`
	Name            string      `json:"name"`
	Description     string      `json:"description,omitempty"`
	Type            ProductType `json:"type"`
	IsStorable      bool        `json:"is_storable"`
	CategoryID      int64       `json:"category_id"`
	CategoryName    string      `json:"category_name"`
	CategoryPath    string      `json:"category_path,omitempty"`
	Price           float64     `json:"price"`          // Effective sale price (alias for Lab 1)
	ListPrice       float64     `json:"list_price"`     // Odoo list_price
	OldPrice        float64     `json:"old_price"`      // Reference/MSRP price for retail display
	StandardPrice   float64     `json:"standard_price"` // Cost price
	SaleDiscountPct float64     `json:"sale_discount_pct"`
	UoMName         string      `json:"uom_name"`
	Active          bool        `json:"active"`
	SaleOK          bool        `json:"sale_ok"`
	ImageTag        string      `json:"image_tag,omitempty"`

	// Stock quantities computed from stock.quant + stock.move (Odoo stock/models/product.py)
	Stock            int     `json:"stock"`             // Free-to-use integer alias for Lab 1
	QtyAvailable     float64 `json:"qty_available"`     // On Hand
	ReservedQty      float64 `json:"reserved_qty"`      // Reserved in internal locations
	FreeQty          float64 `json:"free_qty"`          // qty_available - reserved_qty
	IncomingQty      float64 `json:"incoming_qty"`      // Active incoming moves
	OutgoingQty      float64 `json:"outgoing_qty"`      // Active outgoing moves
	VirtualAvailable float64 `json:"virtual_available"` // Forecasted: on_hand + incoming - outgoing
	MinQty           float64 `json:"min_qty"`           // Orderpoint threshold
	IsLowStock       bool    `json:"is_low_stock"`
}

type Pricelist struct {
	ID       int64           `json:"id"`
	Name     string          `json:"name"`
	Currency string          `json:"currency"`
	Active   bool            `json:"active"`
	Sequence int             `json:"sequence"`
	Items    []PricelistItem `json:"items,omitempty"`
}

type PricelistAppliedOn string

const (
	AppliedOnVariant  PricelistAppliedOn = "0_product_variant"
	AppliedOnProduct  PricelistAppliedOn = "1_product"
	AppliedOnCategory PricelistAppliedOn = "2_product_category"
	AppliedOnGlobal   PricelistAppliedOn = "3_global"
)

type ComputePriceMode string

const (
	ComputeFixed    ComputePriceMode = "fixed"
	ComputeDiscount ComputePriceMode = "discount"
	ComputeMarkup   ComputePriceMode = "markup"
)

type PricelistItem struct {
	ID             int64              `json:"id"`
	PricelistID    int64              `json:"pricelist_id"`
	AppliedOn      PricelistAppliedOn `json:"applied_on"`
	ProductID      *int64             `json:"product_id,omitempty"`
	CategoryID     *int64             `json:"category_id,omitempty"`
	CategoryPath   string             `json:"category_path,omitempty"`
	MinQuantity    float64            `json:"min_quantity"`
	ComputePrice   ComputePriceMode   `json:"compute_price"`
	FixedPrice     float64            `json:"fixed_price"`
	PriceDiscount  float64            `json:"price_discount"`
	PriceSurcharge float64            `json:"price_surcharge"`
	PriceRound     float64            `json:"price_round"`
	PriceMinMargin float64            `json:"price_min_margin"`
	PriceMaxMargin float64            `json:"price_max_margin"`
	DateStart      *time.Time         `json:"date_start,omitempty"`
	DateEnd        *time.Time         `json:"date_end,omitempty"`
}

type PriceEvaluation struct {
	SKU           string  `json:"sku"`
	Quantity      float64 `json:"quantity"`
	PricelistID   int64   `json:"pricelist_id"`
	PricelistName string  `json:"pricelist_name"`
	BasePrice     float64 `json:"base_price"`
	UnitPrice     float64 `json:"unit_price"`
	DiscountPct   float64 `json:"discount_pct"`
	MatchedRuleID *int64  `json:"matched_rule_id,omitempty"`
	AppliedOn     string  `json:"applied_on,omitempty"`
}
