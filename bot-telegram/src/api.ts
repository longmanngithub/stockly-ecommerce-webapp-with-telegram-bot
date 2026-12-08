export interface ProductDTO {
  id: number;
  sku: string;
  name: string;
  category_name: string;
  price: number;
  old_price: number;
  free_qty: number;
  qty_available: number;
  reserved_qty: number;
  min_qty: number;
  is_low_stock: boolean;
  image_url?: string;
}

export interface TelegramIdentityDTO {
  linked: boolean;
  is_staff: boolean;
  role: string;
  roles: string[];
  role_names?: string[];
  permissions: string[];
  name?: string | null;
  email?: string | null;
  orders_count: number;
}

export interface PriceDTO {
  sku: string;
  quantity: number;
  pricelist_name: string;
  base_price: number;
  unit_price: number;
  discount_pct: number;
}

export interface OrderDTO {
  id: number;
  name: string;
  partner_name: string;
  country_code: string;
  state: string;
  delivery_status: string;
  payment_state?: string;
  amount_total: number;
  picking_ref?: string;
  created_at?: string;
  lines?: Array<{
    sku: string;
    product_name: string;
    product_uom_qty: number;
    price_unit: number;
    price_total: number;
  }>;
}

export interface CutLuyPaymentDTO {
  payment_id: string;
  status: string;
  amount: number;
  currency: string;
  checkout_url?: string | null;
  qr_string?: string | null;
  order_name: string;
}

export interface StripeCheckoutDTO {
  payment_id: string;
  status: string;
  checkout_url?: string | null;
  order_name: string;
  amount: number;
  currency: string;
}

export interface PaymentStatusDTO {
  order_name: string;
  order_state: string;
  payment_state: string;
  provider?: string | null;
  status: string;
  paid: boolean;
}

export interface OrderpointDTO {
  sku: string;
  product_name: string;
  qty_on_hand: number;
  qty_forecast: number;
  product_min_qty: number;
  qty_to_order: number;
  is_low_stock: boolean;
}

export interface DailySaleDTO {
  day: string | null;
  sku: string;
  product_name: string;
  units: number;
  revenue: number;
}

export interface SummaryDTO {
  total_orders: number;
  total_customers: number;
  total_revenue: number;
  cancelled_orders: number;
  orders_delta_pct: number;
  revenue_delta_pct: number;
}

export interface StocklyClient {
  listProducts(category?: string): Promise<ProductDTO[]>;
  getProduct(sku: string): Promise<ProductDTO>;
  getPrice(sku: string, qty: number): Promise<PriceDTO>;
  listQuants(): Promise<Array<{ sku: string; product_name: string; quantity: number; reserved_quantity: number; available_quantity: number }>>;
  listLowStock(): Promise<OrderpointDTO[]>;
  linkTelegram(email: string, chatId: string, username?: string): Promise<{ linked: boolean; partner: { name: string; email: string } }>;
  issueLoginCode(chatId: string, username?: string, name?: string): Promise<{ code: string; expires_at: string }>;
  placeOrder(params: { sku: string; quantity: number; chatId: string; username?: string; customerName?: string }): Promise<OrderDTO>;
  listOrders(filter?: { chatId?: string; status?: string }): Promise<OrderDTO[]>;
  getOrder(ref: string): Promise<OrderDTO>;
  cancelOrder(ref: string, reason?: string): Promise<OrderDTO>;
  getDailySales(): Promise<DailySaleDTO[]>;
  getSummary(): Promise<SummaryDTO>;
  listSuppliers(): Promise<Array<{ id: number; name: string; code: string; lead_time_days: number; sku_count?: number }>>;
  runReplenishment(): Promise<{ items_ordered: number; purchase_orders: Array<{ name: string; supplier_name: string; amount_total: number }> }>;
  getTelegramIdentity?(chatId: string): Promise<TelegramIdentityDTO>;
  decideTelegramLogin?(
    token: string,
    decision: "approve" | "deny",
    chatId: string,
    username?: string,
    name?: string
  ): Promise<{ status: string; user_name?: string; role?: string }>;
  acceptStaffInvitation?(
    token: string,
    chatId: string,
    username?: string,
    name?: string
  ): Promise<{ accepted: boolean; user: { id: number; name: string; email: string; role: string; roles: string[] } }>;
  createCutLuyPayment?(orderRef: string, chatId: string): Promise<CutLuyPaymentDTO>;
  createStripeCheckout?(orderRef: string, chatId: string): Promise<StripeCheckoutDTO>;
  getPaymentStatus?(orderRef: string, chatId: string, refresh?: boolean): Promise<PaymentStatusDTO>;
  submitCrmInquiry?(params: {
    contactName: string;
    message: string;
    telegramChatId: string;
    telegramUsername?: string;
    email?: string;
    phone?: string;
  }): Promise<{ reference: string; status: string }>;
}

