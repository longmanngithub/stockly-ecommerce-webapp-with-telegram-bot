export interface PermissionSubject {
  role?: string;
  roles?: Array<{ slug: string }>;
  permissions?: string[];
}

export const WORKSPACE_ROUTE_PERMISSIONS: Array<{ prefix: string; permission?: string }> = [
  { prefix: "/dashboard" },
  { prefix: "/catalog", permission: "catalog.read" },
  { prefix: "/inventory", permission: "inventory.read" },
  { prefix: "/purchasing", permission: "suppliers.read" },
  { prefix: "/crm", permission: "crm.read" },
  { prefix: "/orders", permission: "orders.read" },
  { prefix: "/invoicing", permission: "invoices.read" },
  { prefix: "/contacts", permission: "contacts.read" },
  { prefix: "/reports", permission: "reports.read" },
  { prefix: "/bot", permission: "bot.manage" },
  { prefix: "/staff", permission: "users.read" },
  { prefix: "/customers", permission: "users.read" },
  { prefix: "/users", permission: "users.read" },
  { prefix: "/rbac", permission: "roles.manage" },
  { prefix: "/audit", permission: "audit.read" },
  { prefix: "/integrations", permission: "integrations.manage" },
  { prefix: "/settings", permission: "settings.manage" },
  { prefix: "/onboarding", permission: "onboarding.manage" },
];

export function requiredPermissionForPath(pathname: string | null | undefined): string | null {
  if (!pathname) return null;
  for (const rule of WORKSPACE_ROUTE_PERMISSIONS) {
    if (pathname === rule.prefix || pathname.startsWith(`${rule.prefix}/`)) {
      return rule.permission ?? null;
    }
  }
  return null;
}

export function canUserAccessPermission(
  user: PermissionSubject | null | undefined,
  permission?: string | null
): boolean {
  if (!permission) return true;
  if (!user) return false;
  if (user.role === "super_admin" || user.roles?.some((r) => r.slug === "super_admin")) {
    return true;
  }
  return Boolean(user.permissions?.includes(permission));
}

export function defaultLandingPathForUser(user: PermissionSubject | null | undefined): string {
  if (!user) return "/login";
  if (canUserAccessPermission(user, "reports.read")) return "/dashboard";
  if (canUserAccessPermission(user, "inventory.read")) return "/inventory";
  if (canUserAccessPermission(user, "suppliers.read")) return "/purchasing";
  if (canUserAccessPermission(user, "crm.read")) return "/crm";
  if (canUserAccessPermission(user, "orders.read")) return "/orders";
  return "/catalog";
}
