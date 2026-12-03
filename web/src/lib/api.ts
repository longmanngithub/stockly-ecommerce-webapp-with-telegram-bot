export type UserRoleName =
  | "super_admin"
  | "admin"
  | "sales_manager"
  | "salesman"
  | "inventory_manager"
  | "inventory_user"
  | "purchasing_manager"
  | "viewer"
  | "customer";

export interface AuthUser {
  id: number;
  name: string;
  email: string;
  role: UserRoleName;
  permissions?: string[];
  partner_id?: number | null;
  avatar_url?: string | null;
  is_active?: boolean;
  onboarding_completed?: boolean;
}

export interface PaginationMeta {
  page: number;
  per_page: number;
  total: number;
  total_pages: number;
  has_more?: boolean;
}

export interface Product {
  id: number;
  sku: string;
  barcode?: string;
  name: string;
  description?: string;
  type: "consu" | "service" | "combo";
  is_storable: boolean;
  category_id: number;
  category_name: string;
  price: number;
  list_price: number;
  old_price: number;
  standard_price: number;
  sale_discount_pct: number;
  stock: number;
  qty_available: number;
  reserved_qty: number;
  free_qty: number;
  incoming_qty: number;
  outgoing_qty: number;
  virtual_available: number;
  min_qty: number;
  is_low_stock: boolean;
  image_tag?: string;
  image_url?: string;
  tags?: string[];
  attributes?: Record<string, string>;
  weight?: number;
  tracking?: "none" | "lot" | "serial";
}

export interface Category {
  id: number;
  name: string;
  complete_name: string;
}

export interface Pricelist {
  id: number;
  name: string;
  currency: string;
  items?: Array<{
    id: number;
    applied_on: string;
    min_quantity: number;
    compute_price: string;
    price_discount: number;
    fixed_price: number;
  }>;
}

export interface PriceEval {
  sku: string;
  quantity: number;
  pricelist_id: number;
  pricelist_name: string;
  base_price: number;
  unit_price: number;
  discount_pct: number;
  applied_on?: string;
}

export interface Quant {
  id: number;
  product_id: number;
  sku: string;
  product_name: string;
  location_name: string;
  quantity: number;
  reserved_quantity: number;
  available_quantity: number;
  updated_at: string;
}

export interface Picking {
  id: number;
  name: string;
  origin: string;
  picking_type: string;
  state: string;
  scheduled_date: string;
  date_done?: string;
  moves: Array<{
    id: number;
    sku: string;
    product_name: string;
    product_uom_qty: number;
    reserved_qty: number;
    done_qty: number;
    state: string;
  }>;
}

export interface Orderpoint {
  id: number;
  name: string;
  sku: string;
  product_name: string;
  product_min_qty: number;
  product_max_qty: number;
  qty_on_hand: number;
  qty_forecast: number;
  qty_to_order: number;
  is_low_stock: boolean;
}

export interface SaleOrder {
  id: number;
  name: string;
  partner_id: number;
  partner_name: string;
  country_code: string;
  state: string;
  locked: boolean;
  delivery_status: string;
  amount_untaxed: number;
  amount_tax: number;
  amount_total: number;
  picking_ref?: string;
  source: string;
  date_order?: string;
  created_at?: string;
  lines: Array<{
    id: number;
    sku: string;
    product_name: string;
    category_name: string;
    product_uom_qty: number;
    qty_delivered: number;
    price_unit: number;
    old_price: number;
    discount: number;
    price_subtotal: number;
    price_total: number;
  }>;
  messages?: Array<{
    id: number;
    channel: string;
    recipient: string | null;
    subject: string;
    body: string;
    status: string;
    created_at: string;
  }>;
}

export interface Partner {
  id: number;
  name: string;
  email: string | null;
  country_code: string;
  city: string | null;
  segment: string;
  telegram_chat_id: string | null;
  telegram_username: string | null;
  orders_count?: number;
}

