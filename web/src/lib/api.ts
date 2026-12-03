export interface AuthUser {
  id: number;
  name: string;
  email: string;
  role: "admin" | "salesman" | "inventory_user" | "customer";
  partner_id?: number | null;
}

export interface PaginationMeta {
  page: number;
  per_page: number;
  total: number;
  total_pages: number;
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
  }) =>
    apiFetch<Product>("/api/proxy/inventory/api/v1/products", {
      method: "POST",
      body: JSON.stringify(body),
    }),
  updateProduct: (
    sku: string,
    body: { name?: string; list_price?: number; old_price?: number; image_url?: string }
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
};
