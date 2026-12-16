import { cookies } from "next/headers";
import { NextResponse } from "next/server";

export const SESSION_COOKIE_NAME = "stockly_session";

export type UserRoleName =
  | "super_admin"
  | "admin"
  | "sales_manager"
  | "salesman"
  | "inventory_manager"
  | "inventory_user"
  | "purchasing_manager"
  | "viewer"
  | "customer";

export interface SessionPayload {
  token: string;
  user: {
    id: number;
    name: string;
    email: string;
    role: UserRoleName;
    is_staff?: boolean;
    roles?: Array<{ id: number; slug: string; name?: string; color?: string; is_system?: boolean }>;
    permissions?: string[];
    partner_id?: number | null;
    avatar_url?: string | null;
    onboarding_completed?: boolean;
  };
  expires_at?: string;
}

declare global {
  var __stocklyDevCookieSecret: string | undefined;
}

function getCookieSecret(): string {
  const configured = (
    process.env.AUTH_COOKIE_SECRET ||
    process.env.INTERNAL_SERVICE_SECRET ||
    ""
  ).trim();
  if (configured) {
    return configured;
  }
  if (process.env.NODE_ENV === "production") {
    throw new Error("AUTH_COOKIE_SECRET or INTERNAL_SERVICE_SECRET must be configured in production.");
  }
  if (!globalThis.__stocklyDevCookieSecret) {
    globalThis.__stocklyDevCookieSecret = `${crypto.randomUUID()}-${crypto.randomUUID()}`;
  }
  return globalThis.__stocklyDevCookieSecret;
}

async function signValue(payloadB64: string): Promise<string> {
  const keyData = new TextEncoder().encode(getCookieSecret());
  const key = await crypto.subtle.importKey(
    "raw",
    keyData,
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const sig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(payloadB64));
  return Buffer.from(sig).toString("base64url");
}

function constantTimeEq(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

function compactSession(session: SessionPayload): SessionPayload {
  const u = session.user;
  return {
    token: session.token,
    expires_at: session.expires_at,
    user: {
      id: u.id,
      name: u.name,
      email: u.email,
      role: u.role,
      is_staff: Boolean(u.is_staff || isStaffSessionUser(u)),
      roles: Array.isArray(u.roles)
        ? u.roles.map((r) => ({ id: r.id, slug: r.slug }))
        : undefined,
      permissions: Array.isArray(u.permissions) ? u.permissions : undefined,
      partner_id: u.partner_id ?? null,
      onboarding_completed: u.onboarding_completed,
    },
  };
}

export async function encodeSession(session: SessionPayload): Promise<string> {
  const b64 = Buffer.from(JSON.stringify(compactSession(session)), "utf8").toString("base64url");
  const sig = await signValue(b64);
  return `${b64}.${sig}`;
}

export async function decodeSession(raw: string | undefined | null): Promise<SessionPayload | null> {
  if (!raw || !raw.includes(".")) return null;
  const [b64, sig] = raw.split(".");
  if (!b64 || !sig) return null;
  const expected = await signValue(b64);
  if (!constantTimeEq(sig, expected)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(b64, "base64url").toString("utf8")) as SessionPayload;
    if (!parsed?.token || !parsed?.user?.role) return null;
    if (parsed.expires_at && Date.parse(parsed.expires_at) <= Date.now()) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export async function getServerSession(): Promise<SessionPayload | null> {
  const store = await cookies();
  return decodeSession(store.get(SESSION_COOKIE_NAME)?.value);
}

export function resolveSecureCookieFlag(): boolean {
  if (process.env.SESSION_COOKIE_SECURE === "true") return true;
  if (process.env.SESSION_COOKIE_SECURE === "false") return false;
  return (process.env.FRONTEND_URL || "").startsWith("https://");
}

export async function setSessionCookie(res: NextResponse, session: SessionPayload): Promise<void> {
  const value = await encodeSession(session);
  const isHttps = resolveSecureCookieFlag();
  res.cookies.set(SESSION_COOKIE_NAME, value, {
    httpOnly: true,
    sameSite: "lax",
    secure: isHttps,
    path: "/",
    maxAge: 60 * 60 * 24,
  });
}

export function clearSessionCookie(res: NextResponse): void {
  const isHttps = resolveSecureCookieFlag();
  res.cookies.set(SESSION_COOKIE_NAME, "", {
    httpOnly: true,
    sameSite: "lax",
    secure: isHttps,
    path: "/",
    maxAge: 0,
  });
}

export function isStaffRole(role: string | undefined): boolean {
  return Boolean(role && role !== "customer");
}

export function isStaffSessionUser(user?: SessionPayload["user"] | null): boolean {
  if (!user) return false;
  if (user.is_staff === true) return true;
  if (isStaffRole(user.role)) return true;
  return Boolean(user.roles?.some((r) => r.slug && r.slug !== "customer"));
}

export function isSuperAdminSessionUser(user?: SessionPayload["user"] | null): boolean {
  if (!user) return false;
  if (user.role === "super_admin") return true;
  return Boolean(user.roles?.some((r) => r.slug === "super_admin"));
}
