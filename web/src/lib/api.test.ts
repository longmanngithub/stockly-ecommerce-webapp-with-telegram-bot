import { afterEach, describe, expect, it, vi } from "vitest";
import { api, clearApiReadCache, type SystemStatusResponse } from "./api";

function makeStatusResponse(latencyMs: number, overall: "healthy" | "degraded" = "healthy"): Response {
  const payload: SystemStatusResponse = {
    overall,
    services: [
      { key: "inventory", label: "Inventory Engine", healthy: overall === "healthy", status: overall === "healthy" ? 200 : 503, latency_ms: latencyMs },
    ],
  };
  return new Response(JSON.stringify(payload), {
    status: 200,
    headers: { "Content-Type": "application/json" },
  });
}

describe("api.systemStatus cache & forced refresh", () => {
  afterEach(() => {
    clearApiReadCache();
    vi.restoreAllMocks();
  });

  it("reuses cached status within TTL but fetches fresh data when force: true", async () => {
    const fetchMock = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(makeStatusResponse(12, "healthy"))
      .mockResolvedValueOnce(makeStatusResponse(47, "degraded"));

    const first = await api.systemStatus();
    expect(first.overall).toBe("healthy");
    expect(first.services[0].latency_ms).toBe(12);
    expect(fetchMock).toHaveBeenCalledTimes(1);

    // Non-forced read inside TTL returns cached response without hitting fetch
    const cached = await api.systemStatus();
    expect(cached.services[0].latency_ms).toBe(12);
    expect(fetchMock).toHaveBeenCalledTimes(1);

    // Forced refresh bypasses cache and updates the cache with the fresh payload
    const refreshed = await api.systemStatus({ force: true });
    expect(refreshed.overall).toBe("degraded");
    expect(refreshed.services[0].latency_ms).toBe(47);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(api.peekSystemStatus()?.services[0].latency_ms).toBe(47);
  });
});
