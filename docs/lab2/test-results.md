# Lab 2 — Automated Test Results & Verification Evidence

**Verification Date:** 2026-12-16  
**Environment:** Host execution (`PHP 8.6.0` with SQLite `:memory:` and `CACHE_STORE=array`, `Go`, `Python 3.13`, `Node.js 22`, `OpenSSL`)

---

## 1. Executive Summary

| Suite / Check | Command | Result | Scope |
|---|---|---|---|
| **Lab 2 + RBAC Security Suites (`orders-laravel`)** | `APP_ENV=testing CACHE_STORE=array QUEUE_CONNECTION=sync DB_CONNECTION=sqlite DB_DATABASE=:memory: /opt/homebrew/bin/php vendor/bin/phpunit --testdox tests/Feature/Lab2SecurityDataFlowTest.php tests/Feature/SecurityHardeningAndRbacSyncTest.php` | **PASS** (10/10 tests, 306 assertions, 1.87s) | Invalid/expired/revoked tokens, RBAC/BOLA/OPA revokes, `super_admin` vs `admin` separation, 10 seeded accounts, custom-role escalation guard, session revocation on deactivation, malformed input/SQLi, user-scoped `429` rate limits + idempotency, PII masking & secret redaction, Laravel `/docs` `404` |
| **Full `orders-laravel` Suite** | `APP_ENV=testing CACHE_STORE=array QUEUE_CONNECTION=sync DB_CONNECTION=sqlite DB_DATABASE=:memory: /opt/homebrew/bin/php artisan test` | **PASS** (49/49 tests, 794 assertions, 4.26s) | Auth, RBAC, OPA, CRM, Orders, Payments, Emails, Lab 2 Security |
| **`web` Tests, Lint & Production Build** | `cd web && npm test && npm run lint && npm run build` | **PASS** (9/9 Vitest tests across 3 files, 0 ESLint errors, 46 routes + 35.8 kB Edge Middleware built) | `/swagger` Super-Admin guard, Edge CSRF `Origin`/`Sec-Fetch-Site` check, Edge rate limiter, fail-closed prod secrets, password policy |
| **`integrations-go` Suite** | `cd integrations-go && go test -v ./...` | **PASS** (10/10 tests) | AES-256-GCM vault, `X-Internal-Secret`, masked previews, live Stripe key rejection, `/reveal` `429` rate limit, `/docs` & `/openapi.yaml` `404` |
| **`inventory-go` Suite** | `cd inventory-go && go vet ./... && go test -v -race ./...` | **PASS** (14/14 tests across `http` and `service`) | Token-bucket `429` rate limiter, internal secret enforcement on `/metrics` & `/api/v1/suppliers`, atomic stock reservations, `/docs` & `/openapi.yaml` `404` |
| **`reports-django` Suite** | `cd reports-django && .venv/bin/python manage.py test -v 2` | **PASS** (5/5 tests) | Fail-closed secret check, idempotent order sync, analytics endpoints, CSV formula-injection escaping, `/docs` & `/admin/` `404` |
| **`bot-telegram` Suite & Build** | `cd bot-telegram && npm test && npm run build` | **PASS** (8/8 Vitest tests, `tsc --noEmit` clean) | Bot command parsing, RBAC inquiry flow, Redis pub/sub, TypeScript compilation |
| **Dev TLS Certificate Generation** | `./scripts/generate-dev-certs.sh` + `openssl x509` | **PASS** | RSA 2048 cert generated in `certs/localhost.crt` (`CN=localhost`, SAN `DNS:localhost, IP:127.0.0.1, IP:::1`), ignored by git |

---

## 2. Detailed Lab 2 & Security-Audit Scenarios

### 2.1 Invalid Tokens (`401 Unauthorized`)
**Test:** `test_invalid_missing_malformed_expired_and_revoked_tokens_return_401`
- Missing `Authorization` header on `GET /api/orders`, `GET /api/partners`, `GET /api/partners/1` → `401` (`error: "unauthenticated"`).
- Malformed headers (`Authorization: Basic dGVzdDp0ZXN0`, `Authorization: Bearer `) → `401`.
- Forged random token (`Authorization: Bearer stk_forged_invalid_token_12345`) → `401` (`error: "invalid_or_expired_token"`).
- Expired `AuthToken` (`expires_at = now()->subMinute()`) → `401` (`error: "invalid_or_expired_token"`).
- Revoked token immediately after `POST /api/auth/logout` → `401` on subsequent `GET /api/orders`.
- Deactivating a user (`DELETE /api/users/{id}`) immediately purges Redis/DB tokens so active tokens return `401` (`test_admin_cannot_escalate_or_access_system_endpoints_and_custom_role_escalation_is_blocked`).

### 2.2 Unauthorized Access & RBAC Privilege Separation (`403 Forbidden`)
**Tests:** `test_unauthorized_access_rbac_bola_and_opa_revoke_return_403`, `test_super_admin_and_admin_are_assigned_in_rbac_roles_and_separated`, `test_admin_cannot_escalate_or_access_system_endpoints_and_custom_role_escalation_is_blocked`
- Customer calling `GET /api/partners`, `POST /api/partners`, `GET /api/partners/1` → `403`.
- Customer B attempting `GET /api/orders/{orderRef}` or `POST /api/orders/{orderRef}/cancel` on Customer A's order → `403` (BOLA/IDOR isolation).
- Staff `viewer` (has `orders.read`, lacks `orders.write`) succeeds on `GET /api/orders/{orderRef}` (`200`), and is blocked with `403` on `POST /api/orders`, `POST /api/partners`, and `POST /api/orders/{orderRef}/cancel`.
- Attaching an explicit OPA `revoke` override for `orders.read` on the `viewer` user immediately revokes `GET /api/orders` and `GET /api/orders/{orderRef}` (`403`).
- `admin` (Operations Admin) retains operational permissions (`orders.write`, `inventory.write`, `purchasing.write`, `crm.manage`, `contacts.write`, `reports.read`, `users.manage`) while excluding `integrations.manage`, `settings.manage`, `onboarding.manage`, `roles.manage`, `bot.manage`, and `audit.read`, receiving `403` on `/api/settings`, `/api/audit-logs`, `/api/roles/{id}/members`, and `permission_overrides`.
- Even a user granted `roles.manage` via override cannot assign `super_admin` or create a custom role containing `integrations.manage` (`403 insufficient_privilege`).
- Next.js `isSuperAdminEdgeUser` and `/api/openapi/[service]` restrict `/swagger` strictly to `super_admin` (`edgeSecurity.test.ts`).

