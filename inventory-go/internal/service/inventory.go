package service

import (
	"bytes"
	"context"
	"encoding/json"
	"log/slog"
	"math"
	"net/http"
	"sort"
	"strings"
	"sync/atomic"
	"time"

	"golang.org/x/sync/errgroup"

	"stockly/inventory-go/internal/domain"
	"stockly/inventory-go/internal/repository"
)

type InventoryService struct {
	repo               repository.Repository
	lowStockWebhookURL string
	httpClient         *http.Client
	reservationsTotal  atomic.Int64
}

func NewInventoryService(repo repository.Repository, lowStockWebhookURL string) *InventoryService {
	return &InventoryService{
		repo:               repo,
		lowStockWebhookURL: strings.TrimSpace(lowStockWebhookURL),
		httpClient:         &http.Client{Timeout: 3 * time.Second},
	}
}

func (s *InventoryService) Ping(ctx context.Context) error {
	return s.repo.Ping(ctx)
}

func (s *InventoryService) ReservationsCount() int64 {
	return s.reservationsTotal.Load()
}

func (s *InventoryService) ListProducts(ctx context.Context, search string, categoryID int64) ([]domain.Product, error) {
	return s.repo.ListProducts(ctx, search, categoryID)
}

func (s *InventoryService) ListProductsQuery(ctx context.Context, q domain.ProductQuery) ([]domain.Product, domain.PaginationMeta, error) {
	all, err := s.repo.ListProducts(ctx, q.Search, q.CategoryID)
	if err != nil {
		return nil, domain.PaginationMeta{}, err
	}

	filtered := all
	if q.LowStock {
		filtered = make([]domain.Product, 0)
		for _, p := range all {
			if p.IsLowStock {
				filtered = append(filtered, p)
			}
		}
	}

	switch strings.ToLower(strings.TrimSpace(q.Sort)) {
	case "price":
		sort.Slice(filtered, func(i, j int) bool { return filtered[i].ListPrice < filtered[j].ListPrice })
	case "price_desc":
		sort.Slice(filtered, func(i, j int) bool { return filtered[i].ListPrice > filtered[j].ListPrice })
	case "stock":
		sort.Slice(filtered, func(i, j int) bool { return filtered[i].FreeQty < filtered[j].FreeQty })
	case "name":
		sort.Slice(filtered, func(i, j int) bool { return filtered[i].Name < filtered[j].Name })
	}

	total := len(filtered)
	if q.PerPage <= 0 {
		return filtered, domain.PaginationMeta{Page: 1, PerPage: total, Total: total, TotalPages: 1}, nil
	}

	page := q.Page
	if page <= 0 {
		page = 1
	}
	totalPages := int(math.Ceil(float64(total) / float64(q.PerPage)))
	if totalPages < 1 {
		totalPages = 1
	}
	start := (page - 1) * q.PerPage
	if start >= total {
		return []domain.Product{}, domain.PaginationMeta{Page: page, PerPage: q.PerPage, Total: total, TotalPages: totalPages, HasMore: false}, nil
	}
	end := start + q.PerPage
	if end > total {
		end = total
	}
	return filtered[start:end], domain.PaginationMeta{Page: page, PerPage: q.PerPage, Total: total, TotalPages: totalPages, HasMore: page < totalPages}, nil
}

func (s *InventoryService) GetBySKU(ctx context.Context, sku string) (domain.Product, error) {
	sku = strings.TrimSpace(sku)
	if sku == "" {
		return domain.Product{}, domain.ErrInvalidInput
	}
	return s.repo.GetBySKU(ctx, sku)
}

func (s *InventoryService) CreateProduct(ctx context.Context, in domain.CreateProductInput) (domain.Product, error) {
	in.SKU = strings.TrimSpace(in.SKU)
	in.Name = strings.TrimSpace(in.Name)
	if in.SKU == "" || in.Name == "" || in.ListPrice < 0 {
		return domain.Product{}, domain.ErrInvalidInput
	}
	if in.Type == "" {
		in.Type = domain.ProductTypeConsu
	}
	return s.repo.CreateProduct(ctx, in)
}

func (s *InventoryService) UpdateProduct(ctx context.Context, sku string, in domain.UpdateProductInput) (domain.Product, error) {
	return s.repo.UpdateProduct(ctx, strings.TrimSpace(sku), in)
}

func (s *InventoryService) ListCategories(ctx context.Context) ([]domain.Category, error) {
	return s.repo.ListCategories(ctx)
}

func (s *InventoryService) CreateCategory(ctx context.Context, name string, parentID *int64) (domain.Category, error) {
	name = strings.TrimSpace(name)
	if name == "" {
		return domain.Category{}, domain.ErrInvalidInput
	}
	return s.repo.CreateCategory(ctx, name, parentID)
}

func (s *InventoryService) ListPricelists(ctx context.Context) ([]domain.Pricelist, error) {
	return s.repo.ListPricelists(ctx)
}

func (s *InventoryService) EvaluateProductPrice(ctx context.Context, sku string, qty float64, pricelistID int64) (domain.PriceEvaluation, error) {
	product, err := s.repo.GetBySKU(ctx, strings.TrimSpace(sku))
	if err != nil {
		return domain.PriceEvaluation{}, err
	}
	if pricelistID <= 0 {
		pricelistID = 1
	}
	pl, err := s.repo.GetPricelist(ctx, pricelistID)
	if err != nil {
		return domain.PriceEvaluation{}, err
	}
	return EvaluatePrice(product, pl, qty, time.Now().UTC()), nil
}

