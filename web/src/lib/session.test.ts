import { describe, expect, it } from "vitest";
import {
  decodeSession,
  encodeSession,
  isStaffRole,
  isStaffSessionUser,
  type SessionPayload,
} from "./session";

describe("Next.js signed HttpOnly session cookie", () => {
  it("encodes, decodes, compacts bulky fields under 4KB, and rejects tampering or expiry", async () => {
    const payload: SessionPayload = {
      token: "tok_9f8e7d6c5b4a3210",
      expires_at: new Date(Date.now() + 3600_000).toISOString(),
      user: {
        id: 1,
        name: "Platform Super Admin",
        email: "superadmin@stockly.io",
        role: "super_admin",
        is_staff: true,
        roles: [
          { id: 1, slug: "super_admin", name: "Super Administrator", color: "#EA580C", is_system: true },
          { id: 2, slug: "admin", name: "Operations Administrator", color: "#D71921", is_system: true },
        ],
        permissions: Array.from({ length: 35 }, (_, i) => `module_${i}.manage`),
        partner_id: 1,
        avatar_url: "https://cdn.example.com/" + "a".repeat(2500),
        onboarding_completed: true,
      },
    };

    const cookieVal = await encodeSession(payload);
    // Compact cookie stays safely below browser / iOS WKWebView 4096-byte cookie cap
    expect(Buffer.byteLength(cookieVal, "utf8")).toBeLessThan(2048);

    const decoded = await decodeSession(cookieVal);
    expect(decoded).not.toBeNull();
    expect(decoded?.token).toBe("tok_9f8e7d6c5b4a3210");
    expect(decoded?.user.role).toBe("super_admin");
    expect(decoded?.user.is_staff).toBe(true);
    expect(decoded?.user.roles).toEqual([
      { id: 1, slug: "super_admin" },
      { id: 2, slug: "admin" },
    ]);
    expect(decoded?.user.avatar_url).toBeUndefined();

    // Tampered payload fails HMAC verification
    const [b64, sig] = cookieVal.split(".");
    const tampered = `${b64.slice(0, -2)}AA.${sig}`;
    expect(await decodeSession(tampered)).toBeNull();

    // Expired session is rejected
    const expiredCookie = await encodeSession({
      ...payload,
      expires_at: new Date(Date.now() - 60_000).toISOString(),
    });
    expect(await decodeSession(expiredCookie)).toBeNull();
  });

  it("correctly evaluates staff status across single and multi-role users", () => {
    expect(isStaffRole("customer")).toBe(false);
    expect(isStaffRole("admin")).toBe(true);
    expect(isStaffRole("super_admin")).toBe(true);

    expect(
      isStaffSessionUser({
        id: 10,
        name: "Shopper",
        email: "shopper@example.com",
        role: "customer",
        roles: [{ id: 9, slug: "customer" }],
      })
    ).toBe(false);

    expect(
      isStaffSessionUser({
        id: 11,
        name: "Multi Role",
        email: "multi@stockly.io",
        role: "customer",
        roles: [
          { id: 9, slug: "customer" },
          { id: 2, slug: "admin" },
        ],
      })
    ).toBe(true);
  });

  it("fails closed in production when AUTH_COOKIE_SECRET and INTERNAL_SERVICE_SECRET are unset", async () => {
    const prevEnv = process.env.NODE_ENV;
    const prevAuthSecret = process.env.AUTH_COOKIE_SECRET;
    const prevInternalSecret = process.env.INTERNAL_SERVICE_SECRET;
    try {
      (process.env as Record<string, string | undefined>).NODE_ENV = "production";
      delete process.env.AUTH_COOKIE_SECRET;
      delete process.env.INTERNAL_SERVICE_SECRET;

      await expect(
        encodeSession({
          token: "tok_prod_test",
          user: {
            id: 1,
            name: "Admin",
            email: "admin@stockly.io",
            role: "admin",
          },
        })
      ).rejects.toThrow("AUTH_COOKIE_SECRET or INTERNAL_SERVICE_SECRET must be configured in production.");
    } finally {
      (process.env as Record<string, string | undefined>).NODE_ENV = prevEnv;
      if (prevAuthSecret !== undefined) process.env.AUTH_COOKIE_SECRET = prevAuthSecret;
      if (prevInternalSecret !== undefined) process.env.INTERNAL_SERVICE_SECRET = prevInternalSecret;
    }
  });
});
