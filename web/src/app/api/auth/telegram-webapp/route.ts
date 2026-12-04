import { NextRequest, NextResponse } from "next/server";
import { setSessionCookie, type SessionPayload } from "@/lib/session";

const ORDERS_URL = (process.env.ORDERS_URL || "http://localhost:8000").replace(/\/$/, "");

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const upstream = await fetch(`${ORDERS_URL}/api/auth/telegram-webapp`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      cache: "no-store",
    });
    const data = await upstream.json();
    if (!upstream.ok) {
      return NextResponse.json(data, { status: upstream.status });
    }

    const session: SessionPayload = {
      token: data.token,
      user: data.user,
      expires_at: data.expires_at,
    };
    const res = NextResponse.json({ user: data.user, expires_at: data.expires_at });
    await setSessionCookie(res, session);
    return res;
  } catch (err) {
    return NextResponse.json(
      { error: "telegram_webapp_auth_failed", message: err instanceof Error ? err.message : "Failed" },
      { status: 502 }
    );
  }
}
