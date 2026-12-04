export interface RuntimeIntegrationConfig {
  provider: string;
  enabled: boolean;
  source: string;
  public_config: Record<string, string>;
  secrets: Record<string, string>;
}

const CACHE_TTL_MS = 5_000;
const cache = new Map<string, { expiresAt: number; value: RuntimeIntegrationConfig }>();

export async function getIntegrationRuntime(provider: string): Promise<RuntimeIntegrationConfig | null> {
  const now = Date.now();
  const cached = cache.get(provider);
  if (cached && cached.expiresAt > now) {
    return cached.value;
  }

  const baseUrl = (process.env.INTEGRATIONS_URL || "http://localhost:8095").replace(/\/$/, "");
  const secret = (process.env.INTERNAL_SERVICE_SECRET || "").trim();
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 2000);

  try {
    const res = await fetch(`${baseUrl}/internal/v1/runtime/${encodeURIComponent(provider)}`, {
      headers: {
        Accept: "application/json",
        ...(secret ? { "X-Internal-Secret": secret } : {}),
      },
      signal: ctrl.signal,
      cache: "no-store",
    });
    if (!res.ok) return null;
    const data = (await res.json()) as RuntimeIntegrationConfig;
    cache.set(provider, { expiresAt: now + CACHE_TTL_MS, value: data });
    return data;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export function invalidateIntegrationCache(provider?: string): void {
  if (provider) {
    cache.delete(provider);
  } else {
    cache.clear();
  }
}