export interface SummaryReport {
  period: string;
  total_orders: number;
  prev_orders: number;
  orders_delta_pct: number;
  total_customers: number;
  prev_customers: number;
  customers_delta_pct: number;
  total_revenue: number;
  prev_revenue: number;
  revenue_delta_pct: number;
  cancelled_orders: number;
  source_split: {
    web_pct: number;
    telegram_pct: number;
    web_count: number;
    telegram_count: number;
  };
  heatmap_7d: Array<{ date: string; label: string; revenue: number; orders: number }>;
  sparkline: Array<{ date: string; revenue: number; orders: number }>;
  last_sync?: { synced_orders: number; finished_at: string | null } | null;
}

export interface MonthlyOrderPoint {
  month: string;
  month_iso: string;
  sold: number;
  returned: number;
  revenue: number;
}

export interface CategoryShare {
  category: string;
  units: number;
  revenue: number;
  share_pct: number;
}

export interface CountryShare {
  country: string;
  orders: number;
  revenue: number;
  share_pct: number;
}

export interface ProductSaleRow {
  sku: string;
  name: string;
  category: string;
  items_sold: number;
  revenue: number;
  new_price: number;
  old_price: number;
  sale_pct: number;
}

export interface DailySaleRow {
  day: string | null;
  sku: string;
  product_name: string;
  units: number;
  revenue: number;
}

export interface NotificationItem {
  id: number;
  res_id: number | null;
  channel: string;
  recipient: string | null;
  subject: string;
  body: string;
  status: string;
  created_at: string;
}

export interface AuditLogEntry {
  id: number;
  actor_user_id: number | null;
  actor_email: string | null;
  actor_role: string;
  action: string;
  target_type: string | null;
  target_id: string | null;
  metadata: Record<string, unknown> | null;
  ip_address: string | null;
  request_id: string | null;
  created_at: string;
}

export interface Supplier {
  id: number;
  name: string;
  code: string;
  email: string;
  phone: string;
  country_code: string;
  city: string;
  lead_time_days: number;
  active: boolean;
  notes?: string;
  sku_count?: number;
}

export interface ProductSupplierInfo {
  id: number;
  sku: string;
  product_name?: string;
  supplier_id: number;
  supplier_name: string;
  vendor_code: string;
  min_qty: number;
  price: number;
  currency: string;
  delay_days: number;
  sequence: number;
}

export interface PurchaseOrder {
  id: number;
  name: string;
  supplier_id: number;
  supplier_name: string;
  warehouse_id: number;
  warehouse_code: string;
  origin?: string;
  state: string;
  amount_total: number;
  currency: string;
  expected_date: string;
  receipt_ref?: string;
  notes?: string;
  lines: Array<{
    id: number;
    sku: string;
    product_name: string;
    quantity: number;
    received_qty: number;
    price_unit: number;
    subtotal: number;
  }>;
  created_at: string;
}

export interface Warehouse {
  id: number;
  code: string;
  name: string;
}

export interface StockLocation {
  id: number;
  name: string;
  complete_name: string;
  usage: string;
  warehouse_id?: number | null;
}

export interface StockLot {
  id: number;
  name: string;
  sku: string;
  product_name: string;
  quantity: number;
  expiration_date?: string | null;
  note?: string;
  created_at: string;
}

export interface StockScrap {
  id: number;
  name: string;
  sku: string;
  product_name: string;
  quantity: number;
  reason: string;
  state: string;
  created_at: string;
}

export interface ManagedUser {
  id: number;
  name: string;
  email: string;
  role: UserRoleName;
  custom_role_id?: number | null;
  custom_role_name?: string | null;
  avatar_url?: string | null;
  is_active: boolean;
  last_login_at?: string | null;
  permissions: string[];
  overrides: Array<{ key: string; effect: "grant" | "revoke" }>;
  created_at: string;
}

export interface PermissionDef {
  id: number;
  key: string;
  group: string;
  label: string;
  description?: string;
}

export interface RoleDef {
  id: number;
  slug: string;
  name: string;
  description?: string;
  is_system: boolean;
  permissions: string[];
}

