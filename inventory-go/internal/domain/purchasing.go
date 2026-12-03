package domain

import "time"

type PurchaseOrderState string

const (
	POStateDraft     PurchaseOrderState = "draft"
	POStateSent      PurchaseOrderState = "sent"
	POStateToApprove PurchaseOrderState = "to_approve"
	POStatePurchase  PurchaseOrderState = "purchase"
	POStateDone      PurchaseOrderState = "done"
	POStateCancel    PurchaseOrderState = "cancel"
)

type Supplier struct {
	ID          int64     `json:"id"`
	Name        string    `json:"name"`
	Code        string    `json:"code"`
	Email       string    `json:"email"`
	Phone       string    `json:"phone"`
	CountryCode string    `json:"country_code"`
	City        string    `json:"city"`
	LeadTimeDay int       `json:"lead_time_days"`
	Active      bool      `json:"active"`
	Notes       string    `json:"notes,omitempty"`
	SKUCount    int       `json:"sku_count,omitempty"`
	CreatedAt   time.Time `json:"created_at"`
}

type CreateSupplierInput struct {
	Name        string `json:"name"`
	Code        string `json:"code"`
	Email       string `json:"email"`
	Phone       string `json:"phone"`
	CountryCode string `json:"country_code"`
	City        string `json:"city"`
	LeadTimeDay int    `json:"lead_time_days"`
	Notes       string `json:"notes"`
}

type ProductSupplierInfo struct {
	ID           int64   `json:"id"`
	ProductID    int64   `json:"product_id"`
	SKU          string  `json:"sku"`
	ProductName  string  `json:"product_name,omitempty"`
	SupplierID   int64   `json:"supplier_id"`
	SupplierName string  `json:"supplier_name"`
	VendorCode   string  `json:"vendor_code"`
	MinQty       float64 `json:"min_qty"`
	Price        float64 `json:"price"`
	Currency     string  `json:"currency"`
	DelayDays    int     `json:"delay_days"`
	Sequence     int     `json:"sequence"`
}

type UpsertProductSupplierInput struct {
	SupplierID int64   `json:"supplier_id"`
	VendorCode string  `json:"vendor_code"`
	MinQty     float64 `json:"min_qty"`
	Price      float64 `json:"price"`
	DelayDays  int     `json:"delay_days"`
	Sequence   int     `json:"sequence"`
}

type PurchaseOrderLine struct {
	ID          int64   `json:"id"`
	OrderID     int64   `json:"order_id"`
	ProductID   int64   `json:"product_id"`
	SKU         string  `json:"sku"`
	ProductName string  `json:"product_name"`
	Quantity    float64 `json:"quantity"`
	ReceivedQty float64 `json:"received_qty"`
	PriceUnit   float64 `json:"price_unit"`
	Subtotal    float64 `json:"subtotal"`
}

type PurchaseOrder struct {
	ID               int64               `json:"id"`
	Name             string              `json:"name"`
	SupplierID       int64               `json:"supplier_id"`
	SupplierName     string              `json:"supplier_name"`
	WarehouseID      int64               `json:"warehouse_id"`
	WarehouseCode    string              `json:"warehouse_code"`
	Origin           string              `json:"origin,omitempty"`
	State            PurchaseOrderState  `json:"state"`
	ReceiptStatus    string              `json:"receipt_status,omitempty"`
	InvoiceStatus    string              `json:"invoice_status,omitempty"`
	PaymentTerms     string              `json:"payment_terms,omitempty"`
	VendorRef        string              `json:"vendor_ref,omitempty"`
	Incoterm         string              `json:"incoterm,omitempty"`
	AgreementID      *int64              `json:"agreement_id,omitempty"`
	ApprovalRequired bool                `json:"approval_required,omitempty"`
	AmountTotal      float64             `json:"amount_total"`
	Currency         string              `json:"currency"`
	ExpectedDate     time.Time           `json:"expected_date"`
	ReceiptPickingID *int64              `json:"receipt_picking_id,omitempty"`
	ReceiptRef       string              `json:"receipt_ref,omitempty"`
	Notes            string              `json:"notes,omitempty"`
	Lines            []PurchaseOrderLine `json:"lines"`
	CreatedAt        time.Time           `json:"created_at"`
}

