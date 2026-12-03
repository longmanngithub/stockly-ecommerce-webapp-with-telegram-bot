package httpapi

import (
	"bytes"
	"encoding/json"
	"errors"
	"net/http"
	"strconv"
	"strings"

	"stockly/inventory-go/internal/domain"
	"stockly/inventory-go/internal/service"
)

type Handler struct {
	svc *service.InventoryService
}

func NewHandler(svc *service.InventoryService) *Handler {
	return &Handler{svc: svc}
}

func (h *Handler) RegisterRoutes(mux *http.ServeMux) {
	mux.HandleFunc("GET /health", h.Health)

	// Lab 1 compatible endpoints
	mux.HandleFunc("GET /products/{sku}", h.GetProductBySKU)
	mux.HandleFunc("POST /products/{sku}/reserve", h.ReserveSKU)
	mux.HandleFunc("POST /products/{sku}/release", h.ReleaseSKU)

	// Full Odoo-ported Inventory & Product API
	mux.HandleFunc("GET /api/v1/products", h.ListProducts)
	mux.HandleFunc("POST /api/v1/products", h.CreateProduct)
	mux.HandleFunc("GET /api/v1/products/{sku}", h.GetProductBySKU)
	mux.HandleFunc("PATCH /api/v1/products/{sku}", h.UpdateProduct)
	mux.HandleFunc("GET /api/v1/products/{sku}/price", h.EvaluatePrice)

	mux.HandleFunc("GET /api/v1/categories", h.ListCategories)
	mux.HandleFunc("POST /api/v1/categories", h.CreateCategory)

	mux.HandleFunc("GET /api/v1/pricelists", h.ListPricelists)

	mux.HandleFunc("POST /api/v1/inventory/check-batch", h.CheckBatch)

	mux.HandleFunc("GET /api/v1/stock/quants", h.ListQuants)
	mux.HandleFunc("POST /api/v1/stock/reservations", h.ReserveBatch)
	mux.HandleFunc("POST /api/v1/stock/reservations/{origin}/release", h.ReleaseByOrigin)
	mux.HandleFunc("GET /api/v1/stock/pickings", h.ListPickings)
	mux.HandleFunc("POST /api/v1/stock/pickings", h.CreatePicking)
	mux.HandleFunc("POST /api/v1/stock/pickings/{id}/validate", h.ValidatePicking)
	mux.HandleFunc("POST /api/v1/stock/adjustments", h.AdjustStock)

	mux.HandleFunc("GET /api/v1/stock/orderpoints", h.ListOrderpoints)
	mux.HandleFunc("GET /api/v1/stock/orderpoints/low-stock", h.ListLowStockOrderpoints)
	mux.HandleFunc("PUT /api/v1/stock/orderpoints/{sku}", h.UpsertOrderpoint)
}

func (h *Handler) Health(w http.ResponseWriter, r *http.Request) {
	writeJSON(w, http.StatusOK, map[string]any{
		"status":  "ok",
		"service": "inventory-go",
	})
}

func (h *Handler) ListProducts(w http.ResponseWriter, r *http.Request) {
	search := r.URL.Query().Get("search")
	var catID int64
	if raw := r.URL.Query().Get("category_id"); raw != "" {
		catID, _ = strconv.ParseInt(raw, 10, 64)
	}
	products, err := h.svc.ListProducts(r.Context(), search, catID)
	if err != nil {
		handleDomainError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"data": products})
}

func (h *Handler) GetProductBySKU(w http.ResponseWriter, r *http.Request) {
	sku := r.PathValue("sku")
	p, err := h.svc.GetBySKU(r.Context(), sku)
	if err != nil {
		handleDomainError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, p)
}

func (h *Handler) CreateProduct(w http.ResponseWriter, r *http.Request) {
	var in domain.CreateProductInput
	if err := json.NewDecoder(r.Body).Decode(&in); err != nil {
		writeError(w, http.StatusBadRequest, "invalid json payload")
		return
	}
	p, err := h.svc.CreateProduct(r.Context(), in)
	if err != nil {
		handleDomainError(w, err)
		return
	}
	writeJSON(w, http.StatusCreated, p)
}

func (h *Handler) UpdateProduct(w http.ResponseWriter, r *http.Request) {
	var in domain.UpdateProductInput
	if err := json.NewDecoder(r.Body).Decode(&in); err != nil {
		writeError(w, http.StatusBadRequest, "invalid json payload")
		return
	}
	p, err := h.svc.UpdateProduct(r.Context(), r.PathValue("sku"), in)
	if err != nil {
		handleDomainError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, p)
}

