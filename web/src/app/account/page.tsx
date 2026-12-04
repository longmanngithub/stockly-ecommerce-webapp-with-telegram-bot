"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  Eye,
  EyeOff,
  LogOut,
  Monitor,
  Moon,
  ShieldAlert,
  Sun,
  Trash2,
} from "lucide-react";
import { AppShell } from "@/components/shell/AppShell";
import { BrandLogo } from "@/components/ui/BrandLogo";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { EmptyState } from "@/components/ui/EmptyState";
import {
  PasswordStrengthField,
  isStrongPassword,
} from "@/components/ui/PasswordStrengthField";
import { PhotoUploader } from "@/components/ui/PhotoUploader";
import { SkeletonBox, SkeletonProvider } from "@/components/ui/Skeleton";
import { StatusBadge } from "@/components/ui/StatusBadge";
import {
  api,
  isStaffUser,
  parseApiError,
  type AuthUser,
  type SessionInfo,
} from "@/lib/api";

type ThemePref = "system" | "light" | "dark";

export default function AccountSettingsPage() {
  const router = useRouter();
  const [user, setUser] = useState<AuthUser | null>(null);
  const [sessions, setSessions] = useState<SessionInfo[]>([]);
  const [loading, setLoading] = useState(true);
  const [themePref, setThemePref] = useState<ThemePref>("system");

  const [name, setName] = useState("");
  const [avatarUrl, setAvatarUrl] = useState("");
  const [curPass, setCurPass] = useState("");
  const [showCurPass, setShowCurPass] = useState(false);
  const [newPass, setNewPass] = useState("");
  const [confirmNewPass, setConfirmNewPass] = useState("");

  const [busy, setBusy] = useState(false);
  const [confirmRevokeOthers, setConfirmRevokeOthers] = useState(false);
  const [revokeTarget, setRevokeTarget] = useState<SessionInfo | null>(null);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    try {
      const saved = localStorage.getItem("stockly-theme") as ThemePref | null;
      if (saved === "light" || saved === "dark" || saved === "system") {
        setThemePref(saved);
      }
    } catch {
      // ignore storage access issues
    }
  }, []);

  const loadAccount = useCallback(async () => {
    setLoading(true);
    try {
      const [meRes, sesRes] = await Promise.all([api.me(), api.listSessions()]);
      setUser(meRes.user);
      setName(meRes.user.name);
      setAvatarUrl(meRes.user.avatar_url || "");
      setSessions(sesRes.data || []);
    } catch (err) {
      setError(parseApiError(err, "Failed to load account settings"));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAccount();
  }, [loadAccount]);

  const applyTheme = (next: ThemePref) => {
    setThemePref(next);
    try {
      localStorage.setItem("stockly-theme", next);
      if (next === "system") {
        document.documentElement.removeAttribute("data-theme");
        document.documentElement.style.colorScheme = "light dark";
      } else {
        document.documentElement.setAttribute("data-theme", next);
        document.documentElement.style.colorScheme = next;
      }
    } catch {
      // ignore storage errors
    }
  };

  async function saveProfile(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await api.updateProfile({ name: name.trim(), avatar_url: avatarUrl || null });
      setNotice("[SAVED] Personal profile updated.");
      await loadAccount();
    } catch (err) {
      setError(parseApiError(err, "Unable to update profile"));
    } finally {
      setBusy(false);
    }
  }

  async function handlePasswordChange(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setNotice("");
    if (newPass !== confirmNewPass) {
      setError("New password and confirmation do not match.");
      return;
    }
    if (!isStrongPassword(newPass, { email: user?.email, name: user?.name })) {
      setError(
        "New password must be 12+ characters with uppercase, lowercase, number, and symbol."
      );
      return;
    }
    setBusy(true);
    try {
      await api.changePassword({
        current_password: curPass,
        new_password: newPass,
        new_password_confirmation: confirmNewPass,
      });
      setCurPass("");
      setNewPass("");
      setConfirmNewPass("");
      setNotice("[SAVED] Password rotated and other sessions revoked.");
      await loadAccount();
    } catch (err) {
      setError(parseApiError(err, "Password update failed"));
    } finally {
      setBusy(false);
    }
  }

  async function handleRevokeOthers() {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const res = await api.revokeOtherSessions();
      setConfirmRevokeOthers(false);
      setNotice(`[REVOKED] Signed out ${res.revoked_count} other active session(s).`);
      await loadAccount();
    } catch (err) {
      setError(parseApiError(err, "Unable to revoke sessions"));
    } finally {
      setBusy(false);
    }
  }

  async function handleRevokeSingle(session: SessionInfo) {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await api.revokeSession(session.id);
      setRevokeTarget(null);
      setNotice(`[REVOKED] Signed out session "${session.name}".`);
      await loadAccount();
    } catch (err) {
      setError(parseApiError(err, "Unable to revoke session"));
    } finally {
      setBusy(false);
    }
  }

  async function handleLogout() {
    await api.logout().catch(() => {});
    router.push("/login");
    router.refresh();
  }

  const content = (
    <SkeletonProvider loading={loading && !user}>
      <div className="w-full space-y-8">
        {notice && (
          <div className="py-2.5 border-b border-[var(--success)]/40 text-xs font-mono text-[var(--success)]">
            {notice}
          </div>
        )}
        {error && (
          <div className="py-2.5 border-b border-[var(--accent)]/40 text-xs font-mono text-[var(--accent)]">
            [ERROR: {error}]
          </div>
        )}

        {/* Identity & Assigned Roles */}
        <SkeletonBox className="nd-card p-5 sm:p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border)] pb-4">
            <div>
              <div className="label-tech">Personal Identity</div>
              <h2 className="font-doto text-xl text-[var(--text-display)] mt-1">
                {user?.name || "Account Profile"}
              </h2>
              <p className="text-xs font-mono text-[var(--text-secondary)]">
                {user?.email}
                {user?.telegram_linked
                  ? ` · Telegram ${user.telegram_username ? `@${user.telegram_username}` : "Linked"}`
                  : ""}
              </p>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {(user?.roles && user.roles.length > 0 ? user.roles : user?.role ? [{ id: 0, slug: user.role, name: user.role, color: "#111111", is_system: true }] : []).map((r) => (
                <StatusBadge key={`${r.slug}-${r.id}`} value={r.slug} label={r.name} />
              ))}
            </div>
          </div>

          <form onSubmit={saveProfile} className="space-y-4">
            <PhotoUploader
              value={avatarUrl}
              onChange={setAvatarUrl}
              folder="avatars"
              label="Profile Avatar"
            />
            <div className="flex flex-col sm:flex-row gap-3 items-end">
              <div className="flex-1 w-full">
                <label className="label-tech block mb-1.5">Display Name</label>
                <input
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="h-11 w-full px-3.5 rounded-[10px] border border-[var(--border-visible)] bg-[var(--surface-raised)] text-sm text-[var(--text-display)]"
                />
              </div>
              <button type="submit" disabled={busy} className="nd-btn-primary h-11 px-6 shrink-0">
                Save Profile
              </button>
            </div>
          </form>
        </SkeletonBox>

        {/* System Appearance */}
        <section className="nd-card p-5 sm:p-6 space-y-3">
          <div className="label-tech">Interface Appearance</div>
          <div className="grid grid-cols-3 gap-2 max-w-md">
            {(
              [
                { id: "system", label: "Auto", icon: Monitor },
                { id: "light", label: "Light", icon: Sun },
                { id: "dark", label: "Dark", icon: Moon },
              ] as const
            ).map((opt) => {
              const Icon = opt.icon;
              const active = themePref === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => applyTheme(opt.id)}
                  className={`h-11 rounded-[10px] border text-xs font-mono uppercase tracking-[0.06em] flex items-center justify-center gap-2 transition-colors ${
                    active
                      ? "bg-[var(--surface-invert)] text-[var(--text-on-invert)] border-[var(--surface-invert)]"
                      : "border-[var(--border-visible)] text-[var(--text-secondary)] hover:text-[var(--text-display)]"
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{opt.label}</span>
                </button>
              );
            })}
          </div>
        </section>

        {/* Password & Security */}
        <section className="nd-card p-5 sm:p-6 space-y-5">
          <div>
            <div className="label-tech">Credentials</div>
            <h2 className="font-doto text-xl text-[var(--text-display)] mt-1">
              Change Password
            </h2>
          </div>

          <form onSubmit={handlePasswordChange} className="space-y-4 max-w-xl">
            <div>
              <label className="label-tech block mb-1.5">Current Password</label>
              <div className="relative">
                <input
                  type={showCurPass ? "text" : "password"}
                  required
                  autoComplete="current-password"
                  value={curPass}
                  onChange={(e) => setCurPass(e.target.value)}
                  className="h-11 w-full pl-3.5 pr-10 rounded-[10px] border border-[var(--border-visible)] bg-[var(--surface-raised)] text-sm text-[var(--text-display)]"
                />
                <button
                  type="button"
                  onClick={() => setShowCurPass((v) => !v)}
                  aria-label={showCurPass ? "Hide current password" : "Show current password"}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-md p-1.5 text-[var(--text-secondary)] hover:text-[var(--text-display)]"
                >
                  {showCurPass ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>
            <PasswordStrengthField
              id="account-new-password"
              label="New Password"
              confirmLabel="Confirm New Password"
              value={newPass}
              onChange={setNewPass}
              confirmValue={confirmNewPass}
              onConfirmChange={setConfirmNewPass}
              emailContext={user?.email}
              nameContext={user?.name}
            />
            <button
              type="submit"
              disabled={
                busy ||
                !curPass ||
                !isStrongPassword(newPass, { email: user?.email, name: user?.name }) ||
                newPass !== confirmNewPass
              }
              className="nd-btn-secondary h-11 px-5 disabled:opacity-45 disabled:cursor-not-allowed"
            >
              Update Password
            </button>
          </form>
        </section>

        {/* Deduplicated Active Sessions */}
        <section className="nd-card p-5 sm:p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="label-tech">Redis-Accelerated Tokens</div>
              <h2 className="font-doto text-xl text-[var(--text-display)] mt-1">
                Active Sessions ({sessions.length})
              </h2>
            </div>
            {sessions.length > 1 && (
              <button
                type="button"
                disabled={busy}
                onClick={() => setConfirmRevokeOthers(true)}
                className="nd-btn-destructive h-9 min-h-[36px] px-3.5 text-[11px]"
              >
                <ShieldAlert className="w-3.5 h-3.5" />
                Sign Out Other Devices
              </button>
            )}
          </div>

          <div className="divide-y divide-[var(--border)] border-t border-[var(--border)]">
            {sessions.map((s) => (
              <div key={s.id} className="py-3 flex items-center justify-between gap-3 text-xs font-mono">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="text-[var(--text-display)] truncate">{s.name}</span>
                    {s.current && (
                      <span className="px-2 py-0.5 rounded-full border border-[var(--success)]/40 text-[10px] text-[var(--success)] shrink-0">
                        CURRENT
                      </span>
                    )}
                  </div>
                  <div className="text-[11px] text-[var(--text-secondary)] mt-0.5">
                    Expires {s.expires_at ? new Date(s.expires_at).toLocaleString() : "N/A"}
                  </div>
                </div>
                {!s.current && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => setRevokeTarget(s)}
                    className="h-9 px-3 rounded-full border border-[var(--border-visible)] text-[var(--accent)] inline-flex items-center gap-1 shrink-0"
                  >
                    <Trash2 className="w-3 h-3" /> Revoke
                  </button>
                )}
              </div>
            ))}
            {!loading && sessions.length === 0 && (
              <EmptyState
                title="No Active Sessions"
                description="Sign-in sessions for your account will appear here."
                className="py-8"
              />
            )}
          </div>
        </section>
      </div>
    </SkeletonProvider>
  );

  // Staff get full management shell once identity is resolved; customers & initial load use the standalone workspace
  if (loading || !user || !isStaffUser(user)) {
    return (
      <div className="min-h-screen bg-[var(--black)] text-[var(--text-primary)]">
        <header
          style={{ paddingTop: "calc(0.75rem + var(--app-safe-top, 0px))" }}
          className="sticky top-0 z-30 border-b border-[var(--border)] bg-[var(--black)] px-4 sm:px-8 pb-3 flex items-center justify-between gap-4"
        >
          <div className="flex items-center gap-3">
            <Link
              href="/shop"
              className="h-9 px-3 rounded-full border border-[var(--border-visible)] text-xs font-mono uppercase inline-flex items-center gap-1.5 text-[var(--text-display)] hover:border-[var(--text-display)]"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              Shop
            </Link>
            <BrandLogo className="w-8 h-8 rounded-full object-contain shrink-0" />
            <h1 className="font-doto text-xl font-bold text-[var(--text-display)]">
              Account Settings
            </h1>
          </div>

          <button
            type="button"
            onClick={handleLogout}
            className="h-9 px-3.5 rounded-full border border-[var(--accent)] text-xs font-mono uppercase text-[var(--accent)] inline-flex items-center gap-1.5"
          >
            <LogOut className="w-3.5 h-3.5" />
            Sign Out
          </button>
        </header>

        <main
          style={{ paddingBottom: "calc(2rem + var(--app-safe-bottom, 0px))" }}
          className="max-w-4xl mx-auto px-4 sm:px-8 py-6"
        >
          {content}
        </main>
        <ConfirmDialog
          open={confirmRevokeOthers}
          title="Sign out all other devices?"
          description="This immediately revokes every active token and clears Redis session fast-paths on all other browsers and Telegram sessions."
          confirmLabel="Sign Out Others"
          variant="destructive"
          busy={busy}
          onConfirm={handleRevokeOthers}
          onCancel={() => setConfirmRevokeOthers(false)}
        />
        <ConfirmDialog
          open={Boolean(revokeTarget)}
          title={`Revoke session "${revokeTarget?.name || ""}"?`}
          description="That device will immediately be signed out and required to authenticate again."
          confirmLabel="Revoke Session"
          variant="destructive"
          busy={busy}
          onConfirm={() => (revokeTarget ? handleRevokeSingle(revokeTarget) : undefined)}
          onCancel={() => setRevokeTarget(null)}
        />
      </div>
    );
  }

  return (
    <AppShell title="Account Settings">
      {content}
      <ConfirmDialog
        open={confirmRevokeOthers}
        title="Sign out all other devices?"
        description="This immediately revokes every active token and clears Redis session fast-paths on all other browsers and Telegram sessions."
        confirmLabel="Sign Out Others"
        variant="destructive"
        busy={busy}
        onConfirm={handleRevokeOthers}
        onCancel={() => setConfirmRevokeOthers(false)}
      />
      <ConfirmDialog
        open={Boolean(revokeTarget)}
        title={`Revoke session "${revokeTarget?.name || ""}"?`}
        description="That device will immediately be signed out and required to authenticate again."
        confirmLabel="Revoke Session"
        variant="destructive"
        busy={busy}
        onConfirm={() => (revokeTarget ? handleRevokeSingle(revokeTarget) : undefined)}
        onCancel={() => setRevokeTarget(null)}
      />
    </AppShell>
  );
}
