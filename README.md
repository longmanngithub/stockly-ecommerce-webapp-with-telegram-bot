# Stockly

Stockly is an enterprise retail inventory, order orchestration, and sales reporting platform built across three backend services (Go, Laravel, and Django), a Next.js 15 operations console and customer storefront, and a Telegram bot.

## Architecture and Service Responsibilities

Each backend service owns its own PostgreSQL schema (`inventory`, `orders`, `reports`) and communicates over HTTP using explicit timeouts, network retries, `Idempotency-Key` headers, `X-Internal-Secret` service verification, and propagated `X-Request-ID` trace identifiers.

| Service | Port | Responsibilities |
| --- | --- | --- |
| `inventory-go` | `8080` | Product catalog with pagination, hierarchical `parent_path` categories, pricelist rules (`fixed`, `discount`, `markup`, rounding, margin clamps), `SELECT ... FOR UPDATE` stock quants, parallel `errgroup` SKU checks, pickings and moves, low-stock orderpoints, per-IP rate limiting, and `/metrics` telemetry. |
| `orders-laravel` | `8000` | Authentication and RBAC (SHA-256 expiring API tokens, customer BOLA isolation), Sign in with Telegram (Login Widget HMAC-SHA256 verification and single-use 6-digit bot codes), quotations and sales orders (`SO00001` sequences), stock reservation and release, delivery validation, audit logs, and Redis-queued notifications. |
| `reports-django` | `8001` | Periodic and on-demand `sync_orders` upsert from Laravel, database ORM aggregations (`daily-sales`, `summary`, `monthly-orders`, `top-categories`, `sales-by-country`, `product-sales`), date and SKU filtering, throttling, and CSV export. |
| `bot-telegram` | `8090` | `grammY` bot supporting customer browsing, ordering, tracking, cancellation, and `/login` one-time sign-in codes alongside administrator monitoring and low-stock or cancellation alerts. |
| `web` | `3000` | Next.js 15 BFF with signed `HttpOnly` session cookies, CSP and security headers, light and dark modes, slide-over drawers, command palette (`Cmd+K`), audit log viewer, and responsive customer `/shop` storefront. |

OpenAPI 3.1 specifications live in `openapi/inventory.yaml`, `openapi/orders.yaml`, and `openapi/reports.yaml`.

## Prerequisites

- Docker Desktop (runs PostgreSQL 16, Redis 7, all application containers, and Laravel PHP 8.4 tests without local PHP dependencies)
- Optional for host test runs: Go 1.24+, Python 3.13+, Node.js 22+

## Quick Start with Docker Compose

1. Copy `.env.example` to `.env` and fill in optional Telegram credentials if you want live Telegram bot delivery:

   ```bash
   cp .env.example .env
   ```

2. Build and start the full stack:

   ```bash
   docker compose up --build -d
   ```

3. Open the operations console at `http://localhost:3000/login` or browse the storefront at `http://localhost:3000/shop`.

   In local development (`NEXT_PUBLIC_ENABLE_DEMO_LOGIN=true`), `/login` offers one-click fill buttons for the seeded accounts:
   - Administrator: `admin@stockly.io` / `stockly-admin-2026`
   - Customer: `elena@atelier.us` / `stockly-customer-2026`

   You can also sign in using the Telegram tab on `/login` by running `/login` in `http://localhost:3000/bot` (or inside your Telegram chat) to issue a 6-digit code valid for 5 minutes.

4. Readiness, Metrics, and API Endpoints:
   - Web Command Center: `http://localhost:3000`
   - Storefront: `http://localhost:3000/shop`
   - Go Inventory Readiness & Prometheus Metrics: `http://localhost:8080/readyz`, `http://localhost:8080/metrics`
   - Laravel Orders Readiness: `http://localhost:8000/api/readyz`
   - Django Reports Readiness: `http://localhost:8001/api/readyz`
   - Telegram Bot Readiness: `http://localhost:8090/readyz`

## Security, Auth, and Observability

Browser requests never hold backend secrets or API tokens. The Next.js BFF signs an `HttpOnly`, `SameSite=Lax` `stockly_session` cookie containing the user role and short-lived bearer token, enforces staff vs customer route authorization in middleware and `/api/proxy/*`, and injects `X-Internal-Secret` only from server-side environment variables. Security headers (`Content-Security-Policy`, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `Permissions-Policy`) are applied across routes in `web/next.config.ts`.

All critical authentication events (email login, registration, failed logins, password resets, Telegram Widget and bot code logins) and order state transitions record immutable entries in `orders.audit_logs`, inspectable by staff at `/audit`. Service logs use structured JSON with request IDs across Go, Laravel, and Django.

