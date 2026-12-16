package httpapi

import (
	"bytes"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"strconv"
	"strings"

	"stockly/inventory-go/internal/domain"
	"stockly/inventory-go/internal/service"
)

type Handler struct {
	svc            *service.InventoryService
	internalSecret string
	metrics        *MetricsCollector
}

func NewHandler(svc *service.InventoryService, internalSecret string, metrics *MetricsCollector) *Handler {
	return &Handler{
		svc:            svc,
		internalSecret: strings.TrimSpace(internalSecret),
		metrics:        metrics,
	}
}

func (h *Handler) RegisterRoutes(mux *http.ServeMux) {
	// Liveness, Readiness & Prometheus Metrics
	mux.HandleFunc("GET /health", h.Health)
	mux.HandleFunc("GET /healthz", h.Health)
	mux.HandleFunc("GET /readyz", h.Ready)
	mux.HandleFunc("GET /metrics", RequireInternalSecret(h.internalSecret, h.Metrics))

	// Direct product lookup & reservation endpoints (mutating routes require internal secret when configured)
	mux.HandleFunc("GET /products/{sku}", h.GetProductBySKU)
	mux.HandleFunc("POST /products/{sku}/reserve", RequireInternalSecret(h.internalSecret, h.ReserveSKU))
	mux.HandleFunc("POST /products/{sku}/release", RequireInternalSecret(h.internalSecret, h.ReleaseSKU))

	// Full Inventory & Product API v1
	mux.HandleFunc("GET /api/v1/products", h.ListProducts)
	mux.HandleFunc("POST /api/v1/products", RequireInternalSecret(h.internalSecret, h.CreateProduct))
	mux.HandleFunc("GET /api/v1/products/{sku}", h.GetProductBySKU)
	mux.HandleFunc("PATCH /api/v1/products/{sku}", RequireInternalSecret(h.internalSecret, h.UpdateProduct))
	mux.HandleFunc("GET /api/v1/products/{sku}/price", h.EvaluatePrice)

	mux.HandleFunc("GET /api/v1/categories", h.ListCategories)
	mux.HandleFunc("POST /api/v1/categories", RequireInternalSecret(h.internalSecret, h.CreateCategory))

	mux.HandleFunc("GET /api/v1/pricelists", h.ListPricelists)
	mux.HandleFunc("POST /api/v1/pricelists", RequireInternalSecret(h.internalSecret, h.CreatePricelist))
	mux.HandleFunc("POST /api/v1/pricelists/{id}/items", RequireInternalSecret(h.internalSecret, h.AddPricelistItem))
	mux.HandleFunc("GET /api/v1/uoms", h.ListUoMs)
	mux.HandleFunc("POST /api/v1/uoms", RequireInternalSecret(h.internalSecret, h.CreateUoM))
	mux.HandleFunc("GET /api/v1/attributes", h.ListAttributes)
	mux.HandleFunc("POST /api/v1/attributes", RequireInternalSecret(h.internalSecret, h.CreateAttribute))
	mux.HandleFunc("POST /api/v1/products/{sku}/variants", RequireInternalSecret(h.internalSecret, h.CreateProductVariant))

	mux.HandleFunc("POST /api/v1/inventory/check-batch", h.CheckBatch)

	mux.HandleFunc("GET /api/v1/stock/quants", RequireInternalSecret(h.internalSecret, h.ListQuants))
	mux.HandleFunc("POST /api/v1/stock/reservations", RequireInternalSecret(h.internalSecret, h.ReserveBatch))
	mux.HandleFunc("POST /api/v1/stock/reservations/{origin}/release", RequireInternalSecret(h.internalSecret, h.ReleaseByOrigin))
	mux.HandleFunc("GET /api/v1/stock/pickings", RequireInternalSecret(h.internalSecret, h.ListPickings))
	mux.HandleFunc("POST /api/v1/stock/pickings", RequireInternalSecret(h.internalSecret, h.CreatePicking))
	mux.HandleFunc("POST /api/v1/stock/pickings/{id}/validate", RequireInternalSecret(h.internalSecret, h.ValidatePickingFull))
	mux.HandleFunc("POST /api/v1/stock/pickings/{id}/check-availability", RequireInternalSecret(h.internalSecret, h.CheckPickingAvailability))
	mux.HandleFunc("POST /api/v1/stock/pickings/{id}/cancel", RequireInternalSecret(h.internalSecret, h.CancelPicking))
	mux.HandleFunc("GET /api/v1/stock/moves", RequireInternalSecret(h.internalSecret, h.ListMoves))
	mux.HandleFunc("POST /api/v1/stock/adjustments", RequireInternalSecret(h.internalSecret, h.AdjustStock))

	mux.HandleFunc("GET /api/v1/stock/orderpoints", RequireInternalSecret(h.internalSecret, h.ListOrderpoints))
	mux.HandleFunc("GET /api/v1/stock/orderpoints/low-stock", RequireInternalSecret(h.internalSecret, h.ListLowStockOrderpoints))
	mux.HandleFunc("PUT /api/v1/stock/orderpoints/{sku}", RequireInternalSecret(h.internalSecret, h.UpsertOrderpoint))

	// Suppliers, Purchase Orders, Agreements, Replenishment, Multi-Warehouse, Lots, Scrap & Valuation
	mux.HandleFunc("GET /api/v1/suppliers", RequireInternalSecret(h.internalSecret, h.ListSuppliers))
	mux.HandleFunc("POST /api/v1/suppliers", RequireInternalSecret(h.internalSecret, h.CreateSupplier))
	mux.HandleFunc("PATCH /api/v1/suppliers/{id}", RequireInternalSecret(h.internalSecret, h.UpdateSupplier))
	mux.HandleFunc("GET /api/v1/vendor-pricelists", RequireInternalSecret(h.internalSecret, h.ListAllProductSuppliers))
	mux.HandleFunc("GET /api/v1/products/{sku}/suppliers", RequireInternalSecret(h.internalSecret, h.ListProductSuppliers))
	mux.HandleFunc("POST /api/v1/products/{sku}/suppliers", RequireInternalSecret(h.internalSecret, h.UpsertProductSupplier))
	mux.HandleFunc("DELETE /api/v1/products/{sku}/suppliers/{id}", RequireInternalSecret(h.internalSecret, h.DeleteProductSupplier))
	mux.HandleFunc("POST /api/v1/products/{sku}/replenish", RequireInternalSecret(h.internalSecret, h.ReplenishProduct))

	mux.HandleFunc("GET /api/v1/purchase-orders", RequireInternalSecret(h.internalSecret, h.ListPurchaseOrders))
	mux.HandleFunc("POST /api/v1/purchase-orders", RequireInternalSecret(h.internalSecret, h.CreatePurchaseOrder))
	mux.HandleFunc("POST /api/v1/purchase-orders/{id}/send", RequireInternalSecret(h.internalSecret, h.SendPurchaseOrder))
	mux.HandleFunc("POST /api/v1/purchase-orders/{id}/approve", RequireInternalSecret(h.internalSecret, h.ApprovePurchaseOrder))
	mux.HandleFunc("POST /api/v1/purchase-orders/{id}/confirm", RequireInternalSecret(h.internalSecret, h.ConfirmPurchaseOrder))
	mux.HandleFunc("POST /api/v1/purchase-orders/{id}/receive", RequireInternalSecret(h.internalSecret, h.ReceivePurchaseOrderFull))
	mux.HandleFunc("POST /api/v1/purchase-orders/{id}/lock", RequireInternalSecret(h.internalSecret, func(w http.ResponseWriter, r *http.Request) { h.LockPurchaseOrder(w, r, true) }))
	mux.HandleFunc("POST /api/v1/purchase-orders/{id}/unlock", RequireInternalSecret(h.internalSecret, func(w http.ResponseWriter, r *http.Request) { h.LockPurchaseOrder(w, r, false) }))
	mux.HandleFunc("POST /api/v1/purchase-orders/{id}/mark-billed", RequireInternalSecret(h.internalSecret, h.MarkPurchaseOrderBilled))
	mux.HandleFunc("POST /api/v1/purchase-orders/{id}/cancel", RequireInternalSecret(h.internalSecret, h.CancelPurchaseOrder))

	mux.HandleFunc("GET /api/v1/purchase-agreements", RequireInternalSecret(h.internalSecret, h.ListPurchaseAgreements))
	mux.HandleFunc("POST /api/v1/purchase-agreements", RequireInternalSecret(h.internalSecret, h.CreatePurchaseAgreement))
	mux.HandleFunc("POST /api/v1/purchase-agreements/{id}/create-rfq", RequireInternalSecret(h.internalSecret, h.CreateRFQFromAgreement))
	mux.HandleFunc("POST /api/v1/purchase-agreements/{id}/select-winner/{poId}", RequireInternalSecret(h.internalSecret, h.SelectTenderWinner))

	mux.HandleFunc("POST /api/v1/replenishment/run", RequireInternalSecret(h.internalSecret, h.RunAutoReplenishment))
	mux.HandleFunc("POST /api/v1/stock/orderpoints/{sku}/replenish", RequireInternalSecret(h.internalSecret, h.ReplenishProduct))

	mux.HandleFunc("GET /api/v1/warehouses", RequireInternalSecret(h.internalSecret, h.ListWarehouses))
	mux.HandleFunc("POST /api/v1/warehouses", RequireInternalSecret(h.internalSecret, h.CreateWarehouse))
	mux.HandleFunc("GET /api/v1/locations", RequireInternalSecret(h.internalSecret, h.ListLocations))
	mux.HandleFunc("POST /api/v1/locations", RequireInternalSecret(h.internalSecret, h.CreateLocation))

	mux.HandleFunc("POST /api/v1/stock/pickings/{id}/return", RequireInternalSecret(h.internalSecret, h.ReturnPicking))
	mux.HandleFunc("GET /api/v1/stock/lots", RequireInternalSecret(h.internalSecret, h.ListLots))
	mux.HandleFunc("POST /api/v1/stock/lots", RequireInternalSecret(h.internalSecret, h.CreateLot))
	mux.HandleFunc("GET /api/v1/stock/scraps", RequireInternalSecret(h.internalSecret, h.ListScraps))
	mux.HandleFunc("POST /api/v1/stock/scraps", RequireInternalSecret(h.internalSecret, h.CreateScrap))

	mux.HandleFunc("GET /api/v1/stock/putaway-rules", RequireInternalSecret(h.internalSecret, h.ListPutawayRules))
	mux.HandleFunc("POST /api/v1/stock/putaway-rules", RequireInternalSecret(h.internalSecret, h.CreatePutawayRule))
	mux.HandleFunc("DELETE /api/v1/stock/putaway-rules/{id}", RequireInternalSecret(h.internalSecret, h.DeletePutawayRule))
	mux.HandleFunc("GET /api/v1/stock/routes", RequireInternalSecret(h.internalSecret, h.ListRoutes))
	mux.HandleFunc("POST /api/v1/stock/routes", RequireInternalSecret(h.internalSecret, h.CreateRoute))
	mux.HandleFunc("GET /api/v1/stock/package-types", RequireInternalSecret(h.internalSecret, h.ListPackageTypes))
	mux.HandleFunc("POST /api/v1/stock/package-types", RequireInternalSecret(h.internalSecret, h.CreatePackageType))
	mux.HandleFunc("GET /api/v1/stock/packages", RequireInternalSecret(h.internalSecret, h.ListPackages))
	mux.HandleFunc("POST /api/v1/stock/packages", RequireInternalSecret(h.internalSecret, h.CreatePackage))
	mux.HandleFunc("POST /api/v1/stock/packages/{id}/move", RequireInternalSecret(h.internalSecret, h.MovePackage))
	mux.HandleFunc("GET /api/v1/stock/batches", RequireInternalSecret(h.internalSecret, h.ListBatches))
	mux.HandleFunc("POST /api/v1/stock/batches", RequireInternalSecret(h.internalSecret, h.CreateBatch))
	mux.HandleFunc("POST /api/v1/stock/batches/{id}/validate", RequireInternalSecret(h.internalSecret, h.ValidateBatch))
	mux.HandleFunc("GET /api/v1/stock/valuation", RequireInternalSecret(h.internalSecret, h.ListValuationLayers))
	mux.HandleFunc("GET /api/v1/stock/landed-costs", RequireInternalSecret(h.internalSecret, h.ListLandedCosts))
	mux.HandleFunc("POST /api/v1/stock/landed-costs", RequireInternalSecret(h.internalSecret, h.CreateLandedCost))
	mux.HandleFunc("GET /api/v1/stock/forecast", RequireInternalSecret(h.internalSecret, h.GetStockForecast))
}

