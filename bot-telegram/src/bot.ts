import { Bot, Context, InlineKeyboard, InputFile, Keyboard, webhookCallback } from "grammy";
import type { StocklyClient, TelegramIdentityDTO } from "./api.js";
import {
  handleBotCommand,
  isAdminChat,
  isHttpsUrl,
  type CommandReply,
  type PendingAction,
} from "./commands.js";

interface ChatSessionState {
  mode: "shop" | "ops";
  pending?: { action: PendingAction; expiresAt: number } | null;
  syncedChromeKey?: string;
}

const CUSTOMER_MENU_COMMANDS = [
  { command: "start", description: "Launch Stockly Shop & menu" },
  { command: "products", description: "Browse hardware catalog" },
  { command: "search", description: "Search products by name or SKU" },
  { command: "orders", description: "View your order history" },
  { command: "track", description: "Track an order (e.g. /track SO00042)" },
  { command: "account", description: "Your auto-authenticated account" },
  { command: "help", description: "Show store help" },
];

const ADMIN_OPS_MENU_COMMANDS = [
  ...CUSTOMER_MENU_COMMANDS,
  { command: "admin", description: "Open Store Management menu" },
  { command: "admin_orders", description: "Latest customer sales orders" },
  { command: "admin_inventory", description: "Warehouse stock ledger" },
  { command: "admin_lowstock", description: "Low-stock orderpoint alerts" },
  { command: "replenish", description: "Run auto-replenishment POs" },
  { command: "admin_stats", description: "30-day revenue & KPI summary" },
  { command: "mode", description: "Toggle Operations / Shop mode" },
];

export { CUSTOMER_MENU_COMMANDS, ADMIN_OPS_MENU_COMMANDS };

function toInlineKeyboard(reply: CommandReply): InlineKeyboard | undefined {
  if (!reply.buttons || reply.buttons.length === 0) return undefined;
  const kb = new InlineKeyboard();
  reply.buttons.forEach((row, idx) => {
    for (const btn of row) {
      if (btn.webAppUrl) {
        kb.webApp(btn.label, btn.webAppUrl);
      } else if (btn.url) {
        kb.url(btn.label, btn.url);
      } else if (btn.callbackData) {
        kb.text(btn.label, btn.callbackData);
      }
    }
    if (idx < reply.buttons!.length - 1) kb.row();
  });
  return kb;
}

function buildPersistentKeyboard(
  mode: "customer" | "admin_ops" | "admin_shop",
  frontendUrl?: string
): Keyboard {
  const kb = new Keyboard().resized().persistent();
  const base = (frontendUrl || "").trim().replace(/\/$/, "");
  const httpsEnabled = isHttpsUrl(base);

  if (mode === "admin_ops") {
    if (httpsEnabled) {
      kb.webApp("📊 Open ERP", `${base}/`).row();
    } else {
      kb.text("📊 Open ERP").row();
    }
    kb.text("📋 Recent Orders").text("📦 Inventory").row();
    kb.text("⚠️ Low Stock").text("🔄 Replenish").row();
    kb.text("📊 KPI Stats").text("🛍 Switch to Shop");
    return kb;
  }

  if (httpsEnabled) {
    kb.webApp("🛍 Open Shop", `${base}/shop`).row();
  }
  kb.text("📦 Browse Catalog").text("🔍 Search").row();
  kb.text("🧾 My Orders").text("📍 Track Order").row();
  kb.text("👤 Account");
  if (mode === "admin_shop") {
    kb.row().text("⚙️ Operations Mode");
  }
  return kb;
}

