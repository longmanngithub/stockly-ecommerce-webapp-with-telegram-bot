package httpapi

import (
	"bytes"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"stockly/integrations-go/internal/store"
)

func setupTestMux(prod bool) http.Handler {
	st := store.NewMemoryStore()
	h := NewHandler(st, "test-internal-secret", prod, "")
	mux := http.NewServeMux()
	h.RegisterRoutes(mux)
	return mux
}

func TestRequiresInternalSecret(t *testing.T) {
	mux := setupTestMux(true)
	req := httptest.NewRequest(http.MethodGet, "/api/v1/integrations", nil)
	rec := httptest.NewRecorder()
	mux.ServeHTTP(rec, req)
	if rec.Code != http.StatusUnauthorized {
		t.Fatalf("expected 401 without secret, got %d", rec.Code)
	}
}

func TestUpsertMasksSecretsAndPreservesOnBlankEdit(t *testing.T) {
	mux := setupTestMux(false)

	// Save Stripe sandbox secret key
	body := `{"enabled":true,"public_config":{"publishable_key":"pk_test_51ABC123XYZ"},"secrets":{"secret_key":"sk_test_51SECRET9999"}}`
	req := httptest.NewRequest(http.MethodPut, "/api/v1/integrations/stripe", strings.NewReader(body))
	req.Header.Set("X-Internal-Secret", "test-internal-secret")
	req.Header.Set("X-Actor-Email", "superadmin@stockly.io")
	rec := httptest.NewRecorder()
	mux.ServeHTTP(rec, req)
	if rec.Code != http.StatusOK {
		t.Fatalf("expected 200 on upsert, got %d: %s", rec.Code, rec.Body.String())
	}

	// List must never leak raw secret_key
	listReq := httptest.NewRequest(http.MethodGet, "/api/v1/integrations", nil)
	listReq.Header.Set("X-Internal-Secret", "test-internal-secret")
	listRec := httptest.NewRecorder()
	mux.ServeHTTP(listRec, listReq)
	if listRec.Code != http.StatusOK {
		t.Fatalf("expected 200 on list, got %d", listRec.Code)
	}
	if bytes.Contains(listRec.Body.Bytes(), []byte("sk_test_51SECRET9999")) {
		t.Fatalf("raw secret leaked in GET /api/v1/integrations response!")
	}

	// Update publishable_key while omitting secret_key must preserve secret_key in runtime view
	body2 := `{"enabled":true,"public_config":{"publishable_key":"pk_test_51UPDATED777"},"secrets":{}}`
	req2 := httptest.NewRequest(http.MethodPut, "/api/v1/integrations/stripe", strings.NewReader(body2))
	req2.Header.Set("X-Internal-Secret", "test-internal-secret")
	rec2 := httptest.NewRecorder()
	mux.ServeHTTP(rec2, req2)
	if rec2.Code != http.StatusOK {
		t.Fatalf("expected 200 on second upsert, got %d", rec2.Code)
	}

	rtReq := httptest.NewRequest(http.MethodGet, "/internal/v1/runtime/stripe", nil)
	rtReq.Header.Set("X-Internal-Secret", "test-internal-secret")
	rtRec := httptest.NewRecorder()
	mux.ServeHTTP(rtRec, rtReq)
	if rtRec.Code != http.StatusOK {
		t.Fatalf("expected 200 on runtime fetch, got %d", rtRec.Code)
	}
	var rt struct {
		PublicConfig map[string]string `json:"public_config"`
		Secrets      map[string]string `json:"secrets"`
	}
	if err := json.Unmarshal(rtRec.Body.Bytes(), &rt); err != nil {
		t.Fatalf("decode runtime response failed: %v", err)
	}
	if rt.PublicConfig["publishable_key"] != "pk_test_51UPDATED777" {
		t.Fatalf("expected updated publishable key, got %q", rt.PublicConfig["publishable_key"])
	}
	if rt.Secrets["secret_key"] != "sk_test_51SECRET9999" {
		t.Fatalf("expected preserved secret_key, got %q", rt.Secrets["secret_key"])
	}
}

