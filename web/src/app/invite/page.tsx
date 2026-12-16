"use client";

import React, { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { BrandLogo } from "@/components/ui/BrandLogo";
import { defaultLandingPathForUser } from "@/lib/routePermissions";
import { useRouter, useSearchParams } from "next/navigation";
import { AlertTriangle, ArrowRight, Loader2, Lock, ShieldCheck, User } from "lucide-react";
import { PasswordStrengthField, isStrongPassword } from "@/components/ui/PasswordStrengthField";
import { api, parseApiError, type RoleSummary } from "@/lib/api";

function InviteAcceptInner() {
  const router = useRouter();
  const params = useSearchParams();
  const token = (params.get("token") || "").trim();

  const [checking, setChecking] = useState(true);
  const [valid, setValid] = useState(false);
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [inviter, setInviter] = useState<string | null>(null);
  const [roles, setRoles] = useState<RoleSummary[]>([]);
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!token) {
      setChecking(false);
      setValid(false);
      setError("Missing invitation token.");
      return;
    }

    let cancelled = false;
    api
      .verifyStaffInvitation(token)
      .then((res) => {
        if (cancelled) return;
        setValid(true);
        setEmail(res.email);
        setName(res.name);
        setInviter(res.inviter_name || null);
        setRoles(res.roles || []);
      })
      .catch((err) => {
        if (cancelled) return;
        setValid(false);
        setError(parseApiError(err, "This staff invitation is invalid or has expired."));
      })
      .finally(() => {
        if (!cancelled) setChecking(false);
      });

    return () => {
      cancelled = true;
    };
  }, [token]);

  async function handleAccept(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    if (password !== confirmPassword) {
      setError("Password confirmation does not match.");
      return;
    }
    if (!isStrongPassword(password, { email, name })) {
      setError("Password must be 12–128 characters with uppercase, lowercase, number, and symbol.");
      return;
    }

    setBusy(true);
    try {
      const res = await api.acceptStaffInvitation({
        token,
        name: name.trim(),
        password,
        password_confirmation: confirmPassword,
      });
      router.replace(defaultLandingPathForUser(res.user));
      router.refresh();
    } catch (err) {
      setError(parseApiError(err, "Unable to accept invitation"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="min-h-screen bg-[var(--black)] flex items-center justify-center p-4 sm:p-6">
      <div className="w-full max-w-md space-y-6">
        <div className="flex items-center justify-between">
          <Link href="/" className="flex items-center gap-3">
            <BrandLogo className="w-10 h-10 rounded-full object-contain shrink-0" />
            <div>
              <div className="font-doto text-xl text-[var(--text-display)] tracking-[0.04em]">
                STOCKLY
              </div>
              <div className="text-[10px] font-mono uppercase tracking-[0.08em] text-[var(--text-secondary)]">
                Staff Onboarding
              </div>
            </div>
          </Link>
          <Link href="/login" className="text-xs font-mono text-[var(--text-secondary)] hover:text-[var(--text-display)]">
            Sign In →
          </Link>
        </div>

        <div className="nd-card p-6 space-y-5">
          <div>
            <div className="label-tech">Team Invitation</div>
            <h1 className="font-doto text-2xl font-bold text-[var(--text-display)] tracking-[-0.02em] mt-1">
              Accept Staff Invite
            </h1>
          </div>

          {checking ? (
            <div className="py-8 flex items-center justify-center gap-2 text-xs font-mono text-[var(--text-secondary)]">
              <Loader2 className="w-4 h-4 animate-spin" />
              Verifying invitation link...
            </div>
          ) : !valid ? (
            <div className="space-y-4">
              <div className="p-3.5 rounded-[10px] border border-[var(--accent)]/40 bg-[var(--accent-subtle)] text-xs font-mono text-[var(--accent)] flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{error}</span>
              </div>
              <Link href="/login" className="nd-btn-primary w-full h-11 justify-center">
                Go to Sign In
              </Link>
            </div>
          ) : (
            <form onSubmit={handleAccept} className="space-y-4">
              <div className="pb-4 border-b border-[var(--border)] space-y-2 text-xs">
                <div className="flex items-center justify-between font-mono">
                  <span className="text-[var(--text-secondary)]">Invited Email</span>
                  <span className="text-[var(--text-display)]">{email}</span>
                </div>
                {inviter && (
                  <div className="flex items-center justify-between font-mono">
                    <span className="text-[var(--text-secondary)]">Invited By</span>
                    <span className="text-[var(--text-display)]">{inviter}</span>
                  </div>
                )}
                <div className="pt-1 flex flex-wrap gap-1.5">
                  {roles.map((r) => (
                    <span
                      key={r.id}
                      className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-mono border border-[var(--border-visible)]"
                    >
                      <span
                        className="w-2 h-2 rounded-full"
                        style={{ backgroundColor: r.color }}
                      />
                      {r.name}
                    </span>
                  ))}
                </div>
              </div>

              {error && (
                <div className="px-3.5 py-2.5 rounded-[10px] border border-[var(--accent)]/40 bg-[var(--accent-subtle)] text-xs font-mono text-[var(--accent)]">
                  {error}
                </div>
              )}

              <div>
                <label className="block text-[11px] font-mono uppercase tracking-[0.08em] text-[var(--text-secondary)] mb-1.5">
                  Full Name
                </label>
                <div className="relative">
                  <User className="w-4 h-4 text-[var(--text-secondary)] absolute left-3.5 top-3.5" />
                  <input
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    className="h-11 w-full pl-10 pr-3.5 rounded-[10px] border border-[var(--border-visible)] bg-[var(--surface-raised)] text-sm text-[var(--text-display)]"
                  />
                </div>
              </div>

              <PasswordStrengthField
                id="invite-password"
                value={password}
                onChange={setPassword}
                confirmValue={confirmPassword}
                onConfirmChange={setConfirmPassword}
                emailContext={email}
                nameContext={name}
                leftIcon={<Lock className="w-4 h-4" />}
              />

              <button
                type="submit"
                disabled={busy}
                className="nd-btn-primary w-full h-11 justify-center gap-2 disabled:opacity-50"
              >
                <ShieldCheck className="w-4 h-4" />
                {busy ? "Activating Account..." : "Activate Staff Account"}
                <ArrowRight className="w-4 h-4" />
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}

export default function InvitePage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-[var(--black)] flex items-center justify-center text-xs font-mono text-[var(--text-secondary)]">
          Loading invitation...
        </div>
      }
    >
      <InviteAcceptInner />
    </Suspense>
  );
}