func (h *Handler) Health(w http.ResponseWriter, _ *http.Request) {
	writeJSON(w, http.StatusOK, map[string]any{
		"status":  "ok",
		"service": "inventory-go",
	})
}

func (h *Handler) Ready(w http.ResponseWriter, r *http.Request) {
	if err := h.svc.Ping(r.Context()); err != nil {
		writeError(w, r, http.StatusServiceUnavailable, "db_unavailable", "database readiness check failed")
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"status":   "ready",
		"service":  "inventory-go",
		"database": "connected",
	})
}

func (h *Handler) Metrics(w http.ResponseWriter, r *http.Request) {
	lowOps, err := h.svc.ListOrderpoints(r.Context(), true)
	lowCount := 0
	if err == nil {
		lowCount = len(lowOps)
	}
	var reqs, errs, dur int64
	if h.metrics != nil {
		reqs = h.metrics.TotalRequests.Load()
		errs = h.metrics.TotalErrors.Load()
		dur = h.metrics.DurationMsSum.Load()
	}
	w.Header().Set("Content-Type", "text/plain; version=0.0.4; charset=utf-8")
	w.WriteHeader(http.StatusOK)
	_, _ = fmt.Fprintf(
		w,
		"# TYPE stockly_http_requests_total counter\nstockly_http_requests_total %d\n"+
			"# TYPE stockly_http_errors_total counter\nstockly_http_errors_total %d\n"+
			"# TYPE stockly_http_request_duration_ms_sum counter\nstockly_http_request_duration_ms_sum %d\n"+
			"# TYPE stockly_stock_reservations_total counter\nstockly_stock_reservations_total %d\n"+
			"# TYPE stockly_low_stock_skus gauge\nstockly_low_stock_skus %d\n",
		reqs, errs, dur, h.svc.ReservationsCount(), lowCount,
	)
}

