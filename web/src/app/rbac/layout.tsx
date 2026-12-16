import React from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { AppShell } from "@/components/shell/AppShell";
import { canUserAccessPermission, defaultLandingPathForUser } from "@/lib/routePermissions";
import { getServerSession } from "@/lib/session";

export const dynamic = "force-dynamic";

const ORDERS_URL = (process.env.ORDERS_URL || "http://localhost:8000").replace(/\/$/, "");

async function resolveVerifiedRbacAccess(token: string, fallbackUser: NonNullable<Awaited<ReturnType<typeof getServerSession>>>["user"]) {
  if (process.env.NODE_ENV !== "test") {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 2500);
    try {
      const res = await fetch(`${ORDERS_URL}/api/auth/me`, {
        headers: { Authorization: `Bearer ${token}`, Accept: "application/json" },
        signal: ctrl.signal,
        cache: "no-store",
      });
      if (res.status === 401) {
        return { unauthenticated: true as const, user: fallbackUser };
      }
      if (res.ok) {
        const body = (await res.json()) as { user?: typeof fallbackUser };
        if (body?.user) {
          return { unauthenticated: false as const, user: body.user };
        }
      }
    } catch {
      // Fall back to verified HMAC session if upstream is unreachable in standalone dev
    } finally {
      clearTimeout(timer);
    }
  }
  return { unauthenticated: false as const, user: fallbackUser };
}

export default async function RbacLayout({ children }: { children: React.ReactNode }) {
  const session = await getServerSession();
  if (!session?.user) {
    redirect("/login?next=/rbac");
  }

  const verified = await resolveVerifiedRbacAccess(session.token, session.user);
  if (verified.unauthenticated) {
    redirect("/login?next=/rbac");
  }

  if (!canUserAccessPermission(verified.user, "roles.manage")) {
    const fallbackHref = defaultLandingPathForUser(verified.user);
    return (
      <AppShell title="Roles & Permissions" subtitle="Access restricted">
        <div className="max-w-lg mx-auto my-12 nd-card p-6 space-y-4 text-center">
          <div className="label-tech text-[var(--accent)]">403 · Access Restricted</div>
          <h2 className="text-lg font-semibold text-[var(--text-display)]">
            Super Administrator / Role Manager Required
          </h2>
          <p className="text-xs font-mono text-[var(--text-secondary)]">
            Your current role (<span className="text-[var(--text-primary)]">{verified.user.role}</span>) lacks the{" "}
            <span className="text-[var(--text-primary)]">roles.manage</span> permission required to view or modify RBAC policies.
          </p>
          <div className="pt-1">
            <Link href={fallbackHref} className="nd-btn-primary inline-flex h-10 px-5 items-center justify-center text-xs">
              Return to Allowed Workspace
            </Link>
          </div>
        </div>
      </AppShell>
    );
  }

  return <>{children}</>;
}
