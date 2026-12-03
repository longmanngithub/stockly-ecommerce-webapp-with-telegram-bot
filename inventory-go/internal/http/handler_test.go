package httpapi_test

import (
	"bytes"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"

	httpapi "stockly/inventory-go/internal/http"
	"stockly/inventory-go/internal/repository"
	"stockly/inventory-go/internal/service"
)

func newTestMux() http.Handler {
	repo := repository.NewMemoryRepository()
	svc := service.NewInventoryService(repo, "")
	h := httpapi.NewHandler(svc)
	mux := http.NewServeMux()
	h.RegisterRoutes(mux)
	return httpapi.RequestID(mux)
}

func TestHandlerGet(t *testing.T) {
	handler := newTestMux()
	tests := []struct {
		name string
		sku  string
		want int
	}{
		{"found", "SKU-1", http.StatusOK},
		{"missing", "NOPE", http.StatusNotFound},
		{"case_insensitive_found", "sku-2", http.StatusOK},
	}

	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			req := httptest.NewRequest(http.MethodGet, "/products/"+tc.sku, nil)
			rec := httptest.NewRecorder()
			handler.ServeHTTP(rec, req)
			if rec.Code != tc.want {
				t.Fatalf("got %d, want %d (body: %s)", rec.Code, tc.want, rec.Body.String())
			}
			if tc.want == http.StatusOK {
				var body map[string]any
				if err := json.Unmarshal(rec.Body.Bytes(), &body); err != nil {
					t.Fatalf("invalid json: %v", err)
				}
				if body["sku"] == nil || body["stock"] == nil || body["price"] == nil {
					t.Fatalf("expected sku, stock, price in response, got %v", body)
				}
			}
		})
	}
}

func TestHandlerReserveIdempotencyAndConflict(t *testing.T) {
	handler := newTestMux()

	// Reserve 10 units of SKU-8 (starts at 14) with Idempotency-Key
	payload := []byte(`{"qty":10,"origin":"SO00099"}`)
	req1 := httptest.NewRequest(http.MethodPost, "/products/SKU-8/reserve", bytes.NewReader(payload))
	req1.Header.Set("Idempotency-Key", "idem-123")
	rec1 := httptest.NewRecorder()
	handler.ServeHTTP(rec1, req1)
	if rec1.Code != http.StatusOK {
		t.Fatalf("first reserve = %d, want 200", rec1.Code)
	}

	// Replay with same Idempotency-Key must return 200 without double-reserving
	req2 := httptest.NewRequest(http.MethodPost, "/products/SKU-8/reserve", bytes.NewReader(payload))
	req2.Header.Set("Idempotency-Key", "idem-123")
	rec2 := httptest.NewRecorder()
	handler.ServeHTTP(rec2, req2)
	if rec2.Code != http.StatusOK || rec2.Header().Get("X-Idempotent-Replay") != "true" {
		t.Fatalf("expected idempotent replay 200, got %d", rec2.Code)
	}

	// Attempt to reserve 5 more (only 4 left) -> 409 Conflict
	req3 := httptest.NewRequest(http.MethodPost, "/products/SKU-8/reserve", bytes.NewReader([]byte(`{"qty":5,"origin":"SO00100"}`)))
	rec3 := httptest.NewRecorder()
	handler.ServeHTTP(rec3, req3)
	if rec3.Code != http.StatusConflict {
		t.Fatalf("expected 409 Conflict, got %d", rec3.Code)
	}
}
