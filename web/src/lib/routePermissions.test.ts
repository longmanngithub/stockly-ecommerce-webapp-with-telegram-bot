import { describe, expect, it } from "vitest";
import {
  canUserAccessPermission,
  defaultLandingPathForUser,
  requiredPermissionForPath,
} from "./routePermissions";

describe("Workspace route RBAC permissions", () => {
  it("maps /rbac and system workspaces to their exact required permissions", () => {
    expect(requiredPermissionForPath("/rbac")).toBe("roles.manage");
    expect(requiredPermissionForPath("/rbac/custom")).toBe("roles.manage");
    expect(requiredPermissionForPath("/integrations")).toBe("integrations.manage");
    expect(requiredPermissionForPath("/settings")).toBe("settings.manage");
    expect(requiredPermissionForPath("/audit")).toBe("audit.read");
    expect(requiredPermissionForPath("/bot")).toBe("bot.manage");
    expect(requiredPermissionForPath("/contacts")).toBe("contacts.read");
    expect(requiredPermissionForPath("/onboarding")).toBe("onboarding.manage");
    expect(requiredPermissionForPath("/dashboard")).toBeNull();
  });

  it("denies Operations Admin without roles.manage from /rbac while permitting Super Admin", () => {
    const opsAdmin = {
      role: "admin",
      permissions: ["catalog.read", "inventory.read", "orders.write", "users.manage", "reports.read"],
    };
    const superAdmin = {
      role: "super_admin",
      permissions: [],
    };
    const delegatedRoleManager = {
      role: "sales_manager",
      permissions: ["orders.read", "roles.manage"],
    };

    const rbacPerm = requiredPermissionForPath("/rbac");
    expect(canUserAccessPermission(opsAdmin, rbacPerm)).toBe(false);
    expect(canUserAccessPermission(opsAdmin, requiredPermissionForPath("/settings"))).toBe(false);
    expect(canUserAccessPermission(opsAdmin, requiredPermissionForPath("/integrations"))).toBe(false);
    expect(canUserAccessPermission(opsAdmin, requiredPermissionForPath("/audit"))).toBe(false);
    expect(canUserAccessPermission(opsAdmin, requiredPermissionForPath("/orders"))).toBe(false);
    expect(canUserAccessPermission(opsAdmin, requiredPermissionForPath("/staff"))).toBe(false);

    expect(canUserAccessPermission(superAdmin, rbacPerm)).toBe(true);
    expect(canUserAccessPermission(delegatedRoleManager, rbacPerm)).toBe(true);
    expect(defaultLandingPathForUser(opsAdmin)).toBe("/dashboard");
  });
});
