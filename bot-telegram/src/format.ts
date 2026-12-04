import type {
  DailySaleDTO,
  OrderDTO,
  OrderpointDTO,
  PriceDTO,
  ProductDTO,
  SummaryDTO,
  TelegramIdentityDTO,
} from "./api.js";

const DIVIDER = "━━━━━━━━━━━━━━";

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
  if (norm === "sale" || norm === "confirmed" || norm === "full" || norm === "delivered") {
    return `🟢 ${escHtml(state.toUpperCase())}`;
  }
  if (norm === "cancel" || norm === "cancelled") {
    return `🔴 ${escHtml(state.toUpperCase())}`;
  }
  if (norm === "partial" || norm === "draft" || norm === "sent" || norm === "pending") {
    return `🟡 ${escHtml(state.toUpperCase())}`;
  }
  return `⚪ ${escHtml(state.toUpperCase())}`;
}

export function formatWelcomeCard(params: {
  isStaff: boolean;
  mode: "shop" | "ops";
  name?: string | null;
}): string {
  const first = params.name ? escHtml(params.name) : "there";
  if (params.isStaff && params.mode === "ops") {
    return [
      `👋 <b>Welcome back to Stockly, ${first}!</b>`,
      DIVIDER,
      "Your account is verified for <b>Store Management &amp; Operations</b>.",
      "",
      "• Tap <b>Open ERP</b> to manage inventory, orders, and RBAC on the web",
      "• Use the shortcuts below to inspect orders, stock, or alerts",
      "• Send <code>/mode shop</code> anytime to browse as a customer",
    ].join("\n");
  }

  const staffNote = params.isStaff
    ? "\n\n<i>Previewing Storefront Mode — send /mode ops to return to staff operations.</i>"
    : "";

  return [
    `👋 <b>Welcome to Stockly, ${first}!</b>`,
    DIVIDER,
    "Browse Nothing hardware, check live stock, place orders, and track deliveries right here.",
    "",
    "• Tap <b>Open Shop</b> for the full storefront (signed in automatically)",
    "• Use the keyboard below to search products, track orders, or view your account" + staffNote,
  ].join("\n");
}

export function formatProductCard(p: ProductDTO, index: number, total: number): string {
  const stockLine =
    p.free_qty <= 0
      ? "🔴 <b>OUT OF STOCK</b>"
      : p.is_low_stock
      ? `🟡 <b>LOW STOCK</b> · ${p.free_qty} units left`
      : `🟢 <b>IN STOCK</b> · ${p.free_qty} units available`;

  const oldPriceText =
    p.old_price && p.old_price > p.price ? `  <s>${money(p.old_price)}</s>` : "";

  return [
    `<b>${escHtml(p.name)}</b>  <code>${escHtml(p.sku)}</code>`,
    `<i>${escHtml(p.category_name)}</i> · Card ${index + 1}/${total}`,
    DIVIDER,
    `Price: <b>${money(p.price)}</b>${oldPriceText}`,
    `Stock: ${stockLine}`,
    `On Hand: <code>${p.qty_available}</code> · Reserved: <code>${p.reserved_qty}</code>`,
  ].join("\n");
}

export function formatCatalogList(products: ProductDTO[], filter?: string): string {
  const header = filter
    ? `📦 <b>CATALOG SEARCH: "${escHtml(filter)}"</b> (${products.length})`
    : `📦 <b>CATALOG OVERVIEW</b> (${products.length} items)`;
  const lines = products.slice(0, 8).map((p) => {
    const badge = p.free_qty <= 0 ? "🔴" : p.is_low_stock ? "🟡" : "🟢";
    return `${badge} <b>${escHtml(p.name)}</b> <code>${escHtml(p.sku)}</code>\n   ${money(p.price)} · Free: <code>${p.free_qty}</code>`;
  });
  return [header, DIVIDER, ...lines].join("\n");
}

