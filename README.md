# Stockly

Stockly is a multi-service enterprise retail inventory, purchasing, sales, billing, and storefront platform featuring a Next.js 15 web console and storefront, isolated backend microservices (Go, Laravel, Django), an isolated AES-256-GCM Integrations & Secrets Vault service, Open Policy Agent (OPA) RBAC evaluation, Redis session/cart/lock acceleration, SeaweedFS S3 object storage, and a grammY Telegram bot + Mini App.

## System Architecture

```mermaid
flowchart TB
  subgraph Clients["Client Channels"]
    WEB_OPS["Operations Console (Next.js Desktop & Mobile)"]
    WEB_SHOP["Customer Storefront (/shop · Stripe & KHQR)"]
    TG_USER["Telegram Bot & Mini App (@StocklyStoreBot)"]
  end

  subgraph Edge["BFF & Auth Edge Layer"]
    NEXT_BFF["Next.js 15 Server & BFF Proxy (:3000) · Signed Cookie · RBAC · SSE"]
  end

  subgraph Services["Core Microservices & Policy Plane"]
    INV["inventory-go (:8080) · Catalog, Quants, Pickings, POs"]
    ORD["orders-laravel (:8000) · Auth, RBAC, Sales, Invoices, Payments"]
    WRK["orders-worker · Redis Queue Worker (Webhooks, Emails, Alerts)"]
    REP["reports-django (:8001) · Order Sync, KPIs, CSV Export"]
    BOT["bot-telegram (:8090) · grammY Commands & Deep-Link Login"]
    INT["integrations-go (:8095) · Isolated AES-256-GCM Secrets Vault"]
    OPA["Open Policy Agent (:8181) · Coarse + Fine-Grained Rego Policy"]
  end

  subgraph Data["Schema-Isolated Data, Cache & Storage"]
    PG[("PostgreSQL 16 (:5432) · inventory / orders / reports / integrations")]
    REDIS[("Redis 7 (:6379) · Sessions, Cart TTL, Locks, Pub/Sub SSE")]
    S3[("SeaweedFS S3 / R2 (:9000) · Product & Avatar Media")]
    DISK[("Local Brand Mount · /api/brand/light & /api/brand/dark")]
  end

  subgraph External["External Payment & Messaging Gateways"]
    STRIPE["Stripe Sandbox API (PaymentIntents & Webhooks)"]
    CUTLUY["CutLuy KHQR USD API (KHQR & HMAC Webhooks)"]
    GMAIL["Gmail SMTP Relay (STARTTLS / SSL)"]
    TG_API["Telegram Bot API"]
  end

  WEB_OPS --> NEXT_BFF
  WEB_SHOP --> NEXT_BFF
  TG_USER <-->|"Webhook / Polling"| TG_API
  TG_API -->|"Signed Webhook"| NEXT_BFF
  STRIPE -->|"Stripe-Signature"| NEXT_BFF
  CUTLUY -->|"X-CutLuy-Signature"| NEXT_BFF

  NEXT_BFF -->|"Per-route RBAC + X-Internal-Secret"| INV
  NEXT_BFF -->|"Per-route RBAC + X-Internal-Secret"| REP
  NEXT_BFF -->|"Per-route RBAC + X-Internal-Secret"| BOT
  NEXT_BFF -->|"Super Admin + X-Internal-Secret"| INT
  NEXT_BFF -->|"Bearer Session Token"| ORD
  NEXT_BFF --> S3
  NEXT_BFF --> DISK
  REDIS -.->|"Pub/Sub SSE"| NEXT_BFF

  ORD <-->|"Policy Eval"| OPA
  ORD -->|"Stock Reserve / Release"| INV
  ORD -->|"Runtime Secrets"| INT
  WRK -->|"Runtime Secrets"| INT
  BOT -->|"Runtime Secrets"| INT

  INV --> PG
  ORD --> PG
  WRK --> PG
  REP --> PG
  INT --> PG

  ORD --> REDIS
  WRK --> REDIS
  INT -.->|"INCR ver + PUBLISH"| REDIS
  REDIS -.->|"Hot-Reload"| BOT

  ORD --> STRIPE
  ORD --> CUTLUY
  WRK --> GMAIL
  BOT <--> TG_API
```

