import type { StocklyClient, TelegramIdentityDTO } from "./api.js";
import {
  escHtml,
  formatAccountCard,
  formatAdminQuants,
  formatCatalogList,
  formatDailySalesCard,
  formatLowStockAlerts,
  formatOrderConfirmedCard,
  formatOrderListCard,
  formatOrderPaymentCard,
  formatOrderTrackCard,
  formatPriceCard,
  formatProductCard,
  formatStockCard,
  formatSummaryStatsCard,
  formatSuppliersCard,
  formatWelcomeCard,
  money,
  stripHtml,
} from "./format.js";

export type PendingAction = "search" | "track" | "link" | "inquiry";

export interface BotContextInfo {
  chatId: string;
  username?: string;
  firstName?: string;
  adminChatIds?: string[];
  frontendUrl?: string;
  mode?: "shop" | "ops";
  identity?: TelegramIdentityDTO;
  pendingState?: { action: PendingAction; expiresAt: number } | null;
}

export interface CommandButton {
  label: string;
  callbackData?: string;
  webAppUrl?: string;
  url?: string;
}

export interface CommandReply {
  text: string;
  plainText?: string;
  parseMode?: "HTML";
  photoUrl?: string;
  qrString?: string;
  editInPlace?: boolean;
  buttons?: Array<Array<CommandButton>>;
  keyboardMode?: "customer" | "admin_ops" | "admin_shop";
  setPending?: { action: PendingAction } | null;
}

export function isAdminChat(chatId: string, adminChatIds?: string[]): boolean {
  return Boolean(adminChatIds?.includes(String(chatId).trim()));
}

export function isStaffUser(ctx: BotContextInfo): boolean {
  if (ctx.identity) {
    return ctx.identity.is_staff;
  }
  return isAdminChat(ctx.chatId, ctx.adminChatIds);
}

export function hasBotPermission(ctx: BotContextInfo, permission: string): boolean {
  if (!isStaffUser(ctx)) return false;
  if (!ctx.identity) {
    // Simulator / mock fallback without identity object
    return isAdminChat(ctx.chatId, ctx.adminChatIds);
  }
  if (ctx.identity.role === "super_admin" || ctx.identity.roles.includes("super_admin")) {
    return true;
  }
  return ctx.identity.permissions.includes(permission);
}

export function isHttpsUrl(url?: string): boolean {
  return Boolean(url && url.trim().toLowerCase().startsWith("https://"));
}

export function buildWebAppUrl(ctx: BotContextInfo, path = "/"): string | undefined {
  if (!isHttpsUrl(ctx.frontendUrl)) return undefined;
  const base = ctx.frontendUrl!.trim().replace(/\/$/, "");
  const normalizedPath = path.startsWith("/") ? path : `/${path}`;
  return `${base}${normalizedPath}`;
}

function finalizeReply(reply: Omit<CommandReply, "plainText" | "parseMode">): CommandReply {
  return {
    ...reply,
    parseMode: "HTML",
    plainText: stripHtml(reply.text),
  };
}

const KEYBOARD_ALIASES: Record<string, string> = {
  "🛍 open shop": "/products",
  "📦 browse catalog": "/products",
  "🔍 search": "/search",
  "🧾 my orders": "/orders",
  "📍 track order": "/track_prompt",
  "💼 request quote": "/inquiry",
  "👤 account": "/account",
  "📊 open erp": "/admin_stats",
  "📋 recent orders": "/admin_orders",
  "📦 inventory": "/admin_inventory",
  "⚠️ low stock": "/admin_lowstock",
  "🔄 replenish": "/replenish",
  "📊 kpi stats": "/admin_stats",
  "🛍 switch to shop": "/mode shop",
  "⚙️ operations mode": "/mode ops",
  "⚙️ ops mode": "/mode ops",
};

function sanitizeCallbackFilter(filter: string): string {
  return filter.replace(/[:\n\r]/g, " ").trim().slice(0, 32);
}