func (h *Handler) ListProducts(w http.ResponseWriter, r *http.Request) {
	q := domain.ProductQuery{
		Search:   r.URL.Query().Get("search"),
		LowStock: strings.EqualFold(r.URL.Query().Get("low_stock"), "true"),
		Sort:     r.URL.Query().Get("sort"),
	}
	if raw := r.URL.Query().Get("category_id"); raw != "" {
		q.CategoryID, _ = strconv.ParseInt(raw, 10, 64)
	}
	if raw := r.URL.Query().Get("page"); raw != "" {
		q.Page, _ = strconv.Atoi(raw)
	}
	if raw := r.URL.Query().Get("per_page"); raw != "" {
		q.PerPage, _ = strconv.Atoi(raw)
	}

	products, meta, err := h.svc.ListProductsQuery(r.Context(), q)
	if err != nil {
		handleDomainError(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"data": products, "meta": meta})
}

func (h *Handler) GetProductBySKU(w http.ResponseWriter, r *http.Request) {
	sku := r.PathValue("sku")
	p, err := h.svc.GetBySKU(r.Context(), sku)
	if err != nil {
		handleDomainError(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, p)
}

func (h *Handler) CreateProduct(w http.ResponseWriter, r *http.Request) {
	var in domain.CreateProductInput
	if err := json.NewDecoder(r.Body).Decode(&in); err != nil {
		writeError(w, r, http.StatusBadRequest, "invalid_json", "invalid json payload")
		return
	}
	p, err := h.svc.CreateProduct(r.Context(), in)
	if err != nil {
		handleDomainError(w, r, err)
		return
	}
	writeJSON(w, http.StatusCreated, p)
}

func (h *Handler) UpdateProduct(w http.ResponseWriter, r *http.Request) {
	var in domain.UpdateProductInput
	if err := json.NewDecoder(r.Body).Decode(&in); err != nil {
		writeError(w, r, http.StatusBadRequest, "invalid_json", "invalid json payload")
		return
	}
	p, err := h.svc.UpdateProduct(r.Context(), r.PathValue("sku"), in)
	if err != nil {
		handleDomainError(w, r, err)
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
		handleDomainError(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, eval)
}

func (h *Handler) ListCategories(w http.ResponseWriter, r *http.Request) {
	cats, err := h.svc.ListCategories(r.Context())
	if err != nil {
		handleDomainError(w, r, err)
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
		writeError(w, r, http.StatusBadRequest, "invalid_json", "invalid json payload")
		return
	}
	cat, err := h.svc.CreateCategory(r.Context(), body.Name, body.ParentID)
	if err != nil {
		handleDomainError(w, r, err)
		return
	}
	writeJSON(w, http.StatusCreated, cat)
}

func (h *Handler) ListPricelists(w http.ResponseWriter, r *http.Request) {
	lists, err := h.svc.ListPricelists(r.Context())
	if err != nil {
		handleDomainError(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"data": lists})
}

func (h *Handler) CheckBatch(w http.ResponseWriter, r *http.Request) {
	var body struct {
		SKUs []string `json:"skus"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		writeError(w, r, http.StatusBadRequest, "invalid_json", "invalid json payload")
		return
	}
	products, err := h.svc.CheckAll(r.Context(), body.SKUs)
	if err != nil {
		handleDomainError(w, r, err)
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
		writeError(w, r, http.StatusBadRequest, "invalid_json", "invalid json payload")
		return
	}
	pk, err := h.svc.Reserve(r.Context(), body.Origin, []domain.ReservationLine{{SKU: sku, Qty: body.Qty}})
	if err != nil {
		handleDomainError(w, r, err)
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
		writeError(w, r, http.StatusBadRequest, "invalid_json", "invalid json payload")
		return
	}
	if err := h.svc.ReleaseSKU(r.Context(), sku, body.Qty, body.Origin); err != nil {
		handleDomainError(w, r, err)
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
		writeError(w, r, http.StatusBadRequest, "invalid_json", "invalid json payload")
		return
	}
	pk, err := h.svc.Reserve(r.Context(), body.Origin, body.Lines)
	if err != nil {
		handleDomainError(w, r, err)
		return
	}
	h.writeJSONWithIdempotency(w, r, http.StatusOK, pk)
}

func (h *Handler) ReleaseByOrigin(w http.ResponseWriter, r *http.Request) {
	origin := r.PathValue("origin")
	pk, err := h.svc.ReleaseByOrigin(r.Context(), origin)
	if err != nil {
		handleDomainError(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, pk)
}

func (h *Handler) ListQuants(w http.ResponseWriter, r *http.Request) {
	quants, err := h.svc.ListQuants(r.Context())
	if err != nil {
		handleDomainError(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"data": quants})
}

func (h *Handler) ListPickings(w http.ResponseWriter, r *http.Request) {
	origin := r.URL.Query().Get("origin")
	pickings, err := h.svc.ListPickings(r.Context(), origin)
	if err != nil {
		handleDomainError(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"data": pickings})
}

func (h *Handler) CreatePicking(w http.ResponseWriter, r *http.Request) {
	var in domain.CreatePickingInput
	if err := json.NewDecoder(r.Body).Decode(&in); err != nil {
		writeError(w, r, http.StatusBadRequest, "invalid_json", "invalid json payload")
		return
	}
	pk, err := h.svc.CreatePicking(r.Context(), in)
	if err != nil {
		handleDomainError(w, r, err)
		return
	}
	writeJSON(w, http.StatusCreated, pk)
}

func (h *Handler) ValidatePicking(w http.ResponseWriter, r *http.Request) {
	id, err := strconv.ParseInt(r.PathValue("id"), 10, 64)
	if err != nil {
		writeError(w, r, http.StatusBadRequest, "invalid_id", "invalid picking id")
		return
	}
	pk, err := h.svc.ValidatePicking(r.Context(), id)
	if err != nil {
		handleDomainError(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, pk)
}

func (h *Handler) AdjustStock(w http.ResponseWriter, r *http.Request) {
	var in domain.AdjustmentInput
	if err := json.NewDecoder(r.Body).Decode(&in); err != nil {
		writeError(w, r, http.StatusBadRequest, "invalid_json", "invalid json payload")
		return
	}
	q, err := h.svc.AdjustStock(r.Context(), in)
	if err != nil {
		handleDomainError(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, q)
}

func (h *Handler) ListOrderpoints(w http.ResponseWriter, r *http.Request) {
	onlyLow := strings.EqualFold(r.URL.Query().Get("low_stock"), "true")
	ops, err := h.svc.ListOrderpoints(r.Context(), onlyLow)
	if err != nil {
		handleDomainError(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"data": ops})
}

func (h *Handler) ListLowStockOrderpoints(w http.ResponseWriter, r *http.Request) {
	ops, err := h.svc.ListOrderpoints(r.Context(), true)
	if err != nil {
		handleDomainError(w, r, err)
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
		writeError(w, r, http.StatusBadRequest, "invalid_json", "invalid json payload")
		return
	}
	op, err := h.svc.UpsertOrderpoint(r.Context(), r.PathValue("sku"), body.ProductMinQty, body.ProductMaxQty)
	if err != nil {
		handleDomainError(w, r, err)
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

func handleDomainError(w http.ResponseWriter, r *http.Request, err error) {
	switch {
	case errors.Is(err, domain.ErrNotFound):
		writeError(w, r, http.StatusNotFound, "not_found", "resource not found")
	case errors.Is(err, domain.ErrInsufficientStock):
		writeError(w, r, http.StatusConflict, "insufficient_stock", "insufficient available stock")
	case errors.Is(err, domain.ErrDuplicateSKU):
		writeError(w, r, http.StatusConflict, "duplicate_sku", "sku already exists")
	case errors.Is(err, domain.ErrInvalidState):
		writeError(w, r, http.StatusConflict, "invalid_state", "invalid picking state transition")
	case errors.Is(err, domain.ErrInvalidInput):
		writeError(w, r, http.StatusBadRequest, "invalid_input", "invalid request input")
	default:
		writeError(w, r, http.StatusInternalServerError, "internal_error", "internal server error")
	}
}

func writeJSON(w http.ResponseWriter, status int, payload any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(payload)
}

func writeError(w http.ResponseWriter, r *http.Request, status int, code string, msg string) {
	writeJSON(w, status, map[string]any{
		"error": map[string]string{
			"code":       code,
			"message":    msg,
			"request_id": RequestIDFromContext(r.Context()),
		},
		"message": msg,
	})
}
