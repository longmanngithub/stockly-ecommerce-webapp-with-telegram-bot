# Stockly

Stockly ports Odoo 20 Community Edition business logic into three backend services (Go, Laravel, and Django), a Next.js storefront and operations console, and a Telegram bot for customers and store administrators.

## Architecture and Odoo 20 Module Mapping

Each backend owns its own PostgreSQL schema (`inventory`, `orders`, `reports`) and communicates with the others over HTTP using explicit timeouts, network-only retries, `Idempotency-Key` headers, and propagated `X-Request-ID` trace IDs.

| Service | Port | Odoo 20 Modules Ported | Responsibilities |
| --- | --- | --- | --- |
| `inventory-go` | `8080` | `product`, `stock` | Product catalog, hierarchical `parent_path` categories, pricelist rule evaluation (`fixed`, `discount`, `markup`, rounding, margin clamps), `SELECT ... FOR UPDATE` stock quants, parallel `errgroup` SKU checks, pickings and moves, and low-stock orderpoints. |
| `orders-laravel` | `8000` | `sale`, `sale_management`, `sale_stock`, `mail`, `base` | Quotations and sales orders (`SO00001` sequences), order locking, stock reservation on confirm, stock release on cancel, delivery validation, partner and Telegram linking, chatter logs, and Redis-queued email and Telegram notifications. |
| `reports-django` | `8001` | `sale/report` (`sale.report`) | Periodic and on-demand `sync_orders` upsert from Laravel, database-level ORM aggregations (`daily-sales`, `summary`, `monthly-orders`, `top-categories`, `sales-by-country`, `product-sales`), and CSV export. |
| `bot-telegram` | `8090` | Not applicable | `grammY` bot handling customer shopping, tracking, and cancellation alongside admin monitoring and alerts via live Telegram polling, Vercel webhooks, or the web `/bot` simulator. |
| `web` | `3000` | Not applicable | Next.js 15 console and `/shop` storefront built with Nothing Design System v3.0 tokens (light and dark OLED modes) and audited against Apple HIG accessibility rules. |

OpenAPI 3.1 specifications are stored in `openapi/inventory.yaml`, `openapi/orders.yaml`, and `openapi/reports.yaml`.

## Prerequisites

- Docker Desktop (runs PostgreSQL 16, Redis 7, all services, and Laravel PHP 8.4 tests without local PHP dependencies)
- Optional for running unit tests directly on the host: Go 1.24+, Python 3.13+, Node.js 22+

## Quick Start with Docker Compose

1. Copy `.env.example` to `.env` and fill in your Telegram bot credentials if you want live Telegram messaging:

   ```bash
   cp .env.example .env
   ```

2. Build and start all containers:

   ```bash
   docker compose up --build -d
   ```

3. Open the web console at `http://localhost:3000` or the customer storefront at `http://localhost:3000/shop`.

   On first boot, `inventory-go` seeds 8 retail SKUs, warehouses, pricelists, and reordering rules. `orders-laravel` runs migrations and seeds 36 historical orders across US, JP, UK, KR, and ES, and `reports-django` runs `python manage.py sync_orders`.

4. Service URLs:
   - Web Command Center: `http://localhost:3000`
   - Go Inventory API: `http://localhost:8080/products/SKU-1`
   - Laravel Orders API: `http://localhost:8000/api/orders`
   - Django Reports API: `http://localhost:8001/api/reports/daily-sales`
   - Bot Simulator Health: `http://localhost:8090/health`

## Running Automated Tests

Each service includes its own automated test suite:

```bash
# 1. Go Inventory (handler table tests, -race concurrency test, errgroup, pricelist, orderpoints)
cd inventory-go && go test -v -race ./...

# 2. Laravel Orders (Http::fake() 409->422 out-of-stock, idempotency, cancellation release, locked orders)
docker run --rm -v "$PWD/orders-laravel":/app -w /app php:8.4-cli php artisan test

# 3. Django Reporting (mocked sync_orders idempotency, cancellation exclusion, ORM aggregations, CSV export)
cd reports-django && .venv/bin/python manage.py test

# 4. Telegram Bot (Vitest customer and admin command authorization tests)
cd bot-telegram && npm test && npm run build

# 5. Next.js Frontend (ESLint, TypeScript, production bundle)
cd web && npm run lint && npm run build
```

## Telegram Bot Setup and Commands

Create a bot with `@BotFather`, get your numeric chat ID (for instance from `@userinfobot`), and add the values to `.env`:

```env
TELEGRAM_BOT_TOKEN=123456789:your_botfather_token
TELEGRAM_ADMIN_CHAT_IDS=123456789
TELEGRAM_WEBHOOK_SECRET=choose_a_long_random_secret
```

Restart the bot and worker containers so they pick up the new environment variables:

```bash
docker compose up -d telegram-bot orders orders-worker
```

If you do not have a token handy, you can run every customer and admin command against the live backend from `http://localhost:3000/bot`.

### Customer Commands

| Command | Behavior |
| --- | --- |
| `/products [filter]` | Browse products and current stock |
| `/stock <SKU>` | Check on-hand, reserved, and free units |
| `/price <SKU> [qty]` | Evaluate Odoo pricelist discounts for a quantity |
| `/order <SKU> <qty>` | Place an order and reserve stock |
| `/orders` | View your Telegram order history |
| `/track <SO-REF>` | Check order state and delivery progress |
| `/cancel <SO-REF>` | Cancel an unlocked order and release reserved stock |
| `/link <email>` | Bind your Telegram chat to a customer record |

### Administrator Commands

Admin commands require the sender's chat ID to be listed in `TELEGRAM_ADMIN_CHAT_IDS`.

| Command | Behavior |
| --- | --- |
| `/admin_orders` | View recent sales orders |
| `/admin_inventory` | Inspect warehouse quant balances |
| `/admin_lowstock` | List SKUs below minimum orderpoint thresholds |
| `/admin_sales` | View daily confirmed sales |
| `/admin_stats` | View 30-day order, customer, and revenue totals |

Automated Telegram alerts fire when an order is confirmed, when an order is cancelled, or when an SKU drops below its `product_min_qty` threshold.

## Deploying to Vercel, Supabase, and Upstash

The repository includes production configuration for Vercel Services (`vercel.json`), Supabase Postgres (`infra/supabase/migrations/0001_stockly_schemas.sql`), and Upstash Redis:

1. Apply `infra/supabase/migrations/0001_stockly_schemas.sql` to your Supabase project to create the isolated `inventory`, `orders`, and `reports` schemas with Row Level Security enabled on every table.
2. Provision an Upstash Redis database and point `REDIS_HOST`, `REDIS_PORT`, and `REDIS_PASSWORD` to it so Laravel's queue workers run against managed Redis.
3. Configure `DATABASE_URL` or `SUPABASE_DB_URL`, `APP_KEY`, `DJANGO_SECRET_KEY`, `TELEGRAM_BOT_TOKEN`, `TELEGRAM_ADMIN_CHAT_IDS`, `TELEGRAM_WEBHOOK_SECRET`, and `INTERNAL_SERVICE_SECRET` in your Vercel project environment variables, then run `vercel --prod`.
4. Register the Vercel webhook endpoint with Telegram:

   ```bash
   curl -X POST "https://api.telegram.org/bot$TELEGRAM_BOT_TOKEN/setWebhook" \
     -d "url=https://your-stockly-domain.vercel.app/api/telegram/webhook" \
     -d "secret_token=$TELEGRAM_WEBHOOK_SECRET"
   ```