async function buildProductCardReply(
  filter: string,
  requestedIdx: number,
  editInPlace: boolean,
  ctx: BotContextInfo,
  client: StocklyClient
): Promise<CommandReply> {
  const safeFilter = sanitizeCallbackFilter(filter);
  const products = await client.listProducts(safeFilter || undefined);
  if (products.length === 0) {
    return finalizeReply({
      text: safeFilter
        ? `🔍 No products matched <code>${escHtml(safeFilter)}</code>.\n\nTry a shorter keyword or open the full storefront.`
        : "No active products available right now.",
      buttons: [
        [
          { label: "📦 Full Catalog", callbackData: "cat:view:0:" },
          { label: "🔍 Search Again", callbackData: "cb:prompt_search" },
        ],
      ],
    });
  }

  const total = products.length;
  const idx = ((requestedIdx % total) + total) % total;
  const p = products[idx];
  const prevIdx = (idx - 1 + total) % total;
  const nextIdx = (idx + 1) % total;

  const buttons: Array<Array<CommandButton>> = [];
  if (total > 1) {
    buttons.push([
      { label: "◀ Prev", callbackData: `cat:view:${prevIdx}:${safeFilter}` },
      { label: `${idx + 1} / ${total}`, callbackData: "noop" },
      { label: "Next ▶", callbackData: `cat:view:${nextIdx}:${safeFilter}` },
    ]);
  }

  const actionRow: Array<CommandButton> = [];
  if (p.free_qty > 0) {
    actionRow.push({ label: `🛒 Order 1× ${p.sku}`, callbackData: `/order ${p.sku} 1` });
  } else {
    actionRow.push({ label: `📦 Check Stock`, callbackData: `/stock ${p.sku}` });
  }
  actionRow.push({ label: "💰 Qty Price (5×)", callbackData: `/price ${p.sku} 5` });
  buttons.push(actionRow);

  const footerRow: Array<CommandButton> = [];
  const shopDeepLink = buildWebAppUrl(ctx, `/?search=${encodeURIComponent(p.sku)}`);
  if (shopDeepLink) {
    footerRow.push({ label: "🛍 Open in Shop", webAppUrl: shopDeepLink });
  }
  footerRow.push({ label: "📋 Compact List", callbackData: `cat:list:${safeFilter}` });
  buttons.push(footerRow);

  return finalizeReply({
    text: formatProductCard(p, idx, total),
    photoUrl: p.image_url,
    editInPlace,
    buttons,
  });
}

function permissionDeniedReply(permission: string): CommandReply {
  return finalizeReply({
    text: `🔒 <b>Access Restricted</b>\n\nYour current role does not include <code>${escHtml(permission)}</code>.\nAsk a Super Administrator to update your permissions.`,
  });
}

