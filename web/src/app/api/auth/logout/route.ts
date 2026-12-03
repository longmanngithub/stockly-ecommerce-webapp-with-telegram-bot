import { NextResponse } from "next/server";
import { clearSessionCookie, getServerSession } from "@/lib/session";

const ORDERS_URL = (process.env.ORDERS_URL || "http://localhost:8000").replace(/\/$/, "");

export async function POST() {
  const session = await getServerSession();
  if (session?.token) {
    try {
      await fetch(`${ORDERS_URL}/api/auth/logout`, {
        method: "POST",
        headers: { Authorization: `Bearer ${session.token}` },
      });
    } catch {
      // Clear local cookie regardless
    }
  }
  const res = NextResponse.json({ logged_out: true });
  clearSessionCookie(res);
  return res;
}
