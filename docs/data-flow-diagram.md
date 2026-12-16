# Stockly Secure Data-Flow Diagram (DFD)

This document traces how credentials, customer PII, and order data move across Stockly's trust boundaries, where transport encryption, CSRF validation, rate limiting, authentication, server-side authorization, input validation, parameterized queries, and response masking are enforced.

---

## Level 0 & Level 1 Security Data-Flow Diagram

```mermaid
flowchart LR
  subgraph TB0["Trust Boundary 0: Untrusted Client & External Edge"]
    CLIENT["Browser / Storefront / Super-Admin /swagger / API Client"]
  end

  subgraph TB1["Trust Boundary 1: TLS Termination & Next.js BFF (:3000)"]
    TLS["Vercel Edge TLS / Nginx TLS 1.2-1.3 Proxy (:3443) or Next.js HTTPS"]
    BFF["Next.js Node.js BFF & /api/proxy/* · Signed HttpOnly Cookie · CSRF + Rate Limit · Super-Admin /swagger & web/openapi/*"]
  end

  subgraph TB2["Trust Boundary 2: Orders & Customers API (orders-laravel :8000)"]
    AUTH["AuthenticateEnterpriseRequest · SHA-256 Token Lookup + setUserResolver + X-Internal-Secret"]
    THROTTLE["User-Scoped & Route Rate Limiter (5/10/15/30/120 per min)"]
    OPA_CLIENT["RequirePermission + OpaClient + Custom-Role Boundary Guard"]
    CTRL["PartnerController / OrderController + StoreOrderRequest Validation"]
    MASK["DataMasker · Mask PII (email, phone, street, zip, vat) & Redact Log Secrets"]
  end

  subgraph TB3["Trust Boundary 3: Policy, Vault & Internal Services"]
    OPA["Open Policy Agent (:8181) · policy.rego RBAC + ABAC"]
    INV["inventory-go (:8080) · X-Internal-Secret on ERP/Metrics + 1MB Cap + Rate Limiter"]
    INT["integrations-go (:8095) · AES-256-GCM Vault + Reveal Rate Limiter (20/min)"]
    REP["reports-django (:8001) · X-Internal-Secret + Read/Sync/Export Throttles + CSV Formula Guard"]
    BOT["bot-telegram (:8090) · Timing-Safe X-Internal-Secret + 256KB Cap + Rate Limiter"]
  end

  subgraph TB4["Trust Boundary 4: Schema-Isolated Data Stores"]
    REDIS[("Redis / Upstash TLS · Session Cache, RBAC Epoch & Locks")]
    PG[("PostgreSQL 17 / Supabase · Parameterized Eloquent / pgx / Django ORM Queries")]
  end

  CLIENT -->|"HTTPS / TLS 1.2-1.3 + Bearer Token or Cookie"| TLS
  TLS -->|"HSTS + Security Headers + X-Forwarded-Proto: https"| BFF
  BFF -->|"Verified Cookie -> Bearer Token + CSRF & Rate Limit + No /internal/* or /docs"| AUTH
  AUTH --> THROTTLE
  AUTH <-->|"SHA-256 Token Cache Lookup"| REDIS
  THROTTLE --> OPA_CLIENT
  OPA_CLIENT <-->|"RBAC + Customer partner_id ABAC"| OPA
  OPA_CLIENT --> CTRL
  CTRL -->|"FormRequest / Validator Rules + Idempotency-Key"| PG
  CTRL <-->|"X-Internal-Secret + X-Request-ID"| INV
  CTRL -->|"Runtime Secrets via X-Internal-Secret"| INT
  REP -->|"X-Internal-Secret + Parameterized Sync"| CTRL
  BOT -->|"X-Internal-Secret + Signed Bot Flows"| CTRL
  CTRL --> MASK
  MASK -->|"Masked JSON Response + Redacted Logs + AuditLog"| BFF
  BFF -->|"HTTPS Response (No Raw Secrets / Masked PII)"| CLIENT
```

---

## Trust Boundaries & Controls Summary