export async function handleBotCommand(
  rawInput: string,
  ctx: BotContextInfo,
  client: StocklyClient
): Promise<CommandReply> {
  const trimmed = rawInput.trim();
  const isStaff = isStaffUser(ctx);
  const currentMode: "shop" | "ops" =
    ctx.mode && !(ctx.mode === "ops" && !isStaff) ? ctx.mode : isStaff ? "ops" : "shop";
  const keyboardMode: "customer" | "admin_ops" | "admin_shop" = !isStaff
    ? "customer"
    : currentMode === "shop"
    ? "admin_shop"
    : "admin_ops";

  try {
    // 1. Handle internal callback actions first
    if (trimmed === "noop") {
      return finalizeReply({ text: "OK" });
    }

    if (trimmed.startsWith("tgauth:approve:") || trimmed.startsWith("tgauth:deny:")) {
      const approve = trimmed.startsWith("tgauth:approve:");
      const loginToken = trimmed.slice(approve ? "tgauth:approve:".length : "tgauth:deny:".length).trim();
      if (!client.decideTelegramLogin) {
        return finalizeReply({ text: "⚠️ Sign-in approval endpoint is unavailable." });
      }
      const res = await client.decideTelegramLogin(
        loginToken,
        approve ? "approve" : "deny",
        ctx.chatId,
        ctx.username,
        ctx.firstName || ctx.username
      );
      return finalizeReply({
        editInPlace: true,
        text: approve
          ? `✅ <b>Sign-In Approved</b>\n\nSigned in as <b>${escHtml(res.user_name || ctx.firstName || "User")}</b>.\nYou can return to your browser now — it will finish signing in automatically.`
          : "❌ <b>Sign-In Declined</b>\n\nThis web sign-in request was rejected.",
      });
    }

    if (trimmed.startsWith("tginvite:accept:") || trimmed.startsWith("tginvite:decline:")) {
      const accept = trimmed.startsWith("tginvite:accept:");
      const inviteToken = trimmed.slice(accept ? "tginvite:accept:".length : "tginvite:decline:".length).trim();
      if (!accept) {
        return finalizeReply({
          editInPlace: true,
          text: "⚪ Staff invitation declined.",
        });
      }
      if (!client.acceptStaffInvitation) {
        return finalizeReply({ text: "⚠️ Staff invitation endpoint is unavailable." });
      }
      const res = await client.acceptStaffInvitation(
        inviteToken,
        ctx.chatId,
        ctx.username,
        ctx.firstName || ctx.username
      );
      return finalizeReply({
        editInPlace: true,
        keyboardMode: "admin_ops",
        text: [
          "✅ <b>Staff Invitation Accepted</b>",
          "",
          `Welcome aboard, <b>${escHtml(res.user.name)}</b>!`,
          `Account: <code>${escHtml(res.user.email)}</code>`,
          `Role(s): <b>${escHtml(res.user.roles.join(", ") || res.user.role)}</b>`,
          "",
          "Send /start to refresh your Store Operations menu.",
        ].join("\n"),
      });
    }

    if (trimmed === "cb:cancel_prompt") {
      return finalizeReply({
        text: "⚪ Prompt cancelled.",
        setPending: null,
        keyboardMode,
      });
    }

    if (trimmed.startsWith("pay:cutluy:")) {
      const orderRef = trimmed.slice("pay:cutluy:".length).trim().toUpperCase();
      if (!orderRef || !client.createCutLuyPayment) {
        return finalizeReply({ text: "⚠️ CutLuy KHQR payment is currently unavailable." });
      }
      const res = await client.createCutLuyPayment(orderRef, ctx.chatId);
      const buttons: Array<Array<CommandButton>> = [];
      if (res.checkout_url) {
        buttons.push([{ label: "🌐 Open CutLuy Checkout", url: res.checkout_url }]);
      }
      buttons.push([{ label: "🔄 Verify Payment Status", callbackData: `pay:check:${orderRef}` }]);
      const stripeMiniApp = buildWebAppUrl(ctx, `/?pay=${encodeURIComponent(orderRef)}&method=stripe`);
      buttons.push([
        stripeMiniApp
          ? { label: "💳 Pay with Stripe", webAppUrl: stripeMiniApp }
          : { label: "💳 Pay with Stripe", callbackData: `pay:stripe:${orderRef}` },
        { label: `❌ Cancel ${orderRef}`, callbackData: `/cancel ${orderRef}` },
      ]);
      return finalizeReply({
        qrString: res.qr_string || undefined,
        text: [
          `📱 <b>CutLuy KHQR · ${escHtml(orderRef)}</b>`,
          "",
          `<b>Amount Due:</b> ${money(res.amount)} USD`,
          `<b>Status:</b> 🟡 ${escHtml((res.status || "pending").toUpperCase())}`,
          "",
          "Scan the KHQR code above with your banking app, then tap <b>Verify Payment Status</b> once transferred.",
        ].join("\n"),
        buttons,
      });
    }

    if (trimmed.startsWith("pay:stripe:")) {
      const orderRef = trimmed.slice("pay:stripe:".length).trim().toUpperCase();
      if (!orderRef) {
        return finalizeReply({ text: "⚠️ Missing order reference." });
      }
      const stripeMiniApp = buildWebAppUrl(ctx, `/?pay=${encodeURIComponent(orderRef)}&method=stripe`);
      let checkoutUrl: string | null | undefined = null;
      let amount = 0;

      if (client.createStripeCheckout) {
        try {
          const res = await client.createStripeCheckout(orderRef, ctx.chatId);
          checkoutUrl = res.checkout_url;
          amount = res.amount;
        } catch (err) {
          if (!stripeMiniApp) throw err;
        }
      }

      const buttons: Array<Array<CommandButton>> = [];
      if (stripeMiniApp) {
        buttons.push([{ label: "💳 Pay In-App (Stripe Sandbox)", webAppUrl: stripeMiniApp }]);
      }
      if (checkoutUrl) {
        buttons.push([{ label: "🌐 Open Stripe Checkout", url: checkoutUrl }]);
      }
      buttons.push([{ label: "🔄 Verify Payment Status", callbackData: `pay:check:${orderRef}` }]);
      buttons.push([
        { label: "📱 Switch to CutLuy KHQR", callbackData: `pay:cutluy:${orderRef}` },
        { label: `❌ Cancel ${orderRef}`, callbackData: `/cancel ${orderRef}` },
      ]);

      const amountLine = amount > 0 ? `<b>Amount Due:</b> ${money(amount)} USD\n` : "";
      return finalizeReply({
        text: [
          `💳 <b>Stripe Sandbox · ${escHtml(orderRef)}</b>`,
          "",
          `${amountLine}Tap below to complete your card payment. Once confirmed, your order will be verified automatically.`,
        ].join("\n"),
        buttons,
      });
    }

    if (trimmed.startsWith("pay:check:")) {
      const orderRef = trimmed.slice("pay:check:".length).trim().toUpperCase();
      if (!orderRef || !client.getPaymentStatus) {
        return finalizeReply({ text: "⚠️ Unable to check payment status right now." });
      }
      const status = await client.getPaymentStatus(orderRef, ctx.chatId, true);
      if (status.paid) {
        const shopUrl = buildWebAppUrl(ctx, "/");
        const buttons: Array<Array<CommandButton>> = [
          [
            { label: `📍 Track ${orderRef}`, callbackData: `/track ${orderRef}` },
            { label: "🧾 My Orders", callbackData: "/orders" },
          ],
        ];
        if (shopUrl) buttons.push([{ label: "🛍 Open Shop", webAppUrl: shopUrl }]);
        return finalizeReply({
          text: [
            `✅ <b>Payment Confirmed · ${escHtml(orderRef)}</b>`,
            "",
            "Your payment has been received and warehouse stock is reserved.",
          ].join("\n"),
          buttons,
        });
      }

      const statusNote =
        status.status === "scanned"
          ? "📱 QR scanned in your banking app — please finish confirming the transfer, then tap Check Again."
          : `Current status: <b>${escHtml(status.status.toUpperCase())}</b>. Complete your payment below, then tap Check Again.`;

      return finalizeReply({
        text: [`🟡 <b>Payment Pending · ${escHtml(orderRef)}</b>`, "", statusNote].join("\n"),
        buttons: [
          [{ label: "🔄 Check Again", callbackData: `pay:check:${orderRef}` }],
          [
            { label: "📱 Pay KHQR", callbackData: `pay:cutluy:${orderRef}` },
            { label: "💳 Pay Card", callbackData: `pay:stripe:${orderRef}` },
          ],
        ],
      });
    }

    if (trimmed === "cb:prompt_search") {
      return finalizeReply({
        text: "🔍 <b>Search Catalog</b>\n\nSend a product name, category, or SKU (for example: <code>Phone</code>, <code>Ear</code>, <code>CMF</code>, or <code>SKU-1</code>):",
        setPending: { action: "search" },
        buttons: [[{ label: "❌ Cancel", callbackData: "cb:cancel_prompt" }]],
      });
    }

    if (trimmed === "cb:prompt_link") {
      return finalizeReply({
        text: "🔗 <b>Link Web Account</b>\n\nReply with your Stockly email address to sync your web orders with this Telegram chat:",
        setPending: { action: "link" },
        buttons: [[{ label: "❌ Cancel", callbackData: "cb:cancel_prompt" }]],
      });
    }

    if (trimmed.startsWith("cat:view:")) {
      const rest = trimmed.slice("cat:view:".length);
      const colonIdx = rest.indexOf(":");
      const idxStr = colonIdx >= 0 ? rest.slice(0, colonIdx) : rest;
      const filterStr = colonIdx >= 0 ? rest.slice(colonIdx + 1) : "";
      const idx = Number.parseInt(idxStr || "0", 10) || 0;
      return buildProductCardReply(filterStr, idx, true, ctx, client);
    }

    if (trimmed.startsWith("cat:list:")) {
      const filterStr = sanitizeCallbackFilter(trimmed.slice("cat:list:".length));
      const products = await client.listProducts(filterStr || undefined);
      if (products.length === 0) {
        return finalizeReply({ text: "No products matched that filter." });
      }
      return finalizeReply({
        text: formatCatalogList(products, filterStr || undefined),
        buttons: [
          [
            { label: "🖼 Visual Cards", callbackData: `cat:view:0:${filterStr}` },
            { label: "🔍 Search", callbackData: "cb:prompt_search" },
          ],
        ],
      });
    }

    // 2. Map persistent Reply Keyboard buttons cleanly to canonical commands
    const aliasMapped = KEYBOARD_ALIASES[trimmed.toLowerCase()];
    let normalizedInput = aliasMapped ?? trimmed;

    // 3. Handle conversational pending inputs (if not starting with '/')
    if (!normalizedInput.startsWith("/")) {
      const pending = ctx.pendingState;
      if (pending && pending.expiresAt > Date.now()) {
        if (pending.action === "search") {
          return {
            ...(await buildProductCardReply(normalizedInput, 0, false, ctx, client)),
            setPending: null,
          };
        }
        if (pending.action === "track") {
          normalizedInput = `/track ${normalizedInput.split(/\s+/)[0]}`;
        } else if (pending.action === "link") {
          normalizedInput = `/link ${normalizedInput.split(/\s+/)[0]}`;
        } else if (pending.action === "inquiry") {
          normalizedInput = `/inquiry ${normalizedInput}`;
        }
      } else if (normalizedInput.length > 0) {
        return buildProductCardReply(normalizedInput, 0, false, ctx, client);
      }
    }

    const [rawCmd, ...args] = normalizedInput.split(/\s+/);
    const cmd = (rawCmd || "").split("@")[0].toLowerCase();

    switch (cmd) {
      case "/start": {
        const startParam = (args[0] || "").trim();
        if (startParam.startsWith("login_")) {
          const loginToken = startParam.slice("login_".length);
          const display = ctx.firstName || ctx.username || `Telegram ${ctx.chatId}`;
          return finalizeReply({
            text: [
              "🔐 <b>Approve Web Sign-In?</b>",
              "",
              `Someone is signing in to <b>Stockly</b> with your Telegram account (<b>${escHtml(display)}</b>).`,
            ].join("\n"),
            buttons: [
              [
                { label: "✅ Approve Sign-In", callbackData: `tgauth:approve:${loginToken}` },
                { label: "❌ Decline", callbackData: `tgauth:deny:${loginToken}` },
              ],
            ],
            keyboardMode,
          });
        }
        if (startParam.startsWith("invite_")) {
          const inviteToken = startParam.slice("invite_".length);
          return finalizeReply({
            text: [
              "🪪 <b>Team Invitation</b>",
              "",
              "You’ve been invited to join the Stockly store team.",
              "Tap below to link your Telegram account and activate your role.",
            ].join("\n"),
            buttons: [
              [
                { label: "✅ Accept Invite", callbackData: `tginvite:accept:${inviteToken}` },
                { label: "❌ Decline", callbackData: `tginvite:decline:${inviteToken}` },
              ],
            ],
            keyboardMode,
          });
        }
        // fallthrough to regular welcome card
      }
      // eslint-disable-next-line no-fallthrough
      case "/help": {
        const buttons: Array<Array<CommandButton>> = [];
        const shopUrl = buildWebAppUrl(ctx, "/");
        const erpUrl = buildWebAppUrl(ctx, "/");

        if (isStaff && currentMode === "ops") {
          const heroRow: Array<CommandButton> = [];
          if (erpUrl) heroRow.push({ label: "📊 Open ERP Console", webAppUrl: erpUrl });
          if (shopUrl) heroRow.push({ label: "🛍 Preview Shop", webAppUrl: shopUrl });
          if (heroRow.length > 0) buttons.push(heroRow);
        } else {
          if (shopUrl) {
            buttons.push([{ label: "🛍 Open Stockly Shop", webAppUrl: shopUrl }]);
          }
          if (isStaff) {
            buttons.push([{ label: "⚙️ Switch to Operations Mode", callbackData: "/mode ops" }]);
          }
        }

        const rolesText =
          ctx.identity?.role_names && ctx.identity.role_names.length > 0
            ? ctx.identity.role_names.join(" · ")
            : null;

        return finalizeReply({
          text: formatWelcomeCard({
            isStaff,
            mode: currentMode,
            name: ctx.identity?.name || ctx.firstName || ctx.username,
            rolesText,
          }),
          buttons: buttons.length > 0 ? buttons : undefined,
          keyboardMode,
          setPending: null,
        });
      }

      case "/mode": {
        if (!isStaff) {
          return finalizeReply({
            text: "🛍 <b>Shop Mode</b>\n\nYour account is configured for storefront shopping.",
            keyboardMode: "customer",
          });
        }
        const target = (args[0] || "").toLowerCase();
        const nextMode: "shop" | "ops" =
          target === "shop" ? "shop" : target === "ops" ? "ops" : currentMode === "ops" ? "shop" : "ops";
        const nextKb = nextMode === "ops" ? "admin_ops" : "admin_shop";

        return finalizeReply({
          text:
            nextMode === "ops"
              ? "⚙️ <b>Operations Mode Active</b>\n\nStore management shortcuts are now active below."
              : "🛍 <b>Shop Preview Active</b>\n\nCustomer shopping shortcuts are now active below.",
          keyboardMode: nextKb,
        });
      }

      case "/search": {
        const q = args.join(" ").trim();
        if (q) {
          return buildProductCardReply(q, 0, false, ctx, client);
        }
        return finalizeReply({
          text: "🔍 <b>Search Catalog</b>\n\nSend a product name, category, or SKU (for example: <code>Phone</code>, <code>Ear</code>, or <code>SKU-1</code>):",
          setPending: { action: "search" },
          buttons: [[{ label: "❌ Cancel", callbackData: "cb:cancel_prompt" }]],
        });
      }

      case "/track_prompt": {
        const recent = await client.listOrders({ chatId: ctx.chatId });
        const orderBtns = recent.slice(0, 3).map((o) => [
          { label: `📍 ${o.name} (${o.state.toUpperCase()})`, callbackData: `/track ${o.name}` },
        ]);
        orderBtns.push([{ label: "❌ Cancel", callbackData: "cb:cancel_prompt" }]);
        return finalizeReply({
          text: "📍 <b>Track Order</b>\n\nTap a recent order below or reply with an order number (e.g. <code>SO00042</code>):",
          setPending: { action: "track" },
          buttons: orderBtns,
        });
      }

      case "/account": {
        const shopUrl = buildWebAppUrl(ctx, "/");
        const erpUrl = buildWebAppUrl(ctx, "/");
        const buttons: Array<Array<CommandButton>> = [
          [
            { label: "🔗 Link Web Email", callbackData: "cb:prompt_link" },
            { label: "🔑 Web Sign-In Code", callbackData: "/login" },
          ],
        ];
        if (isStaff && erpUrl) {
          buttons.push([{ label: "📊 Open ERP Console", webAppUrl: erpUrl }]);
        } else if (shopUrl) {
          buttons.push([{ label: "🛍 Open Shop", webAppUrl: shopUrl }]);
        }
        return finalizeReply({
          text: formatAccountCard(ctx.chatId, ctx.identity, ctx.username, ctx.firstName),
          buttons,
          setPending: null,
        });
      }

      case "/login": {
        const res = await client.issueLoginCode(
          ctx.chatId,
          ctx.username,
          ctx.firstName || ctx.username
        );
        const loginUrl = buildWebAppUrl(ctx, "/login");
        return finalizeReply({
          text: [
            "🔑 <b>Web Sign-In Code</b>",
            "",
            `Your one-time code: <code>${escHtml(res.code)}</code>`,
            "<i>Or use Sign in with Telegram on the login page for 1-tap approval.</i>",
          ].join("\n"),
          buttons: loginUrl ? [[{ label: "🔐 Open Sign-In Page", webAppUrl: loginUrl }]] : undefined,
        });
      }

      case "/link": {
        const email = args[0];
        if (!email || !email.includes("@")) {
          return finalizeReply({
            text: "Please send your email address, or type <code>/link you@example.com</code>.",
            setPending: { action: "link" },
          });
        }
        const res = await client.linkTelegram(email, ctx.chatId, ctx.username);
        return finalizeReply({
          text: `✅ <b>Account Linked</b>\n\nThis chat is now connected to <b>${escHtml(res.partner.name)}</b> (<code>${escHtml(res.partner.email)}</code>).`,
          setPending: null,
        });
      }

      case "/products": {
        const filter = args.join(" ").trim();
        return buildProductCardReply(filter, 0, false, ctx, client);
      }

      case "/stock": {
        const sku = args[0]?.toUpperCase();
        if (!sku) return finalizeReply({ text: "Usage: <code>/stock &lt;SKU&gt;</code>" });
        const p = await client.getProduct(sku);
        const row: Array<CommandButton> = [];
        if (p.free_qty > 0) {
          row.push({ label: `🛒 Order 1 × ${p.sku}`, callbackData: `/order ${p.sku} 1` });
        }
        const shopUrl = buildWebAppUrl(ctx, `/?search=${encodeURIComponent(p.sku)}`);
        if (shopUrl) {
          row.push({ label: "🛍 Open in Shop", webAppUrl: shopUrl });
        }
        return finalizeReply({
          text: formatStockCard(p),
          photoUrl: p.image_url,
          buttons: row.length ? [row] : undefined,
        });
      }

      case "/price": {
        const sku = args[0]?.toUpperCase();
        if (!sku) return finalizeReply({ text: "Usage: <code>/price &lt;SKU&gt; [qty]</code>" });
        const qty = Math.max(1, Number.parseInt(args[1] || "1", 10) || 1);
        const evalRes = await client.getPrice(sku, qty);
        return finalizeReply({
          text: formatPriceCard(evalRes),
          buttons: [
            [
              { label: `🛒 Order ${qty} × ${evalRes.sku}`, callbackData: `/order ${evalRes.sku} ${qty}` },
              { label: "📦 Check Stock", callbackData: `/stock ${evalRes.sku}` },
            ],
          ],
        });
      }

      case "/order": {
        const sku = args[0]?.toUpperCase();
        const qty = Number.parseInt(args[1] || "1", 10);
        if (!sku || Number.isNaN(qty) || qty < 1) {
          return finalizeReply({ text: "Usage: <code>/order &lt;SKU&gt; &lt;qty&gt;</code>" });
        }
        const order = await client.placeOrder({
          sku,
          quantity: qty,
          chatId: ctx.chatId,
          username: ctx.username,
          customerName: ctx.firstName || ctx.username || `Telegram ${ctx.chatId}`,
        });
        const isPaid = order.payment_state === "paid" || (order.state === "sale" && !order.payment_state);
        const shopUrl = buildWebAppUrl(ctx, "/");

        if (!isPaid) {
          const stripeMiniApp = buildWebAppUrl(ctx, `/?pay=${encodeURIComponent(order.name)}&method=stripe`);
          const buttons: Array<Array<CommandButton>> = [
            [
              { label: "📱 Pay with CutLuy KHQR", callbackData: `pay:cutluy:${order.name}` },
              stripeMiniApp
                ? { label: "💳 Pay with Stripe", webAppUrl: stripeMiniApp }
                : { label: "💳 Pay with Stripe", callbackData: `pay:stripe:${order.name}` },
            ],
            [
              { label: `📍 Track ${order.name}`, callbackData: `/track ${order.name}` },
              { label: `❌ Cancel ${order.name}`, callbackData: `/cancel ${order.name}` },
            ],
          ];
          return finalizeReply({
            text: formatOrderPaymentCard(order),
            buttons,
          });
        }

        const buttons: Array<Array<CommandButton>> = [
          [
            { label: `📍 Track ${order.name}`, callbackData: `/track ${order.name}` },
            { label: `❌ Cancel ${order.name}`, callbackData: `/cancel ${order.name}` },
          ],
        ];
        if (shopUrl) buttons.push([{ label: "🛍 Open Orders in Shop", webAppUrl: shopUrl }]);
        return finalizeReply({
          text: formatOrderConfirmedCard(order),
          buttons,
        });
      }

      case "/orders":
      case "/myorders": {
        const orders = await client.listOrders({ chatId: ctx.chatId });
        if (orders.length === 0) {
          const shopUrl = buildWebAppUrl(ctx, "/");
          return finalizeReply({
            text: "🧾 <b>Your Orders</b>\n\nYou haven’t placed any orders yet. Browse the catalog to get started.",
            buttons: [
              [
                { label: "📦 Browse Catalog", callbackData: "cat:view:0:" },
                ...(shopUrl ? [{ label: "🛍 Open Shop", webAppUrl: shopUrl }] : []),
              ],
            ],
          });
        }
        const buttons = orders.slice(0, 3).map((o) => [
          { label: `📍 Track ${o.name}`, callbackData: `/track ${o.name}` },
        ]);
        return finalizeReply({
          text: formatOrderListCard(orders, false),
          buttons,
        });
      }

      case "/track": {
        const ref = args[0]?.toUpperCase();
        if (!ref) return finalizeReply({ text: "Usage: <code>/track &lt;SO-REF&gt;</code>" });
        const o = await client.getOrder(ref);
        const trackBtns: Array<Array<CommandButton>> = [];
        if (o.state !== "cancel" && o.payment_state && o.payment_state !== "paid") {
          const stripeMiniApp = buildWebAppUrl(ctx, `/?pay=${encodeURIComponent(o.name)}&method=stripe`);
          trackBtns.push([
            { label: "📱 Pay KHQR", callbackData: `pay:cutluy:${o.name}` },
            stripeMiniApp
              ? { label: "💳 Pay Card", webAppUrl: stripeMiniApp }
              : { label: "💳 Pay Card", callbackData: `pay:stripe:${o.name}` },
          ]);
        }
        if (o.state !== "cancel") {
          trackBtns.push([{ label: `❌ Cancel ${o.name}`, callbackData: `/cancel ${o.name}` }]);
        }
        return finalizeReply({
          text: formatOrderTrackCard(o),
          setPending: null,
          buttons: trackBtns.length > 0 ? trackBtns : undefined,
        });
      }

      case "/cancel": {
        const ref = args[0]?.toUpperCase();
        if (!ref) return finalizeReply({ text: "Usage: <code>/cancel &lt;SO-REF&gt;</code>" });
        const o = await client.cancelOrder(ref);
        return finalizeReply({
          text: `<b>Order Cancelled · ${escHtml(o.name)}</b>\n\nStatus: ${escHtml(o.state.toUpperCase())}\nYour items have been released back to stock.`,
        });
      }

      case "/inquiry":
      case "/quote": {
        const message = args.join(" ").replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim().slice(0, 1500);
        if (!message) {
          return finalizeReply({
            text: [
              "💼 <b>Request Quote / Sales Inquiry</b>",
              "",
              "Tell us what hardware, quantities, or company timeline you need (plus an email if not linked).",
              "Example: <code>25x Phone (4a) Pro for Q2 team rollout, alice@acme.io</code>",
            ].join("\n"),
            setPending: { action: "inquiry" },
            buttons: [[{ label: "❌ Cancel", callbackData: "cb:cancel_prompt" }]],
          });
        }
        if (!client.submitCrmInquiry) {
          return finalizeReply({ text: "⚠️ CRM inquiry capture is temporarily unavailable." });
        }
        const emailMatch = message.match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i);
        const contactName =
          ctx.identity?.name || ctx.firstName || ctx.username || `Telegram ${ctx.chatId}`;
        const created = await client.submitCrmInquiry({
          contactName,
          message,
          telegramChatId: ctx.chatId,
          telegramUsername: ctx.username,
          email: ctx.identity?.email || (emailMatch ? emailMatch[0] : undefined),
        });
        return finalizeReply({
          setPending: null,
          text: [
            "✅ <b>Sales Inquiry Logged</b>",
            "",
            `<b>Reference:</b> <code>${escHtml(created.reference)}</code>`,
            `<b>Summary:</b> ${escHtml(message.slice(0, 140))}`,
            "",
            "Our sales team has received your request in Stockly CRM and will follow up shortly.",
          ].join("\n"),
          buttons: [[{ label: "📦 Browse Catalog", callbackData: "cat:view:0:" }]],
        });
      }

      // ======================== RBAC-PROTECTED STAFF OPERATIONS ========================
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
        if (!isStaff) {
          return finalizeReply({
            text: "🔒 <b>Store Team Only</b>\n\nThis section is reserved for store staff members.\nUse the shortcuts below to browse products or view your orders.",
            buttons: [
              [
                { label: "📦 Browse Catalog", callbackData: "cat:view:0:" },
                { label: "🧾 My Orders", callbackData: "/orders" },
              ],
            ],
            keyboardMode: "customer",
          });
        }

        if (cmd === "/suppliers") {
          if (!hasBotPermission(ctx, "suppliers.read")) return permissionDeniedReply("suppliers.read");
          const sups = await client.listSuppliers();
          return finalizeReply({ text: formatSuppliersCard(sups) });
        }

        if (cmd === "/replenish") {
          if (!hasBotPermission(ctx, "purchasing.receive")) return permissionDeniedReply("purchasing.receive");
          const res = await client.runReplenishment();
          const pos = (res.purchase_orders || []).map(
            (p) => `• <code>${escHtml(p.name)}</code> → ${escHtml(p.supplier_name)} (<b>${money(p.amount_total)}</b>)`
          );
          const erpPurchasing = buildWebAppUrl(ctx, "/purchasing");
          return finalizeReply({
            text:
              res.items_ordered > 0
                ? `🔄 <b>Replenishment Created (${res.items_ordered} SKUs)</b>\n\n${pos.join("\n")}`
                : "🟢 <b>Stock Levels Healthy</b>\n\nNo low-stock orderpoints require replenishment right now.",
            buttons: erpPurchasing ? [[{ label: "📊 Open Purchasing", webAppUrl: erpPurchasing }]] : undefined,
          });
        }

        if (cmd === "/admin") {
          const erpUrl = buildWebAppUrl(ctx, "/");
          const buttons: Array<Array<CommandButton>> = [];
          if (erpUrl) buttons.push([{ label: "📊 Open ERP Console", webAppUrl: erpUrl }]);

          const row1: Array<CommandButton> = [];
          if (hasBotPermission(ctx, "orders.read")) row1.push({ label: "📋 Recent Orders", callbackData: "/admin_orders" });
          if (hasBotPermission(ctx, "inventory.read")) row1.push({ label: "📦 Inventory", callbackData: "/admin_inventory" });
          if (row1.length) buttons.push(row1);

          const row2: Array<CommandButton> = [];
          if (hasBotPermission(ctx, "inventory.read")) row2.push({ label: "⚠️ Low Stock", callbackData: "/admin_lowstock" });
          if (hasBotPermission(ctx, "reports.read")) row2.push({ label: "📈 Daily Sales", callbackData: "/admin_sales" });
          if (row2.length) buttons.push(row2);

          const row3: Array<CommandButton> = [];
          if (hasBotPermission(ctx, "suppliers.read")) row3.push({ label: "🏭 Suppliers", callbackData: "/suppliers" });
          if (hasBotPermission(ctx, "purchasing.receive")) row3.push({ label: "🔄 Replenish", callbackData: "/replenish" });
          if (row3.length) buttons.push(row3);

          const row4: Array<CommandButton> = [];
          if (hasBotPermission(ctx, "reports.read")) row4.push({ label: "📊 Order Stats", callbackData: "/admin_stats" });
          row4.push({ label: "🛍 Switch to Shop", callbackData: "/mode shop" });
          buttons.push(row4);

          return finalizeReply({
            text: "⚙️ <b>Store Operations</b>\n\nChoose an action below (filtered by your assigned permissions):",
            buttons,
            keyboardMode: "admin_ops",
          });
        }

        if (cmd === "/admin_orders" || cmd === "/neworders") {
          if (!hasBotPermission(ctx, "orders.read")) return permissionDeniedReply("orders.read");
          const orders = await client.listOrders();
          const erpOrders = buildWebAppUrl(ctx, "/orders");
          return finalizeReply({
            text: formatOrderListCard(orders, true),
            buttons: erpOrders ? [[{ label: "📊 Manage Orders in ERP", webAppUrl: erpOrders }]] : undefined,
          });
        }

        if (cmd === "/admin_inventory" || cmd === "/inventory") {
          if (!hasBotPermission(ctx, "inventory.read")) return permissionDeniedReply("inventory.read");
          const quants = await client.listQuants();
          const erpInv = buildWebAppUrl(ctx, "/inventory");
          return finalizeReply({
            text: formatAdminQuants(quants),
            buttons: erpInv ? [[{ label: "📦 Open Warehouse Transfers", webAppUrl: erpInv }]] : undefined,
          });
        }

        if (cmd === "/admin_lowstock" || cmd === "/lowstock") {
          if (!hasBotPermission(ctx, "inventory.read")) return permissionDeniedReply("inventory.read");
          const alerts = await client.listLowStock();
          return finalizeReply({
            text: formatLowStockAlerts(alerts),
            buttons:
              alerts.length > 0 && hasBotPermission(ctx, "purchasing.receive")
                ? [[{ label: "🔄 Run Auto-Replenishment Now", callbackData: "/replenish" }]]
                : undefined,
          });
        }

        if (cmd === "/admin_sales" || cmd === "/daily") {
          if (!hasBotPermission(ctx, "reports.read")) return permissionDeniedReply("reports.read");
          const rows = await client.getDailySales();
          const erpReports = buildWebAppUrl(ctx, "/reports");
          return finalizeReply({
            text: formatDailySalesCard(rows),
            buttons: erpReports ? [[{ label: "📈 Open Reports Console", webAppUrl: erpReports }]] : undefined,
          });
        }

        if (!hasBotPermission(ctx, "reports.read")) return permissionDeniedReply("reports.read");
        const stats = await client.getSummary();
        const erpUrl = buildWebAppUrl(ctx, "/");
        return finalizeReply({
          text: formatSummaryStatsCard(stats),
          buttons: [
            ...(erpUrl ? [[{ label: "📊 Open ERP Command Center", webAppUrl: erpUrl }]] : []),
            [
              ...(hasBotPermission(ctx, "orders.read") ? [{ label: "📋 Recent Orders", callbackData: "/admin_orders" }] : []),
              ...(hasBotPermission(ctx, "inventory.read") ? [{ label: "⚠️ Low Stock", callbackData: "/admin_lowstock" }] : []),
            ].filter(Boolean),
          ],
        });
      }

      default:
        return finalizeReply({
          text: "Unknown command. Send /help or use the keyboard shortcuts below.",
          buttons: [
            [
              { label: "📦 Browse Catalog", callbackData: "cat:view:0:" },
              { label: "❓ Help", callbackData: "/help" },
            ],
          ],
        });
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : "Request failed";
    return finalizeReply({ text: `⚠️ <b>ERROR</b>\n${escHtml(message)}` });
  }
}
