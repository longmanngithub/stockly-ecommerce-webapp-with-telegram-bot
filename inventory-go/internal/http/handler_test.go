package httpapi_test

import (
	"bytes"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	httpapi "stockly/inventory-go/internal/http"
	"stockly/inventory-go/internal/repository"
	"stockly/inventory-go/internal/service"
)

func newTestMux(secret string) http.Handler {
	repo := repository.NewMemoryRepository()
	svc := service.NewInventoryService(repo, "")
	metrics := &httpapi.MetricsCollector{}
	h := httpapi.NewHandler(svc, secret, metrics)
	mux := http.NewServeMux()
	h.RegisterRoutes(mux)
	return httpapi.RequestID(httpapi.StructuredLogging(nil, metrics)(mux))
}

func TestHandlerGet(t *testing.T) {
	handler := newTestMux("")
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
	handler := newTestMux("")

	payload := []byte(`{"qty":10,"origin":"SO00099"}`)
	req1 := httptest.NewRequest(http.MethodPost, "/products/SKU-8/reserve", bytes.NewReader(payload))
	req1.Header.Set("Idempotency-Key", "idem-123")
	rec1 := httptest.NewRecorder()
	handler.ServeHTTP(rec1, req1)
	if rec1.Code != http.StatusOK {
		t.Fatalf("first reserve = %d, want 200", rec1.Code)
	}

	req2 := httptest.NewRequest(http.MethodPost, "/products/SKU-8/reserve", bytes.NewReader(payload))
	req2.Header.Set("Idempotency-Key", "idem-123")
	rec2 := httptest.NewRecorder()
	handler.ServeHTTP(rec2, req2)
	if rec2.Code != http.StatusOK || rec2.Header().Get("X-Idempotent-Replay") != "true" {
		t.Fatalf("expected idempotent replay 200, got %d", rec2.Code)
	}

	req3 := httptest.NewRequest(http.MethodPost, "/products/SKU-8/reserve", bytes.NewReader([]byte(`{"qty":5,"origin":"SO00100"}`)))
	rec3 := httptest.NewRecorder()
	handler.ServeHTTP(rec3, req3)
	if rec3.Code != http.StatusConflict {
		t.Fatalf("expected 409 Conflict, got %d", rec3.Code)
	}
}

func TestProbesMetricsPaginationAndInternalSecret(t *testing.T) {
	handler := newTestMux("top-secret-key")

	// /readyz & /metrics
	readyReq := httptest.NewRequest(http.MethodGet, "/readyz", nil)
	readyRec := httptest.NewRecorder()
	handler.ServeHTTP(readyRec, readyReq)
	if readyRec.Code != http.StatusOK {
		t.Fatalf("/readyz = %d, want 200", readyRec.Code)
	}

	// /metrics requires X-Internal-Secret when configured
	unauthMetReq := httptest.NewRequest(http.MethodGet, "/metrics", nil)
	unauthMetRec := httptest.NewRecorder()
	handler.ServeHTTP(unauthMetRec, unauthMetReq)
	if unauthMetRec.Code != http.StatusUnauthorized {
		t.Fatalf("unauthenticated /metrics = %d, want 401", unauthMetRec.Code)
	}

	metReq := httptest.NewRequest(http.MethodGet, "/metrics", nil)
	metReq.Header.Set("X-Internal-Secret", "top-secret-key")
	metRec := httptest.NewRecorder()
	handler.ServeHTTP(metRec, metReq)
	if metRec.Code != http.StatusOK || !strings.Contains(metRec.Body.String(), "stockly_http_requests_total") {
		t.Fatalf("unexpected /metrics response: %d %s", metRec.Code, metRec.Body.String())
	}

	// Pagination on /api/v1/products
	pageReq := httptest.NewRequest(http.MethodGet, "/api/v1/products?page=1&per_page=3&sort=price", nil)
	pageRec := httptest.NewRecorder()
	handler.ServeHTTP(pageRec, pageReq)
	if pageRec.Code != http.StatusOK {
		t.Fatalf("paginated products = %d", pageRec.Code)
	}
	var pageBody struct {
		Data []map[string]any `json:"data"`
		Meta map[string]any   `json:"meta"`
	}
	if err := json.Unmarshal(pageRec.Body.Bytes(), &pageBody); err != nil {
		t.Fatalf("decode pageBody: %v", err)
	}
	if len(pageBody.Data) != 3 || pageBody.Meta["total"] != float64(43) || pageBody.Meta["total_pages"] != float64(15) || pageBody.Meta["has_more"] != true {
		t.Fatalf("unexpected pagination result: len=%d meta=%v", len(pageBody.Data), pageBody.Meta)
	}

	// Suppliers listing requires X-Internal-Secret
	unauthSupReq := httptest.NewRequest(http.MethodGet, "/api/v1/suppliers", nil)
	unauthSupRec := httptest.NewRecorder()
	handler.ServeHTTP(unauthSupRec, unauthSupReq)
	if unauthSupRec.Code != http.StatusUnauthorized {
		t.Fatalf("unauthenticated suppliers = %d, want 401", unauthSupRec.Code)
	}

	supReq := httptest.NewRequest(http.MethodGet, "/api/v1/suppliers", nil)
	supReq.Header.Set("X-Internal-Secret", "top-secret-key")
	supRec := httptest.NewRecorder()
	handler.ServeHTTP(supRec, supReq)
	if supRec.Code != http.StatusOK || !strings.Contains(supRec.Body.String(), "Shenzhen Precision Acoustics") {
		t.Fatalf("unexpected suppliers response: %d %s", supRec.Code, supRec.Body.String())
	}

	// Swagger / OpenAPI routes must NOT exist on inventory-go
	for _, docPath := range []string{"/docs", "/api/docs", "/swagger", "/openapi.yaml"} {
		docReq := httptest.NewRequest(http.MethodGet, docPath, nil)
		docRec := httptest.NewRecorder()
		handler.ServeHTTP(docRec, docReq)
		if docRec.Code != http.StatusNotFound {
			t.Fatalf("%s = %d, want 404", docPath, docRec.Code)
		}
	}

	// Mutating endpoint without secret -> 401
	unauthReq := httptest.NewRequest(http.MethodPost, "/products/SKU-1/reserve", bytes.NewReader([]byte(`{"qty":1}`)))
	unauthRec := httptest.NewRecorder()
	handler.ServeHTTP(unauthRec, unauthReq)
	if unauthRec.Code != http.StatusUnauthorized {
		t.Fatalf("unauthenticated reserve = %d, want 401", unauthRec.Code)
	}

	// Mutating endpoint with secret -> 200
	authReq := httptest.NewRequest(http.MethodPost, "/products/SKU-1/reserve", bytes.NewReader([]byte(`{"qty":1,"origin":"SO-SEC-1"}`)))
	authReq.Header.Set("X-Internal-Secret", "top-secret-key")
	authRec := httptest.NewRecorder()
	handler.ServeHTTP(authRec, authReq)
	if authRec.Code != http.StatusOK {
		t.Fatalf("authorized reserve = %d, want 200", authRec.Code)
	}
}

