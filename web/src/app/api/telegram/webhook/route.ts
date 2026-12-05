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
    const rawBody = await req.text();
    const res = await fetch(`${botUrl}/webhook`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(internalSecret ? { "X-Internal-Secret": internalSecret } : {}),
        ...(token ? { "X-Telegram-Bot-Token": token } : {}),
      },
      body: rawBody,
      cache: "no-store",
    });

    if (!res.ok) {
      const detail = await res.text().catch(() => "");
      return NextResponse.json(
        { error: "bot_webhook_failed", detail: detail.slice(0, 300) },
        { status: res.status >= 500 ? 502 : res.status }
      );
    }

    return NextResponse.json({ ok: true });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "webhook_error" },
      { status: 500 }
    );
  }
}
