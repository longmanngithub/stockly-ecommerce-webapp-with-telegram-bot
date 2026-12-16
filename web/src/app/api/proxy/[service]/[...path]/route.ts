import { NextRequest, NextResponse } from "next/server";
import { checkEdgeRateLimit, verifySameOriginMutation } from "@/lib/edgeSecurity";
import { invalidateIntegrationCache } from "@/lib/integrations";
import { getServerSession, isStaffSessionUser, type SessionPayload } from "@/lib/session";

function getClientIp(req: NextRequest): string {
  const fwd = req.headers.get("x-forwarded-for");
  if (fwd) {
    const first = fwd.split(",")[0]?.trim();
    if (first) return first;
  }
  return req.headers.get("x-real-ip")?.trim() || "unknown";
}

const SERVICE_URLS: Record<string, string> = {
  inventory: (process.env.INVENTORY_URL || "http://localhost:8080").replace(/\/$/, ""),
  orders: (process.env.ORDERS_URL || "http://localhost:8000").replace(/\/$/, ""),
  reports: (process.env.REPORTS_URL || "http://localhost:8001").replace(/\/$/, ""),
  bot: (process.env.BOT_URL || "http://localhost:8090").replace(/\/$/, ""),
  integrations: (process.env.INTEGRATIONS_URL || "http://localhost:8095").replace(/\/$/, ""),
};

const ALLOWED_PREFIXES: Record<string, string[]> = {
  inventory: ["health", "healthz", "readyz", "products/", "api/v1/"],
  orders: ["api/"],
  reports: ["api/"],
  bot: ["health", "healthz", "readyz", "simulate"],
  integrations: ["api/v1/integrations"],
};

function hasPerm(user: SessionPayload["user"] | undefined, perm: string): boolean {
  if (!user) return false;
  if (user.role === "super_admin" || user.roles?.some((r) => r.slug === "super_admin")) {
    return true;
  }
  return Boolean(user.permissions?.includes(perm));
}

function requiredPermissionForProxy(
  service: string,
  method: string,
  joinedPath: string
): string | null {
  const upperMethod = method.toUpperCase();
  const isRead = upperMethod === "GET" || upperMethod === "HEAD";

  if (service === "integrations") {
    return "integrations.manage";
  }
  if (service === "reports") {
    return !isRead && joinedPath.includes("sync") ? "reports.sync" : "reports.read";
  }
  if (service === "bot") {
    return "bot.manage";
  }
  if (service === "inventory") {
    if (
      isRead &&
      (joinedPath.startsWith("products/") ||
        joinedPath.startsWith("api/v1/products") ||
        joinedPath.startsWith("api/v1/categories") ||
        joinedPath.startsWith("api/v1/pricelists"))
    ) {
      return null;
    }

    if (joinedPath.startsWith("api/v1/purchase-orders")) {
      if (isRead) return "suppliers.read";
      if (joinedPath.includes("/receive") || joinedPath.includes("/replenish")) {
        return "purchasing.receive";
      }
      return "suppliers.write";
    }
    if (joinedPath.startsWith("api/v1/suppliers") || joinedPath.startsWith("api/v1/vendor-pricelists")) {
      return isRead ? "suppliers.read" : "suppliers.write";
    }
    if (joinedPath.includes("/replenish")) {
      return "purchasing.receive";
    }
    if (
      joinedPath.startsWith("api/v1/products") ||
      joinedPath.startsWith("api/v1/categories") ||
      joinedPath.startsWith("api/v1/attributes") ||
      joinedPath.startsWith("api/v1/pricelists") ||
      joinedPath.startsWith("api/v1/uoms")
    ) {
      return isRead ? "catalog.read" : "catalog.write";
    }
    return isRead ? "inventory.read" : "inventory.write";
  }

  return null;
}