## Service Responsibilities & Ports

Each stateful backend service owns an isolated PostgreSQL schema (`inventory`, `orders`, `reports`, `integrations`) and authenticates service-to-service traffic with constant-time `X-Internal-Secret` headers and propagated `X-Request-ID` trace IDs.

| Service | Port | Responsibilities |
| --- | --- | --- |
| `web` | `3000` | Next.js 15 BFF with signed `HttpOnly` cookies, fine-grained `/api/proxy/*` RBAC checks, magic-byte validated `/api/uploads`, production CSP/HSTS, Nothing Design v3.0 monochrome UI, 1:1 layout-mirroring skeletons, confirmation dialogs, in-app Stripe Payment Element (`@stripe/react-stripe-js`), CutLuy KHQR modal, `/integrations` vault console, and `/shop` storefront. |
| `orders-laravel` | `8000` | Strong-password + Telegram deep-link approval auth, session deduplication, 9 immutable system roles + custom roles, multi-role assignment, OPA-backed permissions, Super Admin one-time onboarding wizard, staff invitations, sales orders/quotations, invoicing & three-way matched bills, Stripe Sandbox PaymentIntents & Checkout, CutLuy KHQR USD, and audit trail. |
| `orders-worker` | `—` | Asynchronous Laravel Redis queue worker processing payment webhook jobs (`ProcessPaymentWebhookJob`), Gmail SMTP emails, and Telegram notifications. |
| `inventory-go` | `8080` | Paginated product catalog, categories, variants & media, tiered pricelists, `SELECT ... FOR UPDATE` multi-warehouse stock quants, pickings/transfers/returns, putaway & routes, lots/scrap, suppliers, purchase orders & agreements, replenishment rules, and `/metrics`. |
| `reports-django` | `8001` | Idempotent `sync_orders` analytics pipeline, revenue/category/country/daily aggregations, scoped throttling, and CSV export. |
| `bot-telegram` | `8090` | Unified customer & RBAC-gated operations bot with Telegram Mini App opener, persistent keyboard shortcuts, multi-role permission checks, and deep-link `/login` approval. |
| `integrations-go` | `8095` | Isolated credential & connector microservice storing Stripe Sandbox, CutLuy KHQR, Telegram Bot, Gmail SMTP, and S3/R2 secrets encrypted with AES-256-GCM (`integrations.provider_configs`), masked UI registry, live connection testers, Redis cache invalidation (`INCR stockly:integrations:ver`), and secret-reveal audit logging. |
| `opa` | `8181` | Open Policy Agent engine evaluating `infra/opa/policy.rego` for effective permissions union, explicit grants/revokes, and customer ownership ABAC. |
| `s3` | `9000` | SeaweedFS S3-compatible object storage for product images and avatars (interchangeable with AWS S3 or Cloudflare R2). |

OpenAPI 3.1 specifications live in `openapi/inventory.yaml`, `openapi/orders.yaml`, `openapi/reports.yaml`, and `openapi/integrations.yaml`.

## Prerequisites

- Docker Desktop to run PostgreSQL 16, Redis 7, OPA, SeaweedFS S3, and all application services
- Optional for host test runs: Go 1.24+, Python 3.13+, Node.js 22+

## Quick Start with Docker Compose

1. Copy `.env.example` to `.env` and set your secrets (`INTEGRATIONS_MASTER_KEY`, `INTERNAL_SERVICE_SECRET`, optional gateway keys):

   ```bash
   cp .env.example .env
   ```

2. Build and start the full stack:

   ```bash
   docker compose up --build -d
   ```