type ReceivePurchaseOrderInput struct {
	LineQtys        map[int64]float64 `json:"line_qtys"`
	CreateBackorder bool              `json:"create_backorder"`
}

type PurchaseOrderLineInput struct {
	SKU       string  `json:"sku"`
	Quantity  float64 `json:"quantity"`
	PriceUnit float64 `json:"price_unit"`
}

type CreatePurchaseOrderInput struct {
	SupplierID       int64                    `json:"supplier_id"`
	WarehouseID      int64                    `json:"warehouse_id"`
	Origin           string                   `json:"origin"`
	PaymentTerms     string                   `json:"payment_terms"`
	VendorRef        string                   `json:"vendor_ref"`
	Incoterm         string                   `json:"incoterm"`
	AgreementID      *int64                   `json:"agreement_id,omitempty"`
	ApprovalRequired bool                     `json:"approval_required"`
	Notes            string                   `json:"notes"`
	AutoConfirm      bool                     `json:"auto_confirm"`
	Lines            []PurchaseOrderLineInput `json:"lines"`
}

type ReplenishInput struct {
	Quantity    float64 `json:"quantity"`
	SupplierID  int64   `json:"supplier_id"`
	WarehouseID int64   `json:"warehouse_id"`
	AutoConfirm bool    `json:"auto_confirm"`
}

type ReplenishResult struct {
	PurchaseOrders []PurchaseOrder `json:"purchase_orders"`
	ItemsOrdered   int             `json:"items_ordered"`
}

type StockLot struct {
	ID             int64      `json:"id"`
	Name           string     `json:"name"`
	ProductID      int64      `json:"product_id"`
	SKU            string     `json:"sku"`
	ProductName    string     `json:"product_name"`
	Quantity       float64    `json:"quantity"`
	ExpirationDate *time.Time `json:"expiration_date,omitempty"`
	Note           string     `json:"note,omitempty"`
	CreatedAt      time.Time  `json:"created_at"`
}

type CreateLotInput struct {
	Name           string  `json:"name"`
	SKU            string  `json:"sku"`
	Quantity       float64 `json:"quantity"`
	ExpirationDate string  `json:"expiration_date"`
	Note           string  `json:"note"`
}

type StockScrap struct {
	ID         int64     `json:"id"`
	Name       string    `json:"name"`
	ProductID  int64     `json:"product_id"`
	SKU        string    `json:"sku"`
	ProductName string   `json:"product_name"`
	Quantity   float64   `json:"quantity"`
	LocationID int64     `json:"location_id"`
	Reason     string    `json:"reason"`
	State      string    `json:"state"`
	CreatedAt  time.Time `json:"created_at"`
}

type CreateScrapInput struct {
	SKU        string  `json:"sku"`
	Quantity   float64 `json:"quantity"`
	LocationID int64   `json:"location_id"`
	Reason     string  `json:"reason"`
}

type CreateWarehouseInput struct {
	Code           string `json:"code"`
	Name           string `json:"name"`
	ReceptionSteps string `json:"reception_steps"`
	DeliverySteps  string `json:"delivery_steps"`
	Address        string `json:"address"`
}

type CreateLocationInput struct {
	Name            string        `json:"name"`
	Usage           LocationUsage `json:"usage"`
	WarehouseID     *int64        `json:"warehouse_id"`
	ParentID        *int64        `json:"parent_id,omitempty"`
	RemovalStrategy string        `json:"removal_strategy"`
	MaxCapacity     float64       `json:"max_capacity"`
}
