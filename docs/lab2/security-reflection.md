# Lab 2 — Security Reflection

## 1. Security Controls Implemented & Threats Mitigated

1. **Authentication & Session Lifecycle Integrity (`401` Enforcement)**
   - **Control:** Opaque Bearer tokens are hashed with SHA-256 (`auth_tokens.token_hash`), checked for expiry/revocation in `AuthenticateEnterpriseRequest`, and immediately revoked across Redis + PostgreSQL when a user logs out, rotates their password, or is deactivated via `DELETE /api/users/{id}`. At the Next.js edge, `web/src/lib/session.ts` and `web/src/lib/edgeSecurity.ts` sign/verify `HttpOnly`, `SameSite=Lax` cookies via HMAC-SHA256 with constant-time comparison and fail closed in production if cookie secrets are absent.
   - **Threats Mitigated:** Token forgery, XSS cookie theft (`HttpOnly`), stale session replay after account deactivation, and credential stuffing (`throttle:30,1` / `5,1`).

2. **Least-Privilege RBAC, Custom-Role Boundaries & Ownership Isolation (`403` Enforcement)**
   - **Control:** `admin` (Operations Administrator) was separated from `super_admin` (System Administrator) by removing `audit.read`, `bot.manage`, `settings.manage`, `integrations.manage`, `onboarding.manage`, and `roles.manage` from `admin`. `RoleManagementController` and `UserManagementController` block non-Super-Admins from assigning `super_admin`/`admin`, modifying admin accounts, or creating custom roles / overrides with system or unheld permissions. `OpaClient` (`infra/opa/policy.rego`) and `OrderController::canAccessOrder()` enforce customer `partner_id` ABAC isolation, while `POST /api/orders` strips privileged fields from customer payloads.
   - **Threats Mitigated:** Privilege escalation via custom roles/overrides, BOLA/IDOR, and parameter tampering.

3. **Dedicated Super-Admin Swagger Surface & Backend Docs Lockdown**
   - **Control:** OpenAPI specs were moved out of `web/public/` into server-only `web/openapi/`, backend `/docs` and `/openapi.yaml` routes were removed (`404`), `/api/proxy/*` blocks `docs`/`swagger`/`openapi.yaml` (`403`), and `/swagger` + `/api/openapi/[service]` enforce `super_admin` identity at Edge Middleware, Server Component, and live `/api/auth/me` verification with `Cache-Control: private, no-store` and `X-Robots-Tag: noindex, nofollow`.
   - **Threats Mitigated:** Unauthenticated or low-privilege API schema enumeration and reconnaissance against internal microservices.

4. **Cross-Origin CSRF, SQLi, CSV Formula & Payload Hardening**
   - **Control:** Next.js Edge Middleware (`verifySameOriginMutation`) blocks cross-site browser mutations via `Origin`, `Referer`, and `Sec-Fetch-Site` checks while exempting cryptographically signed Stripe/CutLuy/Telegram webhooks. Database queries use bound parameters across Laravel, Go (`pgx`), and Django ORM. `reports-django` escapes spreadsheet formula prefixes (`=`, `+`, `-`, `@`, `\t`, `\r`) in CSV exports. Go services and `bot-telegram` cap request bodies (1 MB / 256 KB) and set HTTP timeouts.
   - **Threats Mitigated:** Cross-Site Request Forgery (CSRF), SQL injection, CSV macro/formula injection, and Slowloris / oversized payload memory exhaustion.

5. **Transport Encryption (HTTPS/TLS), PII Masking & Secret Hygiene**
   - **Control:** Local HTTPS/TLS is supported via `scripts/generate-dev-certs.sh`, `infra/tls/nginx.conf` (TLS 1.2/1.3 + HSTS), and `npm run dev:https`. `DataMasker::maskPartner()` masks customer PII by default (`pii_masked: true`) with audited single-record unmasking (`partner.pii_unmasked`), `OrderController` omits `margin_total` for non-staff customers, and `DataMasker::maskSecretInText()` redacts bot tokens, Stripe keys, webhook secrets, and Bearer tokens from error logs.
   - **Threats Mitigated:** Passive network sniffing, excessive PII exposure (OWASP API3), and credential leakage in logs.

6. **Multi-Layer Rate Limiting & User-Scoped Quotas (`429` + Idempotency)**
   - **Control:** `AuthenticateEnterpriseRequest` now resolves Laravel's `$request->user()` and runs before `ThrottleRequests` via middleware priority, preventing one noisy user behind a shared NAT IP from exhausting another authenticated user's quota. Edge Middleware (`web/src/middleware.ts`), Laravel webhooks/auth/CRM/API routes, `inventory-go`, `integrations-go` (`/reveal` & `/test`), `reports-django` (`read`/`sync`/`export`), and `bot-telegram` (`/webhook` & `/simulate`) all enforce `429` rate limits with `Retry-After`.
   - **Threats Mitigated:** Brute-force attacks, API scraping, vault reveal abuse, and NAT noisy-neighbor DoS.

---

## 2. Key Design Trade-Offs

- **In-Memory Rate Limiters on Edge/Go/Bot vs. Centralized Redis Counters:** Edge Middleware, Go services, and the Telegram bot use bounded in-memory sliding-window/token-bucket limiters so they add zero Redis network latency and work even in standalone dev/test runs, whereas `orders-laravel` shares Redis in production. In multi-instance serverless deployments, per-instance memory limiters act per POP/worker unless backed by a distributed store like Upstash Redis Rate Limiting.
- **Default-Masked PII with Audited Single-Record Unmask:** Masking PII in list/order endpoints reduces bulk exposure on compromised viewer sessions while requiring one audited `GET /api/partners/{id}?unmask=1` fetch when staff open the edit drawer in `/contacts`.
- **Self-Signed Dev Certs:** OpenSSL self-signed certificates require zero external dependencies and keep private keys ignored in `certs/`, at the cost of a one-time browser trust prompt in local development.

---

## 3. Residual Risks & Recommended Next Steps

1. **Distributed Edge Rate Limiting (Upstash Redis):** Replace or augment the in-memory Map in `web/src/lib/edgeSecurity.ts` with `@upstash/ratelimit` (already supported via Upstash Redis) when scaling across multiple global Vercel Edge regions.
2. **Database Column Encryption for Customer PII:** Integration credentials use AES-256-GCM in `integrations-go`; adding application-level encryption or blind indexes for `partners.vat` / `partners.phone` would further strengthen defense in depth at rest.
3. **Automated Security Regression CI Gate:** Keep `Lab2SecurityDataFlowTest`, `SecurityHardeningAndRbacSyncTest`, `edgeSecurity.test.ts`, and Go/Django security tests mandatory in `.github/workflows/ci.yml` on every pull request.