export function formatStockCard(p: ProductDTO): string {
  const status = p.is_low_stock
    ? "🟡 <b>LOW STOCK</b> (Below min threshold)"
    : p.free_qty <= 0
    ? "🔴 <b>OUT OF STOCK</b>"
    : "🟢 <b>IN STOCK</b>";

  return [
    `📦 <b>${escHtml(p.name)}</b>  <code>${escHtml(p.sku)}</code>`,
    DIVIDER,
    `Category: ${escHtml(p.category_name)}`,
    `Price: <b>${money(p.price)}</b>`,
    `On Hand: <code>${p.qty_available}</code> · Reserved: <code>${p.reserved_qty}</code>`,
    `Available: <b>${p.free_qty} units</b>`,
    `Status: ${status}`,
  ].join("\n");
}

export function formatPriceCard(evalRes: PriceDTO): string {
  return [
    `💰 <b>PRICELIST QUOTE</b>`,
    DIVIDER,
    `Pricelist: ${escHtml(evalRes.pricelist_name)}`,
    `SKU: <code>${escHtml(evalRes.sku)}</code> × <b>${evalRes.quantity}</b>`,
    `Base List Price: ${money(evalRes.base_price)}`,
    `Unit Price: <b>${money(evalRes.unit_price)}</b> (${evalRes.discount_pct}% off)`,
    `Line Total: <b>${money(evalRes.unit_price * evalRes.quantity)}</b>`,
  ].join("\n");
}

export function formatOrderConfirmedCard(o: OrderDTO): string {
  return [
    `🟢 <b>ORDER CONFIRMED</b>  <code>${escHtml(o.name)}</code>`,
    DIVIDER,
    `State: ${statusPill(o.state)} · Stock Reserved`,
    `Picking: <code>${escHtml(o.picking_ref || "Assigned")}</code>`,
    `Total: <b>${money(o.amount_total)} USD</b>`,
  ].join("\n");
}

export function formatOrderListCard(orders: OrderDTO[], isAdminView = false): string {
  const title = isAdminView
    ? `📋 <b>LATEST SALES ORDERS</b> (${orders.length})`
    : `🧾 <b>YOUR ORDERS</b> (${orders.length})`;
  const lines = orders.slice(0, 10).map((o) =>
    isAdminView
      ? `${statusPill(o.state)} <code>${escHtml(o.name)}</code> · ${escHtml(o.partner_name)} (${escHtml(o.country_code)}) — <b>${money(o.amount_total)}</b>`
      : `${statusPill(o.state)} <code>${escHtml(o.name)}</code> · Delivery: ${escHtml(o.delivery_status.toUpperCase())} — <b>${money(o.amount_total)}</b>`
  );
  return [title, DIVIDER, ...(lines.length ? lines : ["<i>No orders found.</i>"])].join("\n");
}

export function formatOrderTrackCard(o: OrderDTO): string {
  return [
    `📍 <b>ORDER TRACKING</b>  <code>${escHtml(o.name)}</code>`,
    DIVIDER,
    `Order State: ${statusPill(o.state)}`,
    `Delivery: <b>${escHtml(o.delivery_status.toUpperCase())}</b>`,
    `Picking Ref: <code>${escHtml(o.picking_ref || "N/A")}</code>`,
    `Total: <b>${money(o.amount_total)} USD</b>`,
  ].join("\n");
}

export function formatAccountCard(
  chatId: string,
  identity?: TelegramIdentityDTO,
  username?: string,
  firstName?: string
): string {
  const displayName = identity?.name || firstName || username || `Telegram ${chatId}`;
  const email = identity?.email || "Not linked to web email yet";
  const rolesText =
    identity?.role_names && identity.role_names.length > 0
      ? identity.role_names.join(" · ")
      : (identity?.roles && identity.roles.length > 0
          ? identity.roles.map((r) => r.replace(/_/g, " ").toUpperCase()).join(" · ")
          : (identity?.role || "customer").replace(/_/g, " ").toUpperCase());
  const permCount = identity?.permissions?.length ?? 1;
  const linkedBadge = identity?.linked ? "🟢 Linked" : "🟡 Telegram Chat Session";

  return [
    "👤 <b>STOCKLY ACCOUNT PROFILE</b>",
    DIVIDER,
    `Name: <b>${escHtml(displayName)}</b>`,
    `Chat ID: <code>${escHtml(chatId)}</code>` + (username ? ` (@${escHtml(username)})` : ""),
    `Email: <code>${escHtml(email)}</code>`,
    `Assigned Role(s): <b>${escHtml(rolesText)}</b>`,
    `Permissions: <code>${permCount} granted</code>`,
    `Status: ${linkedBadge}`,
    `Orders Placed: <code>${identity?.orders_count ?? 0}</code>`,
    "",
    "<i>Opening the Stockly Shop or ERP Mini App signs you in automatically with this identity.</i>",
  ].join("\n");
}