export interface PlatformSettings {
  id: number;
  company_name: string;
  company_logo_url?: string | null;
  currency: string;
  default_tax_rate: number;
  country_code: string;
  timezone: string;
  default_warehouse_code: string;
  auto_replenish_enabled: boolean;
  s3_enabled: boolean;
  telegram_bot_username?: string | null;
  onboarding_completed_at?: string | null;
}

export interface Invoice {
  id: number;
  name: string;
  sale_order_id: number;
  order_name?: string;
  partner_name: string;
  state: "draft" | "posted" | "paid" | "cancel";
  amount_total: number;
  amount_paid: number;
  payment_method?: string | null;
  due_date?: string | null;
  paid_at?: string | null;
}

export interface QuotationTemplate {
  id: number;
  name: string;
  note?: string | null;
  validity_days: number;
  lines: Array<{
    id: number;
    sku: string;
    product_name: string;
    quantity: number;
    price_unit: number;
  }>;
}

export interface ActivityItem {
  id: number;
  res_model: string;
  res_id: string;
  activity_type: "call" | "email" | "meeting" | "todo";
  summary: string;
  note?: string | null;
  due_date?: string | null;
  assigned_to_name?: string | null;
  state: "open" | "done";
}

export interface ScheduledJobItem {
  id: number;
  code: string;
  name: string;
  interval_minutes: number;
  active: boolean;
  last_run_at?: string | null;
  last_status: string;
  last_output?: string | null;
}

export interface SessionInfo {
  id: number;
  name: string;
  current: boolean;
  last_used_at?: string | null;
  expires_at?: string | null;
  created_at?: string | null;
}

export type ReportSummary = SummaryReport;

export interface SystemStatusResponse {
  overall: "healthy" | "degraded";
  services: Array<{
    key: string;
    label: string;
    healthy: boolean;
    status: number;
    latency_ms: number;
  }>;
}

export function parseApiError(err: unknown, fallback = "Request failed"): string {
  if (err instanceof Error && err.message.trim()) {
    return err.message;
  }
  return fallback;
}

function buildQuery(params?: Record<string, string | number | boolean | undefined>): string {
  if (!params) return "";
  const sp = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== "") {
      sp.set(k, String(v));
    }
  }
  const qs = sp.toString();
  return qs ? `?${qs}` : "";
}

export async function apiFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(path, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      ...(init?.headers ?? {}),
    },
    cache: "no-store",
  });
  const text = await res.text();
  let data: Record<string, unknown> = {};
  try {
    data = text ? (JSON.parse(text) as Record<string, unknown>) : {};
  } catch {
    data = {};
  }
  if (!res.ok) {
    const errObj = data.error as { message?: string } | string | undefined;
    const msg =
      (typeof data.message === "string" && data.message) ||
      (typeof errObj === "object" && errObj?.message) ||
      (typeof errObj === "string" && errObj) ||
      `HTTP ${res.status}`;
    throw new Error(msg);
  }
  return data as T;
}