| Boundary | Transition | Security Controls Enforced |
|---|---|---|
| **TB0 → TB1** | Client → TLS / Next.js BFF | TLS 1.2/1.3 (Vercel production TLS, `infra/tls/nginx.conf`, `npm run dev:https`), HSTS, `X-Content-Type-Options: nosniff`, `X-DNS-Prefetch-Control: off`, `X-Permitted-Cross-Domain-Policies: none`, `COOP`, production CSP without `'unsafe-eval'`, and `Cache-Control: private, no-store` + `X-Robots-Tag: noindex, nofollow` on `/swagger`. |
| **TB1 → TB2** | BFF Proxy → `orders-laravel` | `/api/proxy/[service]/[...path]` enforces same-origin CSRF validation (`403 csrf_origin_mismatch`), per-route sliding-window rate limits (`429`), blocks `internal/*`, `docs`, `swagger`, and `openapi.yaml` (`403 forbidden_path`), rejects path traversal, checks per-route RBAC permissions, and never forwards `X-Internal-Secret` to `orders`. OpenAPI specs live server-side in `web/openapi/` (traced via `outputFileTracingIncludes`) and require verified `super_admin` session + live `/api/auth/me` check. |
| **TB2 (Auth & Authz)** | Middleware → Controllers | `AuthenticateEnterpriseRequest` runs before `ThrottleRequests` via middleware priority, hashes Bearer tokens with SHA-256, checks `expires_at` / `revoked_at` / `user.is_active`, and calls `$request->setUserResolver(...)` for per-user rate-limit accounting. Public `/api/auth/register` creates `customer` accounts only (staff is invite-only). `RequirePermission`, `OpaClient`, `RoleManagementController`, and `UserManagementController` separate `admin` (Operations) from `super_admin` (System), prevent custom-role or override privilege escalation, and revoke active sessions immediately on password change or user deactivation. |
| **TB2 (Input & Abuse)** | Request → Validation & DB | `StoreOrderRequest` and `PartnerController` validate types/ranges (`422`). Route throttles (`5/min`, `10/min`, `15/min`, `30/min`, `120/min`) return `429` with `Retry-After`. `Idempotency-Key` prevents duplicate order creation. |
| **TB2 → TB4** | Controllers → PostgreSQL / Redis | All Eloquent queries, bound `whereRaw(..., [$param])` filters, Go `pgx` `$1`/`$2` placeholders, and Django ORM queries are parameterized across schema-isolated tables (`orders`, `inventory`, `integrations`, `reports`). |
| **TB2 → TB1** | Controllers → Response & Logs | `DataMasker::maskPartner()` masks `email`, `phone`, `street`, `zip`, `vat`, and `telegram_chat_id` (`pii_masked: true`). `OrderController` omits `margin_total` for non-staff buyers. `DataMasker::maskSecretInText()` redacts secrets before logging. |
| **TB2 → TB3** | Internal Microservices | `inventory-go` gates mutating, ERP stock, supplier, PO, and `/metrics` routes behind constant-time `X-Internal-Secret`, 1 MB body cap, and token-bucket rate limits. `integrations-go` rate-limits `/reveal` & `/test` (`20/min`), enforces 1 MB body caps, and encrypts secrets via AES-256-GCM. `reports-django` gates all endpoints with `hmac.compare_digest`, throttles `read`/`sync`/`export`, and escapes spreadsheet formulas (`=`, `+`, `-`, `@`) in CSV exports. `bot-telegram` validates `X-Internal-Secret` with `crypto.timingSafeEqual`, caps bodies at 256 KB (`413`), and rate-limits `/simulate` & `/webhook`. Backend services expose zero `/docs`, `/swagger`, or `/openapi.yaml` routes (`404`). |

---

## Data Classification & Handling Matrix

| Data Category | Examples | Storage / Transit Protection | API Response & Log Behavior |
|---|---|---|---|
| **Authentication Secrets** | Passwords, Bearer tokens, reset tokens, `AUTH_COOKIE_SECRET`, `DJANGO_SECRET_KEY` | Passwords hashed (`'password' => 'hashed'`); Bearer tokens stored as SHA-256 hashes (`token_hash`); cookie/Django secrets fail closed in production if unset; user deactivation/password change purges Redis + `auth_tokens`. | Never returned after creation; `User::$hidden` strips `password`, `remember_token`, `api_token`; `DataMasker::maskSecretInText()` redacts tokens in logs. |
| **Third-Party API Secrets** | Stripe `sk_test_`, Telegram bot token, CutLuy secret, SMTP password | Encrypted per provider in `integrations.provider_configs` via AES-256-GCM (`INTEGRATIONS_MASTER_KEY`). | Masked in `/api/v1/integrations` (`sk_t••••••••••••1234`); `/internal/v1/runtime/*` blocked at BFF proxy; reveals rate-limited (`20/min`) and logged in `integrations.audit_events`. |
| **Customer PII** | `email`, `phone`, `street`, `zip`, `vat`, `telegram_chat_id` | Stored in isolated `orders` PostgreSQL schema; encrypted in transit over TLS 1.2/1.3. | Masked by default in `GET/POST/PATCH /api/partners` and embedded `Order.partner` (`pii_masked: true`). Audited unmask (`GET /api/partners/{id}?unmask=1`) requires `contacts.write`, `orders.write`, or `users.manage` and writes `partner.pii_unmasked` to `audit_logs`. |
| **Commercial / Order Internals** | `margin_total`, `sales_team_id`, `discount` | Non-staff buyers stripped of `pricelist_id`, `opportunity_id`, `discount`, `auto_confirm`, `payment_state` on `POST /api/orders`. | `margin_total` returned only to authenticated staff (`$isStaff === true`) and omitted from customer responses. |