func TestStripeRejectsLiveKeys(t *testing.T) {
	mux := setupTestMux(false)
	body := `{"enabled":true,"public_config":{"publishable_key":"pk_live_forbidden"},"secrets":{"secret_key":"sk_live_forbidden"}}`
	req := httptest.NewRequest(http.MethodPut, "/api/v1/integrations/stripe", strings.NewReader(body))
	req.Header.Set("X-Internal-Secret", "test-internal-secret")
	rec := httptest.NewRecorder()
	mux.ServeHTTP(rec, req)
	if rec.Code != http.StatusUnprocessableEntity {
		t.Fatalf("expected 422 rejecting live Stripe key, got %d", rec.Code)
	}
}

func TestHealthAndUnknownProvider(t *testing.T) {
	mux := setupTestMux(true)

	for _, path := range []string{"/healthz", "/readyz"} {
		req := httptest.NewRequest(http.MethodGet, path, nil)
		rec := httptest.NewRecorder()
		mux.ServeHTTP(rec, req)
		if rec.Code != http.StatusOK {
			t.Fatalf("%s returned %d, want 200", path, rec.Code)
		}
	}

	req := httptest.NewRequest(http.MethodGet, "/internal/v1/runtime/nonexistent", nil)
	req.Header.Set("X-Internal-Secret", "test-internal-secret")
	rec := httptest.NewRecorder()
	mux.ServeHTTP(rec, req)
	if rec.Code != http.StatusNotFound {
		t.Fatalf("expected 404 for unknown provider, got %d", rec.Code)
	}
}

func TestCredentialsMaskingRevealAuditStandbyAndDelete(t *testing.T) {
	mux := setupTestMux(false)

	// 1. Save Gmail SMTP enabled in vault
	saveBody := `{"enabled":true,"public_config":{"host":"smtp.gmail.com","port":"587","encryption":"tls","username":"ops@gmail.com","from_name":"Stockly"},"secrets":{"password":"abcd efgh ijkl mnop"}}`
	saveReq := httptest.NewRequest(http.MethodPut, "/api/v1/integrations/gmail_smtp", strings.NewReader(saveBody))
	saveReq.Header.Set("X-Internal-Secret", "test-internal-secret")
	saveReq.Header.Set("X-Actor-Email", "superadmin@stockly.io")
	saveRec := httptest.NewRecorder()
	mux.ServeHTTP(saveRec, saveReq)
	if saveRec.Code != http.StatusOK {
		t.Fatalf("save gmail_smtp failed: %d %s", saveRec.Code, saveRec.Body.String())
	}

	// 2. Credentials registry masks secret and never leaks plaintext
	credReq := httptest.NewRequest(http.MethodGet, "/api/v1/integrations/credentials", nil)
	credReq.Header.Set("X-Internal-Secret", "test-internal-secret")
	credRec := httptest.NewRecorder()
	mux.ServeHTTP(credRec, credReq)
	if credRec.Code != http.StatusOK {
		t.Fatalf("credentials list failed: %d", credRec.Code)
	}
	if bytes.Contains(credRec.Body.Bytes(), []byte("abcd efgh ijkl mnop")) {
		t.Fatalf("raw SMTP password leaked in credentials registry")
	}

	// 3. Explicit reveal returns plaintext and writes audit entry
	revReq := httptest.NewRequest(http.MethodPost, "/api/v1/integrations/reveal", strings.NewReader(`{"provider":"gmail_smtp","key":"password"}`))
	revReq.Header.Set("X-Internal-Secret", "test-internal-secret")
	revReq.Header.Set("X-Actor-Email", "superadmin@stockly.io")
	revRec := httptest.NewRecorder()
	mux.ServeHTTP(revRec, revReq)
	if revRec.Code != http.StatusOK || !strings.Contains(revRec.Body.String(), "abcd efgh ijkl mnop") {
		t.Fatalf("reveal failed: %d %s", revRec.Code, revRec.Body.String())
	}

	auditReq := httptest.NewRequest(http.MethodGet, "/api/v1/integrations/audit", nil)
	auditReq.Header.Set("X-Internal-Secret", "test-internal-secret")
	auditRec := httptest.NewRecorder()
	mux.ServeHTTP(auditRec, auditReq)
	if auditRec.Code != http.StatusOK || !strings.Contains(auditRec.Body.String(), "secret.revealed") {
		t.Fatalf("expected secret.revealed in audit log: %d %s", auditRec.Code, auditRec.Body.String())
	}

	// 4. Disabling provider puts it in vault standby and respects cleared public field
	disableBody := `{"enabled":false,"public_config":{"host":"smtp.gmail.com","port":"587","encryption":"tls","username":"ops@gmail.com","from_name":""},"secrets":{}}`
	disReq := httptest.NewRequest(http.MethodPut, "/api/v1/integrations/gmail_smtp", strings.NewReader(disableBody))
	disReq.Header.Set("X-Internal-Secret", "test-internal-secret")
	disRec := httptest.NewRecorder()
	mux.ServeHTTP(disRec, disReq)
	if disRec.Code != http.StatusOK {
		t.Fatalf("disable failed: %d", disRec.Code)
	}

	rtReq := httptest.NewRequest(http.MethodGet, "/internal/v1/runtime/gmail_smtp", nil)
	rtReq.Header.Set("X-Internal-Secret", "test-internal-secret")
	rtRec := httptest.NewRecorder()
	mux.ServeHTTP(rtRec, rtReq)
	var rt struct {
		Enabled      bool              `json:"enabled"`
		Source       string            `json:"source"`
		PublicConfig map[string]string `json:"public_config"`
	}
	_ = json.Unmarshal(rtRec.Body.Bytes(), &rt)
	if rt.Enabled || rt.Source != "vault" || rt.PublicConfig["from_name"] != "" {
		t.Fatalf("expected disabled vault standby with cleared from_name, got %+v", rt)
	}

	// 5. Delete clears vault override
	delReq := httptest.NewRequest(http.MethodDelete, "/api/v1/integrations/gmail_smtp", nil)
	delReq.Header.Set("X-Internal-Secret", "test-internal-secret")
	delReq.Header.Set("X-Actor-Email", "superadmin@stockly.io")
	delRec := httptest.NewRecorder()
	mux.ServeHTTP(delRec, delReq)
	if delRec.Code != http.StatusOK {
		t.Fatalf("delete failed: %d", delRec.Code)
	}
}

