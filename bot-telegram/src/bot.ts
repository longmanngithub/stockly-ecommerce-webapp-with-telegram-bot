import { Bot, Context, InlineKeyboard, InputFile, Keyboard, webhookCallback } from "grammy";
import QRCode from "qrcode";
import type { StocklyClient, TelegramIdentityDTO } from "./api.js";
import {
  handleBotCommand,
  isHttpsUrl,
  type CommandReply,
  type PendingAction,
} from "./commands.js";

interface ChatSessionState {
  mode: "shop" | "ops";
  wasStaff: boolean;
  pending?: { action: PendingAction; expiresAt: number } | null;
  syncedChromeKey?: string;
}

const DEFAULT_CUSTOMER_IDENTITY: TelegramIdentityDTO = {
  linked: false,
  is_staff: false,
  role: "customer",
  roles: ["customer"],
  permissions: ["catalog.read"],
  orders_count: 0,
};

const CUSTOMER_MENU_COMMANDS = [
  { command: "start", description: "Launch Stockly Shop & menu" },
  { command: "products", description: "Browse hardware catalog" },
  { command: "search", description: "Search products by name or SKU" },
  { command: "orders", description: "View your order history" },
  { command: "track", description: "Track an order (e.g. /track SO00042)" },
  { command: "inquiry", description: "Request a bulk quote or B2B sales callback" },
  { command: "account", description: "Your auto-authenticated account" },
  { command: "help", description: "Show store help" },
];

function getMenuCommandsForIdentity(identity: TelegramIdentityDTO, mode: "shop" | "ops") {
  if (!identity.is_staff || mode !== "ops") {
    return CUSTOMER_MENU_COMMANDS;
  }
  const cmds = [...CUSTOMER_MENU_COMMANDS, { command: "admin", description: "Open Store Management menu" }];
  const has = (p: string) =>
    identity.role === "super_admin" ||
    identity.roles.includes("super_admin") ||
    identity.permissions.includes(p);
  if (has("orders.read")) cmds.push({ command: "admin_orders", description: "Latest sales orders" });
  if (has("inventory.read")) {
    cmds.push({ command: "admin_inventory", description: "Warehouse stock ledger" });
    cmds.push({ command: "admin_lowstock", description: "Low-stock orderpoint alerts" });
  }
  if (has("purchasing.receive")) cmds.push({ command: "replenish", description: "Run auto-replenishment POs" });
  if (has("reports.read")) cmds.push({ command: "admin_stats", description: "30-day revenue & KPI summary" });
  cmds.push({ command: "mode", description: "Toggle Operations / Shop mode" });
  return cmds;
}

export { CUSTOMER_MENU_COMMANDS };

function toInlineKeyboard(reply: CommandReply): InlineKeyboard | undefined {
  if (!reply.buttons || reply.buttons.length === 0) return undefined;
  const kb = new InlineKeyboard();
  let addedAny = false;
  reply.buttons.forEach((row, idx) => {
    if (row.length === 0) return;
    for (const btn of row) {
      if (btn.webAppUrl) {
        kb.webApp(btn.label, btn.webAppUrl);
        addedAny = true;
      } else if (btn.url) {
        kb.url(btn.label, btn.url);
        addedAny = true;
      } else if (btn.callbackData) {
        kb.text(btn.label, btn.callbackData);
        addedAny = true;
      }
    }
    if (idx < reply.buttons!.length - 1) kb.row();
  });
  return addedAny ? kb : undefined;
}

function buildPersistentKeyboard(
  mode: "customer" | "admin_ops" | "admin_shop",
  identity: TelegramIdentityDTO,
  frontendUrl?: string
): Keyboard {
  const kb = new Keyboard().resized().persistent();
  const base = (frontendUrl || "").trim().replace(/\/$/, "");
  const httpsEnabled = isHttpsUrl(base);
  const has = (p: string) =>
    identity.role === "super_admin" ||
    identity.roles.includes("super_admin") ||
    identity.permissions.includes(p);

  if (mode === "admin_ops" && identity.is_staff) {
    if (httpsEnabled) {
      kb.webApp("📊 Open ERP", `${base}/dashboard`).row();
    } else if (has("reports.read")) {
      kb.text("📊 Open ERP").row();
    }

    const row1: string[] = [];
    if (has("orders.read")) row1.push("📋 Recent Orders");
    if (has("inventory.read")) row1.push("📦 Inventory");
    if (row1.length) {
      row1.forEach((lbl) => kb.text(lbl));
      kb.row();
    }

    const row2: string[] = [];
    if (has("inventory.read")) row2.push("⚠️ Low Stock");
    if (has("purchasing.receive")) row2.push("🔄 Replenish");
    if (row2.length) {
      row2.forEach((lbl) => kb.text(lbl));
      kb.row();
    }

    if (has("reports.read")) kb.text("📊 KPI Stats");
    kb.text("🛍 Switch to Shop");
    return kb;
  }

  if (httpsEnabled) {
    kb.webApp("🛍 Open Shop", `${base}/`).row();
  }
  kb.text("📦 Browse Catalog").text("🔍 Search").row();
  kb.text("🧾 My Orders").text("📍 Track Order").row();
  kb.text("💼 Request Quote").text("👤 Account");
  if (identity.is_staff && mode === "admin_shop") {
    kb.row().text("⚙️ Operations Mode");
  }
  return kb;
}