export const api = {
  // Auth BFF & System Health
  login: (body: { email: string; password: string }) =>
    apiFetch<{ user: AuthUser; expires_at: string }>("/api/auth/login", {
      method: "POST",
      body: JSON.stringify(body),
    }),
  register: (body: { name: string; email: string; password: string; country_code?: string }) =>
    apiFetch<{ user: AuthUser; expires_at: string }>("/api/auth/register", {
      method: "POST",
      body: JSON.stringify(body),
    }),
  logout: () => apiFetch<{ logged_out?: boolean }>("/api/auth/logout", { method: "POST" }),
  me: () => apiFetch<{ user: AuthUser }>("/api/auth/me"),
  telegramWidgetLogin: (payload: Record<string, unknown>) =>
    apiFetch<{ user: AuthUser; expires_at: string }>("/api/auth/telegram", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  verifyTelegramCode: (code: string) =>
    apiFetch<{ user: AuthUser; expires_at: string }>("/api/auth/telegram-code", {
      method: "POST",
      body: JSON.stringify({ code }),
    }),
  requestPasswordReset: (email: string) =>
    apiFetch<{ message?: string; dev_reset_token?: string }>("/api/auth/forgot-password", {
      method: "POST",
      body: JSON.stringify({ email }),
    }),
  resetPassword: (body: { email: string; token: string; password: string }) =>
    apiFetch<{ reset?: boolean; message?: string }>("/api/auth/forgot-password", {
      method: "POST",
      body: JSON.stringify(body),
    }),
  systemStatus: () => apiFetch<SystemStatusResponse>("/api/system/status"),

  // Inventory Engine
  listProducts: (params?: {
    page?: number;
    per_page?: number;
    category_id?: string;
    search?: string;
    low_stock?: boolean;
    sort?: "sku" | "name" | "price" | "stock";
  }) =>
    apiFetch<{ data: Product[]; meta?: PaginationMeta }>(
      `/api/proxy/inventory/api/v1/products${buildQuery(params)}`
    ),
  createProduct: (body: {
    sku: string;
    name: string;
    category_id: number;
    list_price: number;
    old_price?: number;
    initial_stock?: number;
    image_url?: string;
    tags?: string[];
    weight?: number;
    tracking?: string;
  }) =>
    apiFetch<Product>("/api/proxy/inventory/api/v1/products", {
      method: "POST",
      body: JSON.stringify(body),
    }),
  updateProduct: (
    sku: string,
    body: {
      name?: string;
      list_price?: number;
      old_price?: number;
      image_url?: string;
      tags?: string[];
      weight?: number;
      tracking?: string;
    }
  ) =>
    apiFetch<Product>(`/api/proxy/inventory/api/v1/products/${encodeURIComponent(sku)}`, {
      method: "PATCH",
      body: JSON.stringify(body),
    }),
  listCategories: () => apiFetch<{ data: Category[] }>("/api/proxy/inventory/api/v1/categories"),
  listPricelists: () => apiFetch<{ data: Pricelist[] }>("/api/proxy/inventory/api/v1/pricelists"),
  evaluatePrice: (sku: string, qty: number, pricelistId: number) =>
    apiFetch<PriceEval>(
      `/api/proxy/inventory/api/v1/products/${encodeURIComponent(sku)}/price?qty=${qty}&pricelist_id=${pricelistId}`
    ),
  listQuants: () => apiFetch<{ data: Quant[] }>("/api/proxy/inventory/api/v1/stock/quants"),
  listPickings: () => apiFetch<{ data: Picking[] }>("/api/proxy/inventory/api/v1/stock/pickings"),
  validatePicking: (id: number) =>
    apiFetch<Picking>(`/api/proxy/inventory/api/v1/stock/pickings/${id}/validate`, {
      method: "POST",
    }),
  adjustStock: (body: { sku: string; new_quantity: number; reason: string }) =>
    apiFetch<Quant>("/api/proxy/inventory/api/v1/stock/adjustments", {
      method: "POST",
      body: JSON.stringify(body),
    }),
  listOrderpoints: (lowStockOnly?: boolean) =>
    apiFetch<{ data: Orderpoint[] }>(
      `/api/proxy/inventory/api/v1/stock/orderpoints${lowStockOnly ? "?low_stock=true" : ""}`
    ),
  updateOrderpoint: (sku: string, body: { product_min_qty: number; product_max_qty: number }) =>
    apiFetch<Orderpoint>(
      `/api/proxy/inventory/api/v1/stock/orderpoints/${encodeURIComponent(sku)}`,
      { method: "PUT", body: JSON.stringify(body) }
    ),

  // Order Service
  listOrders: (params?: {
    page?: number;
    per_page?: number;
    status?: string;
    source?: string;
    search?: string;
  }) =>
    apiFetch<{ data: SaleOrder[]; meta?: PaginationMeta }>(
      `/api/proxy/orders/api/orders${buildQuery(params)}`
    ),
  getOrder: (name: string) =>
    apiFetch<SaleOrder>(`/api/proxy/orders/api/orders/${encodeURIComponent(name)}`),
  createOrder: (body: {
    partner_id?: number;
    lines: Array<{ sku: string; quantity: number }>;
    auto_confirm?: boolean;
    source?: "web" | "telegram" | "api";
    note?: string;
  }) =>
    apiFetch<SaleOrder>("/api/proxy/orders/api/orders", {
      method: "POST",
      body: JSON.stringify(body),
    }),
  confirmOrder: (name: string) =>
    apiFetch<SaleOrder>(`/api/proxy/orders/api/orders/${encodeURIComponent(name)}/confirm`, {
      method: "POST",
    }),
  deliverOrder: (name: string) =>
    apiFetch<SaleOrder>(`/api/proxy/orders/api/orders/${encodeURIComponent(name)}/deliver`, {
      method: "POST",
    }),
  cancelOrder: (name: string) =>
    apiFetch<SaleOrder>(`/api/proxy/orders/api/orders/${encodeURIComponent(name)}/cancel`, {
      method: "POST",
    }),
  listPartners: () => apiFetch<{ data: Partner[] }>("/api/proxy/orders/api/partners"),
  listNotifications: () =>
    apiFetch<{ data: NotificationItem[] }>("/api/proxy/orders/api/notifications"),
  listAuditLogs: (params?: { page?: number; per_page?: number; action?: string }) =>
    apiFetch<{ data: AuditLogEntry[]; meta?: PaginationMeta }>(
      `/api/proxy/orders/api/audit-logs${buildQuery(params)}`
    ),

  // Analytics Engine
  summary: (period: string) =>
    apiFetch<SummaryReport>(
      `/api/proxy/reports/api/reports/summary?period=${encodeURIComponent(period)}`
    ),
  monthlyOrders: () =>
    apiFetch<{ data: MonthlyOrderPoint[] }>("/api/proxy/reports/api/reports/monthly-orders"),
  topCategories: (period: string) =>
    apiFetch<{ data: CategoryShare[] }>(
      `/api/proxy/reports/api/reports/top-categories?period=${encodeURIComponent(period)}`
    ),
  salesByCountry: (period: string) =>
    apiFetch<{ data: CountryShare[] }>(
      `/api/proxy/reports/api/reports/sales-by-country?period=${encodeURIComponent(period)}`
    ),
  productSales: () =>
    apiFetch<{ data: ProductSaleRow[] }>("/api/proxy/reports/api/reports/product-sales"),
  dailySales: (params?: { from?: string; to?: string; sku?: string }) =>
    apiFetch<DailySaleRow[]>(`/api/proxy/reports/api/reports/daily-sales${buildQuery(params)}`),
  syncReports: () =>
    apiFetch<{ synced_orders?: number; status?: string }>("/api/proxy/reports/api/reports/sync", {
      method: "POST",
    }),
  exportCsvUrl: () => "/api/proxy/reports/api/reports/export.csv",

  // Telegram Bot Gateway
  botHealth: () => apiFetch<Record<string, unknown>>("/api/proxy/bot/health"),
  simulateBot: (body: { command: string; role: "customer" | "admin" }) =>
    apiFetch<{ text?: string; reply?: string; role?: string; command?: string }>(
      "/api/proxy/bot/simulate",
      {
        method: "POST",
        body: JSON.stringify(body),
      }
    ),

  // Multi-Warehouse, Returns, Lots & Scrap
  listWarehouses: () => apiFetch<{ data: Warehouse[] }>("/api/proxy/inventory/api/v1/warehouses"),
  createWarehouse: (body: { code: string; name: string }) =>
    apiFetch<Warehouse>("/api/proxy/inventory/api/v1/warehouses", {
      method: "POST",
      body: JSON.stringify(body),
    }),
  listLocations: () => apiFetch<{ data: StockLocation[] }>("/api/proxy/inventory/api/v1/locations"),
  createPicking: (body: {
    origin: string;
    picking_type: "incoming" | "outgoing" | "internal";
    lines: Array<{ sku: string; qty: number }>;
  }) =>
    apiFetch<Picking>("/api/proxy/inventory/api/v1/stock/pickings", {
      method: "POST",
      body: JSON.stringify(body),
    }),
  returnPicking: (id: number) =>
    apiFetch<Picking>(`/api/proxy/inventory/api/v1/stock/pickings/${id}/return`, { method: "POST" }),
  listLots: (sku?: string) =>
    apiFetch<{ data: StockLot[] }>(`/api/proxy/inventory/api/v1/stock/lots${buildQuery({ sku })}`),
  createLot: (body: { sku: string; name?: string; quantity: number; expiration_date?: string; note?: string }) =>
    apiFetch<StockLot>("/api/proxy/inventory/api/v1/stock/lots", {
      method: "POST",
      body: JSON.stringify(body),
    }),
  listScraps: () => apiFetch<{ data: StockScrap[] }>("/api/proxy/inventory/api/v1/stock/scraps"),
  createScrap: (body: { sku: string; quantity: number; reason: string }) =>
    apiFetch<StockScrap>("/api/proxy/inventory/api/v1/stock/scraps", {
      method: "POST",
      body: JSON.stringify(body),
    }),

  // Suppliers, Vendor Pricelists, Purchase Orders & Replenishment
  listSuppliers: (search?: string) =>
    apiFetch<{ data: Supplier[] }>(`/api/proxy/inventory/api/v1/suppliers${buildQuery({ search })}`),
  createSupplier: (body: {
    name: string;
    code?: string;
    email?: string;
    phone?: string;
    country_code?: string;
    city?: string;
    lead_time_days?: number;
    notes?: string;
  }) =>
    apiFetch<Supplier>("/api/proxy/inventory/api/v1/suppliers", {
      method: "POST",
      body: JSON.stringify(body),
    }),
  updateSupplier: (id: number, body: Partial<Supplier>) =>
    apiFetch<Supplier>(`/api/proxy/inventory/api/v1/suppliers/${id}`, {
      method: "PATCH",
      body: JSON.stringify(body),
    }),
  listProductSuppliers: (sku: string) =>
    apiFetch<{ data: ProductSupplierInfo[] }>(
      `/api/proxy/inventory/api/v1/products/${encodeURIComponent(sku)}/suppliers`
    ),
  upsertProductSupplier: (
    sku: string,
    body: { supplier_id: number; vendor_code?: string; min_qty: number; price: number; delay_days?: number }
  ) =>
    apiFetch<ProductSupplierInfo>(
      `/api/proxy/inventory/api/v1/products/${encodeURIComponent(sku)}/suppliers`,
      { method: "POST", body: JSON.stringify(body) }
    ),
  deleteProductSupplier: (sku: string, id: number) =>
    apiFetch<{ deleted: boolean }>(
      `/api/proxy/inventory/api/v1/products/${encodeURIComponent(sku)}/suppliers/${id}`,
      { method: "DELETE" }
    ),
  listPurchaseOrders: (status?: string) =>
    apiFetch<{ data: PurchaseOrder[] }>(
      `/api/proxy/inventory/api/v1/purchase-orders${buildQuery({ status })}`
    ),
  createPurchaseOrder: (body: {
    supplier_id: number;
    warehouse_id?: number;
    origin?: string;
    notes?: string;
    auto_confirm?: boolean;
    lines: Array<{ sku: string; quantity: number; price_unit?: number }>;
  }) =>
    apiFetch<PurchaseOrder>("/api/proxy/inventory/api/v1/purchase-orders", {
      method: "POST",
      body: JSON.stringify(body),
    }),
  confirmPurchaseOrder: (id: number) =>
    apiFetch<PurchaseOrder>(`/api/proxy/inventory/api/v1/purchase-orders/${id}/confirm`, {
      method: "POST",
    }),
  receivePurchaseOrder: (id: number) =>
    apiFetch<PurchaseOrder>(`/api/proxy/inventory/api/v1/purchase-orders/${id}/receive`, {
      method: "POST",
    }),
  cancelPurchaseOrder: (id: number) =>
    apiFetch<PurchaseOrder>(`/api/proxy/inventory/api/v1/purchase-orders/${id}/cancel`, {
      method: "POST",
    }),
  runAutoReplenishment: () =>
    apiFetch<{ purchase_orders: PurchaseOrder[]; items_ordered: number }>(
      "/api/proxy/inventory/api/v1/replenishment/run",
      { method: "POST" }
    ),
  replenishProduct: (sku: string, body?: { quantity?: number; supplier_id?: number; auto_confirm?: boolean }) =>
    apiFetch<PurchaseOrder>(
      `/api/proxy/inventory/api/v1/stock/orderpoints/${encodeURIComponent(sku)}/replenish`,
      { method: "POST", body: JSON.stringify(body || {}) }
    ),

  // Quotations, Templates, Invoices & Activities
  sendQuotation: (name: string) =>
    apiFetch<SaleOrder>(`/api/proxy/orders/api/orders/${encodeURIComponent(name)}/send-quotation`, {
      method: "POST",
    }),
  addOrderNote: (name: string, body: { body: string; channel?: "note" | "email" }) =>
    apiFetch<NotificationItem>(`/api/proxy/orders/api/orders/${encodeURIComponent(name)}/notes`, {
      method: "POST",
      body: JSON.stringify(body),
    }),
  listInvoices: (params?: { page?: number; per_page?: number; state?: string }) =>
    apiFetch<{ data: Invoice[]; meta?: PaginationMeta }>(
      `/api/proxy/orders/api/invoices${buildQuery(params)}`
    ),
  createInvoiceFromOrder: (name: string) =>
    apiFetch<Invoice>(`/api/proxy/orders/api/orders/${encodeURIComponent(name)}/invoice`, {
      method: "POST",
    }),
  postInvoice: (id: number) =>
    apiFetch<Invoice>(`/api/proxy/orders/api/invoices/${id}/post`, { method: "POST" }),
  payInvoice: (id: number, paymentMethod = "card") =>
    apiFetch<Invoice>(`/api/proxy/orders/api/invoices/${id}/pay`, {
      method: "POST",
      body: JSON.stringify({ payment_method: paymentMethod }),
    }),
  listQuotationTemplates: () =>
    apiFetch<{ data: QuotationTemplate[] }>("/api/proxy/orders/api/quotation-templates"),
  createQuotationTemplate: (body: {
    name: string;
    note?: string;
    validity_days?: number;
    lines: Array<{ sku: string; product_name?: string; quantity: number; price_unit?: number }>;
  }) =>
    apiFetch<QuotationTemplate>("/api/proxy/orders/api/quotation-templates", {
      method: "POST",
      body: JSON.stringify(body),
    }),
  deleteQuotationTemplate: (id: number) =>
    apiFetch<{ deleted: boolean }>(`/api/proxy/orders/api/quotation-templates/${id}`, {
      method: "DELETE",
    }),
  listActivities: (resModel?: string, resId?: string) =>
    apiFetch<{ data: ActivityItem[] }>(
      `/api/proxy/orders/api/activities${buildQuery({ res_model: resModel, res_id: resId })}`
    ),
  createActivity: (body: {
    res_model: string;
    res_id: string;
    activity_type: "call" | "email" | "meeting" | "todo";
    summary: string;
    due_date?: string;
  }) =>
    apiFetch<ActivityItem>("/api/proxy/orders/api/activities", {
      method: "POST",
      body: JSON.stringify(body),
    }),
  completeActivity: (id: number) =>
    apiFetch<ActivityItem>(`/api/proxy/orders/api/activities/${id}/complete`, { method: "PATCH" }),

  // RBAC Users & Roles
  listUsers: (params?: { page?: number; per_page?: number; search?: string; role?: string }) =>
    apiFetch<{ data: ManagedUser[]; meta?: PaginationMeta }>(
      `/api/proxy/orders/api/users${buildQuery(params)}`
    ),
  createUser: (body: {
    name: string;
    email: string;
    password: string;
    role: UserRoleName;
    custom_role_id?: number | null;
    avatar_url?: string | null;
    permission_overrides?: Array<{ key: string; effect: "grant" | "revoke" }>;
  }) =>
    apiFetch<ManagedUser>("/api/proxy/orders/api/users", {
      method: "POST",
      body: JSON.stringify(body),
    }),
  updateUser: (
    id: number,
    body: Partial<{
      name: string;
      role: UserRoleName;
      custom_role_id: number | null;
      clear_custom_role: boolean;
      avatar_url: string | null;
      is_active: boolean;
      password: string;
      permission_overrides: Array<{ key: string; effect: "grant" | "revoke" }>;
    }>
  ) =>
    apiFetch<ManagedUser>(`/api/proxy/orders/api/users/${id}`, {
      method: "PATCH",
      body: JSON.stringify(body),
    }),
  deactivateUser: (id: number) =>
    apiFetch<{ deactivated: boolean }>(`/api/proxy/orders/api/users/${id}`, { method: "DELETE" }),
  listPermissions: () =>
    apiFetch<{ data: PermissionDef[] }>("/api/proxy/orders/api/permissions"),
  listRoles: () => apiFetch<{ data: RoleDef[] }>("/api/proxy/orders/api/roles"),
  createRole: (body: { name: string; description?: string; permissions: string[] }) =>
    apiFetch<RoleDef>("/api/proxy/orders/api/roles", {
      method: "POST",
      body: JSON.stringify(body),
    }),
  updateRole: (id: number, body: { name?: string; description?: string; permissions?: string[] }) =>
    apiFetch<RoleDef>(`/api/proxy/orders/api/roles/${id}`, {
      method: "PATCH",
      body: JSON.stringify(body),
    }),
  deleteRole: (id: number) =>
    apiFetch<{ deleted: boolean }>(`/api/proxy/orders/api/roles/${id}`, { method: "DELETE" }),

  // Onboarding, Settings, Account & Scheduled Jobs
  onboardingStatus: () =>
    apiFetch<{ completed: boolean; settings: PlatformSettings }>(
      "/api/proxy/orders/api/onboarding/status"
    ),
  completeOnboarding: (body: {
    company_name: string;
    company_logo_url?: string;
    currency: string;
    default_tax_rate?: number;
    country_code: string;
    timezone?: string;
    default_warehouse_code?: string;
    default_warehouse_name?: string;
    default_supplier_name?: string;
    default_supplier_email?: string;
    auto_replenish_enabled?: boolean;
    s3_enabled?: boolean;
    telegram_bot_username?: string;
  }) =>
    apiFetch<{ completed: boolean; settings: PlatformSettings }>(
      "/api/proxy/orders/api/onboarding/complete",
      { method: "POST", body: JSON.stringify(body) }
    ),
  getSettings: () => apiFetch<{ settings: PlatformSettings }>("/api/proxy/orders/api/settings"),
  updateSettings: (body: Partial<PlatformSettings>) =>
    apiFetch<{ settings: PlatformSettings }>("/api/proxy/orders/api/settings", {
      method: "PATCH",
      body: JSON.stringify(body),
    }),
  updateProfile: (body: { name?: string; avatar_url?: string | null }) =>
    apiFetch<AuthUser>("/api/proxy/orders/api/account/profile", {
      method: "PATCH",
      body: JSON.stringify(body),
    }),
  changePassword: (body: { current_password: string; new_password: string }) =>
    apiFetch<{ updated: boolean }>("/api/proxy/orders/api/account/password", {
      method: "POST",
      body: JSON.stringify(body),
    }),
  listSessions: () => apiFetch<{ data: SessionInfo[] }>("/api/proxy/orders/api/account/sessions"),
  revokeSession: (id: number) =>
    apiFetch<{ revoked: boolean }>(`/api/proxy/orders/api/account/sessions/${id}`, {
      method: "DELETE",
    }),
  listScheduledJobs: () =>
    apiFetch<{ data: ScheduledJobItem[] }>("/api/proxy/orders/api/scheduled-jobs"),
  runScheduledJob: (code: string) =>
    apiFetch<ScheduledJobItem>(`/api/proxy/orders/api/scheduled-jobs/${encodeURIComponent(code)}/run`, {
      method: "POST",
    }),
};