async function fetchJson<T>(url: string, init?: RequestInit, internalSecret?: string): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);
  try {
    const res = await fetch(url, {
      ...init,
      signal: controller.signal,
      headers: {
        "Content-Type": "application/json",
        ...(internalSecret ? { "X-Internal-Secret": internalSecret } : {}),
        ...(init?.headers ?? {}),
      },
    });
    const text = await res.text();
    const data = text ? JSON.parse(text) : {};
    if (!res.ok) {
      const errMsg = data?.message || data?.error || `HTTP ${res.status}`;
      const err = new Error(errMsg) as Error & { status?: number };
      err.status = res.status;
      throw err;
    }
    return data as T;
  } finally {
    clearTimeout(timer);
  }
}

export function createHttpStocklyClient(urls?: {
  inventoryUrl?: string;
  ordersUrl?: string;
  reportsUrl?: string;
  internalSecret?: string;
}): StocklyClient {
  const inventoryUrl = (urls?.inventoryUrl || process.env.INVENTORY_URL || "http://inventory:8080").replace(/\/$/, "");
  const ordersUrl = (urls?.ordersUrl || process.env.ORDERS_URL || "http://orders:8000").replace(/\/$/, "");
  const reportsUrl = (urls?.reportsUrl || process.env.REPORTS_URL || "http://reports:8001").replace(/\/$/, "");
  const secret = (urls?.internalSecret || process.env.INTERNAL_SERVICE_SECRET || "").trim();

  const call = <T>(url: string, init?: RequestInit) => fetchJson<T>(url, init, secret);

  return {
    async listProducts(category?: string) {
      const q = category ? `?search=${encodeURIComponent(category)}` : "";
      const res = await call<{ data: ProductDTO[] }>(`${inventoryUrl}/api/v1/products${q}`);
      return res.data ?? [];
    },
    getProduct(sku: string) {
      return call<ProductDTO>(`${inventoryUrl}/products/${encodeURIComponent(sku)}`);
    },
    getPrice(sku: string, qty: number) {
      return call<PriceDTO>(`${inventoryUrl}/api/v1/products/${encodeURIComponent(sku)}/price?qty=${qty}`);
    },
    async listQuants() {
      const res = await call<{ data: Array<{ sku: string; product_name: string; quantity: number; reserved_quantity: number; available_quantity: number }> }>(`${inventoryUrl}/api/v1/stock/quants`);
      return res.data ?? [];
    },
    async listLowStock() {
      const res = await call<{ data: OrderpointDTO[] }>(`${inventoryUrl}/api/v1/stock/orderpoints/low-stock`);
      return res.data ?? [];
    },
    linkTelegram(email: string, chatId: string, username?: string) {
      return call(`${ordersUrl}/api/partners/link-telegram`, {
        method: "POST",
        body: JSON.stringify({ email, telegram_chat_id: chatId, telegram_username: username }),
      });
    },
    issueLoginCode(chatId: string, username?: string, name?: string) {
      return call<{ code: string; expires_at: string }>(`${ordersUrl}/api/auth/telegram-code/issue`, {
        method: "POST",
        body: JSON.stringify({
          telegram_chat_id: chatId,
          telegram_username: username,
          telegram_name: name,
        }),
      });
    },
    placeOrder({ sku, quantity, chatId, username, customerName }) {
      return call<OrderDTO>(`${ordersUrl}/api/orders`, {
        method: "POST",
        body: JSON.stringify({
          sku,
          quantity,
          source: "telegram",
          auto_confirm: false,
          payment_state: "unpaid",
          telegram_chat_id: chatId,
          telegram_username: username,
          customer_name: customerName,
        }),
      });
    },
    async listOrders(filter) {
      const params = new URLSearchParams();
      params.set("per_page", "20");
      if (filter?.chatId) params.set("telegram_chat_id", filter.chatId);
      if (filter?.status) params.set("status", filter.status);
      const res = await call<{ data: OrderDTO[] }>(`${ordersUrl}/api/orders?${params.toString()}`);
      return res.data ?? [];
    },
    getOrder(ref: string) {
      return call<OrderDTO>(`${ordersUrl}/api/orders/${encodeURIComponent(ref)}`);
    },
    cancelOrder(ref: string, reason?: string) {
      return call<OrderDTO>(`${ordersUrl}/api/orders/${encodeURIComponent(ref)}/cancel`, {
        method: "POST",
        body: JSON.stringify({ reason: reason || "Cancelled via Telegram" }),
      });
    },
    getDailySales() {
      return call<DailySaleDTO[]>(`${reportsUrl}/api/reports/daily-sales`);
    },
    getSummary() {
      return call<SummaryDTO>(`${reportsUrl}/api/reports/summary?period=monthly`);
    },
    async listSuppliers() {
      const res = await call<{ data: Array<{ id: number; name: string; code: string; lead_time_days: number; sku_count?: number }> }>(
        `${inventoryUrl}/api/v1/suppliers`
      );
      return res.data ?? [];
    },
    runReplenishment() {
      return call<{ items_ordered: number; purchase_orders: Array<{ name: string; supplier_name: string; amount_total: number }> }>(
        `${inventoryUrl}/api/v1/replenishment/run`,
        { method: "POST" }
      );
    },
    getTelegramIdentity(chatId: string) {
      return call<TelegramIdentityDTO>(
        `${ordersUrl}/api/auth/telegram-identity?chat_id=${encodeURIComponent(chatId)}`
      );
    },
    decideTelegramLogin(token: string, decision: "approve" | "deny", chatId: string, username?: string, name?: string) {
      return call(`${ordersUrl}/api/auth/telegram-login-request/${encodeURIComponent(token)}/decide`, {
        method: "POST",
        body: JSON.stringify({
          decision,
          telegram_chat_id: chatId,
          telegram_username: username,
          telegram_name: name,
        }),
      });
    },
    acceptStaffInvitation(token: string, chatId: string, username?: string, name?: string) {
      return call(`${ordersUrl}/api/auth/invitations/accept-telegram`, {
        method: "POST",
        body: JSON.stringify({
          token,
          telegram_chat_id: chatId,
          telegram_username: username,
          telegram_name: name,
        }),
      });
    },
    createCutLuyPayment(orderRef: string, chatId: string) {
      return call<CutLuyPaymentDTO>(`${ordersUrl}/api/payments/cutluy/create`, {
        method: "POST",
        body: JSON.stringify({ order_ref: orderRef, telegram_chat_id: chatId }),
      });
    },
    createStripeCheckout(orderRef: string, chatId: string) {
      return call<StripeCheckoutDTO>(`${ordersUrl}/api/payments/stripe/checkout`, {
        method: "POST",
        body: JSON.stringify({ order_ref: orderRef, telegram_chat_id: chatId }),
      });
    },
    getPaymentStatus(orderRef: string, chatId: string, refresh = false) {
      const qs = new URLSearchParams({ telegram_chat_id: chatId });
      if (refresh) qs.set("refresh", "1");
      return call<PaymentStatusDTO>(
        `${ordersUrl}/api/payments/status/${encodeURIComponent(orderRef)}?${qs.toString()}`
      );
    },
    submitCrmInquiry({ contactName, message, telegramChatId, telegramUsername, email, phone }) {
      const cleanSummary = message.replace(/\s+/g, " ").trim().slice(0, 120) || "Telegram Storefront Inquiry";
      return call<{ reference: string; status: string }>(`${ordersUrl}/api/public/crm/leads`, {
        method: "POST",
        body: JSON.stringify({
          name: `Telegram Inquiry: ${cleanSummary}`,
          contact_name: contactName.slice(0, 120) || "Telegram Customer",
          email_from: email,
          phone,
          description: message.slice(0, 2000),
          source: "telegram",
          utm_source: "telegram_bot",
          utm_medium: "chat",
          telegram_chat_id: telegramChatId,
          telegram_username: telegramUsername,
        }),
      });
    },
  };
}
