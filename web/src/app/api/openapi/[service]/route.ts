import { readFile } from "node:fs/promises";
import path from "node:path";
import { NextRequest, NextResponse } from "next/server";
import { getServerSession, isSuperAdminSessionUser } from "@/lib/session";

const ALLOWED_SERVICES = new Set(["orders", "inventory", "reports", "integrations"]);
const ORDERS_URL = (process.env.ORDERS_URL || "http://localhost:8000").replace(/\/$/, "");

function injectProxyServer(yaml: string, service: string): string {
  const proxyEntry = `  - url: /api/proxy/${service}\n    description: Stockly Web BFF Proxy (Current Origin)`;
  if (/^servers:\s*$/m.test(yaml)) {
    return yaml.replace(/^servers:\s*$/m, `servers:\n${proxyEntry}`);
  }
  return yaml.replace(/^paths:\s*$/m, `servers:\n${proxyEntry}\npaths:`);
}

async function verifyLiveSuperAdminSession(token: string): Promise<"ok" | "unauthenticated" | "forbidden" | "offline"> {
  if (process.env.NODE_ENV === "test") return "ok";
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 3000);
  try {
    const res = await fetch(`${ORDERS_URL}/api/auth/me`, {
      headers: { Authorization: `Bearer ${token}`, Accept: "application/json" },
      signal: ctrl.signal,
      cache: "no-store",
    });
    if (res.status === 401) return "unauthenticated";
    if (res.status === 403) return "forbidden";
    if (!res.ok) return "offline";
    const body = (await res.json()) as { user?: { role?: string; roles?: Array<{ slug?: string }> } };
    const u = body?.user;
    const isSuper = u?.role === "super_admin" || Boolean(u?.roles?.some((r) => r.slug === "super_admin"));
    return isSuper ? "ok" : "forbidden";
  } catch {
    return "offline";
  } finally {
    clearTimeout(timer);
  }
}

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ service: string }> }
) {
  const session = await getServerSession();
  if (!session?.user) {
    return NextResponse.json(
      { error: "unauthenticated", message: "Authentication required." },
      { status: 401, headers: { "Cache-Control": "private, no-store" } }
    );
  }
  if (!isSuperAdminSessionUser(session.user)) {
    return NextResponse.json(
      { error: "forbidden", message: "Super Administrator access required." },
      { status: 403, headers: { "Cache-Control": "private, no-store" } }
    );
  }

  const liveStatus = await verifyLiveSuperAdminSession(session.token);
  if (liveStatus === "unauthenticated") {
    return NextResponse.json(
      { error: "unauthenticated", message: "Session expired or revoked." },
      { status: 401, headers: { "Cache-Control": "private, no-store" } }
    );
  }
  if (liveStatus === "forbidden") {
    return NextResponse.json(
      { error: "forbidden", message: "Super Administrator access required." },
      { status: 403, headers: { "Cache-Control": "private, no-store" } }
    );
  }

  const { service } = await context.params;
  if (!ALLOWED_SERVICES.has(service)) {
    return NextResponse.json({ error: "unknown_service" }, { status: 404 });
  }

  const candidates = [
    path.join(process.cwd(), "openapi", `${service}.yaml`),
    path.join(process.cwd(), "..", "openapi", `${service}.yaml`),
  ];

  for (const filePath of candidates) {
    try {
      const raw = await readFile(filePath, "utf8");
      const rewritten = injectProxyServer(raw, service);
      return new NextResponse(rewritten, {
        status: 200,
        headers: {
          "Content-Type": "application/yaml; charset=utf-8",
          "Cache-Control": "private, no-store",
          "X-Robots-Tag": "noindex, nofollow",
        },
      });
    } catch {
      // Try next candidate
    }
  }

  return NextResponse.json({ error: "spec_not_found" }, { status: 404 });
}
