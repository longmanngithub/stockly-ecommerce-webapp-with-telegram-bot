package domain

import "time"

type LocationUsage string

const (
	LocationSupplier  LocationUsage = "supplier"
	LocationView      LocationUsage = "view"
	LocationInternal  LocationUsage = "internal"
	LocationCustomer  LocationUsage = "customer"
	LocationInventory LocationUsage = "inventory"
)

type Warehouse struct {
	ID             int64  `json:"id"`
	Code           string `json:"code"`
	Name           string `json:"name"`
	ReceptionSteps string `json:"reception_steps,omitempty"`
	DeliverySteps  string `json:"delivery_steps,omitempty"`
	Address        string `json:"address,omitempty"`
}

type Location struct {
	ID              int64         `json:"id"`
	Name            string        `json:"name"`
	CompleteName    string        `json:"complete_name"`
	Usage           LocationUsage `json:"usage"`
	WarehouseID     *int64        `json:"warehouse_id,omitempty"`
	ParentID        *int64        `json:"parent_id,omitempty"`
	RemovalStrategy string        `json:"removal_strategy,omitempty"`
	MaxCapacity     float64       `json:"max_capacity,omitempty"`
	Active          bool          `json:"active"`
}

type Quant struct {
	ID                int64     `json:"id"`
	ProductID         int64     `json:"product_id"`
	SKU               string    `json:"sku"`
	ProductName       string    `json:"product_name"`
	LocationID        int64     `json:"location_id"`
	LocationName      string    `json:"location_name"`
	Quantity          float64   `json:"quantity"`
	ReservedQuantity  float64   `json:"reserved_quantity"`
	AvailableQuantity float64   `json:"available_quantity"`
	InDate            time.Time `json:"in_date"`
	UpdatedAt         time.Time `json:"updated_at"`
}

type PickingType string

const (
	PickingIncoming PickingType = "incoming"
	PickingOutgoing PickingType = "outgoing"
	PickingInternal PickingType = "internal"
)

type MoveState string

const (
	StateDraft     MoveState = "draft"
	StateWaiting   MoveState = "waiting"
	StateConfirmed MoveState = "confirmed"
	StatePartial   MoveState = "partially_available"
	StateAssigned  MoveState = "assigned"
	StateDone      MoveState = "done"
	StateCancel    MoveState = "cancel"
)

type Picking struct {
	ID               int64       `json:"id"`
	Name             string      `json:"name"`
	Origin           string      `json:"origin"`
	PickingType      PickingType `json:"picking_type"`
	LocationID       int64       `json:"location_id"`
	LocationName     string      `json:"location_name,omitempty"`
	LocationDestID   int64       `json:"location_dest_id"`
	LocationDestName string      `json:"location_dest_name,omitempty"`
	PartnerName      string      `json:"partner_name,omitempty"`
	Priority         string      `json:"priority,omitempty"`
	Note             string      `json:"note,omitempty"`
	BackorderID      *int64      `json:"backorder_id,omitempty"`
	BatchID          *int64      `json:"batch_id,omitempty"`
	State            MoveState   `json:"state"`
	ScheduledDate    time.Time   `json:"scheduled_date"`
	DateDone         *time.Time  `json:"date_done,omitempty"`
	Moves            []Move      `json:"moves"`
}

type Move struct {
	ID               int64     `json:"id"`
	PickingID        int64     `json:"picking_id"`
	ProductID        int64     `json:"product_id"`
	SKU              string    `json:"sku"`
	ProductName      string    `json:"product_name,omitempty"`
	DemandQty        float64   `json:"product_uom_qty"`
	ReservedQty      float64   `json:"reserved_qty"`
	DoneQty          float64   `json:"done_qty"`
	LocationID       int64     `json:"location_id"`
	LocationName     string    `json:"location_name,omitempty"`
	LocationDestID   int64     `json:"location_dest_id"`
	LocationDestName string    `json:"location_dest_name,omitempty"`
	LotID            *int64    `json:"lot_id,omitempty"`
	LotName          string    `json:"lot_name,omitempty"`
	PackageID        *int64    `json:"package_id,omitempty"`
	PackageName      string    `json:"package_name,omitempty"`
	UoMName          string    `json:"uom_name,omitempty"`
	Origin           string    `json:"origin"`
	State            MoveState `json:"state"`
	CreatedAt        time.Time `json:"created_at"`
}

