import { Bot, InlineKeyboard, webhookCallback } from "grammy";
import type { StocklyClient } from "./api.js";
import { handleBotCommand, type CommandReply } from "./commands.js";

function toInlineKeyboard(reply: CommandReply): InlineKeyboard | undefined {
  if (!reply.buttons || reply.buttons.length === 0) return undefined;
  const kb = new InlineKeyboard();
  reply.buttons.forEach((row, idx) => {
    for (const btn of row) {
      kb.text(btn.label, btn.callbackData);
    }
    if (idx < reply.buttons!.length - 1) kb.row();
  });
  return kb;
}

export function createStocklyBot(
  token: string,
  client: StocklyClient,
  adminChatIds: string[]
): Bot {
  const bot = new Bot(token);

  bot.on("message:text", async (ctx) => {
    const reply = await handleBotCommand(
      ctx.message.text,
      {
        chatId: String(ctx.chat.id),
        username: ctx.from?.username,
        firstName: ctx.from?.first_name,
        adminChatIds,
      },
      client
    );
    await ctx.reply(reply.text, {
      reply_markup: toInlineKeyboard(reply),
    });
  });

  bot.on("callback_query:data", async (ctx) => {
    const reply = await handleBotCommand(
      ctx.callbackQuery.data,
      {
        chatId: String(ctx.chat?.id ?? ctx.from.id),
        username: ctx.from.username,
        firstName: ctx.from.first_name,
        adminChatIds,
      },
      client
    );
    await ctx.answerCallbackQuery();
    await ctx.reply(reply.text, {
      reply_markup: toInlineKeyboard(reply),
    });
  });

  return bot;
}

export function createTelegramWebhook(
  token: string,
  client: StocklyClient,
  adminChatIds: string[]
) {
  const bot = createStocklyBot(token, client, adminChatIds);
  return webhookCallback(bot, "std/http");
}
