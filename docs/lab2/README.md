# CS 491 — Lab 2: Secure Data Flow & API Protection

**Course:** CS 491 — Introduction to Enterprise Application Development (Paragon International University)  
**Project:** Stockly Enterprise Platform  

---

## Deliverables Index

| Deliverable | Path | Description |
|---|---|---|
| **Data-Flow Diagram** | [data-flow-diagram.md](./data-flow-diagram.md) | Trust boundaries, TLS/HTTPS transport, auth & OPA authorization flow, PII masking boundary, parameterized DB/Redis flows, rate limiters, and data classification matrix |
| **API Code & Security Controls** | `orders-laravel/`, `web/`, `inventory-go/`, `integrations-go/`, `reports-django/`, `bot-telegram/` | Customer/Order APIs, `DataMasker`, separated `super_admin` vs `admin` RBAC + 10 seeded accounts, Next.js Edge CSRF/rate-limit middleware, dev TLS proxy, and dedicated Super-Admin `/swagger` console |
| **Test Results** | [test-results.md](./test-results.md) | Observed automated test runs across all 6 services (`orders-laravel`, `web`, `integrations-go`, `inventory-go`, `reports-django`, `bot-telegram`) and TLS cert checks |
| **Security Reflection** | [security-reflection.md](./security-reflection.md) | Analysis of threats mitigated, architectural trade-offs, Cloudflare security-audit remediations, residual risks, and next steps |

---

## Dedicated Super-Admin Swagger UI

- **Dedicated URL:** `/swagger` (`http://localhost:3000/swagger` or `https://localhost:3443/swagger`)
- **Access Control:** Protected at both Next.js Edge Middleware (`web/src/middleware.ts`) and Server Component (`web/src/app/swagger/page.tsx`), plus live `/api/auth/me` verification in `/api/openapi/[service]` (`web/openapi/*.yaml` private server-side specs).
  - Unauthenticated requests redirect to `/login?next=/swagger` (or `401` on `/api/openapi/[service]`).
  - Any non-`super_admin` role (`admin`, `sales_manager`, `viewer`, `customer`, etc.) receives `403 Forbidden`.
  - No Swagger link is rendered in `AppShell` navigation.
  - Direct backend `/docs`, `/api/docs`, `/swagger`, and `/openapi.yaml` routes return `404` on Laravel, Django, and Go services (and `403 forbidden_path` via `/api/proxy/*`).

---

## Seeded Demo Accounts & RBAC Separation (`NEXT_PUBLIC_ENABLE_DEMO_LOGIN=true`)

| Role Slug | Email | Password | Scope |
|---|---|---|---|
| `super_admin` | `superadmin@stockly.io` | `stockly-superadmin-2026` | Full platform, `/swagger`, RBAC roles, Vault, Settings, Audit Log, Onboarding |
| `admin` | `admin@stockly.io` | `stockly-admin-2026` | Operations Admin only (Catalog, Inventory, Purchasing, CRM, Sales, Invoicing, Reports, non-admin Staff) — **excludes** `roles.manage`, `settings.manage`, `integrations.manage`, `onboarding.manage`, `bot.manage`, `audit.read` |
| `sales_manager` | `sales.manager@stockly.io` | `stockly-salesmgr-2026` | CRM pipeline & config, Sales orders/locks/cancellations, Invoicing, Contacts, Reports |
| `salesman` | `sales.rep@stockly.io` | `stockly-salesrep-2026` | CRM deals, Quotations, Orders, Deliveries, Contacts, Reports |
| `inventory_manager` | `warehouse.manager@stockly.io` | `stockly-whmgr-2026` | Catalog, Stock adjustments, Transfers, Replenishment rules, Purchasing read/receive |
| `inventory_user` | `warehouse.clerk@stockly.io` | `stockly-whclerk-2026` | Stock quants, cycle counts, warehouse transfers |
| `purchasing_manager` | `procurement@stockly.io` | `stockly-procure-2026` | Suppliers, Purchase Orders, Receiving, Vendor Bills, Contacts |
| `viewer` | `auditor@stockly.io` | `stockly-auditor-2026` | Read-only visibility across Operations, Reports, and Audit Log |
| `customer` | `elena@atelier.us` / `kenji@tokyo-studio.jp` | `stockly-customer-2026` | Storefront catalog & own orders (`partner_id` ABAC isolated) |

---

## Development HTTPS / TLS Setup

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
