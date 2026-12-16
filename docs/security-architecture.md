# Stockly Security Architecture & API Protection

This document summarizes Stockly's security controls, RBAC privilege separation, dedicated Super-Admin API Explorer (`/swagger`), local HTTPS/TLS workflow, architectural trade-offs, and hardening roadmap.

## Documentation Index

| Document | Path | Description |
|---|---|---|
| **Security Architecture** | [security-architecture.md](./security-architecture.md) | Security controls, threats mitigated, RBAC separation, `/swagger` access model, local TLS setup, and next steps |
| **Secure Data-Flow Diagram** | [data-flow-diagram.md](./data-flow-diagram.md) | Trust boundaries, TLS/HTTPS transport, auth & OPA authorization flow, PII masking boundary, parameterized DB/Redis flows, rate limiters, and data classification matrix |
| **Automated Test Results** | [test-results.md](./test-results.md) | Verified automated test runs across all 6 services (`orders-laravel`, `web`, `integrations-go`, `inventory-go`, `reports-django`, `bot-telegram`), CI/CD, and production checks |
| **Domain Glossary** | [glossary.md](./glossary.md) | Ubiquitous domain language across Stockly's ERP, CRM, Inventory, and Storefront modules |

---

## 1. Security Controls & Threats Mitigated

1. **Authentication, Invite-Only Staff & Session Lifecycle Integrity (`401` Enforcement)**
   - **Control:** Opaque Bearer tokens are hashed with SHA-256 (`auth_tokens.token_hash`), checked for expiry/revocation in `AuthenticateEnterpriseRequest`, and immediately revoked across Redis + PostgreSQL on logout, password rotation, or deactivation (`DELETE /api/users/{id}`). Public `/register` (`POST /api/auth/register`) creates **Storefront Customer** accounts only; internal staff onboarding is strictly invite-only via `super_admin` or `admin` invitations (`/invite`). Next.js BFF (`web/src/lib/session.ts`) signs/verifies `HttpOnly`, `SameSite=Lax` `stockly_session` cookies via HMAC-SHA256 with constant-time comparison and fails closed in production if `AUTH_COOKIE_SECRET` is absent.
   - **Threats Mitigated:** Unauthorized staff self-signup, token forgery, XSS cookie theft (`HttpOnly`), stale session replay after account deactivation, and credential stuffing (`throttle:30,1` / `5,1`).

2. **Least-Privilege RBAC, Custom-Role Boundaries & Ownership Isolation (`403` Enforcement)**
   - **Control:** `admin` (Operations Administrator, 29 permissions) is strictly separated from `super_admin` (System Administrator, 35 permissions) by excluding `audit.read`, `bot.manage`, `settings.manage`, `integrations.manage`, `onboarding.manage`, and `roles.manage`. `RoleManagementController` and `UserManagementController` prevent non-Super-Admins from assigning `super_admin`/`admin`, modifying Administrator accounts, or creating custom roles/overrides with system or unheld permissions. `OpaClient` (`infra/opa/policy.rego`) and `OrderController::canAccessOrder()` enforce customer `partner_id` ABAC isolation, while `POST /api/orders` strips privileged fields from customer payloads.
   - **Threats Mitigated:** Privilege escalation via custom roles/overrides, BOLA/IDOR, and parameter tampering.

3. **Dedicated Super-Admin Swagger Console (`/swagger`) & Backend Docs Lockdown**
   - **Dedicated URL:** `/swagger` (`https://stockly-shop.vercel.app/swagger`, `http://localhost:3000/swagger`, or `https://localhost:3443/swagger`)
   - **Access Control:** OpenAPI specs live server-side in `web/openapi/` (bundled for Vercel Serverless via `outputFileTracingIncludes` in `web/next.config.ts`). `/swagger` (`web/src/app/swagger/page.tsx`) and `/api/openapi/[service]` enforce `super_admin` identity server-side with live `/api/auth/me` verification, while `web/next.config.ts` attaches `Cache-Control: private, no-store` and `X-Robots-Tag: noindex, nofollow`.
     - Unauthenticated requests redirect to `/login?next=/swagger` (or return `401` on `/api/openapi/[service]`).
     - Any non-`super_admin` role (`admin`, `sales_manager`, `viewer`, `customer`, etc.) receives `403 Forbidden`.
     - No Swagger link is rendered in `AppShell` navigation.
     - Direct backend `/docs`, `/api/docs`, `/swagger`, and `/openapi.yaml` routes return `404` on Laravel, Django, and Go services (and `403 forbidden_path` via `/api/proxy/*`).
   - **Threats Mitigated:** Unauthenticated or low-privilege API schema enumeration and reconnaissance against internal microservices.

4. **Cross-Origin CSRF, SQLi, CSV Formula & Payload Hardening**
   - **Control:** Next.js Node.js BFF proxy (`web/src/app/api/proxy/[service]/[...path]/route.ts`, using `verifySameOriginMutation` from `web/src/lib/edgeSecurity.ts`) blocks cross-site browser mutations via `Origin`, `Referer`, and `Sec-Fetch-Site` checks while exempting cryptographically signed Stripe/CutLuy/Telegram webhooks. Database queries use bound parameters across Laravel, Go (`pgx`), and Django ORM. `reports-django` escapes spreadsheet formula prefixes (`=`, `+`, `-`, `@`, `\t`, `\r`) in CSV exports. Go services and `bot-telegram` cap request bodies (1 MB / 256 KB) and enforce HTTP timeouts.
   - **Threats Mitigated:** Cross-Site Request Forgery (CSRF), SQL injection, CSV macro/formula injection, and oversized payload exhaustion.

