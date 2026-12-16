import { describe, expect, it, beforeEach } from "vitest";
import {
  checkEdgeRateLimit,
  decodeEdgeSession,
  isSuperAdminEdgeUser,
  resetEdgeRateLimitBucketsForTest,
  verifySameOriginMutation,
} from "./edgeSecurity";
import { encodeSession } from "./session";

describe("Edge Security Controls (RBAC Swagger Guard, CSRF & Rate Limiter)", () => {
  beforeEach(() => {
    resetEdgeRateLimitBucketsForTest();
  });

  it("restricts /swagger edge user check strictly to super_admin", () => {
    expect(isSuperAdminEdgeUser(null)).toBe(false);
    expect(isSuperAdminEdgeUser({ id: 2, name: "Ops Admin", email: "admin@stockly.io", role: "admin" })).toBe(false);
    expect(isSuperAdminEdgeUser({ id: 3, name: "Sales Mgr", email: "sales.manager@stockly.io", role: "sales_manager" })).toBe(false);
    expect(isSuperAdminEdgeUser({ id: 9, name: "Customer", email: "elena@atelier.us", role: "customer" })).toBe(false);
    expect(isSuperAdminEdgeUser({ id: 1, name: "Super", email: "superadmin@stockly.io", role: "super_admin" })).toBe(true);
    expect(
      isSuperAdminEdgeUser({
        id: 10,
        name: "Multi Super",
        email: "multi-sa@stockly.io",
        role: "admin",
        roles: [{ id: 1, slug: "super_admin" }],
      })
    ).toBe(true);
  });

  it("decodes valid HMAC session cookies in Web Crypto Edge helper and rejects tampering", async () => {
    const prev = process.env.AUTH_COOKIE_SECRET;
    try {
      process.env.AUTH_COOKIE_SECRET = "edge_test_secret_value_123456";
      const cookie = await encodeSession({
        token: "stk_edge_test",
        expires_at: new Date(Date.now() + 60_000).toISOString(),
        user: {
          id: 1,
          name: "Platform Super Admin",
          email: "superadmin@stockly.io",
          role: "super_admin",
        },
      });
      const decoded = await decodeEdgeSession(cookie);
      expect(decoded?.user.role).toBe("super_admin");
      expect(await decodeEdgeSession(cookie + "x")).toBeNull();
    } finally {
      if (prev === undefined) delete process.env.AUTH_COOKIE_SECRET;
      else process.env.AUTH_COOKIE_SECRET = prev;
    }
  });

  it("blocks cross-origin mutations while allowing same-origin and signed webhooks", () => {
    expect(
      verifySameOriginMutation({
        method: "POST",
        pathname: "/api/proxy/orders/api/orders",
        headers: new Headers({
          host: "localhost:3000",
          origin: "https://evil.example.com",
        }),
      }).ok
    ).toBe(false);

    expect(
      verifySameOriginMutation({
        method: "POST",
        pathname: "/api/uploads",
        headers: new Headers({
          host: "localhost:3000",
          "sec-fetch-site": "cross-site",
        }),
      }).ok
    ).toBe(false);

    expect(
      verifySameOriginMutation({
        method: "POST",
        pathname: "/api/proxy/orders/api/orders",
        headers: new Headers({
          host: "localhost:3000",
          origin: "http://localhost:3000",
        }),
      }).ok
    ).toBe(true);

    expect(
      verifySameOriginMutation({
        method: "POST",
        pathname: "/api/webhooks/stripe",
        headers: new Headers({
          host: "stockly-shop.vercel.app",
          origin: "https://api.stripe.com",
        }),
      }).ok
    ).toBe(true);
  });

  it("enforces edge sliding-window rate limits per route bucket", () => {
    const now = 1_700_000_000_000;
    for (let i = 0; i < 10; i += 1) {
      const res = checkEdgeRateLimit("203.0.113.5", "/api/crm/inquiry", "POST", now + i);
      expect(res.allowed).toBe(true);
    }
    const blocked = checkEdgeRateLimit("203.0.113.5", "/api/crm/inquiry", "POST", now + 20);
    expect(blocked.allowed).toBe(false);
    expect(blocked.retryAfterSec).toBeGreaterThan(0);

    // Separate client IP is unaffected
    const otherIp = checkEdgeRateLimit("203.0.113.99", "/api/crm/inquiry", "POST", now + 20);
    expect(otherIp.allowed).toBe(true);
  });
});