// Orderpoint defines minimum/maximum warehouse reordering thresholds for low-stock alerts.
type Orderpoint struct {
	ID            int64   `json:"id"`
	Name          string  `json:"name"`
	ProductID     int64   `json:"product_id"`
	SKU           string  `json:"sku"`
	ProductName   string  `json:"product_name"`
	LocationID    int64   `json:"location_id"`
	ProductMinQty float64 `json:"product_min_qty"`
	ProductMaxQty float64 `json:"product_max_qty"`
	QtyOnHand     float64 `json:"qty_on_hand"`
	QtyForecast   float64 `json:"qty_forecast"`
	QtyToOrder    float64 `json:"qty_to_order"`
	IsLowStock    bool    `json:"is_low_stock"`
	Active        bool    `json:"active"`
}

type ReservationLine struct {
	SKU       string  `json:"sku"`
	Qty       float64 `json:"qty"`
	LotID     *int64  `json:"lot_id,omitempty"`
	PackageID *int64  `json:"package_id,omitempty"`
	UoMID     *int64  `json:"uom_id,omitempty"`
}

type CreateProductInput struct {
	SKU           string            `json:"sku"`
	Barcode       string            `json:"barcode"`
	Name          string            `json:"name"`
	Description   string            `json:"description"`
	Type          ProductType       `json:"type"`
	IsStorable    *bool             `json:"is_storable"`
	CategoryID    int64             `json:"category_id"`
	ListPrice     float64           `json:"list_price"`
	OldPrice      float64           `json:"old_price"`
	StandardPrice float64           `json:"standard_price"`
	InitialStock  float64           `json:"initial_stock"`
	MinQty        float64           `json:"min_qty"`
	MaxQty        float64           `json:"max_qty"`
	ImageURL      string            `json:"image_url"`
	Tags          []string          `json:"tags"`
	Attributes    map[string]string `json:"attributes"`
	Weight        float64           `json:"weight"`
	Tracking      string            `json:"tracking"`
}

type UpdateProductInput struct {
	Name          *string            `json:"name"`
	Description   *string            `json:"description"`
	CategoryID    *int64             `json:"category_id"`
	ListPrice     *float64           `json:"list_price"`
	OldPrice      *float64           `json:"old_price"`
	StandardPrice *float64           `json:"standard_price"`
	Active        *bool              `json:"active"`
	SaleOK        *bool              `json:"sale_ok"`
	ImageURL      *string            `json:"image_url"`
	Tags          *[]string          `json:"tags"`
	Attributes    *map[string]string `json:"attributes"`
	Weight        *float64           `json:"weight"`
	Tracking      *string            `json:"tracking"`
}

type ProductQuery struct {
	Search     string
	CategoryID int64
	LowStock   bool
	Sort       string // sku | name | price | stock
	Page       int
	PerPage    int
}

type PaginationMeta struct {
	Page       int  `json:"page"`
	PerPage    int  `json:"per_page"`
	Total      int  `json:"total"`
	TotalPages int  `json:"total_pages"`
	HasMore    bool `json:"has_more"`
}

type AdjustmentInput struct {
	SKU         string  `json:"sku"`
	LocationID  int64   `json:"location_id"`
	LotID       *int64  `json:"lot_id,omitempty"`
	NewQuantity float64 `json:"new_quantity"`
	Reason      string  `json:"reason"`
}

type CreatePickingInput struct {
	Origin         string            `json:"origin"`
	PickingType    PickingType       `json:"picking_type"`
	LocationID     int64             `json:"location_id"`
	LocationDestID int64             `json:"location_dest_id"`
	PartnerName    string            `json:"partner_name"`
	ScheduledDate  string            `json:"scheduled_date"`
	Priority       string            `json:"priority"`
	Note           string            `json:"note"`
	BatchID        *int64            `json:"batch_id,omitempty"`
	Lines          []ReservationLine `json:"lines"`
}

type ValidatePickingInput struct {
	LineDoneQty     map[int64]float64 `json:"line_done_qty"`
	CreateBackorder bool              `json:"create_backorder"`
}

type IdempotencyRecord struct {
	Key          string
	Endpoint     string
	StatusCode   int
	ResponseBody []byte
}
