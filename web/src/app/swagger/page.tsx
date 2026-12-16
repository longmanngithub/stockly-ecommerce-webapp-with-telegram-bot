import Link from "next/link";
import { redirect } from "next/navigation";
import { SwaggerConsoleClient } from "@/components/SwaggerConsoleClient";
import { BrandLogo } from "@/components/ui/BrandLogo";
import { getServerSession, isSuperAdminSessionUser } from "@/lib/session";

export const dynamic = "force-dynamic";

export default async function SwaggerPage() {
  const session = await getServerSession();
  if (!session?.user) {
    redirect("/login?next=/swagger");
  }

  if (!isSuperAdminSessionUser(session.user)) {
    return (
      <div className="min-h-screen bg-[var(--black)] text-[var(--text-primary)] flex items-center justify-center p-6">
        <div className="nd-card max-w-md w-full p-6 sm:p-8 space-y-5 text-center">
          <BrandLogo className="w-10 h-10 rounded-full object-contain mx-auto" />
          <div className="label-tech text-[var(--accent)]">403 · SUPER ADMIN ONLY</div>
          <h1 className="font-doto text-2xl font-bold text-[var(--text-display)] tracking-[-0.02em]">
            Super Administrator Access Required
          </h1>
          <p className="text-sm text-[var(--text-secondary)] leading-relaxed">
            The isolated Swagger API Explorer at{" "}
            <code className="font-mono text-[var(--text-display)]">/swagger</code> is restricted
            strictly to Super Administrator accounts.
          </p>
          <div className="pt-2 flex justify-center">
            <Link href="/dashboard" className="nd-btn-primary h-11 px-5 text-xs">
              Return to Workspace
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return <SwaggerConsoleClient operatorEmail={session.user.email} />;
}