5. **Transport Encryption (HTTPS/TLS), PII Masking & Secret Hygiene**
   - **Control:** Production runs over HTTPS/TLS on Vercel + Supabase (`sslmode=require`) + Upstash (`rediss://`) with HSTS, `X-Content-Type-Options: nosniff`, `X-DNS-Prefetch-Control: off`, `X-Permitted-Cross-Domain-Policies: none`, `COOP`, and production CSP without `'unsafe-eval'`. Local HTTPS/TLS is supported via `scripts/generate-dev-certs.sh`, `infra/tls/nginx.conf`, and `npm run dev:https`. `DataMasker::maskPartner()` masks customer PII by default (`pii_masked: true`) with audited single-record unmasking (`partner.pii_unmasked`), `OrderController` omits `margin_total` for non-staff customers, and `DataMasker::maskSecretInText()` redacts tokens and API keys from logs.
   - **Threats Mitigated:** Passive network sniffing, excessive PII exposure (OWASP API3), and credential leakage in logs.

6. **Multi-Layer Rate Limiting & User-Scoped Quotas (`429` + Idempotency)**
   - **Control:** `AuthenticateEnterpriseRequest` resolves Laravel's `$request->user()` before `ThrottleRequests` via middleware priority, preventing noisy-neighbor quota exhaustion behind shared NAT IPs. Next.js BFF proxy (`checkEdgeRateLimit`), Laravel auth/webhook/CRM/API routes, `inventory-go`, `integrations-go` (`/reveal` & `/test`), `reports-django` (`read`/`sync`/`export`), and `bot-telegram` (`/webhook` & `/simulate`) all enforce `429` rate limits with `Retry-After`. `POST /api/orders` supports `Idempotency-Key`.
   - **Threats Mitigated:** Brute-force attacks, API scraping, vault reveal abuse, and duplicate order submissions.

---

## 2. Seeded Demo Accounts & RBAC Separation

| Role Slug | Email | Password | Scope |
|---|---|---|---|
| `super_admin` | `superadmin@stockly.io` | `stockly-superadmin-2026` | Full platform (35 perms), `/swagger`, RBAC roles, Vault, Settings, Audit Log, Onboarding |
| `admin` | `admin@stockly.io` | `stockly-admin-2026` | Operations Admin only (29 perms: Catalog, Inventory, Purchasing, CRM, Sales, Invoicing, Reports, non-admin Staff) — **excludes** `roles.manage`, `settings.manage`, `integrations.manage`, `onboarding.manage`, `bot.manage`, `audit.read` |
| `sales_manager` | `sales.manager@stockly.io` | `stockly-salesmgr-2026` | CRM pipeline & config, Sales orders/locks/cancellations, Invoicing, Contacts, Reports |
| `salesman` | `sales.rep@stockly.io` | `stockly-salesrep-2026` | CRM deals, Quotations, Orders, Deliveries, Contacts, Reports |
| `inventory_manager` | `warehouse.manager@stockly.io` | `stockly-whmgr-2026` | Catalog, Stock adjustments, Transfers, Replenishment rules, Purchasing read/receive |
| `inventory_user` | `warehouse.clerk@stockly.io` | `stockly-whclerk-2026` | Stock quants, cycle counts, warehouse transfers |
| `purchasing_manager` | `procurement@stockly.io` | `stockly-procure-2026` | Suppliers, Purchase Orders, Receiving, Vendor Bills, Contacts |
| `viewer` | `auditor@stockly.io` | `stockly-auditor-2026` | Read-only visibility across Operations, Reports, and Audit Log |
| `customer` | `elena@atelier.us` / `kenji@tokyo-studio.jp` | `stockly-customer-2026` | Storefront catalog & own orders (`partner_id` ABAC isolated) |

---

## 3. Development HTTPS / TLS Setup

1. Generate self-signed localhost TLS certificates (ignored from git via `certs/` in `.gitignore`):
   ```bash
   ./scripts/generate-dev-certs.sh
   ```
2. Run either option:
   - **Next.js HTTPS dev server:** `cd web && npm run dev:https` (`https://localhost:3000/swagger`)
   - **Full Docker Compose stack with Nginx TLS 1.2/1.3 reverse proxy:**
     ```bash
     docker compose --profile tls up --build -d
     # Web Console & /swagger: https://localhost:3443/swagger
     ```

---

## 4. Key Trade-Offs & Recommended Next Steps

- **In-Memory Rate Limiters on BFF/Go/Bot vs. Centralized Redis Counters:** BFF proxy, Go services, and Telegram bot use bounded in-memory sliding-window/token-bucket limiters for zero-latency enforcement across dev and test runs, while `orders-laravel` shares Redis in production. For multi-region global serverless scale, back `web/src/lib/edgeSecurity.ts` with `@upstash/ratelimit` on Upstash Redis.
- **Default-Masked PII with Audited Single-Record Unmask:** Masking PII on list/order endpoints prevents bulk scraping on viewer sessions while allowing audited single-record reveal (`GET /api/partners/{id}?unmask=1`) for authorized editors.
- **Database Column Encryption & Supabase RLS:** Integration secrets use AES-256-GCM in `integrations-go`; consider adding application-level encryption for `partners.vat`/`partners.phone` and enabling Row Level Security on `public.reports_*` tables in Supabase if PostgREST access is exposed.
- **Automated Security Regression CI Gate:** Keep `orders-laravel` security feature suites (`SecurityHardeningAndRbacSyncTest` and data-flow security tests), `edgeSecurity.test.ts`, `routePermissions.test.ts`, and Go/Django security tests mandatory in `.github/workflows/ci.yml` on every push and PR.
