# Stockly Automated Test Results & Production Verification

**Last Verified:** 2026-12-16  
**Production URL:** `https://stockly-shop.vercel.app` (Vercel Services `sin1` + Supabase Postgres 17 `ap-southeast-1` + Upstash Redis TLS)

---

## 1. Automated Test Suite Summary

| Suite / Check | Command | Result | Scope |
|---|---|---|---|
| **Full `orders-laravel` Suite** | `APP_ENV=testing CACHE_STORE=array QUEUE_CONNECTION=sync DB_CONNECTION=sqlite DB_DATABASE=:memory: php artisan test` | **PASS** (51/51 tests, 818 assertions) | Auth, invite-only staff & customer-only public signup, RBAC (`super_admin` vs `admin` 29-perm separation), OPA, CRM, Orders, Payments, Emails, PII masking, secret redaction, SQLi/validation, rate limits, idempotency |
| **`web` Tests, Lint & Production Build** | `cd web && npm test && npm run lint && npm run build` | **PASS** (5/5 test files, 14/14 Vitest tests, 0 ESLint errors/warnings, 45 static + dynamic routes) | `/swagger` Super-Admin guard, BFF CSRF `Origin`/`Sec-Fetch-Site` check, rate limiter, route permissions (`/rbac` guard), fail-closed prod secrets, password policy, optimistic Kanban state (`kanbanState.test.ts`) |
| **`integrations-go` Suite** | `cd integrations-go && go vet ./... && go test -race ./...` | **PASS** | AES-256-GCM vault, `X-Internal-Secret`, masked previews, live Stripe key rejection, `/reveal` `429` rate limit, `/docs` & `/openapi.yaml` `404` |
| **`inventory-go` Suite** | `cd inventory-go && go vet ./... && go test -race ./...` | **PASS** | Token-bucket `429` rate limiter, internal secret enforcement on `/metrics` & `/api/v1/suppliers`, atomic stock reservations, `/docs` & `/openapi.yaml` `404` |
| **`reports-django` Suite** | `cd reports-django && python manage.py test -v 2` | **PASS** (5/5 tests) | Fail-closed secret check, idempotent order sync, analytics endpoints, CSV formula-injection escaping, `/docs` & `/admin/` `404` |
| **`bot-telegram` Suite & Build** | `cd bot-telegram && npm test && npm run build` | **PASS** (8/8 Vitest tests, `tsc --noEmit` clean) | Bot command parsing, RBAC inquiry flow, Redis pub/sub, TypeScript compilation |
| **GitHub Actions CI** | `.github/workflows/ci.yml` (`Stockly Enterprise CI`) | **PASS** (7/7 jobs) | Repository hygiene, Go vet/race tests, Laravel PHP 8.4 PHPUnit, Django Python 3.13, Telegram Bot, Next.js Vitest/Lint/Build |
| **Dev TLS Certificate Generation** | `./scripts/generate-dev-certs.sh` + `openssl x509` | **PASS** | RSA 2048 cert generated in `certs/localhost.crt` (`CN=localhost`, SAN `DNS:localhost, IP:127.0.0.1, IP:::1`), ignored by git |

---

## 2. Security & API Protection Scenarios Verified

### 2.1 Invalid Tokens & Session Revocation (`401 Unauthorized`)
- Missing, malformed (`Basic`, empty `Bearer`), forged, expired, or logged-out Bearer tokens return `401`.
- Deactivating a user (`DELETE /api/users/{id}`) immediately purges Redis and DB tokens so active sessions return `401`.

### 2.2 Unauthorized Access, Invite-Only Staff & RBAC Separation (`403 Forbidden`)
- Public `POST /api/auth/register` creates `customer` accounts only and ignores/rejects staff role elevation; staff onboarding requires an admin-issued invitation (`/invite`).
- Customer B attempting `GET /api/orders/{ref}` or `POST /api/orders/{ref}/cancel` on Customer A's order returns `403` (BOLA/IDOR isolation).
- Explicit OPA `revoke` overrides immediately block matching endpoints (`403`).
- `admin` (Operations Administrator) holds 29 operational permissions while excluding `integrations.manage`, `settings.manage`, `onboarding.manage`, `roles.manage`, `bot.manage`, and `audit.read`, receiving `403` on `/api/settings`, `/api/audit-logs`, `/api/roles/{id}/members`, and `permission_overrides`.
- `/swagger` and `/api/openapi/[service]` restrict access strictly to `super_admin` (unauthenticated redirects to `/login?next=/swagger` or returns `401`; non-`super_admin` returns `403`).

### 2.3 Malformed Input, SQLi, CSRF & CSV Injection Safety (`422` / `403` / Escaped `200`)
- `POST /api/partners` and `POST /api/orders` reject invalid schemas, types, and negative quantities (`422`).
- SQL injection payloads in search parameters return `200` with `0` matching rows and zero DB mutation via parameterized queries.
- `reports-django` CSV export escapes formula prefixes (`=`, `+`, `-`, `@`).
- `verifySameOriginMutation` rejects cross-origin `Origin` and `Sec-Fetch-Site: cross-site` mutations (`403`).

### 2.4 Rate Limiting (`429 Too Many Requests`), Per-User Isolation & Idempotency
- `Idempotency-Key` prevents duplicate order creation on repeated `POST /api/orders`.
- Auth, CRM inquiry, API (`120/min` keyed per authenticated user ID), Vault `/reveal`, Go Inventory, Django Reports, and Telegram Bot endpoints enforce `429` with `Retry-After`.

### 2.5 Sensitive Field Masking, Secret Redaction & Backend Docs Lockdown
- `GET/POST/PATCH /api/partners` and embedded `Order.partner` mask PII (`pii_masked: true`) and omit `margin_total` for non-staff buyers; `GET /api/partners/{id}?unmask=1` requires edit permission and logs `partner.pii_unmasked`.
- `DataMasker::maskSecretInText()` redacts Telegram, Stripe, webhook, and Bearer secrets in logs.
- Backend services (`orders-laravel`, `inventory-go`, `integrations-go`, `reports-django`) return `404` on `/docs`, `/api/docs`, `/swagger`, and `/openapi.yaml`.

---

## 3. Production Deployment Verification (`https://stockly-shop.vercel.app`)

- **Vercel Services (`stockly-store`):** `READY` in ~3m 03s (all 6 services deployed: `web`, `orders`, `inventory`, `integrations`, `reports`, `bot`; 0 runtime errors).
- **Live Endpoints:**
  - `GET /api/healthz` → `200` with CSP, HSTS, COOP, Permissions-Policy, `X-Content-Type-Options: nosniff`
  - `GET /` & `GET /login` → `200`
  - `GET /swagger` (unauthenticated) → `307` to `/login?next=/swagger`
  - `GET /api/openapi/orders` (unauthenticated) → `401`
  - `GET /api/proxy/inventory/api/v1/products` → `200`
  - `GET /api/proxy/orders/api/health` → `200`
  - `POST /api/auth/login` (`sales.manager@stockly.io` → 17 perms; `admin@stockly.io` → 29 perms, `roles.manage: false`) → `200`
- **Supabase (`ycmywoebqwedgkqwydwq`, Postgres 17 `ap-southeast-1`):** `ACTIVE_HEALTHY`, 0 health advisor lints, seeded with 12 users, 20 partners, 15 CRM leads, 8 activities, 8 invoices, 4 payments, and 5 purchase orders.