export function formatAdminQuants(
  quants: Array<{ sku: string; product_name: string; quantity: number; reserved_quantity: number; available_quantity: number }>
): string {
  const lines = quants.slice(0, 15).map(
    (q) =>
      `<code>${escHtml(q.sku)}</code> · OnHand: <b>${q.quantity}</b> | Res: ${q.reserved_quantity} | Free: <b>${q.available_quantity}</b>`
  );
  return [`📦 <b>WAREHOUSE STOCK LEDGER</b>`, DIVIDER, ...(lines.length ? lines : ["<i>No quants.</i>"])].join("\n");
}

export function formatLowStockAlerts(alerts: OrderpointDTO[]): string {
  if (alerts.length === 0) {
    return ["🟢 <b>ALL ORDERPOINTS HEALTHY</b>", DIVIDER, "All SKUs are above minimum stock thresholds."].join("\n");
  }
  const lines = alerts.slice(0, 12).map(
    (a) =>
      `🟡 <code>${escHtml(a.sku)}</code> · <b>${escHtml(a.product_name)}</b>\n   Forecast: <code>${a.qty_forecast}</code> &lt; Min: <code>${a.product_min_qty}</code> → Reorder: <b>${a.qty_to_order}</b>`
  );
  return [`⚠️ <b>LOW-STOCK ALERTS</b> (${alerts.length})`, DIVIDER, ...lines].join("\n");
}

export function formatSuppliersCard(
  sups: Array<{ id: number; name: string; code: string; lead_time_days: number; sku_count?: number }>
): string {
  const lines = sups.map(
    (s) => `🏭 <code>${escHtml(s.code)}</code> · <b>${escHtml(s.name)}</b>\n   Lead: ${s.lead_time_days}d · ${s.sku_count ?? 0} SKUs`
  );
  return [`🏭 <b>SUPPLIERS</b> (${sups.length})`, DIVIDER, ...(lines.length ? lines : ["<i>None configured.</i>"])].join("\n");
}

export function formatDailySalesCard(rows: DailySaleDTO[]): string {
  if (rows.length === 0) {
    return ["📈 <b>DAILY SALES REPORT</b>", DIVIDER, "No synced daily sales yet. Run Sync in Reports."].join("\n");
  }
  const lines = rows.slice(0, 10).map(
    (r) => `<code>${escHtml(r.day || "N/A")}</code> · <code>${escHtml(r.sku)}</code> · ${r.units} units · <b>${money(r.revenue)}</b>`
  );
  return [`📈 <b>DAILY SALES REPORT</b>`, DIVIDER, ...lines].join("\n");
}

export function formatSummaryStatsCard(stats: SummaryDTO): string {
  const ordersDelta = `${stats.orders_delta_pct >= 0 ? "+" : ""}${stats.orders_delta_pct}%`;
  const revDelta = `${stats.revenue_delta_pct >= 0 ? "+" : ""}${stats.revenue_delta_pct}%`;
  return [
    "📊 <b>STORE KPI SUMMARY (30D)</b>",
    DIVIDER,
    `Total Orders: <b>${stats.total_orders}</b> (<code>${ordersDelta}</code>)`,
    `Customers: <b>${stats.total_customers}</b>`,
    `Gross Revenue: <b>${money(stats.total_revenue)}</b> (<code>${revDelta}</code>)`,
    `Cancelled Orders: <code>${stats.cancelled_orders}</code>`,
  ].join("\n");
}
