import { NextResponse } from "next/server";
import { getIntegrationRuntime } from "@/lib/integrations";
import { getServerSession, isStaffSessionUser } from "@/lib/session";

export const dynamic = "force-dynamic";

const HTTP_SERVICES = [
  { key: "inventory", label: "Inventory Engine", url: (process.env.INVENTORY_URL || "http://localhost:8080").replace(/\/$/, "") + "/readyz" },
  { key: "orders", label: "Order Service", url: (process.env.ORDERS_URL || "http://localhost:8000").replace(/\/$/, "") + "/api/readyz" },
  { key: "reports", label: "Analytics Engine", url: (process.env.REPORTS_URL || "http://localhost:8001").replace(/\/$/, "") + "/api/readyz" },
  { key: "integrations", label: "Integrations Vault", url: (process.env.INTEGRATIONS_URL || "http://localhost:8095").replace(/\/$/, "") + "/readyz" },
];

async function checkTelegramGateway() {
  const start = Date.now();
  const botUrl = (process.env.BOT_URL || "").trim().replace(/\/$/, "");
  if (botUrl) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 3000);
    try {
      const res = await fetch(`${botUrl}/readyz`, { signal: ctrl.signal, cache: "no-store" });
      return {
        key: "bot",
        label: "Telegram Gateway",
        healthy: res.ok,
        status: res.status,
        latency_ms: Date.now() - start,
      };
    } catch {
      return {
        key: "bot",
        label: "Telegram Gateway",
        healthy: false,
        status: 503,
        latency_ms: Date.now() - start,
      };
    } finally {
      clearTimeout(timer);
    }
  }

  // Serverless webhook mode (Vercel): Telegram updates are served by /api/telegram/webhook
  try {
    const rt = await getIntegrationRuntime("telegram");
    const hasToken = Boolean(rt?.secrets?.bot_token || process.env.TELEGRAM_BOT_TOKEN);
    const enabled = rt ? rt.enabled && hasToken : hasToken;
    return {
      key: "bot",
      label: "Telegram Gateway",
      healthy: enabled,
      status: enabled ? 200 : 503,
      latency_ms: Date.now() - start,
    };
  } catch {
    return {
      key: "bot",
      label: "Telegram Gateway",
      healthy: false,
      status: 503,
      latency_ms: Date.now() - start,
    };
  }
}

export async function GET() {
  const session = await getServerSession();
  if (!session || !isStaffSessionUser(session.user)) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  const [httpChecks, botCheck] = await Promise.all([
    Promise.all(
      HTTP_SERVICES.map(async (svc) => {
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
    ),
    checkTelegramGateway(),
  ]);

  const checks = [httpChecks[0], httpChecks[1], httpChecks[2], botCheck, httpChecks[3]];
  const allHealthy = checks.every((c) => c.healthy);
  return NextResponse.json(
    { overall: allHealthy ? "healthy" : "degraded", services: checks },
    {
      headers: {
        "Cache-Control": "no-store, max-age=0",
      },
    }
  );
}
