import { NextRequest, NextResponse } from "next/server";
import { getServerSession, isStaffRole } from "@/lib/session";

const SERVICE_URLS: Record<string, string> = {
  inventory: (process.env.INVENTORY_URL || "http://localhost:8080").replace(/\/$/, ""),
  orders: (process.env.ORDERS_URL || "http://localhost:8000").replace(/\/$/, ""),
  reports: (process.env.REPORTS_URL || "http://localhost:8001").replace(/\/$/, ""),
  bot: (process.env.BOT_URL || "http://localhost:8090").replace(/\/$/, ""),
};

const ALLOWED_PREFIXES: Record<string, string[]> = {
  inventory: ["health", "healthz", "readyz", "products/", "api/v1/"],
  orders: ["api/"],
  reports: ["api/"],
  bot: ["health", "healthz", "readyz", "simulate"],
};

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
  const allowed = ALLOWED_PREFIXES[service] || [];
  if (!allowed.some((prefix) => joinedPath === prefix || joinedPath.startsWith(prefix))) {
    return NextResponse.json({ error: "forbidden_path" }, { status: 403 });
  }

  const session = await getServerSession();
  const isStaff = isStaffRole(session?.user?.role);

  // Enforce server-side authorization boundary in BFF:
  // - Read-only inventory catalog is public for /shop browsing
  // - Orders endpoints require a valid session cookie
  // - Reports, inventory mutations, and bot simulator require staff role
  const isInventoryPublicRead =
    service === "inventory" &&
    (req.method === "GET" || req.method === "HEAD") &&
    (joinedPath.startsWith("products/") ||
      joinedPath.startsWith("api/v1/products") ||
      joinedPath.startsWith("api/v1/categories") ||
      joinedPath.startsWith("api/v1/pricelists"));

  if (service === "reports" || service === "bot" || (service === "inventory" && !isInventoryPublicRead)) {
    if (!session) {
      return NextResponse.json({ error: "unauthenticated", message: "Sign in required." }, { status: 401 });
    }
    if (!isStaff) {
      return NextResponse.json({ error: "forbidden", message: "Staff access required." }, { status: 403 });
    }
  }

  if (service === "orders" && !session) {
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

  if (session?.token) {
    headers.set("authorization", `Bearer ${session.token}`);
  }

  const internalSecret = (process.env.INTERNAL_SERVICE_SECRET || "").trim();
  if (internalSecret && isStaff && service !== "orders") {
    headers.set("x-internal-secret", internalSecret);
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 8000);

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