func TestRateLimiterEnforcesLimit(t *testing.T) {
	limiter := httpapi.NewRateLimiter(60, 2)
	wrapped := httpapi.RateLimit(limiter)(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		w.WriteHeader(http.StatusOK)
	}))

	for i := 0; i < 2; i++ {
		req := httptest.NewRequest(http.MethodGet, "/products/SKU-1", nil)
		req.RemoteAddr = "203.0.113.10:1234"
		rec := httptest.NewRecorder()
		wrapped.ServeHTTP(rec, req)
		if rec.Code != http.StatusOK {
			t.Fatalf("request %d = %d, want 200", i, rec.Code)
		}
	}

	req3 := httptest.NewRequest(http.MethodGet, "/products/SKU-1", nil)
	req3.RemoteAddr = "203.0.113.10:1234"
	rec3 := httptest.NewRecorder()
	wrapped.ServeHTTP(rec3, req3)
	if rec3.Code != http.StatusTooManyRequests || rec3.Header().Get("Retry-After") == "" {
		t.Fatalf("expected 429 with Retry-After, got %d", rec3.Code)
	}
}

func TestRateLimitWithInternalSecretBypassAndForwardedIPs(t *testing.T) {
	limiter := httpapi.NewRateLimiter(60, 1)
	wrapped := httpapi.RateLimitWithInternalSecret(limiter, "internal-bypass-key")(
		http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
			w.WriteHeader(http.StatusOK)
		}),
	)

	// Valid internal secret bypasses rate limiting indefinitely
	for i := 0; i < 10; i++ {
		req := httptest.NewRequest(http.MethodGet, "/api/v1/stock/quants", nil)
		req.RemoteAddr = "172.18.0.5:4321"
		req.Header.Set("X-Internal-Secret", "internal-bypass-key")
		rec := httptest.NewRecorder()
		wrapped.ServeHTTP(rec, req)
		if rec.Code != http.StatusOK {
			t.Fatalf("internal request %d = %d, want 200", i, rec.Code)
		}
	}

	// Wrong secret is still rate-limited after burst=1
	for i := 0; i < 2; i++ {
		req := httptest.NewRequest(http.MethodGet, "/api/v1/stock/quants", nil)
		req.RemoteAddr = "172.18.0.5:4321"
		req.Header.Set("X-Forwarded-For", "198.51.100.1")
		req.Header.Set("X-Internal-Secret", "wrong-secret")
		rec := httptest.NewRecorder()
		wrapped.ServeHTTP(rec, req)
		if i == 0 && rec.Code != http.StatusOK {
			t.Fatalf("first public request = %d, want 200", rec.Code)
		}
		if i == 1 && rec.Code != http.StatusTooManyRequests {
			t.Fatalf("second public request = %d, want 429", rec.Code)
		}
	}

	// Different X-Forwarded-For client behind same proxy gets a fresh bucket
	otherClient := httptest.NewRequest(http.MethodGet, "/api/v1/stock/quants", nil)
	otherClient.RemoteAddr = "172.18.0.5:4321"
	otherClient.Header.Set("X-Forwarded-For", "198.51.100.2, 10.0.0.1")
	otherRec := httptest.NewRecorder()
	wrapped.ServeHTTP(otherRec, otherClient)
	if otherRec.Code != http.StatusOK {
		t.Fatalf("second X-Forwarded-For client = %d, want 200", otherRec.Code)
	}

	// Health probes always bypass rate limit
	healthReq := httptest.NewRequest(http.MethodGet, "/readyz", nil)
	healthReq.Header.Set("X-Forwarded-For", "198.51.100.1")
	healthRec := httptest.NewRecorder()
	wrapped.ServeHTTP(healthRec, healthReq)
	if healthRec.Code != http.StatusOK {
		t.Fatalf("/readyz = %d, want 200", healthRec.Code)
	}
}