func (h *Handler) EvaluatePrice(w http.ResponseWriter, r *http.Request) {
	qty := 1.0
	if raw := r.URL.Query().Get("qty"); raw != "" {
		if parsed, err := strconv.ParseFloat(raw, 64); err == nil && parsed > 0 {
			qty = parsed
		}
	}
	pricelistID := int64(1)
	if raw := r.URL.Query().Get("pricelist_id"); raw != "" {
		if parsed, err := strconv.ParseInt(raw, 10, 64); err == nil && parsed > 0 {
			pricelistID = parsed
		}
	}
	eval, err := h.svc.EvaluateProductPrice(r.Context(), r.PathValue("sku"), qty, pricelistID)
	if err != nil {
		handleDomainError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, eval)
}

func (h *Handler) ListCategories(w http.ResponseWriter, r *http.Request) {
	cats, err := h.svc.ListCategories(r.Context())
	if err != nil {
		handleDomainError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"data": cats})
}

func (h *Handler) CreateCategory(w http.ResponseWriter, r *http.Request) {
	var body struct {
		Name     string `json:"name"`
		ParentID *int64 `json:"parent_id"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		writeError(w, http.StatusBadRequest, "invalid json payload")
		return
	}
	cat, err := h.svc.CreateCategory(r.Context(), body.Name, body.ParentID)
	if err != nil {
		handleDomainError(w, err)
		return
	}
	writeJSON(w, http.StatusCreated, cat)
}

func (h *Handler) ListPricelists(w http.ResponseWriter, r *http.Request) {
	lists, err := h.svc.ListPricelists(r.Context())
	if err != nil {
		handleDomainError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"data": lists})
}

func (h *Handler) CheckBatch(w http.ResponseWriter, r *http.Request) {
	var body struct {
		SKUs []string `json:"skus"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		writeError(w, http.StatusBadRequest, "invalid json payload")
		return
	}
	products, err := h.svc.CheckAll(r.Context(), body.SKUs)
	if err != nil {
		handleDomainError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"data": products})
}

func (h *Handler) ReserveSKU(w http.ResponseWriter, r *http.Request) {
	sku := r.PathValue("sku")
	if h.serveIdempotentIfPresent(w, r) {
		return
	}
	var body struct {
		Qty    float64 `json:"qty"`
		Origin string  `json:"origin"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		writeError(w, http.StatusBadRequest, "invalid json payload")
		return
	}
	pk, err := h.svc.Reserve(r.Context(), body.Origin, []domain.ReservationLine{{SKU: sku, Qty: body.Qty}})
	if err != nil {
		handleDomainError(w, err)
		return
	}
	h.writeJSONWithIdempotency(w, r, http.StatusOK, map[string]any{
		"reserved": true,
		"sku":      sku,
		"qty":      body.Qty,
		"picking":  pk,
	})
}

func (h *Handler) ReleaseSKU(w http.ResponseWriter, r *http.Request) {
	sku := r.PathValue("sku")
	var body struct {
		Qty    float64 `json:"qty"`
		Origin string  `json:"origin"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		writeError(w, http.StatusBadRequest, "invalid json payload")
		return
	}
	if err := h.svc.ReleaseSKU(r.Context(), sku, body.Qty, body.Origin); err != nil {
		handleDomainError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"released": true,
		"sku":      sku,
		"qty":      body.Qty,
	})
}

