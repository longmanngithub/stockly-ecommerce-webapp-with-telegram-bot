# Stockly

Stockly is an enterprise retail inventory, purchasing, sales order, and reporting platform split across three backend services (Go, Laravel, and Django), a Next.js 15 web console and customer storefront, a SeaweedFS S3 object store, and a Telegram bot.

## Architecture and service responsibilities

Each backend service owns its own PostgreSQL schema (`inventory`, `orders`, `reports`) and communicates over HTTP with timeouts, network retries, `Idempotency-Key` headers, `X-Internal-Secret` service verification, and propagated `X-Request-ID` trace identifiers.

| Service | Port | Responsibilities |
| --- | --- | --- |
| `inventory-go` | `8080` | Product catalog with pagination, hierarchical `parent_path` categories, product attributes and variants, units of measure and pack conversion ratios, pricelist rules (`fixed`, `discount`, `markup`, rounding, margin clamps), `SELECT ... FOR UPDATE` multi-location stock quants, internal warehouse moving (`WH/Stock -> WH2/Stock`, bin-to-bin transfers), partial picking validation with backorders, return pickings, putaway rules, push and pull routes, packages, batch pickings, stock valuation layers, landed costs, stock forecasting, lot and serial tracking, scrap orders, suppliers, vendor pricelists, purchase approvals, partial receiving, blanket and tender agreements, auto-replenishment from orderpoints, per-IP rate limiting, and `/metrics` telemetry. |
| `orders-laravel` | `8000` | Authentication, 9 coarse system roles, custom roles, 27+ fine-grained permissions including accounting and contacts scopes, Super Admin onboarding, platform settings, account sessions, Sign in with Telegram, contacts directory, sales teams, quotations (`draft` and `sent`), quotation templates, optional lines, digital acceptance, quotation duplication, sales orders (`SO00001`), down payment invoicing, customer invoices, vendor bills with three-way matching (`matched`, `partial`, `exception`), partial and full payments, credit notes, taxes, payment terms, journals, currencies, fiscal positions, mail templates, delivery validation, chatter notes, scheduled follow-up activities, scheduled automation jobs, and audit logs. |
| `reports-django` | `8001` | Periodic and on-demand `sync_orders` upsert from Laravel, database ORM aggregations (`daily-sales`, `summary`, `monthly-orders`, `top-categories`, `sales-by-country`, `product-sales`), date and SKU filtering, throttling, and CSV export. |
| `bot-telegram` | `8090` | `grammY` bot supporting customer browsing, stock checks, ordering, tracking, cancellation, and `/login` one-time sign-in codes alongside administrator order, inventory, low-stock, supplier, replenishment, and sales commands. |
| `s3` | `9000` | SeaweedFS S3-compatible object storage used by `/api/uploads` for product photos, company branding logos, and user profile avatars, with an automatic local disk fallback when `S3_ENDPOINT` is unset. |
| `web` | `3000` | Next.js 15 BFF with signed `HttpOnly` session cookies, CSP and security headers, light and dark modes, Nothing Design v3.0 monochrome layout with Doto display typography, 6-mode workspace views (`List`, `Kanban`, `Card`, `Calendar`, `Pivot`, `Graph`) with CSV export, sticky navigation sidebar, layout-mirroring skeletons, lazy image loading, infinite scroll pagination, slide-over drawers, command palette (`Cmd+K`), and the public `/shop` storefront. |

OpenAPI 3.1 specifications live in `openapi/inventory.yaml`, `openapi/orders.yaml`, and `openapi/reports.yaml`.

## Prerequisites

- Docker Desktop to run PostgreSQL 16, Redis 7, SeaweedFS S3, all application containers, and Laravel PHP 8.4 tests without local PHP dependencies
- Optional for host test runs: Go 1.24+, Python 3.13+, Node.js 22+

## Quick start with Docker Compose

1. Copy `.env.example` to `.env` and fill in optional Telegram or S3 credentials if you use external providers:

   ```bash
   cp .env.example .env
   ```