3. Open the operations console at `http://localhost:3000/login` or browse the storefront at `http://localhost:3000/shop`.

   In local development (`NEXT_PUBLIC_ENABLE_DEMO_LOGIN=true`), `/login` offers quick-fill credentials for seeded test accounts:
   - Super Admin: `superadmin@stockly.io` / `stockly-superadmin-2026`
   - Operations Admin: `admin@stockly.io` / `stockly-admin-2026`
   - Customer: `elena@atelier.us` / `stockly-customer-2026`

   For fresh production deployments, open `http://localhost:3000/onboarding` once to configure the organization workspace. Once completed, the Setup Wizard locks permanently (`409`) and disappears from navigation chrome.

4. Service readiness & health endpoints:
   - Web Console & Workspaces: `http://localhost:3000` (`/catalog`, `/inventory`, `/purchasing`, `/orders`, `/invoicing`, `/contacts`, `/staff`, `/customers`, `/rbac`, `/integrations`, `/settings`, `/account`, `/reports`, `/bot`, `/audit`)
   - Customer Storefront: `http://localhost:3000/shop`
   - Go Inventory: `http://localhost:8080/readyz`, `http://localhost:8080/metrics`
   - Laravel Orders: `http://localhost:8000/api/readyz`
   - Django Reports: `http://localhost:8001/api/readyz`
   - Telegram Bot: `http://localhost:8090/readyz`
   - Integrations Vault: `http://localhost:8095/readyz`

## Integrations & Secrets Vault (`/integrations`)

Third-party API credentials (Stripe Sandbox, CutLuy KHQR, Telegram Bot, Gmail SMTP, and S3 / Cloudflare R2) are isolated in `integrations-go`:

- **At-rest encryption**: Credentials are encrypted per provider with AES-256-GCM + provider-scoped AAD using `INTEGRATIONS_MASTER_KEY` (32+ chars required in production).
- **Masked UI + live propagation**: `/integrations` displays only masked previews (`sk_t••••••••••••1234`), validates Stripe sandbox-only prefixes (`sk_test_` / `pk_test_`), supports one-click live connection tests, logs explicit credential reveals in `integrations.audit_events`, and bumps `stockly:integrations:ver` in Redis so changes take effect immediately without restarting containers.
- **No direct browser exposure**: Raw `/internal/v1/runtime/*` endpoints are blocked by the Next.js proxy and only callable internally by trusted backend services using `X-Internal-Secret`.

## Payments (In-App Stripe Sandbox & CutLuy KHQR)

- **Order settlement gating**: Customer checkout creates an unpaid `draft` order (`payment_state=unpaid`) and retains items in the Redis Shopping Bag until payment actually settles (`payment_intent.succeeded` / `checkout.session.completed` / CutLuy `payment.completed`). Unpaid or failed/expired orders show **Pay KHQR** and **Pay Card** buttons inside `/shop` -> Account -> My Orders so customers can pay or retry anytime.
- **In-App Stripe Payment Element**: Renders inside `/shop` and Telegram Mini App WebView via Stripe `PaymentIntent` (`POST /api/payments/stripe/intent`) without external redirects that break Telegram WebView sessions.
- **CutLuy KHQR (Cambodia USD)**: Generates hosted checkout + live KHQR QR codes and verifies `X-CutLuy-Signature` HMAC-SHA256 over raw bytes before JSON parsing.

## Security Architecture

- **Next.js BFF Authorization**: Signed `HttpOnly`, `SameSite=Lax` `stockly_session` cookie (auto-enabling `Secure` on HTTPS), fine-grained RBAC checks per upstream route on `/api/proxy/[service]/[...path]`, fail-closed `X-Internal-Secret` enforcement on Go/Django/Integrations in production, and automatic HSTS + production CSP (without `'unsafe-eval'`).
- **Uploads Hardening**: `/api/uploads` inspects binary file magic bytes (JPEG/PNG/WebP/GIF only), restricts customers strictly to `avatars/`, and serves objects from `/api/uploads/[...key]` with `X-Content-Type-Options: nosniff` and sandboxed CSP.
- **RBAC Privilege Hierarchy**: Non-Super-Admins are blocked (`403`) from assigning `super_admin`, modifying Super Admin accounts, inviting Admins, or granting `integrations.manage` / `onboarding.manage`.
- **Storefront Integrity**: Customer `POST /api/orders` binds strictly to the authenticated user's own `partner_id`, forces `auto_confirm=false` and `payment_state=unpaid`, and strips unauthorized discount/pricelist fields.

