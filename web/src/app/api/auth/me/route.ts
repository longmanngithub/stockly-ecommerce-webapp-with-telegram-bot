import { NextResponse } from "next/server";
import {
  clearSessionCookie,
  getServerSession,
  isStaffSessionUser,
  setSessionCookie,
  type SessionPayload,
} from "@/lib/session";

const ORDERS_URL = (process.env.ORDERS_URL || "http://localhost:8000").replace(/\/$/, "");

function sessionNeedsSync(current: SessionPayload["user"], fresh: SessionPayload["user"]): boolean {
  if (
    current.role !== fresh.role ||
    isStaffSessionUser(current) !== isStaffSessionUser(fresh) ||
    current.partner_id !== fresh.partner_id ||
    current.name !== fresh.name ||
    current.onboarding_completed !== fresh.onboarding_completed
  ) {
    return true;
  }
  const curRoles = (current.roles || []).map((r) => r.slug).sort().join(",");
  const freshRoles = (fresh.roles || []).map((r) => r.slug).sort().join(",");
  if (curRoles !== freshRoles) return true;

  const curPerms = (current.permissions || []).slice().sort().join(",");
  const freshPerms = (fresh.permissions || []).slice().sort().join(",");
  return curPerms !== freshPerms;
}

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
      if (upstream.status === 401 || upstream.status === 403) {
        const res = NextResponse.json({ user: null }, { status: 401 });
        clearSessionCookie(res);
        return res;
      }
      // Transient 5xx from upstream: keep the valid signed session cookie intact
      return NextResponse.json({ user: session.user });
    }
    const data = (await upstream.json()) as { user?: SessionPayload["user"] };
    const res = NextResponse.json({ user: data.user });
    if (data.user && sessionNeedsSync(session.user, data.user)) {
      await setSessionCookie(res, {
        ...session,
        user: data.user,
      });
    }
    return res;
  } catch {
    return NextResponse.json({ user: session.user });
  }
}
