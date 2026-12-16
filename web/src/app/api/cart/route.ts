import { cookies } from "next/headers";
import { NextRequest, NextResponse } from "next/server";
import { getServerSession, resolveSecureCookieFlag } from "@/lib/session";

const ORDERS_URL = (process.env.ORDERS_URL || "http://localhost:8000").replace(/\/$/, "");
const GUEST_COOKIE_NAME = "stockly_cart_id";

function generateGuestId(): string {
  return crypto.randomUUID().replace(/-/g, "");
}

function attachGuestCookie(res: NextResponse, guestId: string) {
  const isHttps = resolveSecureCookieFlag();
  res.cookies.set(GUEST_COOKIE_NAME, guestId, {
    httpOnly: true,
    sameSite: "lax",
    secure: isHttps,
    path: "/",
    maxAge: 60 * 60 * 24 * 7,
  });
}

async function resolveCartHeaders(): Promise<{ headers: Record<string, string>; guestId: string; isNewGuest: boolean }> {
  const session = await getServerSession();
  const cookieStore = await cookies();
  let guestId = cookieStore.get(GUEST_COOKIE_NAME)?.value || "";
  let isNewGuest = false;
  if (!/^[A-Za-z0-9_-]{8,64}$/.test(guestId)) {
    guestId = generateGuestId();
    isNewGuest = true;
  }

  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    "X-Cart-Guest-Id": guestId,
  };
  if (session?.token) {
    headers.Authorization = `Bearer ${session.token}`;
  }
  return { headers, guestId, isNewGuest };
}

export async function GET() {
  try {
    const { headers, guestId, isNewGuest } = await resolveCartHeaders();
    const upstream = await fetch(`${ORDERS_URL}/api/cart`, {
      method: "GET",
      headers,
      cache: "no-store",
    });
    const data = await upstream.json();
    const res = NextResponse.json(data, { status: upstream.status });
    if (isNewGuest) attachGuestCookie(res, guestId);
    return res;
  } catch (err) {
    return NextResponse.json(
      { items: [], error: err instanceof Error ? err.message : "Cart unavailable" },
      { status: 502 }
    );
  }
}

export async function PUT(req: NextRequest) {
  try {
    const body = await req.text();
    const { headers, guestId, isNewGuest } = await resolveCartHeaders();
    const upstream = await fetch(`${ORDERS_URL}/api/cart`, {
      method: "PUT",
      headers,
      body,
      cache: "no-store",
    });
    const data = await upstream.json();
    const res = NextResponse.json(data, { status: upstream.status });
    if (isNewGuest) attachGuestCookie(res, guestId);
    return res;
  } catch (err) {
    return NextResponse.json(
      { error: "cart_update_failed", message: err instanceof Error ? err.message : "Failed" },
      { status: 502 }
    );
  }
}

export async function DELETE() {
  try {
    const { headers, guestId, isNewGuest } = await resolveCartHeaders();
    const upstream = await fetch(`${ORDERS_URL}/api/cart`, {
      method: "DELETE",
      headers,
      cache: "no-store",
    });
    const data = await upstream.json();
    const res = NextResponse.json(data, { status: upstream.status });
    if (isNewGuest) attachGuestCookie(res, guestId);
    return res;
  } catch (err) {
    return NextResponse.json(
      { error: "cart_clear_failed", message: err instanceof Error ? err.message : "Failed" },
      { status: 502 }
    );
  }
}
