import { NextResponse } from "next/server";
import { getServerSession, isStaffSessionUser } from "@/lib/session";

const SERVICES = [
  { key: "inventory", label: "Inventory Engine", url: (process.env.INVENTORY_URL || "http://localhost:8080").replace(/\/$/, "") + "/readyz" },
  { key: "orders", label: "Order Service", url: (process.env.ORDERS_URL || "http://localhost:8000").replace(/\/$/, "") + "/api/readyz" },
  { key: "reports", label: "Analytics Engine", url: (process.env.REPORTS_URL || "http://localhost:8001").replace(/\/$/, "") + "/api/readyz" },
  { key: "bot", label: "Telegram Gateway", url: (process.env.BOT_URL || "http://localhost:8090").replace(/\/$/, "") + "/readyz" },
  { key: "integrations", label: "Integrations Vault", url: (process.env.INTEGRATIONS_URL || "http://localhost:8095").replace(/\/$/, "") + "/readyz" },
];

export async function GET() {
  const session = await getServerSession();
  if (!session || !isStaffSessionUser(session.user)) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  const checks = await Promise.all(
    SERVICES.map(async (svc) => {
      const start = Date.now();
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 3000);
      try {
        const res = await fetch(svc.url, { signal: ctrl.signal, cache: "no-store" });
        return {
          key: svc.key,
          label: svc.label,
          healthy: res.ok,
          status: res.status,
          latency_ms: Date.now() - start,
        };
      } catch {
        return {
          key: svc.key,
          label: svc.label,
          healthy: false,
          status: 503,
          latency_ms: Date.now() - start,
        };
      } finally {
        clearTimeout(timer);
      }
    })
  );

  const allHealthy = checks.every((c) => c.healthy);
  return NextResponse.json({ overall: allHealthy ? "healthy" : "degraded", services: checks });
}
