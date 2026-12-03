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
  const data = text ? JSON.parse(text) : {};
  if (!res.ok) {
    throw new Error(data?.message || data?.error || `HTTP ${res.status}`);
  }
  return data as T;
}