async function handleProxy(
  req: NextRequest,
  context: { params: Promise<{ service: string; path: string[] }> }
) {
  const { service, path } = await context.params;
  const baseUrl = SERVICE_URLS[service];
  if (!baseUrl) {
    return NextResponse.json({ error: "unknown_service" }, { status: 404 });
  }

  const rawSegments = path || [];
  for (const seg of rawSegments) {
    const decoded = decodeURIComponent(seg);
    if (
      !seg ||
      seg === "." ||
      seg === ".." ||
      decoded.includes("..") ||
      decoded.includes("\\") ||
      decoded.includes("@") ||
      /[\r\n\0]/.test(decoded)
    ) {
      return NextResponse.json({ error: "invalid_path" }, { status: 400 });
    }
  }

  const joinedPath = rawSegments.join("/");
  const lowerPath = joinedPath.toLowerCase();
  if (
    lowerPath.startsWith("internal/") ||
    lowerPath === "docs" ||
    lowerPath === "swagger" ||
    lowerPath === "openapi.yaml" ||
    lowerPath.endsWith("/docs") ||
    lowerPath.endsWith("/swagger") ||
    lowerPath.endsWith("/openapi.yaml") ||
    lowerPath.includes("/docs/") ||
    lowerPath.includes("/swagger/")
  ) {
    return NextResponse.json({ error: "forbidden_path" }, { status: 403 });
  }

  const pathname = req.nextUrl.pathname;
  const csrf = verifySameOriginMutation({
    method: req.method,
    pathname,
    headers: req.headers,
  });
  if (!csrf.ok) {
    return NextResponse.json(
      { error: "csrf_origin_mismatch", message: "Cross-site mutation rejected." },
      { status: 403 }
    );
  }

  const rate = checkEdgeRateLimit(getClientIp(req), pathname, req.method);
  if (!rate.allowed) {
    return NextResponse.json(
      { error: "rate_limited", message: "Too many requests; please retry shortly." },
      {
        status: 429,
        headers: {
          "Retry-After": String(rate.retryAfterSec),
          "X-RateLimit-Limit": String(rate.limit),
          "X-RateLimit-Remaining": "0",
        },
      }
    );
  }

  const allowed = ALLOWED_PREFIXES[service] || [];
  if (!allowed.some((prefix) => joinedPath === prefix || joinedPath.startsWith(prefix))) {
    return NextResponse.json({ error: "forbidden_path" }, { status: 403 });
  }

  const session = await getServerSession();
  const isStaff = isStaffSessionUser(session?.user);
  const reqPerm = requiredPermissionForProxy(service, req.method, joinedPath);

  if (reqPerm) {
    if (!session) {
      return NextResponse.json({ error: "unauthenticated", message: "Sign in required." }, { status: 401 });
    }
    if (!isStaff || !hasPerm(session.user, reqPerm)) {
      return NextResponse.json(
        { error: "forbidden", message: `Missing required permission (${reqPerm}).` },
        { status: 403 }
      );
    }
  }

  const explicitAuth = req.headers.get("authorization");
  const isPublicOrdersPath =
    service === "orders" &&
    [
      "api/health",
      "api/healthz",
      "api/readyz",
      "api/auth/login",
      "api/auth/register",
      "api/auth/forgot-password",
      "api/public/",
    ].some((p) => joinedPath === p || joinedPath.startsWith(p));

  if (service === "orders" && !session && !explicitAuth && !isPublicOrdersPath) {
    return NextResponse.json({ error: "unauthenticated", message: "Please sign in to access orders." }, { status: 401 });
  }

  const targetUrl = `${baseUrl}/${joinedPath}${req.nextUrl.search}`;

  const headers = new Headers();
  const contentType = req.headers.get("content-type");
  if (contentType) headers.set("content-type", contentType);
  const reqId = req.headers.get("x-request-id");
  if (reqId) headers.set("x-request-id", reqId);
  const idemKey = req.headers.get("idempotency-key");
  if (idemKey) headers.set("idempotency-key", idemKey);
  const fwdFor = req.headers.get("x-forwarded-for");
  if (fwdFor) headers.set("x-forwarded-for", fwdFor);

  if (explicitAuth && service === "orders") {
    headers.set("authorization", explicitAuth);
  } else if (session?.token) {
    headers.set("authorization", `Bearer ${session.token}`);
  }
  if (session?.user) {
    headers.set("x-actor-email", session.user.email);
    headers.set("x-actor-role", session.user.role);
  }

  const internalSecret = (process.env.INTERNAL_SERVICE_SECRET || "").trim();
  if (internalSecret && isStaff && service !== "orders") {
    headers.set("x-internal-secret", internalSecret);
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 25000);

  try {
    const body =
      req.method === "GET" || req.method === "HEAD" ? undefined : await req.arrayBuffer();

    const upstream = await fetch(targetUrl, {
      method: req.method,
      headers,
      body,
      signal: controller.signal,
      cache: "no-store",
    });

    const respHeaders = new Headers();
    const upstreamType = upstream.headers.get("content-type");
    if (upstreamType) respHeaders.set("content-type", upstreamType);
    const upstreamDisp = upstream.headers.get("content-disposition");
    if (upstreamDisp) respHeaders.set("content-disposition", upstreamDisp);

    const buf = await upstream.arrayBuffer();
    if (service === "integrations" && req.method !== "GET" && req.method !== "HEAD" && upstream.ok) {
      invalidateIntegrationCache();
    }
    return new NextResponse(buf, {
      status: upstream.status,
      headers: respHeaders,
    });
  } catch (err) {
    return NextResponse.json(
      {
        error: "upstream_unavailable",
        service,
        detail: err instanceof Error ? err.message : "connection error",
      },
      { status: 502 }
    );
  } finally {
    clearTimeout(timeout);
  }
}

export const GET = handleProxy;
export const POST = handleProxy;
export const PUT = handleProxy;
export const PATCH = handleProxy;
export const DELETE = handleProxy;