func (h *Handler) ReserveBatch(w http.ResponseWriter, r *http.Request) {
	if h.serveIdempotentIfPresent(w, r) {
		return
	}
	var body struct {
		Origin string                   `json:"origin"`
		Lines  []domain.ReservationLine `json:"lines"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		writeError(w, http.StatusBadRequest, "invalid json payload")
		return
	}
	pk, err := h.svc.Reserve(r.Context(), body.Origin, body.Lines)
	if err != nil {
		handleDomainError(w, err)
		return
	}
	h.writeJSONWithIdempotency(w, r, http.StatusOK, pk)
}

func (h *Handler) ReleaseByOrigin(w http.ResponseWriter, r *http.Request) {
	origin := r.PathValue("origin")
	pk, err := h.svc.ReleaseByOrigin(r.Context(), origin)
	if err != nil {
		handleDomainError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, pk)
}

func (h *Handler) ListQuants(w http.ResponseWriter, r *http.Request) {
	quants, err := h.svc.ListQuants(r.Context())
	if err != nil {
		handleDomainError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"data": quants})
}

func (h *Handler) ListPickings(w http.ResponseWriter, r *http.Request) {
	origin := r.URL.Query().Get("origin")
	pickings, err := h.svc.ListPickings(r.Context(), origin)
	if err != nil {
		handleDomainError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"data": pickings})
}

func (h *Handler) CreatePicking(w http.ResponseWriter, r *http.Request) {
	var in domain.CreatePickingInput
	if err := json.NewDecoder(r.Body).Decode(&in); err != nil {
		writeError(w, http.StatusBadRequest, "invalid json payload")
		return
	}
	pk, err := h.svc.CreatePicking(r.Context(), in)
	if err != nil {
		handleDomainError(w, err)
		return
	}
	writeJSON(w, http.StatusCreated, pk)
}

func (h *Handler) ValidatePicking(w http.ResponseWriter, r *http.Request) {
	id, err := strconv.ParseInt(r.PathValue("id"), 10, 64)
	if err != nil {
		writeError(w, http.StatusBadRequest, "invalid picking id")
		return
	}
	pk, err := h.svc.ValidatePicking(r.Context(), id)
	if err != nil {
		handleDomainError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, pk)
}

func (h *Handler) AdjustStock(w http.ResponseWriter, r *http.Request) {
	var in domain.AdjustmentInput
	if err := json.NewDecoder(r.Body).Decode(&in); err != nil {
		writeError(w, http.StatusBadRequest, "invalid json payload")
		return
	}
	q, err := h.svc.AdjustStock(r.Context(), in)
	if err != nil {
		handleDomainError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, q)
}

func (h *Handler) ListOrderpoints(w http.ResponseWriter, r *http.Request) {
	onlyLow := strings.EqualFold(r.URL.Query().Get("low_stock"), "true")
	ops, err := h.svc.ListOrderpoints(r.Context(), onlyLow)
	if err != nil {
		handleDomainError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"data": ops})
}

func (h *Handler) ListLowStockOrderpoints(w http.ResponseWriter, r *http.Request) {
	ops, err := h.svc.ListOrderpoints(r.Context(), true)
	if err != nil {
		handleDomainError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"data": ops})
}

func (h *Handler) UpsertOrderpoint(w http.ResponseWriter, r *http.Request) {
	var body struct {
		ProductMinQty float64 `json:"product_min_qty"`
		ProductMaxQty float64 `json:"product_max_qty"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		writeError(w, http.StatusBadRequest, "invalid json payload")
		return
	}
	op, err := h.svc.UpsertOrderpoint(r.Context(), r.PathValue("sku"), body.ProductMinQty, body.ProductMaxQty)
	if err != nil {
		handleDomainError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, op)
}

func (h *Handler) serveIdempotentIfPresent(w http.ResponseWriter, r *http.Request) bool {
	key := strings.TrimSpace(r.Header.Get("Idempotency-Key"))
	if key == "" {
		return false
	}
	rec, err := h.svc.GetIdempotency(r.Context(), key)
	if err != nil || rec == nil {
		return false
	}
	w.Header().Set("Content-Type", "application/json")
	w.Header().Set("X-Idempotent-Replay", "true")
	w.WriteHeader(rec.StatusCode)
	_, _ = w.Write(rec.ResponseBody)
	return true
}

func (h *Handler) writeJSONWithIdempotency(w http.ResponseWriter, r *http.Request, status int, payload any) {
	var buf bytes.Buffer
	_ = json.NewEncoder(&buf).Encode(payload)
	key := strings.TrimSpace(r.Header.Get("Idempotency-Key"))
	if key != "" {
		_ = h.svc.SaveIdempotency(r.Context(), domain.IdempotencyRecord{
			Key:          key,
			Endpoint:     r.URL.Path,
			StatusCode:   status,
			ResponseBody: buf.Bytes(),
		})
	}
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	_, _ = w.Write(buf.Bytes())
}

func handleDomainError(w http.ResponseWriter, err error) {
	switch {
	case errors.Is(err, domain.ErrNotFound):
		writeError(w, http.StatusNotFound, "not found")
	case errors.Is(err, domain.ErrInsufficientStock):
		writeError(w, http.StatusConflict, "insufficient stock")
	case errors.Is(err, domain.ErrDuplicateSKU):
		writeError(w, http.StatusConflict, "sku already exists")
	case errors.Is(err, domain.ErrInvalidState):
		writeError(w, http.StatusConflict, "invalid picking state transition")
	case errors.Is(err, domain.ErrInvalidInput):
		writeError(w, http.StatusBadRequest, "invalid input")
	default:
		writeError(w, http.StatusInternalServerError, "internal error")
	}
}

func writeJSON(w http.ResponseWriter, status int, payload any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(payload)
}

func writeError(w http.ResponseWriter, status int, msg string) {
	writeJSON(w, status, map[string]string{"error": msg})
}
