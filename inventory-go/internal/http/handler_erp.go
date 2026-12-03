package httpapi

import (
	"encoding/json"
	"net/http"
	"strconv"

	"stockly/inventory-go/internal/domain"
)

func (h *Handler) ListSuppliers(w http.ResponseWriter, r *http.Request) {
	items, err := h.svc.ListSuppliers(r.Context(), r.URL.Query().Get("search"))
	if err != nil {
		handleDomainError(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"data": items})
}

func (h *Handler) CreateSupplier(w http.ResponseWriter, r *http.Request) {
	var in domain.CreateSupplierInput
	if err := json.NewDecoder(r.Body).Decode(&in); err != nil {
		writeError(w, r, http.StatusBadRequest, "invalid_json", "invalid json payload")
		return
	}
	sup, err := h.svc.CreateSupplier(r.Context(), in)
	if err != nil {
		handleDomainError(w, r, err)
		return
	}
	writeJSON(w, http.StatusCreated, sup)
}

func (h *Handler) UpdateSupplier(w http.ResponseWriter, r *http.Request) {
	id, err := strconv.ParseInt(r.PathValue("id"), 10, 64)
	if err != nil {
		writeError(w, r, http.StatusBadRequest, "invalid_id", "invalid supplier id")
		return
	}
	var in domain.CreateSupplierInput
	if err := json.NewDecoder(r.Body).Decode(&in); err != nil {
		writeError(w, r, http.StatusBadRequest, "invalid_json", "invalid json payload")
		return
	}
	sup, err := h.svc.UpdateSupplier(r.Context(), id, in)
	if err != nil {
		handleDomainError(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, sup)
}

func (h *Handler) ListProductSuppliers(w http.ResponseWriter, r *http.Request) {
	items, err := h.svc.ListProductSuppliers(r.Context(), r.PathValue("sku"))
	if err != nil {
		handleDomainError(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"data": items})
}

func (h *Handler) UpsertProductSupplier(w http.ResponseWriter, r *http.Request) {
	var in domain.UpsertProductSupplierInput
	if err := json.NewDecoder(r.Body).Decode(&in); err != nil {
		writeError(w, r, http.StatusBadRequest, "invalid_json", "invalid json payload")
		return
	}
	ps, err := h.svc.UpsertProductSupplier(r.Context(), r.PathValue("sku"), in)
	if err != nil {
		handleDomainError(w, r, err)
		return
	}
	writeJSON(w, http.StatusCreated, ps)
}

func (h *Handler) DeleteProductSupplier(w http.ResponseWriter, r *http.Request) {
	id, err := strconv.ParseInt(r.PathValue("id"), 10, 64)
	if err != nil {
		writeError(w, r, http.StatusBadRequest, "invalid_id", "invalid vendor mapping id")
		return
	}
	if err := h.svc.DeleteProductSupplier(r.Context(), r.PathValue("sku"), id); err != nil {
		handleDomainError(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"deleted": true})
}

func (h *Handler) ListPurchaseOrders(w http.ResponseWriter, r *http.Request) {
	pos, err := h.svc.ListPurchaseOrders(r.Context(), r.URL.Query().Get("status"))
	if err != nil {
		handleDomainError(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"data": pos})
}

func (h *Handler) CreatePurchaseOrder(w http.ResponseWriter, r *http.Request) {
	var in domain.CreatePurchaseOrderInput
	if err := json.NewDecoder(r.Body).Decode(&in); err != nil {
		writeError(w, r, http.StatusBadRequest, "invalid_json", "invalid json payload")
		return
	}
	po, err := h.svc.CreatePurchaseOrder(r.Context(), in)
	if err != nil {
		handleDomainError(w, r, err)
		return
	}
	writeJSON(w, http.StatusCreated, po)
}

func (h *Handler) ConfirmPurchaseOrder(w http.ResponseWriter, r *http.Request) {
	id, err := strconv.ParseInt(r.PathValue("id"), 10, 64)
	if err != nil {
		writeError(w, r, http.StatusBadRequest, "invalid_id", "invalid purchase order id")
		return
	}
	po, err := h.svc.ConfirmPurchaseOrder(r.Context(), id)
	if err != nil {
		handleDomainError(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, po)
}

func (h *Handler) ReceivePurchaseOrder(w http.ResponseWriter, r *http.Request) {
	id, err := strconv.ParseInt(r.PathValue("id"), 10, 64)
	if err != nil {
		writeError(w, r, http.StatusBadRequest, "invalid_id", "invalid purchase order id")
		return
	}
	po, err := h.svc.ReceivePurchaseOrder(r.Context(), id)
	if err != nil {
		handleDomainError(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, po)
}

func (h *Handler) CancelPurchaseOrder(w http.ResponseWriter, r *http.Request) {
	id, err := strconv.ParseInt(r.PathValue("id"), 10, 64)
	if err != nil {
		writeError(w, r, http.StatusBadRequest, "invalid_id", "invalid purchase order id")
		return
	}
	po, err := h.svc.CancelPurchaseOrder(r.Context(), id)
	if err != nil {
		handleDomainError(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, po)
}

func (h *Handler) RunAutoReplenishment(w http.ResponseWriter, r *http.Request) {
	res, err := h.svc.RunAutoReplenishment(r.Context())
	if err != nil {
		handleDomainError(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, res)
}

func (h *Handler) ReplenishProduct(w http.ResponseWriter, r *http.Request) {
	var in domain.ReplenishInput
	if r.Body != nil && r.ContentLength != 0 {
		_ = json.NewDecoder(r.Body).Decode(&in)
	}
	po, err := h.svc.ReplenishProduct(r.Context(), r.PathValue("sku"), in)
	if err != nil {
		handleDomainError(w, r, err)
		return
	}
	writeJSON(w, http.StatusCreated, po)
}

func (h *Handler) ListWarehouses(w http.ResponseWriter, r *http.Request) {
	items, err := h.svc.ListWarehouses(r.Context())
	if err != nil {
		handleDomainError(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"data": items})
}

func (h *Handler) CreateWarehouse(w http.ResponseWriter, r *http.Request) {
	var in domain.CreateWarehouseInput
	if err := json.NewDecoder(r.Body).Decode(&in); err != nil {
		writeError(w, r, http.StatusBadRequest, "invalid_json", "invalid json payload")
		return
	}
	wh, err := h.svc.CreateWarehouse(r.Context(), in)
	if err != nil {
		handleDomainError(w, r, err)
		return
	}
	writeJSON(w, http.StatusCreated, wh)
}

func (h *Handler) ListLocations(w http.ResponseWriter, r *http.Request) {
	items, err := h.svc.ListLocations(r.Context())
	if err != nil {
		handleDomainError(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"data": items})
}

func (h *Handler) CreateLocation(w http.ResponseWriter, r *http.Request) {
	var in domain.CreateLocationInput
	if err := json.NewDecoder(r.Body).Decode(&in); err != nil {
		writeError(w, r, http.StatusBadRequest, "invalid_json", "invalid json payload")
		return
	}
	loc, err := h.svc.CreateLocation(r.Context(), in)
	if err != nil {
		handleDomainError(w, r, err)
		return
	}
	writeJSON(w, http.StatusCreated, loc)
}

func (h *Handler) ReturnPicking(w http.ResponseWriter, r *http.Request) {
	id, err := strconv.ParseInt(r.PathValue("id"), 10, 64)
	if err != nil {
		writeError(w, r, http.StatusBadRequest, "invalid_id", "invalid picking id")
		return
	}
	pk, err := h.svc.ReturnPicking(r.Context(), id)
	if err != nil {
		handleDomainError(w, r, err)
		return
	}
	writeJSON(w, http.StatusCreated, pk)
}

func (h *Handler) ListLots(w http.ResponseWriter, r *http.Request) {
	items, err := h.svc.ListLots(r.Context(), r.URL.Query().Get("sku"))
	if err != nil {
		handleDomainError(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"data": items})
}

func (h *Handler) CreateLot(w http.ResponseWriter, r *http.Request) {
	var in domain.CreateLotInput
	if err := json.NewDecoder(r.Body).Decode(&in); err != nil {
		writeError(w, r, http.StatusBadRequest, "invalid_json", "invalid json payload")
		return
	}
	lot, err := h.svc.CreateLot(r.Context(), in)
	if err != nil {
		handleDomainError(w, r, err)
		return
	}
	writeJSON(w, http.StatusCreated, lot)
}

func (h *Handler) ListScraps(w http.ResponseWriter, r *http.Request) {
	items, err := h.svc.ListScraps(r.Context())
	if err != nil {
		handleDomainError(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"data": items})
}

func (h *Handler) CreateScrap(w http.ResponseWriter, r *http.Request) {
	var in domain.CreateScrapInput
	if err := json.NewDecoder(r.Body).Decode(&in); err != nil {
		writeError(w, r, http.StatusBadRequest, "invalid_json", "invalid json payload")
		return
	}
	sc, err := h.svc.CreateScrap(r.Context(), in)
	if err != nil {
		handleDomainError(w, r, err)
		return
	}
	writeJSON(w, http.StatusCreated, sc)
}
