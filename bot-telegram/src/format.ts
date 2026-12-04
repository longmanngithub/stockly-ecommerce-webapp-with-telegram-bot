import type {
  DailySaleDTO,
  OrderDTO,
  OrderpointDTO,
  PriceDTO,
  ProductDTO,
  SummaryDTO,
  TelegramIdentityDTO,
} from "./api.js";

export function escHtml(value: string | number | null | undefined): string {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

export function stripHtml(html: string): string {
  return html
    .replace(/<\/?(?:b|strong|i|em|u|s|code|pre|a)(?:\s+[^>]*)?>/gi, "")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"');
}

export function money(val: number | undefined | null): string {
  return `$${Number(val ?? 0).toFixed(2)}`;
}

export function statusPill(state: string): string {
  const norm = state.toLowerCase();
  if (norm === "sale" || norm === "confirmed" || norm === "full" || norm === "delivered" || norm === "paid") {
    return `🟢 ${escHtml(state.toUpperCase())}`;
  }
  if (norm === "cancel" || norm === "cancelled" || norm === "failed" || norm === "expired") {
    return `🔴 ${escHtml(state.toUpperCase())}`;
  }
  if (norm === "partial" || norm === "draft" || norm === "sent" || norm === "pending" || norm === "scanned") {
    return `🟡 ${escHtml(state.toUpperCase())}`;
  }
  return `⚪ ${escHtml(state.toUpperCase())}`;
}

export function formatWelcomeCard(params: {
  isStaff: boolean;
  mode: "shop" | "ops";
  name?: string | null;
  rolesText?: string | null;
}): string {
  const first = params.name ? escHtml(params.name) : "there";
  if (params.isStaff && params.mode === "ops") {
    const roleLine = params.rolesText
      ? `Signed in as <b>${escHtml(params.rolesText)}</b>.`
      : "Signed in with Store Management access.";
    return [
      `⚙️ <b>Store Operations · ${first}</b>`,
      "",
      roleLine,
      "Use the shortcuts below to review orders, check warehouse stock, handle low-stock alerts, or open the ERP console.",
    ].join("\n");
  }

  const staffNote = params.isStaff
    ? "\n\n<i>Previewing storefront view — tap Operations Mode or send /mode ops anytime.</i>"
    : "";

  return [
    `👋 <b>Welcome to Stockly, ${first}</b>`,
    "",
    "Browse Nothing hardware, check live availability, place orders, and follow every delivery right here.",
    "Use the menu below to get started." + staffNote,
  ].join("\n");
}

export function formatProductCard(p: ProductDTO, index: number, total: number): string {
  const stockLine =
    p.free_qty <= 0
      ? "🔴 <b>Out of Stock</b>"
      : p.is_low_stock
      ? `🟡 <b>Low Stock</b> (${p.free_qty} left)`
      : `🟢 <b>In Stock</b> · ${p.free_qty} available`;

  const oldPriceText =
    p.old_price && p.old_price > p.price ? `  <s>${money(p.old_price)}</s>` : "";

  return [
    `<b>${escHtml(p.name)}</b>`,
    `<code>${escHtml(p.sku)}</code> · ${escHtml(p.category_name)} · Item ${index + 1}/${total}`,
    "",
    `<b>Price:</b> ${money(p.price)}${oldPriceText}`,
    `<b>Availability:</b> ${stockLine}`,
  ].join("\n");
}

export function formatCatalogList(products: ProductDTO[], filter?: string): string {
  const header = filter
    ? `📦 <b>Search Results · "${escHtml(filter)}"</b> (${products.length})`
    : `📦 <b>Product Catalog</b> (${products.length} items)`;
  const lines = products.slice(0, 8).map((p) => {
    const badge = p.free_qty <= 0 ? "🔴" : p.is_low_stock ? "🟡" : "🟢";
    const stockNote = p.free_qty > 0 ? `${p.free_qty} in stock` : "Out of stock";
    return `${badge} <b>${escHtml(p.name)}</b>\n   ${money(p.price)} · ${stockNote} · <code>${escHtml(p.sku)}</code>`;
  });
  return [header, "", ...lines].join("\n");
}

export function formatStockCard(p: ProductDTO): string {
  const status = p.is_low_stock
    ? "🟡 <b>Low Stock</b>"
    : p.free_qty <= 0
    ? "🔴 <b>Out of Stock</b>"
    : "🟢 <b>In Stock</b>";

  return [
    `📦 <b>${escHtml(p.name)}</b>  <code>${escHtml(p.sku)}</code>`,
    "",
    `<b>Category:</b> ${escHtml(p.category_name)}`,
    `<b>Price:</b> ${money(p.price)}`,
    `<b>Available:</b> ${p.free_qty} units (${status})`,
  ].join("\n");
}

export function formatPriceCard(evalRes: PriceDTO): string {
  return [
    `💰 <b>Volume Price Quote</b>`,
    "",
    `<b>SKU:</b> <code>${escHtml(evalRes.sku)}</code> × ${evalRes.quantity}`,
    `<b>Pricelist:</b> ${escHtml(evalRes.pricelist_name)}`,
    `<b>Unit Price:</b> ${money(evalRes.unit_price)} (${evalRes.discount_pct}% off ${money(evalRes.base_price)})`,
    `<b>Line Total:</b> <b>${money(evalRes.unit_price * evalRes.quantity)} USD</b>`,
  ].join("\n");
}

export function formatOrderPaymentCard(o: OrderDTO): string {
  return [
    `🧾 <b>Order Created · ${escHtml(o.name)}</b>`,
    "",
    `<b>Total Due:</b> ${money(o.amount_total)} USD`,
    `<b>Payment:</b> 🟡 Awaiting Payment`,
    "",
    "Choose a payment method below to confirm your order and reserve stock.",
  ].join("\n");
}

export function formatOrderConfirmedCard(o: OrderDTO): string {
  return [
    `✅ <b>Order Confirmed · ${escHtml(o.name)}</b>`,
    "",
    "Your items are reserved and your order is being prepared.",
    `<b>Total:</b> ${money(o.amount_total)} USD`,
    `<b>Status:</b> ${statusPill(o.state)}`,
  ].join("\n");
}

export function formatOrderListCard(orders: OrderDTO[], isAdminView = false): string {
  const title = isAdminView
    ? `📋 <b>Recent Sales Orders</b> (${orders.length})`
    : `🧾 <b>Your Orders</b> (${orders.length})`;
  const lines = orders.slice(0, 10).map((o) =>
    isAdminView
      ? `${statusPill(o.state)} <code>${escHtml(o.name)}</code> · ${escHtml(o.partner_name)} (${escHtml(o.country_code)}) — <b>${money(o.amount_total)}</b>`
      : `${statusPill(o.state)} <code>${escHtml(o.name)}</code> — <b>${money(o.amount_total)} USD</b> · Delivery: ${escHtml(o.delivery_status)}`
  );
  return [title, "", ...(lines.length ? lines : ["<i>No orders found yet.</i>"])].join("\n");
}

export function formatOrderTrackCard(o: OrderDTO): string {
  const lines = [
    `📍 <b>Order Status · ${escHtml(o.name)}</b>`,
    "",
    `<b>Order State:</b> ${statusPill(o.state)}`,
    `<b>Delivery:</b> ${escHtml(o.delivery_status.toUpperCase())}`,
  ];
  if (o.payment_state) {
    lines.push(`<b>Payment:</b> ${statusPill(o.payment_state)}`);
  }
  lines.push(`<b>Total:</b> ${money(o.amount_total)} USD`);
  return lines.join("\n");
}

export function formatAccountCard(
  chatId: string,
  identity?: TelegramIdentityDTO,
  username?: string,
  firstName?: string
): string {
  const displayName = identity?.name || firstName || username || `Telegram ${chatId}`;
  const email = identity?.email || "Not linked yet";
  const rolesText =
    identity?.role_names && identity.role_names.length > 0
      ? identity.role_names.join(" · ")
      : (identity?.roles && identity.roles.length > 0
          ? identity.roles.map((r) => r.replace(/_/g, " ")).join(" · ")
          : (identity?.role || "customer").replace(/_/g, " "));
  const permCount = identity?.permissions?.length ?? 1;
  const linkedBadge = identity?.linked ? "🟢 Linked to Web Account" : "🟡 Telegram Session";

  const lines = [
    `👤 <b>${escHtml(displayName)}</b>`,
    "",
    `<b>Account Status:</b> ${linkedBadge}`,
    `<b>Email:</b> <code>${escHtml(email)}</code>`,
    `<b>Orders Placed:</b> ${identity?.orders_count ?? 0}`,
  ];

  if (identity?.is_staff) {
    lines.push(`<b>Role(s):</b> ${escHtml(rolesText)}`);
    lines.push(`<b>Permissions:</b> ${permCount} granted`);
  }

  lines.push("");
  lines.push("<i>Opening Stockly Shop signs you in automatically with this account.</i>");
  return lines.join("\n");
}

export function formatAdminQuants(
  quants: Array<{ sku: string; product_name: string; quantity: number; reserved_quantity: number; available_quantity: number }>
): string {
  const lines = quants.slice(0, 15).map(
    (q) =>
      `<code>${escHtml(q.sku)}</code> · On Hand: <b>${q.quantity}</b> · Reserved: ${q.reserved_quantity} · Free: <b>${q.available_quantity}</b>`
  );
  return [`📦 <b>Warehouse Stock</b>`, "", ...(lines.length ? lines : ["<i>No inventory records found.</i>"])].join("\n");
}

export function formatLowStockAlerts(alerts: OrderpointDTO[]): string {
  if (alerts.length === 0) {
    return [`🟢 <b>Stock Levels Healthy</b>`, "", "All SKUs are above minimum reorder thresholds."].join("\n");
  }
  const lines = alerts.slice(0, 12).map(
    (a) =>
      `🟡 <code>${escHtml(a.sku)}</code> · <b>${escHtml(a.product_name)}</b>\n   Forecast: <code>${a.qty_forecast}</code> &lt; Min: <code>${a.product_min_qty}</code> → Reorder <b>${a.qty_to_order}</b>`
  );
  return [`⚠️ <b>Low-Stock Alerts</b> (${alerts.length})`, "", ...lines].join("\n");
}

export function formatSuppliersCard(
  sups: Array<{ id: number; name: string; code: string; lead_time_days: number; sku_count?: number }>
): string {
  const lines = sups.map(
    (s) => `🏭 <code>${escHtml(s.code)}</code> · <b>${escHtml(s.name)}</b>\n   Lead time: ${s.lead_time_days}d · ${s.sku_count ?? 0} SKUs`
  );
  return [`🏭 <b>Suppliers</b> (${sups.length})`, "", ...(lines.length ? lines : ["<i>None configured.</i>"])].join("\n");
}

export function formatDailySalesCard(rows: DailySaleDTO[]): string {
  if (rows.length === 0) {
    return [`📈 <b>Daily Sales Report</b>`, "", "No synced daily sales yet. Run Sync in Reports."].join("\n");
  }
  const lines = rows.slice(0, 10).map(
    (r) => `<code>${escHtml(r.day || "N/A")}</code> · <code>${escHtml(r.sku)}</code> · ${r.units} sold · <b>${money(r.revenue)}</b>`
  );
  return [`📈 <b>Daily Sales Report</b>`, "", ...lines].join("\n");
}

export function formatSummaryStatsCard(stats: SummaryDTO): string {
  const ordersDelta = `${stats.orders_delta_pct >= 0 ? "+" : ""}${stats.orders_delta_pct}%`;
  const revDelta = `${stats.revenue_delta_pct >= 0 ? "+" : ""}${stats.revenue_delta_pct}%`;
  return [
    "📊 <b>Store Performance (30D)</b>",
    "",
    `<b>Total Orders:</b> ${stats.total_orders} (<code>${ordersDelta}</code>)`,
    `<b>Customers:</b> ${stats.total_customers}`,
    `<b>Revenue:</b> ${money(stats.total_revenue)} (<code>${revDelta}</code>)`,
    `<b>Cancelled:</b> ${stats.cancelled_orders}`,
  ].join("\n");
}
