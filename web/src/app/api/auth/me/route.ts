import { NextResponse } from "next/server";
import { clearSessionCookie, getServerSession } from "@/lib/session";

const ORDERS_URL = (process.env.ORDERS_URL || "http://localhost:8000").replace(/\/$/, "");

export async function GET() {
  const session = await getServerSession();
  if (!session) {
    return NextResponse.json({ user: null }, { status: 401 });
  }

  try {
    const upstream = await fetch(`${ORDERS_URL}/api/auth/me`, {
      headers: { Authorization: `Bearer ${session.token}` },
      cache: "no-store",
    });
    if (!upstream.ok) {
      const res = NextResponse.json({ user: null }, { status: 401 });
      clearSessionCookie(res);
      return res;
    }
    const data = await upstream.json();
    return NextResponse.json({ user: data.user });
  } catch {
    return NextResponse.json({ user: session.user });
  }
}
