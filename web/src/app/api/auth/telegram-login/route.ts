import { NextResponse } from "next/server";

const ORDERS_URL = (process.env.ORDERS_URL || "http://localhost:8000").replace(/\/$/, "");

export async function POST() {
  try {
    const upstream = await fetch(`${ORDERS_URL}/api/auth/telegram-login-request`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      cache: "no-store",
    });
    const data = await upstream.json();
    return NextResponse.json(data, { status: upstream.status });
  } catch (err) {
    return NextResponse.json(
      { error: "telegram_login_unavailable", message: err instanceof Error ? err.message : "Failed" },
      { status: 502 }
    );
  }
}
