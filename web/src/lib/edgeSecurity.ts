export const SESSION_COOKIE_NAME = "stockly_session";

export interface EdgeSessionUser {
  id: number;
  name: string;
  email: string;
  role: string;
  is_staff?: boolean;
  roles?: Array<{ id: number; slug: string }>;
}

export interface EdgeSessionPayload {
  token: string;
  user: EdgeSessionUser;
  expires_at?: string;
}

const WEBHOOK_EXEMPT_PREFIXES = [
  "/api/webhooks/stripe",
  "/api/webhooks/cutluy",
  "/api/telegram/webhook",
];

function getConfiguredCookieSecret(): string {
  return (
    process.env.AUTH_COOKIE_SECRET ||
    process.env.INTERNAL_SERVICE_SECRET ||
    ""
  ).trim();
}

export function hasConfiguredEdgeSecret(): boolean {
  return getConfiguredCookieSecret() !== "";
}

function base64UrlToBytes(b64url: string): Uint8Array {
  const normalized = b64url.replace(/-/g, "+").replace(/_/g, "/");
  const padded = normalized + "=".repeat((4 - (normalized.length % 4)) % 4);
  const bin = atob(padded);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i += 1) {
    out[i] = bin.charCodeAt(i);
  }
  return out;
}

function bytesToBase64Url(bytes: Uint8Array): string {
  let bin = "";
  for (let i = 0; i < bytes.length; i += 1) {
    bin += String.fromCharCode(bytes[i]);
  }
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function constantTimeEq(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

export async function decodeEdgeSession(raw: string | undefined | null): Promise<EdgeSessionPayload | null> {
  const secret = getConfiguredCookieSecret();
  if (!secret || !raw || !raw.includes(".")) return null;
  const parts = raw.split(".");
  if (parts.length !== 2) return null;
  const [b64, sig] = parts;
  if (!b64 || !sig) return null;

  try {
    const key = await crypto.subtle.importKey(
      "raw",
      new TextEncoder().encode(secret),
      { name: "HMAC", hash: "SHA-256" },
      false,
      ["sign"]
    );
    const expectedSigBytes = await crypto.subtle.sign(
      "HMAC",
      key,
      new TextEncoder().encode(b64)
    );
    const expectedSig = bytesToBase64Url(new Uint8Array(expectedSigBytes));
    if (!constantTimeEq(sig, expectedSig)) return null;

    const jsonStr = new TextDecoder().decode(base64UrlToBytes(b64));
    const parsed = JSON.parse(jsonStr) as EdgeSessionPayload;
    if (!parsed?.token || !parsed?.user?.role) return null;
    if (parsed.expires_at && Date.parse(parsed.expires_at) <= Date.now()) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function isSuperAdminEdgeUser(user?: EdgeSessionUser | null): boolean {
  if (!user) return false;
  if (user.role === "super_admin") return true;
  return Boolean(user.roles?.some((r) => r.slug === "super_admin"));
}

function normalizeHostHeader(value: string | null): string {
  return (value || "").split(",")[0].trim().toLowerCase();
}

function extractUrlHost(urlStr: string | null): string | null {
  if (!urlStr) return null;
  try {
    return new URL(urlStr).host.toLowerCase();
  } catch {
    return null;
  }
}

export function verifySameOriginMutation(req: {
  method: string;
  pathname: string;
  headers: Headers;
}): { ok: boolean; reason?: string } {
  const method = req.method.toUpperCase();
  if (method === "GET" || method === "HEAD" || method === "OPTIONS") {
    return { ok: true };
  }

  if (WEBHOOK_EXEMPT_PREFIXES.some((prefix) => req.pathname.startsWith(prefix))) {
    return { ok: true };
  }

  const secFetchSite = (req.headers.get("sec-fetch-site") || "").trim().toLowerCase();
  if (secFetchSite === "cross-site") {
    return { ok: false, reason: "cross_site_fetch_rejected" };
  }

  const allowedHosts = new Set<string>();
  const host = normalizeHostHeader(req.headers.get("host"));
  if (host) allowedHosts.add(host);
  const fwdHost = normalizeHostHeader(req.headers.get("x-forwarded-host"));
  if (fwdHost) allowedHosts.add(fwdHost);
  const frontendHost = extractUrlHost(process.env.FRONTEND_URL || null);
  if (frontendHost) allowedHosts.add(frontendHost);

  const originHeader = req.headers.get("origin");
  if (originHeader) {
    const originHost = extractUrlHost(originHeader);
    if (!originHost || (allowedHosts.size > 0 && !allowedHosts.has(originHost))) {
      return { ok: false, reason: "origin_host_mismatch" };
    }
    return { ok: true };
  }

  const refererHeader = req.headers.get("referer");
  if (refererHeader) {
    const refererHost = extractUrlHost(refererHeader);
    if (!refererHost || (allowedHosts.size > 0 && !allowedHosts.has(refererHost))) {
      return { ok: false, reason: "referer_host_mismatch" };
    }
  }

  return { ok: true };
}

interface RateBucket {
  count: number;
  windowStart: number;
}

const RATE_WINDOW_MS = 60_000;
const MAX_BUCKETS = 5000;
const rateBuckets = new Map<string, RateBucket>();

export function resolveEdgeRateLimit(pathname: string, method: string): { bucket: string; limit: number } {
  if (pathname.startsWith("/api/auth/")) {
    return { bucket: "auth", limit: 30 };
  }
  if (pathname.startsWith("/api/uploads") && method.toUpperCase() === "POST") {
    return { bucket: "uploads", limit: 20 };
  }
  if (pathname.startsWith("/api/crm/inquiry")) {
    return { bucket: "inquiry", limit: 10 };
  }
  if (pathname.startsWith("/api/openapi/")) {
    return { bucket: "openapi", limit: 30 };
  }
  return { bucket: "api", limit: 180 };
}

export function checkEdgeRateLimit(
  clientKey: string,
  pathname: string,
  method: string,
  nowMs = Date.now()
): { allowed: boolean; limit: number; remaining: number; retryAfterSec: number } {
  const { bucket, limit } = resolveEdgeRateLimit(pathname, method);
  const key = `${bucket}:${clientKey}`;

  if (rateBuckets.size > MAX_BUCKETS) {
    for (const [k, b] of rateBuckets.entries()) {
      if (nowMs - b.windowStart >= RATE_WINDOW_MS * 5) {
        rateBuckets.delete(k);
      }
    }
    if (rateBuckets.size > MAX_BUCKETS) {
      rateBuckets.clear();
    }
  }

  let entry = rateBuckets.get(key);
  if (!entry || nowMs - entry.windowStart >= RATE_WINDOW_MS) {
    entry = { count: 1, windowStart: nowMs };
    rateBuckets.set(key, entry);
    return { allowed: true, limit, remaining: Math.max(0, limit - 1), retryAfterSec: 0 };
  }

  entry.count += 1;
  if (entry.count > limit) {
    const retryAfterSec = Math.max(1, Math.ceil((entry.windowStart + RATE_WINDOW_MS - nowMs) / 1000));
    return { allowed: false, limit, remaining: 0, retryAfterSec };
  }

  return {
    allowed: true,
    limit,
    remaining: Math.max(0, limit - entry.count),
    retryAfterSec: 0,
  };
}

export function resetEdgeRateLimitBucketsForTest(): void {
  rateBuckets.clear();
}