2. Build and start the full stack:

   ```bash
   docker compose up --build -d
   ```

3. Open the operations console at `http://localhost:3000/login` or browse the storefront at `http://localhost:3000/shop`.

   In local development (`NEXT_PUBLIC_ENABLE_DEMO_LOGIN=true`), `/login` provides quick-fill buttons for the seeded accounts:
   - Super Admin: `superadmin@stockly.io` / `stockly-superadmin-2026`
   - Operations Admin: `admin@stockly.io` / `stockly-admin-2026`
   - Customer: `elena@atelier.us` / `stockly-customer-2026`

   New Super Admin deployments can complete workspace setup at `http://localhost:3000/onboarding` (company profile, S3 logo upload, base currency, warehouse code, and automation defaults).

   You can also sign in using the Telegram tab on `/login` by running `/login` in `http://localhost:3000/bot` or inside your Telegram chat to issue a 6-digit code valid for 5 minutes.

4. Readiness, metrics, and UI routes:
   - Web Console & Workspaces: `http://localhost:3000` (`/catalog`, `/inventory`, `/purchasing`, `/orders`, `/invoicing`, `/contacts`, `/users`, `/settings`, `/onboarding`, `/reports`, `/bot`, `/audit`)
   - Customer Storefront: `http://localhost:3000/shop`
   - Go Inventory Readiness & Prometheus Metrics: `http://localhost:8080/readyz`, `http://localhost:8080/metrics`
   - Laravel Orders Readiness: `http://localhost:8000/api/readyz`
   - Django Reports Readiness: `http://localhost:8001/api/readyz`
   - Telegram Bot Readiness: `http://localhost:8090/readyz`

## RBAC, onboarding, settings, and S3 media storage

Access control combines 9 coarse system roles (`customer`, `viewer`, `salesman`, `sales_manager`, `inventory_user`, `inventory_manager`, `purchasing_manager`, `admin`, `super_admin`), custom roles, and 27 fine-grained permissions across catalog, inventory, suppliers, purchasing, orders, invoices, reporting, bot operations, user management, settings, and onboarding. Administrators with `users.manage` and `roles.manage` can assign custom roles and apply per-user `grant` or `revoke` overrides at `/users`.

`/settings` lets authenticated users update their profile, upload an S3 avatar, rotate their password, and inspect or revoke active bearer sessions. Super Admins and authorized administrators can also update platform settings and trigger scheduled automation jobs (`auto_replenish`, `expire_quotations`, `sync_analytics`, `cleanup_tokens`) directly from `/settings`.

Media uploads flow through `POST /api/uploads` on the Next.js server, which authenticates the caller session, validates image MIME types (`image/jpeg`, `image/png`, `image/webp`, `image/gif` up to 5 MB), creates the configured `S3_BUCKET` if missing, and streams uploads and reads through `/api/uploads/[...key]`. Leave `S3_ENDPOINT` unset to use local disk storage during offline testing, or point `S3_ENDPOINT`, `S3_BUCKET`, `S3_ACCESS_KEY_ID`, and `S3_SECRET_ACCESS_KEY` to AWS S3 or Cloudflare R2 in production.

## Security, authentication, and telemetry

Browser requests never hold backend secrets or bearer tokens. The Next.js BFF signs an `HttpOnly`, `SameSite=Lax` `stockly_session` cookie containing the user role, effective permissions, and short-lived bearer token, enforces route authorization in middleware and `/api/proxy/*`, and injects `X-Internal-Secret` only on server-side upstream calls to Go and Django. Responses include `Content-Security-Policy`, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, and `Permissions-Policy`.

Critical authentication events, permission changes, job runs, and order transitions write entries to `orders.audit_logs`, viewable at `/audit`. Service logs emit structured JSON with propagated request IDs across Go, Laravel, and Django.

## Running automated tests and CI