func TestEncodeRESPFormat(t *testing.T) {
	got := string(encodeRESP("PUBLISH", "stockly:events", `{"type":"integration.updated"}`))
	want := "*3\r\n$7\r\nPUBLISH\r\n$14\r\nstockly:events\r\n$30\r\n{\"type\":\"integration.updated\"}\r\n"
	if got != want {
		t.Fatalf("encodeRESP mismatch:\ngot:  %q\nwant: %q", got, want)
	}
}

func TestVaultRateLimitingAndNoDocsRoutes(t *testing.T) {
	mux := setupTestMux(true)

	// Swagger / OpenAPI routes must return 404
	for _, docPath := range []string{"/docs", "/api/docs", "/swagger", "/openapi.yaml"} {
		req := httptest.NewRequest(http.MethodGet, docPath, nil)
		rec := httptest.NewRecorder()
		mux.ServeHTTP(rec, req)
		if rec.Code != http.StatusNotFound {
			t.Fatalf("%s = %d, want 404", docPath, rec.Code)
		}
	}

	// Sensitive reveal endpoint rate limits after burst=10 -> 429 with Retry-After
	got429 := false
	for i := 0; i < 15; i++ {
		req := httptest.NewRequest(http.MethodPost, "/api/v1/integrations/reveal", strings.NewReader(`{"provider":"stripe","key":"secret_key"}`))
		req.Header.Set("X-Internal-Secret", "test-internal-secret")
		req.RemoteAddr = "198.51.100.42:5000"
		rec := httptest.NewRecorder()
		mux.ServeHTTP(rec, req)
		if rec.Code == http.StatusTooManyRequests {
			if rec.Header().Get("Retry-After") == "" {
				t.Fatalf("429 response missing Retry-After header")
			}
			got429 = true
			break
		}
	}
	if !got429 {
		t.Fatalf("expected 429 rate limit on repeated reveal calls")
	}
}