### 2.3 Malformed Input, SQLi & Injection Safety (`422` / `403` / Escaped `200`)
**Tests:** `test_malformed_input_returns_422_and_sql_injection_payloads_are_safely_parameterized`, `test_csv_formula_injection_sanitized_and_no_swagger_routes`, `edgeSecurity.test.ts`
- `POST /api/partners` and `POST /api/orders` reject invalid schemas, types, negative quantities, and invalid IDs with `422`.
- SQL injection strings (`' OR '1'='1' --`, `'; DROP TABLE sale_orders; --`, `1' UNION SELECT null, null, null --`) in `GET /api/partners?search=...` and `GET /api/orders?search=...` return `200` with `0` matching rows and zero DB mutation.
- `reports-django` CSV export escapes formula-injection prefixes (`=CMD|...` → `'=CMD|...`, `+SUM(...)` → `'+SUM(...)`).
- Next.js `verifySameOriginMutation` rejects cross-origin `Origin` and `Sec-Fetch-Site: cross-site` mutations (`403`).

### 2.4 Repeated Requests (`429 Too Many Requests`, Per-User Isolation & Idempotency)
**Tests:** `test_repeated_requests_enforce_rate_limits_429_and_idempotency`, `TestVaultRateLimitingAndNoDocsRoutes`, `TestRateLimiterEnforcesLimit`, `edgeSecurity.test.ts`
- `Idempotency-Key: lab2-idem-key-001` prevents duplicate order creation on repeated `POST /api/orders`.
- `POST /api/auth/forgot-password` (`5/min`) → 6th returns `429` with `Retry-After`.
- `POST /api/public/crm/leads` (`10/min`) → 11th returns `429`.
- Authenticated API (`120/min`) keys per user ID via middleware priority (`AuthenticateEnterpriseRequest` before `ThrottleRequests`): User A hits `429` on request #121 while User B from the same IP still gets `200`.
- `integrations-go` `/api/v1/integrations/reveal` returns `429` with `Retry-After` after burst exhaustion.
- `web` Edge `checkEdgeRateLimit` enforces per-bucket limits (`/api/crm/inquiry` `10/min`, `/api/auth/*` `30/min`, etc.).

### 2.5 Sensitive Field Masking, Secret Redaction & Backend Docs Lockdown
- `POST /api/partners`, `GET /api/partners`, and `Order.partner` mask PII (`pii_masked: true`) and omit `margin_total` for customers; `GET /api/partners/{id}?unmask=1` requires `contacts.write`/`orders.write`/`users.manage` and logs `partner.pii_unmasked`.
- `DataMasker::maskSecretInText()` redacts Telegram `bot<token>`, Stripe `sk_test_*`, `whsec_*`, and `Bearer <token>` strings.
- Backend services (`orders-laravel`, `inventory-go`, `integrations-go`, `reports-django`) return `404` on `/docs`, `/api/docs`, `/swagger`, and `/openapi.yaml`.

---

## 3. Observed Tool Outputs (Excerpts)

### PHPUnit (`Lab2SecurityDataFlowTest` + `SecurityHardeningAndRbacSyncTest`)
```text
Lab2Security Data Flow (Tests\Feature\Lab2SecurityDataFlow)
 ✔ Invalid missing malformed expired and revoked tokens return 401
 ✔ Unauthorized access rbac bola and opa revoke return 403
 ✔ Malformed input returns 422 and sql injection payloads are safely parameterized
 ✔ Repeated requests enforce rate limits 429 and idempotency
 ✔ Sensitive fields are masked in responses and secrets are redacted
 ✔ Swagger and openapi are not exposed on laravel backend

Security Hardening And Rbac Sync (Tests\Feature\SecurityHardeningAndRbacSync)
 ✔ Super admin and admin are assigned in rbac roles and separated
 ✔ Seeded demo accounts all authenticate with distinct rbac scopes
 ✔ Admin cannot escalate or access system endpoints and custom role escalation is blocked
 ✔ Customer cannot forge partner or mark order paid on create

OK (10 tests, 306 assertions)
```

### Full `orders-laravel` Suite
```text
{"tool":"phpunit","result":"passed","tests":49,"passed":49,"assertions":794,"duration_ms":4262}
```

### `web` Vitest + ESLint + Next.js Build
```text
 ✓ src/lib/edgeSecurity.test.ts (4 tests)
 ✓ src/lib/session.test.ts (3 tests)
 ✓ src/lib/password.test.ts (2 tests)
 Test Files  3 passed (3)
      Tests  9 passed (9)

✖ 2 problems (0 errors, 2 warnings)
✓ Compiled successfully in 2.7s
✓ Generating static pages (46/46)
├ ƒ /swagger                             4.13 kB         111 kB
ƒ Middleware                             35.8 kB
```
