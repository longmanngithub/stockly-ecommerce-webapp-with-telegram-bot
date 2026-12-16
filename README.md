# Stockly

Stockly is an enterprise retail inventory, CRM, purchasing, sales, billing, and storefront platform. It runs a Next.js 15 web console and storefront backed by Go, Laravel, and Django services, an AES-256-GCM Integrations Secrets Vault, Open Policy Agent (OPA) RBAC evaluation, Redis sessions and pub/sub, SeaweedFS S3 object storage, and a grammY Telegram bot and Mini App.

## System Architecture

```mermaid
flowchart TB
  subgraph Clients["Client Channels"]
    WEB_OPS["Operations Console (Next.js Desktop & Mobile)"]
    WEB_SHOP["Customer Storefront (/ · Stripe, KHQR & Quote Request)"]
    TG_USER["Telegram Bot & Mini App (@StocklyStoreBot)"]
  end

  subgraph Edge["BFF & Auth Edge Layer"]
    NEXT_BFF["Next.js 15 Server & BFF Proxy (:3000) · Signed Cookie · RBAC · SSE"]
  end

  subgraph Services["Core Microservices & Policy Plane"]
    INV["inventory-go (:8080) · Catalog, Quants, Pickings, POs"]
    ORD["orders-laravel (:8000) · Auth, RBAC, CRM, Sales, Invoices, Payments"]
    WRK["orders-worker · Redis Queue Worker (Webhooks, Emails, Alerts)"]
    REP["reports-django (:8001) · Order Sync, KPIs, CSV Export"]
    BOT["bot-telegram (:8090) · grammY Commands, /inquiry & Deep-Link Login"]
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
| `web` | `3000` | Next.js 15 BFF with signed `HttpOnly` cookies, `/api/proxy/*` RBAC checks, magic-byte validated `/api/uploads`, production CSP/HSTS, Nothing Design monochrome UI, in-app Stripe Payment Element (`@stripe/react-stripe-js`), CutLuy KHQR modal, `/crm` pipeline workspace, `/integrations` vault console, and `/` storefront with B2B quote capture. |
| `orders-laravel` | `8000` | Password and Telegram deep-link auth, session deduplication, 9 immutable system roles plus custom roles, OPA permissions, setup wizard, staff invitations, CRM pipeline (leads, conversion, duplicate merge, PLS scoring, team assignment, quotation linking), sales orders, invoicing, Stripe Sandbox, CutLuy KHQR, and audit trail. |
| `orders-worker` | `—` | Asynchronous Laravel Redis queue worker handling payment webhook jobs (`ProcessPaymentWebhookJob`), Gmail SMTP emails, and Telegram alerts. |
| `inventory-go` | `8080` | Paginated product catalog, categories, variants and media, tiered pricelists, transactional warehouse stock quants, pickings/transfers/returns, putaway and routes, lots/scrap, suppliers, purchase orders, replenishment rules, and `/metrics`. |
| `reports-django` | `8001` | Idempotent `sync_orders` analytics pipeline, revenue/category/country/daily aggregations, scoped throttling, and CSV export. |
| `bot-telegram` | `8090` | Customer and staff bot with Mini App launcher, persistent keyboard shortcuts, `/inquiry` CRM lead capture, RBAC permission checks, and deep-link `/login` approval. |
| `integrations-go` | `8095` | Isolated credential service storing Stripe Sandbox, CutLuy KHQR, Telegram Bot, Gmail SMTP, and S3/R2 secrets encrypted with AES-256-GCM (`integrations.provider_configs`), masked UI registry, live connection testers, Redis cache invalidation, and reveal audit logs. |
| `opa` | `8181` | Open Policy Agent engine evaluating `infra/opa/policy.rego` for effective permissions union, explicit grants/revokes, and customer ownership rules. |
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

2. Build and start the full stack once (`dev` targets mount source directories and hot-reload Next.js, Laravel, Queue Worker, Django, Go services, Telegram Bot, and OPA automatically on code changes without rebuilding):

   ```bash
   docker compose up --build -d
   ```

3. Open the operations console at `http://localhost:3000/login` or browse the storefront at `http://localhost:3000/`.

   In local development (`NEXT_PUBLIC_ENABLE_DEMO_LOGIN=true`), `/login` provides seeded accounts across all 9 system roles for testing:
   - Super Admin (`super_admin`): `superadmin@stockly.io` / `stockly-superadmin-2026` (full platform, vault, RBAC, audit, and `/swagger` access)
   - Operations Admin (`admin`): `admin@stockly.io` / `stockly-admin-2026` (day-to-day operations across catalog, inventory, purchasing, CRM, sales, invoicing, reports, and staff invitations; no system/vault/RBAC/audit access)
   - Sales Manager (`sales_manager`): `sales.manager@stockly.io` / `stockly-salesmgr-2026`
   - Sales Rep (`salesman`): `sales.rep@stockly.io` / `stockly-salesrep-2026`
   - Warehouse Manager (`inventory_manager`): `warehouse.manager@stockly.io` / `stockly-whmgr-2026`
   - Warehouse Clerk (`inventory_user`): `warehouse.clerk@stockly.io` / `stockly-whclerk-2026`
   - Procurement Manager (`purchasing_manager`): `procurement@stockly.io` / `stockly-procure-2026`
   - Read-Only Auditor (`viewer`): `auditor@stockly.io` / `stockly-auditor-2026`
   - Customer (`customer`): `elena@atelier.us` / `stockly-customer-2026`, `kenji@tokyo-studio.jp` / `stockly-customer-2026`

   For fresh production deployments, open `http://localhost:3000/onboarding` once to configure the workspace. After completion, the setup wizard locks (`409`) and hides from navigation.

   **Dedicated Super-Admin Swagger Console:** Navigate directly to `/swagger` (`http://localhost:3000/swagger` or `https://localhost:3443/swagger`) while signed in as `super_admin` (non-Super-Admin requests receive `403`, unauthenticated requests redirect to `/login`, and backend services expose zero `/docs` or `/openapi.yaml` routes).

4. Service readiness & health endpoints:
   - Web Console & Workspaces: `http://localhost:3000` (`/catalog`, `/inventory`, `/purchasing`, `/crm`, `/orders`, `/invoicing`, `/contacts`, `/staff`, `/customers`, `/rbac`, `/integrations`, `/settings`, `/account`, `/reports`, `/bot`, `/audit`)
   - Customer Storefront & B2B Quote Request: `http://localhost:3000/`
   - Go Inventory: `http://localhost:8080/readyz`, `http://localhost:8080/metrics`
   - Laravel Orders & CRM: `http://localhost:8000/api/readyz`
   - Django Reports: `http://localhost:8001/api/readyz`
   - Telegram Bot: `http://localhost:8090/readyz`
   - Integrations Vault: `http://localhost:8095/readyz`

## CRM & External Lead Capture (`/crm`)

Stockly includes a full-cycle CRM workflow inside `orders-laravel` and `/crm`:

- **Pipeline & Multi-View Workspace**: Switch across Pipeline (`Kanban`, `List`, `Calendar`, `Pivot`, `Graph`, CSV export), Leads inbox, Forecast monthly closing buckets, My Activities, Reporting, and Configuration.
- **Deal Lifecycle**: Qualify leads into opportunities, create or link Contacts, detect and merge duplicates, link quotations from any opportunity, track recurring ARR/MRR plans, monitor rotting deals, and mark deals Won or Lost with closing reasons.
- **Predictive Scoring & Team Routing**: Computes automated win probabilities with Naive Bayes over closed deals and supports capacity-aware lead assignment across `sales_teams`.
- **External Lead Capture**: Storefront visitors can submit B2B quote requests from the Request Quote dialog (`/api/crm/inquiry`), and Telegram users can send `/inquiry` to `@StocklyStoreBot` to log leads directly in CRM.

## Integrations & Secrets Vault (`/integrations`)

Third-party credentials (Stripe Sandbox, CutLuy KHQR, Telegram Bot, Gmail SMTP, and S3 / Cloudflare R2) live in `integrations-go`:

- Credentials are encrypted per provider with AES-256-GCM and provider-scoped AAD using `INTEGRATIONS_MASTER_KEY` (32+ chars required in production).
- `/integrations` displays masked previews (`sk_t••••••••••••1234`), rejects live Stripe keys (`sk_test_` / `pk_test_` only), supports live connection tests, logs secret reveals in `integrations.audit_events`, and bumps `stockly:integrations:ver` in Redis for hot reloads without container restarts.
- Raw `/internal/v1/runtime/*` endpoints are blocked by the Next.js proxy and require `X-Internal-Secret` between internal backend services.

## Payments (In-App Stripe Sandbox & CutLuy KHQR)

- Customer checkout creates an unpaid `draft` order (`payment_state=unpaid`) and retains items in the Redis Shopping Bag until payment settles (`payment_intent.succeeded`, `checkout.session.completed`, or CutLuy `payment.completed`). Unpaid or expired orders display **Pay KHQR** and **Pay Card** buttons inside Account and My Orders.
- In-app Stripe Payment Element renders inside `/` and Telegram Mini App WebViews using Stripe `PaymentIntent` (`POST /api/payments/stripe/intent`).
- CutLuy KHQR generates hosted checkout links and live QR codes, verifying `X-CutLuy-Signature` HMAC-SHA256 signatures over raw request bytes before parsing JSON.

## Security Architecture

- Next.js Node.js BFF (`web/src/lib/session.ts`) & `/api/proxy/[service]/[...path]` sign `HttpOnly`, `SameSite=Lax` `stockly_session` cookies (enabling `Secure` on HTTPS), reject cross-site mutations (`Origin`/`Referer`/`Sec-Fetch-Site`), enforce sliding-window rate limits (`429`), gate `/swagger` and `/api/openapi/*` strictly to `super_admin` (with `Cache-Control: private, no-store` and `X-Robots-Tag: noindex, nofollow` in `web/next.config.ts`), enforce route-level RBAC checks, check `X-Internal-Secret` on internal services, restrict `crm.*` SSE broadcasts to staff sessions, and set HSTS, `X-DNS-Prefetch-Control`, `COOP`, and production CSP without `'unsafe-eval'`.
- Public `/register` (`POST /api/auth/register`) creates Storefront Customer accounts only; internal staff onboarding is strictly invite-only via `super_admin` or `admin` invitations (`/invite`).
- `/api/uploads` inspects file magic bytes (JPEG, PNG, WebP, GIF only), restricts customers to `avatars/`, and serves objects with `X-Content-Type-Options: nosniff`.
- CRM access is gated by `crm.read`, `crm.write`, and `crm.manage` via OPA, and public quote capture (`/api/public/crm/leads`) strips HTML, checks a honeypot field, enforces rate limits, and blocks `source=telegram` spoofing without `X-Internal-Secret`.
- `admin` (Operations Administrator) is strictly scoped to business operations (excluding `audit.read`, `bot.manage`, `settings.manage`, `integrations.manage`, `onboarding.manage`, and `roles.manage`); non-Super-Admins receive `403` when attempting to assign `super_admin`/`admin`, modify Administrator accounts, create/edit custom roles with system/unheld permissions, or grant system overrides, and deactivated users have all active sessions immediately revoked.
- Storefront customer `POST /api/orders` binds strictly to the authenticated user's `partner_id`, forces `auto_confirm=false` and `payment_state=unpaid`, and strips `opportunity_id`, discounts, and pricelist overrides.

## Documentation

All architecture, security, verification, and domain docs live in [`docs/`](./docs):

- [Security Architecture & API Protection](./docs/security-architecture.md)
- [Secure Data-Flow Diagram](./docs/data-flow-diagram.md)
- [Automated Test Results & Production Verification](./docs/test-results.md)
- [Domain Glossary](./docs/glossary.md)

## Running Automated Tests

```bash
# 1. Integrations Vault Go Service
cd integrations-go && go test -v ./...

# 2. Go Inventory Service
cd inventory-go && go vet ./... && go test -v -race ./...

# 3. Laravel Orders & CRM Service (inside Docker container)
docker compose exec -T -e APP_ENV=testing -e CACHE_STORE=array -e QUEUE_CONNECTION=sync -e DB_CONNECTION=sqlite -e DB_DATABASE=:memory: orders sh -c "test -f .env || touch .env; php artisan test"

# 4. Django Reports Service (inside Docker container)
docker compose exec -T reports python manage.py test -v 2

# 5. Telegram Bot
cd bot-telegram && npm test && npm run build

# 6. Next.js Frontend
cd web && npm test && npm run lint && npm run build
```

## Production Deployment (Vercel + Supabase + Upstash, Singapore)

Stockly deploys to `https://stockly-shop.vercel.app` with runtimes and data stores in Singapore (`sin1` / `ap-southeast-1`):

| Layer | Provider | Region | Notes |
| --- | --- | --- | --- |
| App & Polyglot Services | Vercel Services (`vercel.json`) | `sin1` (Singapore) | `web` is the public ingress; `inventory`, `integrations`, `orders`, and `reports` are private services connected via internal bindings and `X-Internal-Secret`. |
| Primary Database | Supabase Postgres 17 | `ap-southeast-1` (Singapore) | Isolated schemas (`inventory`, `orders`, `reports`, `integrations`) connected via `DATABASE_URL` / `SUPABASE_DB_URL` (`sslmode=require`). |
| Object Storage | Supabase Storage (S3 API) | `ap-southeast-1` (Singapore) | `stockly-media` bucket via `S3_ENDPOINT=https://<project-ref>.storage.supabase.co/storage/v1/s3` (`forcePathStyle: true`). |
| Cache, Carts & Pub/Sub | Upstash Redis (TLS) | `ap-southeast-1` (Singapore) | Provisioned via Upstash / Vercel Marketplace; all services support `REDIS_URL=rediss://...`. |
| CI/CD | GitHub Actions + Vercel Git | Auto on `main` | `.github/workflows/ci.yml` runs all test suites; Vercel Git builds preview URLs on PRs and deploys `main` to `https://stockly-shop.vercel.app`. |

### Post-Deploy Setup Checklist

1. Generate strong random secrets for `APP_KEY`, `DJANGO_SECRET_KEY`, `AUTH_COOKIE_SECRET`, `INTERNAL_SERVICE_SECRET`, `TELEGRAM_WEBHOOK_SECRET`, and `INTEGRATIONS_MASTER_KEY` (32+ chars).
2. In Supabase Dashboard under **Project Settings -> Storage -> S3 Access Keys**, create an S3 Access Key ID and Secret Access Key and add them in `/integrations` (under **S3 / Cloudflare R2**) or as `S3_ACCESS_KEY_ID` and `S3_SECRET_ACCESS_KEY` in Vercel env vars.
3. Open `https://stockly-shop.vercel.app/onboarding` once to create the initial Super Admin and workspace.
4. Configure Stripe Sandbox, CutLuy KHQR, Telegram Bot, and Gmail SMTP in `/integrations`.
5. Point Stripe and CutLuy webhooks to `https://stockly-shop.vercel.app/api/webhooks/stripe` and `https://stockly-shop.vercel.app/api/webhooks/cutluy`, and the Telegram webhook to `https://stockly-shop.vercel.app/api/telegram/webhook`.