## Running Automated Tests and CI

GitHub Actions runs all service checks in `.github/workflows/ci.yml`. Run the complete suite locally with:

```bash
# 1. Go Inventory (vet, handlers, readiness, metrics, pagination, rate limit, -race)
cd inventory-go && go vet ./... && go test -v -race ./...

# 2. Laravel Orders (order lifecycle, concurrency, RBAC, BOLA isolation, Telegram auth)
docker run --rm -v "$PWD/orders-laravel":/app -w /app php:8.4-cli php artisan test

# 3. Django Reporting (sync_orders idempotency, aggregations, internal secret checks, CSV export)
cd reports-django && .venv/bin/python manage.py test

# 4. Telegram Bot (Vitest customer, admin, and /login code tests + TypeScript build)
cd bot-telegram && npm test && npm run build

# 5. Next.js Frontend (ESLint + TypeScript production build)
cd web && npm run lint && npm run build
```

## Telegram Bot Setup and Commands

Create a bot with `@BotFather`, configure optional Login Widget support (`/setdomain`), and set these values in `.env`:

```env
TELEGRAM_BOT_TOKEN=123456789:your_botfather_token
TELEGRAM_ADMIN_CHAT_IDS=123456789
TELEGRAM_WEBHOOK_SECRET=choose_a_long_random_secret
NEXT_PUBLIC_TELEGRAM_BOT_USERNAME=your_bot_username
```

Restart the affected services after changing environment variables:

```bash
docker compose up --build -d telegram-bot orders orders-worker web
```

If you do not have a live bot token, test any command interactively at `http://localhost:3000/bot`.

### Customer Commands

| Command | Behavior |
| --- | --- |
| `/products [filter]` | Browse products and current stock |
| `/stock <SKU>` | Check on-hand, reserved, and free units |
| `/price <SKU> [qty]` | Evaluate tiered pricelist discounts for a quantity |
| `/order <SKU> <qty>` | Place an order and reserve stock |
| `/orders` or `/myorders` | View your Telegram order history |
| `/track <SO-REF>` | Check order state and delivery progress |
| `/cancel <SO-REF>` | Cancel an unlocked order and release reserved stock |
| `/link <email>` | Bind your Telegram chat to a customer record |
| `/login` | Issue a 6-digit single-use sign-in code for the web portal |

### Administrator Commands

Admin commands verify the sender chat ID against `TELEGRAM_ADMIN_CHAT_IDS`.

| Command | Behavior |
| --- | --- |
| `/admin_orders` or `/neworders` | View recent sales orders |
| `/admin_inventory` or `/inventory` | Inspect warehouse quant balances |
| `/admin_lowstock` or `/lowstock` | List SKUs below minimum orderpoint thresholds |
| `/admin_sales` or `/daily` | View daily confirmed sales |
| `/admin_stats` or `/stats` | View 30-day order, customer, and revenue totals |

Automated Telegram alerts fire when an order is confirmed, when an order is cancelled, or when a SKU drops below its `product_min_qty` threshold.

## Deploying to Vercel, Supabase, and Upstash

Production manifests include Vercel Services (`vercel.json`), Supabase SQL migrations (`infra/supabase/migrations/0001_stockly_schemas.sql` and `infra/supabase/migrations/0002_enterprise_indexes_and_audit.sql`), and Upstash Redis configuration:

1. Apply both migrations in `infra/supabase/migrations/` to your Supabase project to initialize schemas, composite indexes, audit tables, and Row Level Security policies.
2. Provision an Upstash Redis database and configure `REDIS_HOST`, `REDIS_PORT`, and `REDIS_PASSWORD` for Laravel queue workers.
3. Set `DATABASE_URL` or `SUPABASE_DB_URL`, `APP_KEY`, `SESSION_SIGNING_SECRET`, `DJANGO_SECRET_KEY`, `INTERNAL_SERVICE_SECRET`, `TELEGRAM_BOT_TOKEN`, `TELEGRAM_ADMIN_CHAT_IDS`, `TELEGRAM_WEBHOOK_SECRET`, `NEXT_PUBLIC_TELEGRAM_BOT_USERNAME`, and `NEXT_PUBLIC_ENABLE_DEMO_LOGIN=false` in Vercel, then deploy with `vercel --prod`.
4. Register your Telegram webhook:

   ```bash
   curl -X POST "https://api.telegram.org/bot$TELEGRAM_BOT_TOKEN/setWebhook" \
     -d "url=https://your-stockly-domain.vercel.app/api/telegram/webhook" \
     -d "secret_token=$TELEGRAM_WEBHOOK_SECRET"
   ```
