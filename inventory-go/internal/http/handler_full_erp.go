package httpapi

import (
	"encoding/json"
	"io"
	"net/http"
	"strconv"

	"stockly/inventory-go/internal/domain"
)

func (h *Handler) ValidatePickingFull(w http.ResponseWriter, r *http.Request) {
	id, err := strconv.ParseInt(r.PathValue("id"), 10, 64)
	if err != nil {
		writeError(w, r, http.StatusBadRequest, "invalid_id", "invalid picking id")
		return
	}
	var in domain.ValidatePickingInput
	body, _ := io.ReadAll(io.LimitReader(r.Body, 1<<20))
	if len(body) > 0 {
		_ = json.Unmarshal(body, &in)
	}
	pk, err := h.svc.ValidatePickingWithInput(r.Context(), id, in)
	if err != nil {
		handleDomainError(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, pk)
}

func (h *Handler) CheckPickingAvailability(w http.ResponseWriter, r *http.Request) {
	id, err := strconv.ParseInt(r.PathValue("id"), 10, 64)
	if err != nil {
		writeError(w, r, http.StatusBadRequest, "invalid_id", "invalid picking id")
		return
	}
	pk, err := h.svc.CheckPickingAvailability(r.Context(), id)
	if err != nil {
		handleDomainError(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, pk)
}

func (h *Handler) CancelPicking(w http.ResponseWriter, r *http.Request) {
	id, err := strconv.ParseInt(r.PathValue("id"), 10, 64)
	if err != nil {
		writeError(w, r, http.StatusBadRequest, "invalid_id", "invalid picking id")
		return
	}
	pk, err := h.svc.CancelPicking(r.Context(), id)
	if err != nil {
		handleDomainError(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, pk)
}

func (h *Handler) ListMoves(w http.ResponseWriter, r *http.Request) {
	locID, _ := strconv.ParseInt(r.URL.Query().Get("location_id"), 10, 64)
	items, err := h.svc.ListMoves(r.Context(), r.URL.Query().Get("sku"), locID, r.URL.Query().Get("state"))
	if err != nil {
		handleDomainError(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"data": items})
}

func (h *Handler) ListPutawayRules(w http.ResponseWriter, r *http.Request) {
	items, err := h.svc.ListPutawayRules(r.Context())
	if err != nil {
		handleDomainError(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"data": items})
}

func (h *Handler) CreatePutawayRule(w http.ResponseWriter, r *http.Request) {
	var in domain.CreatePutawayRuleInput
	if err := json.NewDecoder(r.Body).Decode(&in); err != nil {
		writeError(w, r, http.StatusBadRequest, "invalid_json", "invalid json payload")
		return
	}
	pr, err := h.svc.CreatePutawayRule(r.Context(), in)
	if err != nil {
		handleDomainError(w, r, err)
		return
	}
	writeJSON(w, http.StatusCreated, pr)
}

func (h *Handler) DeletePutawayRule(w http.ResponseWriter, r *http.Request) {
	id, err := strconv.ParseInt(r.PathValue("id"), 10, 64)
	if err != nil {
		writeError(w, r, http.StatusBadRequest, "invalid_id", "invalid putaway rule id")
		return
	}
	if err := h.svc.DeletePutawayRule(r.Context(), id); err != nil {
		handleDomainError(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"deleted": true})
}

func (h *Handler) ListRoutes(w http.ResponseWriter, r *http.Request) {
	items, err := h.svc.ListRoutes(r.Context())
	if err != nil {
		handleDomainError(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"data": items})
}

func (h *Handler) CreateRoute(w http.ResponseWriter, r *http.Request) {
	var in domain.CreateRouteInput
	if err := json.NewDecoder(r.Body).Decode(&in); err != nil {
		writeError(w, r, http.StatusBadRequest, "invalid_json", "invalid json payload")
		return
	}
	rt, err := h.svc.CreateRoute(r.Context(), in)
	if err != nil {
		handleDomainError(w, r, err)
		return
	}
	writeJSON(w, http.StatusCreated, rt)
}

func (h *Handler) ListPackageTypes(w http.ResponseWriter, r *http.Request) {
	items, err := h.svc.ListPackageTypes(r.Context())
	if err != nil {
		handleDomainError(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"data": items})
}

func (h *Handler) CreatePackageType(w http.ResponseWriter, r *http.Request) {
	var in domain.CreatePackageTypeInput
	if err := json.NewDecoder(r.Body).Decode(&in); err != nil {
		writeError(w, r, http.StatusBadRequest, "invalid_json", "invalid json payload")
		return
	}
	pt, err := h.svc.CreatePackageType(r.Context(), in)
	if err != nil {
		handleDomainError(w, r, err)
		return
	}
	writeJSON(w, http.StatusCreated, pt)
}

func (h *Handler) ListPackages(w http.ResponseWriter, r *http.Request) {
	locID, _ := strconv.ParseInt(r.URL.Query().Get("location_id"), 10, 64)
	items, err := h.svc.ListPackages(r.Context(), locID)
	if err != nil {
		handleDomainError(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"data": items})
}

func (h *Handler) CreatePackage(w http.ResponseWriter, r *http.Request) {
	var in domain.CreatePackageInput
	if err := json.NewDecoder(r.Body).Decode(&in); err != nil {
		writeError(w, r, http.StatusBadRequest, "invalid_json", "invalid json payload")
		return
	}
	pkg, err := h.svc.CreatePackage(r.Context(), in)
	if err != nil {
		handleDomainError(w, r, err)
		return
	}
	writeJSON(w, http.StatusCreated, pkg)
}

func (h *Handler) MovePackage(w http.ResponseWriter, r *http.Request) {
	id, err := strconv.ParseInt(r.PathValue("id"), 10, 64)
	if err != nil {
		writeError(w, r, http.StatusBadRequest, "invalid_id", "invalid package id")
		return
	}
	var in domain.MovePackageInput
	if err := json.NewDecoder(r.Body).Decode(&in); err != nil {
		writeError(w, r, http.StatusBadRequest, "invalid_json", "invalid json payload")
		return
	}
	pkg, err := h.svc.MovePackage(r.Context(), id, in.LocationDestID)
	if err != nil {
		handleDomainError(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, pkg)
}

func (h *Handler) ListBatches(w http.ResponseWriter, r *http.Request) {
	items, err := h.svc.ListBatches(r.Context(), r.URL.Query().Get("state"))
	if err != nil {
		handleDomainError(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"data": items})
}

func (h *Handler) CreateBatch(w http.ResponseWriter, r *http.Request) {
	var in domain.CreateBatchInput
	if err := json.NewDecoder(r.Body).Decode(&in); err != nil {
		writeError(w, r, http.StatusBadRequest, "invalid_json", "invalid json payload")
		return
	}
	b, err := h.svc.CreateBatch(r.Context(), in)
	if err != nil {
		handleDomainError(w, r, err)
		return
	}
	writeJSON(w, http.StatusCreated, b)
}

func (h *Handler) ValidateBatch(w http.ResponseWriter, r *http.Request) {
	id, err := strconv.ParseInt(r.PathValue("id"), 10, 64)
	if err != nil {
		writeError(w, r, http.StatusBadRequest, "invalid_id", "invalid batch id")
		return
	}
	b, err := h.svc.ValidateBatch(r.Context(), id)
	if err != nil {
		handleDomainError(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, b)
}

func (h *Handler) ListValuationLayers(w http.ResponseWriter, r *http.Request) {
	items, err := h.svc.ListValuationLayers(r.Context(), r.URL.Query().Get("sku"))
	if err != nil {
		handleDomainError(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"data": items})
}

func (h *Handler) ListLandedCosts(w http.ResponseWriter, r *http.Request) {
	items, err := h.svc.ListLandedCosts(r.Context())
	if err != nil {
		handleDomainError(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"data": items})
}

func (h *Handler) CreateLandedCost(w http.ResponseWriter, r *http.Request) {
	var in domain.CreateLandedCostInput
	if err := json.NewDecoder(r.Body).Decode(&in); err != nil {
		writeError(w, r, http.StatusBadRequest, "invalid_json", "invalid json payload")
		return
	}
	lc, err := h.svc.CreateLandedCost(r.Context(), in)
	if err != nil {
		handleDomainError(w, r, err)
		return
	}
	writeJSON(w, http.StatusCreated, lc)
}

func (h *Handler) GetStockForecast(w http.ResponseWriter, r *http.Request) {
	fc, err := h.svc.GetStockForecast(r.Context(), r.URL.Query().Get("sku"))
	if err != nil {
		handleDomainError(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, fc)
}

func (h *Handler) ListUoMs(w http.ResponseWriter, r *http.Request) {
	items, err := h.svc.ListUoMs(r.Context())
	if err != nil {
		handleDomainError(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"data": items})
}

func (h *Handler) CreateUoM(w http.ResponseWriter, r *http.Request) {
	var in domain.CreateUoMInput
	if err := json.NewDecoder(r.Body).Decode(&in); err != nil {
		writeError(w, r, http.StatusBadRequest, "invalid_json", "invalid json payload")
		return
	}
	u, err := h.svc.CreateUoM(r.Context(), in)
	if err != nil {
		handleDomainError(w, r, err)
		return
	}
	writeJSON(w, http.StatusCreated, u)
}

func (h *Handler) ListAttributes(w http.ResponseWriter, r *http.Request) {
	items, err := h.svc.ListAttributes(r.Context())
	if err != nil {
		handleDomainError(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"data": items})
}

func (h *Handler) CreateAttribute(w http.ResponseWriter, r *http.Request) {
	var in domain.CreateAttributeInput
	if err := json.NewDecoder(r.Body).Decode(&in); err != nil {
		writeError(w, r, http.StatusBadRequest, "invalid_json", "invalid json payload")
		return
	}
	a, err := h.svc.CreateAttribute(r.Context(), in)
	if err != nil {
		handleDomainError(w, r, err)
		return
	}
	writeJSON(w, http.StatusCreated, a)
}

func (h *Handler) CreateProductVariant(w http.ResponseWriter, r *http.Request) {
	var in domain.CreateVariantInput
	if err := json.NewDecoder(r.Body).Decode(&in); err != nil {
		writeError(w, r, http.StatusBadRequest, "invalid_json", "invalid json payload")
		return
	}
	p, err := h.svc.CreateProductVariant(r.Context(), r.PathValue("sku"), in)
	if err != nil {
		handleDomainError(w, r, err)
		return
	}
	writeJSON(w, http.StatusCreated, p)
}

func (h *Handler) CreatePricelist(w http.ResponseWriter, r *http.Request) {
	var in domain.CreatePricelistInput
	if err := json.NewDecoder(r.Body).Decode(&in); err != nil {
		writeError(w, r, http.StatusBadRequest, "invalid_json", "invalid json payload")
		return
	}
	pl, err := h.svc.CreatePricelist(r.Context(), in)
	if err != nil {
		handleDomainError(w, r, err)
		return
	}
	writeJSON(w, http.StatusCreated, pl)
}

func (h *Handler) AddPricelistItem(w http.ResponseWriter, r *http.Request) {
	id, err := strconv.ParseInt(r.PathValue("id"), 10, 64)
	if err != nil {
		writeError(w, r, http.StatusBadRequest, "invalid_id", "invalid pricelist id")
		return
	}
	var in domain.CreatePricelistItemInput
	if err := json.NewDecoder(r.Body).Decode(&in); err != nil {
		writeError(w, r, http.StatusBadRequest, "invalid_json", "invalid json payload")
		return
	}
	item, err := h.svc.AddPricelistItem(r.Context(), id, in)
	if err != nil {
		handleDomainError(w, r, err)
		return
	}
	writeJSON(w, http.StatusCreated, item)
}

func (h *Handler) ListAllProductSuppliers(w http.ResponseWriter, r *http.Request) {
	items, err := h.svc.ListAllProductSuppliers(r.Context())
	if err != nil {
		handleDomainError(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"data": items})
}

func (h *Handler) SendPurchaseOrder(w http.ResponseWriter, r *http.Request) {
	id, err := strconv.ParseInt(r.PathValue("id"), 10, 64)
	if err != nil {
		writeError(w, r, http.StatusBadRequest, "invalid_id", "invalid purchase order id")
		return
	}
	po, err := h.svc.SendPurchaseOrder(r.Context(), id)
	if err != nil {
		handleDomainError(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, po)
}

func (h *Handler) ApprovePurchaseOrder(w http.ResponseWriter, r *http.Request) {
	id, err := strconv.ParseInt(r.PathValue("id"), 10, 64)
	if err != nil {
		writeError(w, r, http.StatusBadRequest, "invalid_id", "invalid purchase order id")
		return
	}
	po, err := h.svc.ApprovePurchaseOrder(r.Context(), id)
	if err != nil {
		handleDomainError(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, po)
}

func (h *Handler) ReceivePurchaseOrderFull(w http.ResponseWriter, r *http.Request) {
	id, err := strconv.ParseInt(r.PathValue("id"), 10, 64)
	if err != nil {
		writeError(w, r, http.StatusBadRequest, "invalid_id", "invalid purchase order id")
		return
	}
	var in domain.ReceivePurchaseOrderInput
	body, _ := io.ReadAll(io.LimitReader(r.Body, 1<<20))
	if len(body) > 0 {
		_ = json.Unmarshal(body, &in)
	}
	po, err := h.svc.ReceivePurchaseOrderWithInput(r.Context(), id, in)
	if err != nil {
		handleDomainError(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, po)
}

func (h *Handler) LockPurchaseOrder(w http.ResponseWriter, r *http.Request, lock bool) {
	id, err := strconv.ParseInt(r.PathValue("id"), 10, 64)
	if err != nil {
		writeError(w, r, http.StatusBadRequest, "invalid_id", "invalid purchase order id")
		return
	}
	po, err := h.svc.LockPurchaseOrder(r.Context(), id, lock)
	if err != nil {
		handleDomainError(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, po)
}

func (h *Handler) MarkPurchaseOrderBilled(w http.ResponseWriter, r *http.Request) {
	id, err := strconv.ParseInt(r.PathValue("id"), 10, 64)
	if err != nil {
		writeError(w, r, http.StatusBadRequest, "invalid_id", "invalid purchase order id")
		return
	}
	po, err := h.svc.MarkPurchaseOrderBilled(r.Context(), id)
	if err != nil {
		handleDomainError(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, po)
}

func (h *Handler) ListPurchaseAgreements(w http.ResponseWriter, r *http.Request) {
	items, err := h.svc.ListPurchaseAgreements(r.Context())
	if err != nil {
		handleDomainError(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"data": items})
}

func (h *Handler) CreatePurchaseAgreement(w http.ResponseWriter, r *http.Request) {
	var in domain.CreatePurchaseAgreementInput
	if err := json.NewDecoder(r.Body).Decode(&in); err != nil {
		writeError(w, r, http.StatusBadRequest, "invalid_json", "invalid json payload")
		return
	}
	ag, err := h.svc.CreatePurchaseAgreement(r.Context(), in)
	if err != nil {
		handleDomainError(w, r, err)
		return
	}
	writeJSON(w, http.StatusCreated, ag)
}

func (h *Handler) CreateRFQFromAgreement(w http.ResponseWriter, r *http.Request) {
	id, err := strconv.ParseInt(r.PathValue("id"), 10, 64)
	if err != nil {
		writeError(w, r, http.StatusBadRequest, "invalid_id", "invalid agreement id")
		return
	}
	po, err := h.svc.CreateRFQFromAgreement(r.Context(), id)
	if err != nil {
		handleDomainError(w, r, err)
		return
	}
	writeJSON(w, http.StatusCreated, po)
}

func (h *Handler) SelectTenderWinner(w http.ResponseWriter, r *http.Request) {
	id, err := strconv.ParseInt(r.PathValue("id"), 10, 64)
	if err != nil {
		writeError(w, r, http.StatusBadRequest, "invalid_id", "invalid agreement id")
		return
	}
	poID, err := strconv.ParseInt(r.PathValue("poId"), 10, 64)
	if err != nil {
		writeError(w, r, http.StatusBadRequest, "invalid_id", "invalid po id")
		return
	}
	ag, err := h.svc.SelectTenderWinner(r.Context(), id, poID)
	if err != nil {
		handleDomainError(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, ag)
}
