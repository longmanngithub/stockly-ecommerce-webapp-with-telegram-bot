import { NextRequest, NextResponse } from "next/server";
import { setSessionCookie, type SessionPayload } from "@/lib/session";

const ORDERS_URL = (process.env.ORDERS_URL || "http://localhost:8000").replace(/\/$/, "");

export async function GET(req: NextRequest) {
  const token = req.nextUrl.searchParams.get("token") || "";
  try {
    const upstream = await fetch(
      `${ORDERS_URL}/api/auth/invitations/verify?token=${encodeURIComponent(token)}`,
      { cache: "no-store" }
    );
    const data = await upstream.json();
    return NextResponse.json(data, { status: upstream.status });
  } catch (err) {
    return NextResponse.json(
      { error: "verify_failed", message: err instanceof Error ? err.message : "Failed" },
      { status: 502 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const upstream = await fetch(`${ORDERS_URL}/api/auth/invitations/accept`, {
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
      { error: "accept_failed", message: err instanceof Error ? err.message : "Failed" },
      { status: 502 }
    );
  }
}