// CheckAll ports Lab 1's errgroup.WithContext pattern: checks many SKUs in parallel and cancels on first error.
func (s *InventoryService) CheckAll(ctx context.Context, skus []string) ([]domain.Product, error) {
	if len(skus) == 0 {
		return []domain.Product{}, nil
	}
	results := make([]domain.Product, len(skus))
	g, gCtx := errgroup.WithContext(ctx)
	for i, rawSKU := range skus {
		idx := i
		sku := strings.TrimSpace(rawSKU)
		g.Go(func() error {
			p, err := s.repo.GetBySKU(gCtx, sku)
			if err != nil {
				return err
			}
			results[idx] = p
			return nil
		})
	}
	if err := g.Wait(); err != nil {
		return nil, err
	}
	return results, nil
}

func (s *InventoryService) Reserve(ctx context.Context, origin string, lines []domain.ReservationLine) (domain.Picking, error) {
	if len(lines) == 0 {
		return domain.Picking{}, domain.ErrInvalidInput
	}
	for _, l := range lines {
		if strings.TrimSpace(l.SKU) == "" || l.Qty <= 0 {
			return domain.Picking{}, domain.ErrInvalidInput
		}
	}
	picking, err := s.repo.ReserveLines(ctx, strings.TrimSpace(origin), lines)
	if err != nil {
		return domain.Picking{}, err
	}
	s.reservationsTotal.Add(1)
	s.notifyLowStockIfNeeded(ctx, lines)
	return picking, nil
}

func (s *InventoryService) ReleaseSKU(ctx context.Context, sku string, qty float64, origin string) error {
	if strings.TrimSpace(sku) == "" || qty <= 0 {
		return domain.ErrInvalidInput
	}
	return s.repo.ReleaseLines(ctx, strings.TrimSpace(sku), qty, strings.TrimSpace(origin))
}

func (s *InventoryService) ReleaseByOrigin(ctx context.Context, origin string) (domain.Picking, error) {
	origin = strings.TrimSpace(origin)
	if origin == "" {
		return domain.Picking{}, domain.ErrInvalidInput
	}
	return s.repo.ReleaseByOrigin(ctx, origin)
}

func (s *InventoryService) ListQuants(ctx context.Context) ([]domain.Quant, error) {
	return s.repo.ListQuants(ctx)
}

func (s *InventoryService) ListPickings(ctx context.Context, origin string) ([]domain.Picking, error) {
	return s.repo.ListPickings(ctx, strings.TrimSpace(origin))
}

func (s *InventoryService) CreatePicking(ctx context.Context, in domain.CreatePickingInput) (domain.Picking, error) {
	if len(in.Lines) == 0 || in.PickingType == "" {
		return domain.Picking{}, domain.ErrInvalidInput
	}
	return s.repo.CreatePicking(ctx, in)
}

func (s *InventoryService) ValidatePicking(ctx context.Context, pickingID int64) (domain.Picking, error) {
	if pickingID <= 0 {
		return domain.Picking{}, domain.ErrInvalidInput
	}
	return s.repo.ValidatePicking(ctx, pickingID)
}

func (s *InventoryService) AdjustStock(ctx context.Context, in domain.AdjustmentInput) (domain.Quant, error) {
	in.SKU = strings.TrimSpace(in.SKU)
	if in.SKU == "" || in.NewQuantity < 0 {
		return domain.Quant{}, domain.ErrInvalidInput
	}
	return s.repo.AdjustStock(ctx, in)
}

func (s *InventoryService) ListOrderpoints(ctx context.Context, onlyLowStock bool) ([]domain.Orderpoint, error) {
	return s.repo.ListOrderpoints(ctx, onlyLowStock)
}

func (s *InventoryService) UpsertOrderpoint(ctx context.Context, sku string, minQty, maxQty float64) (domain.Orderpoint, error) {
	sku = strings.TrimSpace(sku)
	if sku == "" || minQty < 0 || maxQty < minQty {
		return domain.Orderpoint{}, domain.ErrInvalidInput
	}
	return s.repo.UpsertOrderpoint(ctx, sku, minQty, maxQty)
}

func (s *InventoryService) GetIdempotency(ctx context.Context, key string) (*domain.IdempotencyRecord, error) {
	if strings.TrimSpace(key) == "" {
		return nil, nil
	}
	return s.repo.GetIdempotency(ctx, key)
}

func (s *InventoryService) SaveIdempotency(ctx context.Context, rec domain.IdempotencyRecord) error {
	if strings.TrimSpace(rec.Key) == "" {
		return nil
	}
	return s.repo.SaveIdempotency(ctx, rec)
}

func (s *InventoryService) notifyLowStockIfNeeded(ctx context.Context, lines []domain.ReservationLine) {
	if s.lowStockWebhookURL == "" {
		return
	}
	lowPoints, err := s.repo.ListOrderpoints(ctx, true)
	if err != nil || len(lowPoints) == 0 {
		return
	}
	touched := make(map[string]struct{}, len(lines))
	for _, l := range lines {
		touched[strings.ToUpper(strings.TrimSpace(l.SKU))] = struct{}{}
	}
	var breached []domain.Orderpoint
	for _, op := range lowPoints {
		if _, ok := touched[strings.ToUpper(op.SKU)]; ok {
			breached = append(breached, op)
		}
	}
	if len(breached) == 0 {
		return
	}
	payload, _ := json.Marshal(map[string]any{"alerts": breached})
	go func() {
		reqCtx, cancel := context.WithTimeout(context.Background(), 3*time.Second)
		defer cancel()
		req, err := http.NewRequestWithContext(reqCtx, http.MethodPost, s.lowStockWebhookURL, bytes.NewReader(payload))
		if err != nil {
			return
		}
		req.Header.Set("Content-Type", "application/json")
		resp, err := s.httpClient.Do(req)
		if err != nil {
			slog.Warn("low-stock webhook failed", "error", err.Error())
			return
		}
		_ = resp.Body.Close()
	}()
}
