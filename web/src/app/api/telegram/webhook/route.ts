import { NextRequest, NextResponse } from "next/server";
import crypto from "node:crypto";
import { getIntegrationRuntime } from "@/lib/integrations";

function timingSafeEqualStr(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export async function POST(req: NextRequest) {
  const rt = await getIntegrationRuntime("telegram");
  if (rt?.source === "vault" && !rt.enabled) {
    return NextResponse.json({ error: "telegram_disabled" }, { status: 503 });
  }
  const expectedSecret = ((rt?.secrets?.webhook_secret || process.env.TELEGRAM_WEBHOOK_SECRET) || "").trim();
  if (expectedSecret === "") {
    return NextResponse.json(
      { error: "webhook_secret_not_configured" },
      { status: 503 }
    );
  }

  const provided = (req.headers.get("x-telegram-bot-api-secret-token") || "").trim();
  if (!provided || !timingSafeEqualStr(provided, expectedSecret)) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  const token = ((rt?.secrets?.bot_token || process.env.TELEGRAM_BOT_TOKEN) || "").trim();
  const botUrl = (process.env.BOT_URL || "http://localhost:8090").replace(/\/$/, "");
  const internalSecret = (process.env.INTERNAL_SERVICE_SECRET || "").trim();

  try {
    const update = (await req.json()) as {
      message?: {
        chat?: { id: number | string };
        from?: { username?: string; first_name?: string };
        text?: string;
      };
      callback_query?: {
        id: string;
        from: { id: number | string; username?: string; first_name?: string };
        message?: { chat?: { id: number | string } };
        data?: string;
      };
    };

    const text = update.message?.text || update.callback_query?.data || "";
    const chatId = String(
      update.message?.chat?.id ??
        update.callback_query?.message?.chat?.id ??
        update.callback_query?.from?.id ??
        ""
    );

    if (!text || !chatId) {
      return NextResponse.json({ ok: true });
    }

    const frontendUrl = (process.env.FRONTEND_URL || "").trim().replace(/\/$/, "");
    if (token !== "" && frontendUrl.startsWith("https://") && text.trim().startsWith("/start")) {
      fetch(`https://api.telegram.org/bot${token}/setChatMenuButton`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          chat_id: chatId,
          menu_button: {
            type: "web_app",
            text: "Open Shop",
            web_app: { url: `${frontendUrl}/shop` },
          },
        }),
      }).catch(() => {});
    }

    if (update.callback_query?.id && token !== "") {
      fetch(`https://api.telegram.org/bot${token}/answerCallbackQuery`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ callback_query_id: update.callback_query.id }),
      }).catch(() => {});
    }

    const simRes = await fetch(`${botUrl}/simulate`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(internalSecret ? { "X-Internal-Secret": internalSecret } : {}),
      },
      body: JSON.stringify({
        command: text,
        chat_id: chatId,
        username: update.message?.from?.username || update.callback_query?.from?.username,
        first_name: update.message?.from?.first_name || update.callback_query?.from?.first_name,
      }),
    });

    if (simRes.ok && token !== "") {
      const reply = (await simRes.json()) as {
        text: string;
        parseMode?: "HTML";
        buttons?: Array<
          Array<{ label: string; callbackData?: string; webAppUrl?: string; url?: string }>
        >;
        replyKeyboard?: Array<Array<{ text: string; webAppUrl?: string }>>;
      };
      await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          chat_id: chatId,
          text: reply.text,
          parse_mode: reply.parseMode || "HTML",
          reply_markup: reply.buttons
            ? {
                inline_keyboard: reply.buttons.map((row) =>
                  row.map((b) =>
                    b.webAppUrl
                      ? { text: b.label, web_app: { url: b.webAppUrl } }
                      : b.url
                      ? { text: b.label, url: b.url }
                      : { text: b.label, callback_data: b.callbackData || "noop" }
                  )
                ),
              }
            : undefined,
        }),
      });
      if (reply.replyKeyboard && reply.replyKeyboard.length > 0) {
        await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            chat_id: chatId,
            text: "⌨️ <i>Keyboard shortcuts ready below.</i>",
            parse_mode: "HTML",
            reply_markup: {
              keyboard: reply.replyKeyboard.map((row) =>
                row.map((k) => (k.webAppUrl ? { text: k.text, web_app: { url: k.webAppUrl } } : { text: k.text }))
              ),
              resize_keyboard: true,
              is_persistent: true,
            },
          }),
        });
      }
    }

    return NextResponse.json({ ok: true });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "webhook_error" },
      { status: 500 }
    );
  }
}