GitHub Actions runs all service checks in `.github/workflows/ci.yml`. Run the full local test suite with:

```bash
# 1. Go Inventory (vet, ERP supply chain, handlers, metrics, pagination, rate limit, -race)
cd inventory-go && go vet ./... && go test -v -race ./...

# 2. Laravel Orders (order & quote lifecycle, invoices, RBAC overrides, onboarding, BOLA isolation, Telegram auth)
docker run --rm -v "$PWD/orders-laravel":/app -w /app php:8.4-cli php artisan test

# 3. Django Reporting (sync_orders idempotency, aggregations, internal secret checks, CSV export)
cd reports-django && .venv/bin/python manage.py test

# 4. Telegram Bot (Vitest customer, admin, supplier, replenishment, and /login code tests + TypeScript build)
cd bot-telegram && npm test && npm run build

# 5. Next.js Frontend (ESLint + TypeScript production build)
cd web && npm run lint && npm run build
```

## Telegram bot setup and commands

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

If you do not have a live bot token, test commands interactively at `http://localhost:3000/bot`.

### Customer commands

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

### Administrator commands

Admin commands verify the sender chat ID against `TELEGRAM_ADMIN_CHAT_IDS`.

| Command | Behavior |
| --- | --- |
| `/admin_orders` or `/neworders` | View recent sales orders |
| `/admin_inventory` or `/inventory` | Inspect warehouse quant balances |
| `/admin_lowstock` or `/lowstock` | List SKUs below minimum orderpoint thresholds |
| `/suppliers` | List active suppliers and lead times |
| `/replenish [SKU] [qty]` | Run auto-replenishment across low-stock SKUs or draft a purchase order for one SKU |
| `/admin_sales` or `/daily` | View daily confirmed sales |
| `/admin_stats` or `/stats` | View 30-day order, customer, and revenue totals |

Automated Telegram alerts fire when an order is confirmed, when an order is cancelled, or when a SKU drops below its `product_min_qty` threshold.

## Deploying to Vercel, Supabase, and Upstash

Production manifests include Vercel Services (`vercel.json`), Supabase SQL migrations (`infra/supabase/migrations/0001_stockly_schemas.sql`, `0002_enterprise_indexes_and_audit.sql`, `0003_full_erp_rbac_and_purchasing.sql`, `0004_full_erp_inventory_purchase_sales_account.sql`), and Upstash Redis configuration:

1. Apply all migrations in `infra/supabase/migrations/` in numeric order to initialize schemas, purchasing and RBAC tables, composite indexes, audit tables, and Row Level Security policies.
2. Provision an Upstash Redis database and configure `REDIS_HOST`, `REDIS_PORT`, and `REDIS_PASSWORD` for Laravel queue workers.
3. Configure an S3 or Cloudflare R2 bucket via `S3_ENDPOINT`, `S3_BUCKET`, `S3_REGION`, `S3_ACCESS_KEY_ID`, and `S3_SECRET_ACCESS_KEY` if storing media in object storage.
4. Set `DATABASE_URL` or `SUPABASE_DB_URL`, `APP_KEY`, `SESSION_SIGNING_SECRET`, `DJANGO_SECRET_KEY`, `INTERNAL_SERVICE_SECRET`, `TELEGRAM_BOT_TOKEN`, `TELEGRAM_ADMIN_CHAT_IDS`, `TELEGRAM_WEBHOOK_SECRET`, `NEXT_PUBLIC_TELEGRAM_BOT_USERNAME`, and `NEXT_PUBLIC_ENABLE_DEMO_LOGIN=false` in Vercel, then deploy with `vercel --prod`.
5. Register your Telegram webhook:

   ```bash
   curl -X POST "https://api.telegram.org/bot$TELEGRAM_BOT_TOKEN/setWebhook" \
     -d "url=https://your-stockly-domain.vercel.app/api/telegram/webhook" \
     -d "secret_token=$TELEGRAM_WEBHOOK_SECRET"
   ```