## Running Automated Tests

```bash
# 1. Integrations Vault Go Service
cd integrations-go && go test -v ./...

# 2. Go Inventory Service
cd inventory-go && go vet ./... && go test -v -race ./...

# 3. Laravel Orders Service (inside Docker container)
docker compose exec -T -e APP_ENV=testing -e CACHE_STORE=array -e QUEUE_CONNECTION=sync -e DB_CONNECTION=sqlite -e DB_DATABASE=:memory: orders sh -c "test -f .env || touch .env; php artisan test"

# 4. Django Reports Service (inside Docker container)
docker compose exec -T reports python manage.py test -v 2

# 5. Telegram Bot
cd bot-telegram && npm test && npm run build

# 6. Next.js Frontend
cd web && npm test && npm run lint && npm run build
```

## Production Deployment (Vercel + Supabase + Upstash — Singapore)

Stockly deploys to **`https://stockly-shop.vercel.app`** with every runtime and data store co-located in **Singapore (`sin1` / `ap-southeast-1`)**:

| Layer | Provider | Region | Notes |
| --- | --- | --- | --- |
| App & Polyglot Services | Vercel Services (`vercel.json`) | `sin1` (Singapore) | `web` is the sole public ingress; `inventory`, `integrations`, `orders`, and `reports` are private services connected via internal bindings + `X-Internal-Secret`. |
| Primary Database | Supabase Postgres 17 | `ap-southeast-1` (Singapore) | Isolated schemas (`inventory`, `orders`, `reports`, `integrations`) connected via `DATABASE_URL` / `SUPABASE_DB_URL` (`sslmode=require`). |
| Object Storage | Supabase Storage (S3 API) | `ap-southeast-1` (Singapore) | `stockly-media` bucket via `S3_ENDPOINT=https://<project-ref>.storage.supabase.co/storage/v1/s3` (`forcePathStyle: true`). |
| Cache, Carts & Pub/Sub | Upstash Redis (TLS) | `ap-southeast-1` (Singapore) | Provisioned via Upstash / Vercel Marketplace; all services support `REDIS_URL=rediss://...`. |
| CI/CD | GitHub Actions + Vercel Git | Auto on `main` | `.github/workflows/ci.yml` runs all 6 test suites; Vercel Git integration builds preview URLs on PRs and deploys `main` to `https://stockly-shop.vercel.app`. |

### Post-Deploy Setup Checklist

1. Generate strong random secrets for `APP_KEY`, `DJANGO_SECRET_KEY`, `AUTH_COOKIE_SECRET`, `INTERNAL_SERVICE_SECRET`, `TELEGRAM_WEBHOOK_SECRET`, and `INTEGRATIONS_MASTER_KEY` (32+ chars).
2. In Supabase Dashboard → **Project Settings → Storage → S3 Access Keys**, generate an S3 Access Key ID & Secret Access Key and add them in `/integrations` (under **S3 / Cloudflare R2**) or as `S3_ACCESS_KEY_ID` / `S3_SECRET_ACCESS_KEY` in Vercel env vars.
3. Open `https://stockly-shop.vercel.app/onboarding` once to create the initial Super Admin and organization workspace (permanently locks after completion).
4. Configure Stripe Sandbox, CutLuy KHQR, Telegram Bot, and Gmail SMTP live inside `/integrations` (zero restart required).
5. Point Stripe & CutLuy webhooks to `https://stockly-shop.vercel.app/api/webhooks/stripe` and `https://stockly-shop.vercel.app/api/webhooks/cutluy`, and Telegram webhook to `https://stockly-shop.vercel.app/api/telegram/webhook`.
