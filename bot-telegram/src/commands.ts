import type { StocklyClient } from "./api.js";

export interface BotContextInfo {
  chatId: string;
  username?: string;
  firstName?: string;
  adminChatIds: string[];
}

export interface CommandReply {
  text: string;
  buttons?: Array<Array<{ label: string; callbackData: string }>>;
}

export function isAdminChat(chatId: string, adminChatIds: string[]): boolean {
  return adminChatIds.includes(String(chatId).trim());
}

export async function handleBotCommand(
  rawInput: string,
  ctx: BotContextInfo,
  client: StocklyClient
): Promise<CommandReply> {
  const trimmed = rawInput.trim();
  const [rawCmd, ...args] = trimmed.split(/\s+/);
  const cmd = (rawCmd || "").split("@")[0].toLowerCase();

  try {
    switch (cmd) {
      case "/start":
      case "/help":
        return {
          text: [
            "STOCKLY // INVENTORY & ORDERS BOT",
            "",
            "CUSTOMER COMMANDS:",
            "/products [filter] — Browse catalog & stock",
            "/stock <SKU> — Check stock availability",
            "/price <SKU> [qty] — Live pricelist price",
            "/order <SKU> <qty> — Place instant order",
            "/orders — View your order history",
            "/track <SO-REF> — Track order status",
            "/cancel <SO-REF> — Cancel order & release stock",
            "/link <email> — Link customer email",
            "/login — Generate 6-digit web sign-in code",
            "",
            "ADMIN COMMANDS:",
            "/admin_orders — Recent sales orders",
            "/admin_inventory — Warehouse stock ledger",
            "/admin_lowstock — Low-stock orderpoint alerts",
            "/admin_sales — Daily sales report",
            "/admin_stats — KPI summary & revenue",
          ].join("\n"),
          buttons: [
            [
              { label: "Browse Products", callbackData: "/products" },
              { label: "My Orders", callbackData: "/orders" },
            ],
            ...(isAdminChat(ctx.chatId, ctx.adminChatIds)
              ? [
                  [
                    { label: "Admin Stats", callbackData: "/admin_stats" },
                    { label: "Low Stock", callbackData: "/admin_lowstock" },
                  ],
                ]
              : []),
          ],
        };

      case "/login": {
        const res = await client.issueLoginCode(
          ctx.chatId,
          ctx.username,
          ctx.firstName || ctx.username
        );
        return {
          text: [
            `WEB SIGN-IN CODE: ${res.code}`,
            "Enter this 6-digit code on Stockly (/login -> Sign in with Telegram).",
            "Valid for 5 minutes (single use).",
          ].join("\n"),
        };
      }

      case "/link": {
        const email = args[0];
        if (!email || !email.includes("@")) {
          return { text: "Usage: /link <email>" };
        }
        const res = await client.linkTelegram(email, ctx.chatId, ctx.username);
        return {
          text: `[LINKED] Chat ${ctx.chatId} linked to ${res.partner.name} (${res.partner.email}).`,
        };
      }

      case "/products": {
        const filter = args.join(" ").trim();
        const products = await client.listProducts(filter || undefined);
        if (products.length === 0) {
          return { text: "No products matched that filter." };
        }
        const lines = products.slice(0, 8).map(
          (p) =>
            `${p.sku} · ${p.name}\n  $${p.price.toFixed(2)} | Free: ${p.free_qty} units${p.is_low_stock ? " [LOW STOCK]" : ""}`
        );
        const top = products[0];
        return {
          text: `CATALOG (${products.length} items)\n\n${lines.join("\n\n")}`,
          buttons: top
            ? [
                [
                  { label: `Check ${top.sku}`, callbackData: `/stock ${top.sku}` },
                  { label: `Order 1 ${top.sku}`, callbackData: `/order ${top.sku} 1` },
                ],
              ]
            : undefined,
        };
      }

      case "/stock": {
        const sku = args[0]?.toUpperCase();
        if (!sku) return { text: "Usage: /stock <SKU>" };
        const p = await client.getProduct(sku);
        return {
          text: [
            `${p.sku} — ${p.name}`,
            `Category: ${p.category_name}`,
            `On Hand: ${p.qty_available}`,
            `Reserved: ${p.reserved_qty}`,
            `Available: ${p.free_qty} units`,
            `Price: $${p.price.toFixed(2)}`,
            p.is_low_stock ? "[ALERT: BELOW MIN THRESHOLD]" : "[STATUS: IN STOCK]",
          ].join("\n"),
          buttons:
            p.free_qty > 0
              ? [[{ label: `Order 1 × ${p.sku}`, callbackData: `/order ${p.sku} 1` }]]
              : undefined,
        };
      }

      case "/price": {
        const sku = args[0]?.toUpperCase();
        if (!sku) return { text: "Usage: /price <SKU> [qty]" };
        const qty = Math.max(1, Number.parseInt(args[1] || "1", 10) || 1);
        const evalRes = await client.getPrice(sku, qty);
        return {
          text: [
            `PRICELIST: ${evalRes.pricelist_name}`,
            `SKU: ${evalRes.sku} × ${evalRes.quantity}`,
            `List Price: $${evalRes.base_price.toFixed(2)}`,
            `Unit Price: $${evalRes.unit_price.toFixed(2)} (${evalRes.discount_pct}% off)`,
            `Line Total: $${(evalRes.unit_price * evalRes.quantity).toFixed(2)}`,
          ].join("\n"),
        };
      }

      case "/order": {
        const sku = args[0]?.toUpperCase();
        const qty = Number.parseInt(args[1] || "1", 10);
        if (!sku || Number.isNaN(qty) || qty < 1) {
          return { text: "Usage: /order <SKU> <qty>" };
        }
        const order = await client.placeOrder({
          sku,
          quantity: qty,
          chatId: ctx.chatId,
          username: ctx.username,
          customerName: ctx.firstName || ctx.username || `Telegram ${ctx.chatId}`,
        });
        return {
          text: [
            `[ORDER CONFIRMED] ${order.name}`,
            `State: ${order.state.toUpperCase()} | Stock Reserved`,
            `Picking: ${order.picking_ref || "Assigned"}`,
            `Total: $${order.amount_total.toFixed(2)} USD`,
          ].join("\n"),
          buttons: [
            [
              { label: `Track ${order.name}`, callbackData: `/track ${order.name}` },
              { label: `Cancel ${order.name}`, callbackData: `/cancel ${order.name}` },
            ],
          ],
        };
      }

      case "/orders":
      case "/myorders": {
        const orders = await client.listOrders({ chatId: ctx.chatId });
        if (orders.length === 0) {
          return { text: "No orders found for this Telegram chat yet. Try /order SKU-1 1." };
        }
        const lines = orders.slice(0, 10).map(
          (o) => `${o.name} | ${o.state.toUpperCase()} | ${o.delivery_status} | $${o.amount_total.toFixed(2)}`
        );
        return { text: `YOUR ORDERS (${orders.length})\n\n${lines.join("\n")}` };
      }

      case "/track": {
        const ref = args[0]?.toUpperCase();
        if (!ref) return { text: "Usage: /track <SO-REF>" };
        const o = await client.getOrder(ref);
        return {
          text: [
            `ORDER ${o.name}`,
            `Status: ${o.state.toUpperCase()}`,
            `Delivery: ${o.delivery_status.toUpperCase()}`,
            `Picking: ${o.picking_ref || "N/A"}`,
            `Total: $${o.amount_total.toFixed(2)}`,
          ].join("\n"),
        };
      }

      case "/cancel": {
        const ref = args[0]?.toUpperCase();
        if (!ref) return { text: "Usage: /cancel <SO-REF>" };
        const o = await client.cancelOrder(ref);
        return {
          text: `[CANCELLED] ${o.name}\nState: ${o.state.toUpperCase()}\nReserved stock has been released back to inventory.`,
        };
      }

      // ======================== ADMIN COMMANDS ========================
      case "/admin":
      case "/admin_orders":
      case "/neworders":
      case "/admin_inventory":
      case "/inventory":
      case "/admin_lowstock":
      case "/lowstock":
      case "/admin_sales":
      case "/daily":
      case "/admin_stats":
      case "/stats":
      case "/suppliers":
      case "/replenish": {
        if (!isAdminChat(ctx.chatId, ctx.adminChatIds)) {
          return {
            text: `[FORBIDDEN] Chat ${ctx.chatId} is not authorized for admin commands. Add it to TELEGRAM_ADMIN_CHAT_IDS.`,
          };
        }

        if (cmd === "/suppliers") {
          const sups = await client.listSuppliers();
          const lines = sups.map(
            (s) => `${s.code} | ${s.name} · Lead ${s.lead_time_days}d · ${s.sku_count ?? 0} SKUs`
          );
          return { text: `SUPPLIERS (${sups.length})\n\n${lines.join("\n") || "None"}` };
        }

        if (cmd === "/replenish") {
          const res = await client.runReplenishment();
          const pos = (res.purchase_orders || []).map(
            (p) => `${p.name} -> ${p.supplier_name} ($${p.amount_total.toFixed(2)})`
          );
          return {
            text: res.items_ordered > 0
              ? `AUTO-REPLENISHMENT COMPLETE (${res.items_ordered} SKUs)\n\n${pos.join("\n")}`
              : "[OK] No low-stock orderpoints require replenishment.",
          };
        }

        if (cmd === "/admin") {
          return {
            text: "ADMIN CONSOLE — Choose a report:",
            buttons: [
              [
                { label: "New Orders", callbackData: "/admin_orders" },
                { label: "Inventory", callbackData: "/admin_inventory" },
              ],
              [
                { label: "Low Stock", callbackData: "/admin_lowstock" },
                { label: "Daily Sales", callbackData: "/admin_sales" },
              ],
              [
                { label: "Suppliers", callbackData: "/suppliers" },
                { label: "Replenish", callbackData: "/replenish" },
              ],
              [{ label: "Order Stats", callbackData: "/admin_stats" }],
            ],
          };
        }

        if (cmd === "/admin_orders" || cmd === "/neworders") {
          const orders = await client.listOrders();
          const lines = orders.slice(0, 10).map(
            (o) => `${o.name} | ${o.partner_name} (${o.country_code}) | ${o.state.toUpperCase()} | $${o.amount_total.toFixed(2)}`
          );
          return { text: `LATEST ORDERS (${orders.length})\n\n${lines.join("\n") || "None"}` };
        }

        if (cmd === "/admin_inventory" || cmd === "/inventory") {
          const quants = await client.listQuants();
          const lines = quants.map(
            (q) => `${q.sku} · OnHand: ${q.quantity} | Res: ${q.reserved_quantity} | Free: ${q.available_quantity}`
          );
          return { text: `WAREHOUSE STOCK LEDGER\n\n${lines.join("\n")}` };
        }

        if (cmd === "/admin_lowstock" || cmd === "/lowstock") {
          const alerts = await client.listLowStock();
          if (alerts.length === 0) {
            return { text: "[OK] All SKUs are above minimum orderpoint thresholds." };
          }
          const lines = alerts.map(
            (a) => `[LOW] ${a.sku} · ${a.product_name}: Forecast ${a.qty_forecast} < Min ${a.product_min_qty} (Reorder ${a.qty_to_order})`
          );
          return { text: `LOW-STOCK ALERTS (${alerts.length})\n\n${lines.join("\n")}` };
        }

        if (cmd === "/admin_sales" || cmd === "/daily") {
          const rows = await client.getDailySales();
          if (rows.length === 0) {
            return { text: "No synced daily sales yet. Run sync_orders in Reports." };
          }
          const lines = rows.slice(0, 10).map(
            (r) => `${r.day} | ${r.sku} · ${r.units} units · $${r.revenue.toFixed(2)}`
          );
          return { text: `DAILY SALES REPORT\n\n${lines.join("\n")}` };
        }

        const stats = await client.getSummary();
        return {
          text: [
            "ORDER STATISTICS (30D)",
            `Total Orders: ${stats.total_orders} (${stats.orders_delta_pct >= 0 ? "+" : ""}${stats.orders_delta_pct}%)`,
            `Customers: ${stats.total_customers}`,
            `Revenue: $${stats.total_revenue.toFixed(2)} (${stats.revenue_delta_pct >= 0 ? "+" : ""}${stats.revenue_delta_pct}%)`,
            `Cancelled Orders: ${stats.cancelled_orders}`,
          ].join("\n"),
        };
      }

      default:
        return { text: "Unknown command. Send /help to see Customer and Admin commands." };
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : "Request failed";
    return { text: `[ERROR] ${message}` };
  }
}