async function resolvePhotoInput(photoUrl?: string): Promise<InputFile | string | null> {
  if (!photoUrl || photoUrl.trim() === "") return null;
  const trimmed = photoUrl.trim();
  const webBase = (process.env.WEB_URL || "http://web:3000").replace(/\/$/, "");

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
  isStaff: boolean,
  frontendUrl?: string
): Promise<void> {
  if (!ctx.chat) return;
  const chromeKey = `${isStaff ? session.mode : "customer"}|${frontendUrl || ""}`;
  if (session.syncedChromeKey === chromeKey) return;
  session.syncedChromeKey = chromeKey;

  const commands = isStaff && session.mode === "ops" ? ADMIN_OPS_MENU_COMMANDS : CUSTOMER_MENU_COMMANDS;
  try {
    await ctx.api.setMyCommands(commands, {
      scope: { type: "chat", chat_id: ctx.chat.id },
    });
  } catch {
    // non-fatal
  }

  if (isHttpsUrl(frontendUrl)) {
    const base = frontendUrl!.trim().replace(/\/$/, "");
    const targetUrl = isStaff && session.mode === "ops" ? `${base}/` : `${base}/shop`;
    const buttonText = isStaff && session.mode === "ops" ? "Open ERP" : "Open Shop";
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
  adminChatIds: string[],
  frontendUrl = process.env.FRONTEND_URL || "http://localhost:3000"
): Bot {
  const bot = new Bot(token);
  const sessions = new Map<string, ChatSessionState>();

  async function resolveIdentity(chatId: string): Promise<TelegramIdentityDTO | undefined> {
    if (!client.getTelegramIdentity) return undefined;
    try {
      return await client.getTelegramIdentity(chatId);
    } catch {
      return undefined;
    }
  }

  function getSession(chatId: string, isStaff: boolean): ChatSessionState {
    let s = sessions.get(chatId);
    if (!s) {
      s = { mode: isStaff ? "ops" : "shop" };
      sessions.set(chatId, s);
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
    const markup = forceReplyKeyboard ?? inlineKb;
    const photo = await resolvePhotoInput(reply.photoUrl);

    if (photo) {
      try {
        await ctx.replyWithPhoto(photo, {
          caption: reply.text,
          parse_mode: "HTML",
          reply_markup: inlineKb ?? markup,
        });
        if (forceReplyKeyboard && inlineKb) {
          // Attach updated persistent keyboard softly if both inline and reply keyboard changed
          await ctx.reply("⌨️ <i>Keyboard shortcuts updated.</i>", {
            parse_mode: "HTML",
            reply_markup: forceReplyKeyboard,
          });
        }
        return;
      } catch {
        // Fallback to clean text reply
      }
    }

    await ctx.reply(reply.text, {
      parse_mode: "HTML",
      reply_markup: inlineKb ?? markup,
    });
    if (forceReplyKeyboard && inlineKb) {
      await ctx.reply("⌨️ <i>Keyboard shortcuts ready below.</i>", {
        parse_mode: "HTML",
        reply_markup: forceReplyKeyboard,
      });
    }
  }

  bot.on("message:text", async (ctx) => {
    const chatId = String(ctx.chat.id);
    const identity = await resolveIdentity(chatId);
    const isStaff = isAdminChat(chatId, adminChatIds) || Boolean(identity?.is_staff);
    const session = getSession(chatId, isStaff);

    const reply = await handleBotCommand(
      ctx.message.text,
      {
        chatId,
        username: ctx.from?.username,
        firstName: ctx.from?.first_name,
        adminChatIds,
        frontendUrl,
        mode: session.mode,
        identity,
        pendingState: session.pending,
      },
      client
    );

    const prevMode = session.mode;
    applySessionUpdates(session, reply);
    await syncChatChrome(ctx, session, isStaff, frontendUrl);

    const shouldAttachReplyKb =
      Boolean(reply.keyboardMode) || prevMode !== session.mode || ctx.message.text.trim().startsWith("/start");
    const replyKb = shouldAttachReplyKb
      ? buildPersistentKeyboard(
          reply.keyboardMode || (isStaff ? (session.mode === "ops" ? "admin_ops" : "admin_shop") : "customer"),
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

    const identity = await resolveIdentity(chatId);
    const isStaff = isAdminChat(chatId, adminChatIds) || Boolean(identity?.is_staff);
    const session = getSession(chatId, isStaff);

    const reply = await handleBotCommand(
      data,
      {
        chatId,
        username: ctx.from.username,
        firstName: ctx.from.first_name,
        adminChatIds,
        frontendUrl,
        mode: session.mode,
        identity,
        pendingState: session.pending,
      },
      client
    );

    applySessionUpdates(session, reply);
    await syncChatChrome(ctx, session, isStaff, frontendUrl);
    await ctx.answerCallbackQuery();

    const inlineKb = toInlineKeyboard(reply);
    const replyKb = reply.keyboardMode
      ? buildPersistentKeyboard(reply.keyboardMode, frontendUrl)
      : undefined;

    if (reply.editInPlace) {
      const photo = await resolvePhotoInput(reply.photoUrl);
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
        // Fall through to clean reply if message media type cannot transition in place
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