async function resolvePhotoInput(photoUrl?: string, frontendUrl?: string): Promise<InputFile | string | null> {
  if (!photoUrl || photoUrl.trim() === "") return null;
  const trimmed = photoUrl.trim();
  const webBase = (process.env.WEB_URL || frontendUrl || process.env.FRONTEND_URL || "http://web:3000").replace(/\/$/, "");

  const targetUrl = trimmed.startsWith("http://") || trimmed.startsWith("https://")
    ? trimmed
    : `${webBase}${trimmed.startsWith("/") ? trimmed : `/${trimmed}`}`;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 4000);
  try {
    const res = await fetch(targetUrl, { signal: controller.signal });
    const contentType = res.headers.get("content-type") || "";
    if (!res.ok || !contentType.startsWith("image/")) {
      return null;
    }
    const buf = new Uint8Array(await res.arrayBuffer());
    const ext = contentType.includes("png") ? "png" : contentType.includes("webp") ? "webp" : "jpg";
    return new InputFile(buf, `product.${ext}`);
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function syncChatChrome(
  ctx: Context,
  session: ChatSessionState,
  identity: TelegramIdentityDTO,
  frontendUrl?: string
): Promise<void> {
  if (!ctx.chat) return;
  const permsKey = identity.permissions.slice().sort().join(",");
  const chromeKey = `${identity.is_staff ? session.mode : "customer"}|${identity.role}|${permsKey}|${frontendUrl || ""}`;
  if (session.syncedChromeKey === chromeKey) return;
  session.syncedChromeKey = chromeKey;

  const commands = getMenuCommandsForIdentity(identity, session.mode);
  try {
    await ctx.api.setMyCommands(commands, {
      scope: { type: "chat", chat_id: ctx.chat.id },
    });
  } catch {
    // non-fatal
  }

  if (isHttpsUrl(frontendUrl)) {
    const base = frontendUrl!.trim().replace(/\/$/, "");
    const targetUrl = identity.is_staff && session.mode === "ops" ? `${base}/dashboard` : `${base}/`;
    const buttonText = identity.is_staff && session.mode === "ops" ? "Open ERP" : "Open Shop";
    try {
      await ctx.api.setChatMenuButton({
        chat_id: ctx.chat.id,
        menu_button: {
          type: "web_app",
          text: buttonText,
          web_app: { url: targetUrl },
        },
      });
    } catch {
      // non-fatal
    }
  }
}

export function createStocklyBot(
  token: string,
  client: StocklyClient,
  _unusedAdminChatIds: string[] = [],
  frontendUrl = process.env.FRONTEND_URL || "http://localhost:3000"
): Bot {
  const bot = new Bot(token);
  const sessions = new Map<string, ChatSessionState>();

  async function resolveIdentity(chatId: string): Promise<TelegramIdentityDTO> {
    if (!client.getTelegramIdentity) return DEFAULT_CUSTOMER_IDENTITY;
    try {
      return await client.getTelegramIdentity(chatId);
    } catch {
      return DEFAULT_CUSTOMER_IDENTITY;
    }
  }

  function getSession(chatId: string, identity: TelegramIdentityDTO): ChatSessionState {
    let s = sessions.get(chatId);
    if (!s) {
      s = { mode: identity.is_staff ? "ops" : "shop", wasStaff: identity.is_staff };
      sessions.set(chatId, s);
    } else if (identity.is_staff && !s.wasStaff) {
      // Automatically promote chat into Operations mode when user gains a staff role
      s.mode = "ops";
      s.wasStaff = true;
      s.syncedChromeKey = undefined;
    } else if (!identity.is_staff) {
      s.wasStaff = false;
      s.mode = "shop";
    }
    return s;
  }

  function applySessionUpdates(session: ChatSessionState, reply: CommandReply): void {
    if (reply.keyboardMode === "admin_shop") session.mode = "shop";
    else if (reply.keyboardMode === "admin_ops") session.mode = "ops";

    if (reply.setPending === null) {
      session.pending = null;
    } else if (reply.setPending) {
      session.pending = {
        action: reply.setPending.action,
        expiresAt: Date.now() + 5 * 60 * 1000,
      };
    }
  }

  async function sendReplyMessage(ctx: Context, reply: CommandReply, forceReplyKeyboard?: Keyboard): Promise<void> {
    const inlineKb = toInlineKeyboard(reply);
    let photo: InputFile | string | null = null;
    if (reply.qrString) {
      try {
        const png = await QRCode.toBuffer(reply.qrString, {
          width: 420,
          margin: 2,
          color: { dark: "#000000", light: "#FFFFFF" },
        });
        photo = new InputFile(png, "khqr.png");
      } catch {
        photo = null;
      }
    }
    if (!photo) {
      photo = await resolvePhotoInput(reply.photoUrl, frontendUrl);
    }

    if (photo) {
      try {
        await ctx.replyWithPhoto(photo, {
          caption: reply.text,
          parse_mode: "HTML",
          reply_markup: inlineKb ?? forceReplyKeyboard,
        });
        return;
      } catch {
        // Fallback to clean text reply
      }
    }

    // Prefer the persistent reply keyboard when explicitly requested without essential action buttons,
    // avoiding noisy follow-up "Keyboard shortcuts ready below" messages.
    const replyMarkup = forceReplyKeyboard ?? inlineKb;
    await ctx.reply(reply.text, {
      parse_mode: "HTML",
      reply_markup: replyMarkup,
    });
  }

  bot.on("message:text", async (ctx) => {
    const chatId = String(ctx.chat.id);
    let identity = await resolveIdentity(chatId);
    let session = getSession(chatId, identity);

    const reply = await handleBotCommand(
      ctx.message.text,
      {
        chatId,
        username: ctx.from?.username,
        firstName: ctx.from?.first_name,
        frontendUrl,
        mode: session.mode,
        identity,
        pendingState: session.pending,
      },
      client
    );

    if (ctx.message.text.trim().toLowerCase().startsWith("/link")) {
      identity = await resolveIdentity(chatId);
      session = getSession(chatId, identity);
      session.syncedChromeKey = undefined;
    }

    const prevMode = session.mode;
    applySessionUpdates(session, reply);
    await syncChatChrome(ctx, session, identity, frontendUrl);

    const trimmedText = ctx.message.text.trim();
    const isDeepLinkPrompt =
      trimmedText.startsWith("/start login_") || trimmedText.startsWith("/start invite_");
    const shouldAttachReplyKb =
      !isDeepLinkPrompt &&
      (Boolean(reply.keyboardMode && (trimmedText.startsWith("/start") || trimmedText.toLowerCase().startsWith("/mode") || trimmedText.toLowerCase().startsWith("/link"))) ||
        prevMode !== session.mode);
    const replyKb = shouldAttachReplyKb
      ? buildPersistentKeyboard(
          reply.keyboardMode || (identity.is_staff ? (session.mode === "ops" ? "admin_ops" : "admin_shop") : "customer"),
          identity,
          frontendUrl
        )
      : undefined;

    await sendReplyMessage(ctx, reply, replyKb);
  });

  bot.on("callback_query:data", async (ctx) => {
    const chatId = String(ctx.chat?.id ?? ctx.from.id);
    const data = ctx.callbackQuery.data;

    if (data === "noop") {
      await ctx.answerCallbackQuery();
      return;
    }

    let identity = await resolveIdentity(chatId);
    const session = getSession(chatId, identity);

    const reply = await handleBotCommand(
      data,
      {
        chatId,
        username: ctx.from.username,
        firstName: ctx.from.first_name,
        frontendUrl,
        mode: session.mode,
        identity,
        pendingState: session.pending,
      },
      client
    );

    // If user just accepted a staff invite, re-fetch updated roles & permissions immediately
    if (data.startsWith("tginvite:accept:") && reply.keyboardMode === "admin_ops") {
      identity = await resolveIdentity(chatId);
      session.syncedChromeKey = undefined;
    }

    applySessionUpdates(session, reply);
    await syncChatChrome(ctx, session, identity, frontendUrl);
    await ctx.answerCallbackQuery();

    const inlineKb = toInlineKeyboard(reply);
    const replyKb = reply.keyboardMode
      ? buildPersistentKeyboard(reply.keyboardMode, identity, frontendUrl)
      : undefined;

    if (reply.editInPlace) {
      const photo = await resolvePhotoInput(reply.photoUrl, frontendUrl);
      try {
        if (photo && ctx.callbackQuery.message && "photo" in ctx.callbackQuery.message) {
          await ctx.editMessageMedia(
            {
              type: "photo",
              media: photo,
              caption: reply.text,
              parse_mode: "HTML",
            },
            { reply_markup: inlineKb }
          );
          return;
        }
        if (!photo && ctx.callbackQuery.message && "text" in ctx.callbackQuery.message) {
          await ctx.editMessageText(reply.text, {
            parse_mode: "HTML",
            reply_markup: inlineKb,
          });
          return;
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : "";
        if (msg.includes("message is not modified")) {
          return;
        }
      }
    }

    await sendReplyMessage(ctx, reply, replyKb);
  });

  return bot;
}

export function createTelegramWebhook(
  token: string,
  client: StocklyClient,
  adminChatIds: string[],
  frontendUrl = process.env.FRONTEND_URL || "http://localhost:3000"
) {
  const bot = createStocklyBot(token, client, adminChatIds, frontendUrl);
  return webhookCallback(bot, "std/http");
}
