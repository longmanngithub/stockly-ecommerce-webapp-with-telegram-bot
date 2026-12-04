"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Compass, Eye, EyeOff, Mail, Play, Send, Trash2 } from "lucide-react";
import { AppShell } from "@/components/shell/AppShell";
import {
  PasswordStrengthField,
  isStrongPassword,
} from "@/components/ui/PasswordStrengthField";
import { PhotoUploader } from "@/components/ui/PhotoUploader";
import { PopoverSelect } from "@/components/ui/PopoverSelect";
import { SkeletonBox, SkeletonProvider } from "@/components/ui/Skeleton";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { ToggleSwitch } from "@/components/ui/ToggleSwitch";
import {
  api,
  parseApiError,
  type AuthUser,
  type PlatformSettings,
  type ScheduledJobItem,
  type SessionInfo,
} from "@/lib/api";

export default function SettingsPage() {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [settings, setSettings] = useState<PlatformSettings | null>(null);
  const [sessions, setSessions] = useState<SessionInfo[]>([]);
  const [jobs, setJobs] = useState<ScheduledJobItem[]>([]);
  const [loading, setLoading] = useState(true);

  const [name, setName] = useState("");
  const [avatarUrl, setAvatarUrl] = useState("");
  const [curPass, setCurPass] = useState("");
  const [showCurPass, setShowCurPass] = useState(false);
  const [newPass, setNewPass] = useState("");
  const [confirmNewPass, setConfirmNewPass] = useState("");

  const [companyName, setCompanyName] = useState("");
  const [companyLogo, setCompanyLogo] = useState("");
  const [taxRate, setTaxRate] = useState("0");
  const [autoReplenish, setAutoReplenish] = useState(true);

  // Gmail SMTP state
  const [smtpEnabled, setSmtpEnabled] = useState(false);
  const [smtpHost, setSmtpHost] = useState("smtp.gmail.com");
  const [smtpPort, setSmtpPort] = useState("587");
  const [smtpEncryption, setSmtpEncryption] = useState("tls");
  const [smtpUsername, setSmtpUsername] = useState("");
  const [smtpPassword, setSmtpPassword] = useState("");
  const [smtpFromAddress, setSmtpFromAddress] = useState("");
  const [smtpFromName, setSmtpFromName] = useState("Stockly");
  const [testEmailTo, setTestEmailTo] = useState("");

  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const meRes = await api.me();
      setUser(meRes.user);
      setName(meRes.user.name);
      setAvatarUrl(meRes.user.avatar_url || "");
      setTestEmailTo((prev) => prev || meRes.user.email || "");

      const sesRes = await api.listSessions();
      setSessions(sesRes.data || []);

      if (meRes.user.role === "super_admin" || meRes.user.role === "admin" || meRes.user.permissions?.includes("settings.manage")) {
        const [setRes, jobRes] = await Promise.all([api.getSettings(), api.listScheduledJobs()]);
        setSettings(setRes.settings);
        setCompanyName(setRes.settings.company_name);
        setCompanyLogo(setRes.settings.company_logo_url || "");
        setTaxRate(String(setRes.settings.default_tax_rate ?? 0));
        setAutoReplenish(setRes.settings.auto_replenish_enabled);
        setSmtpEnabled(Boolean(setRes.settings.smtp_enabled));
        setSmtpHost(setRes.settings.smtp_host || "smtp.gmail.com");
        setSmtpPort(String(setRes.settings.smtp_port ?? 587));
        setSmtpEncryption(setRes.settings.smtp_encryption || "tls");
        setSmtpUsername(setRes.settings.smtp_username || "");
        setSmtpFromAddress(setRes.settings.smtp_from_address || "");
        setSmtpFromName(setRes.settings.smtp_from_name || "Stockly");
        setJobs(jobRes.data || []);
      }
    } catch (err) {
      setError(parseApiError(err, "Failed to load settings"));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  async function saveProfile(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await api.updateProfile({ name: name.trim(), avatar_url: avatarUrl || null });
      setNotice("[SAVED] Account profile & avatar updated.");
      await loadAll();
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
        "New password must be 12+ characters with uppercase, lowercase, number, and symbol, avoiding your name/email or common patterns."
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
      await loadAll();
    } catch (err) {
      setError(parseApiError(err, "Password update failed"));
    } finally {
      setBusy(false);
    }
  }

  async function savePlatformSettings(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await api.updateSettings({
        company_name: companyName.trim(),
        company_logo_url: companyLogo || null,
        default_tax_rate: Number(taxRate) || 0,
        auto_replenish_enabled: autoReplenish,
      });
      setNotice("[SAVED] Platform settings updated.");
    } catch (err) {
      setError(parseApiError(err, "Unable to save platform settings"));
    } finally {
      setBusy(false);
    }
  }

  async function saveSmtpSettings(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const payload: Partial<PlatformSettings> & { smtp_password?: string } = {
        smtp_enabled: smtpEnabled,
        smtp_host: smtpHost.trim() || "smtp.gmail.com",
        smtp_port: Number(smtpPort) || 587,
        smtp_encryption: smtpEncryption,
        smtp_username: smtpUsername.trim() || null,
        smtp_from_address: (smtpFromAddress.trim() || smtpUsername.trim()) || null,
        smtp_from_name: smtpFromName.trim() || "Stockly",
      };
      if (smtpPassword.trim()) {
        payload.smtp_password = smtpPassword.trim();
      }
      const res = await api.updateSettings(payload);
      setSettings(res.settings);
      setSmtpPassword("");
      setNotice("[SAVED] Gmail SMTP configuration updated.");
    } catch (err) {
      setError(parseApiError(err, "Unable to save Gmail SMTP settings"));
    } finally {
      setBusy(false);
    }
  }

  async function handleSendTestEmail(e: React.FormEvent) {
    e.preventDefault();
    if (!testEmailTo.trim()) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const res = await api.sendTestEmail(testEmailTo.trim());
      setNotice(`[EMAIL SENT] ${res.message}`);
    } catch (err) {
      setError(parseApiError(err, "Test email failed"));
    } finally {
      setBusy(false);
    }
  }

  async function runJob(code: string) {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const updated = await api.runScheduledJob(code);
      setNotice(`[JOB ${updated.last_status.toUpperCase()}] ${updated.last_output}`);
      await loadAll();
    } catch (err) {
      setError(parseApiError(err, "Scheduled job execution failed"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <AppShell
      title="Account & Settings"
      subtitle="Personal profile, avatar photo upload, active sessions, platform defaults, and scheduled automation"
    >
      <SkeletonProvider loading={loading && !user}>
        <div className="max-w-4xl space-y-10">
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

          {/* Profile Section */}
          <SkeletonBox className="space-y-4">
            <div className="flex items-center justify-between border-b border-[var(--border)] pb-3">
              <div>
                <h2 className="font-doto text-xl text-[var(--text-display)]">
                  Account Profile
                </h2>
                <p className="text-xs font-mono text-[var(--text-secondary)]">
                  {user?.email} · {user?.role}
                </p>
              </div>
              {user?.role && <StatusBadge value={user.role} />}
            </div>

            <form onSubmit={saveProfile} className="space-y-4">
              <PhotoUploader
                value={avatarUrl}
                onChange={setAvatarUrl}
                folder="avatars"
                label="Profile Avatar (S3 Object Storage)"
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

          {/* Security & Active Sessions */}
          <section className="nd-section space-y-5">
            <h2 className="font-doto text-xl text-[var(--text-display)]">
              Security & Active Sessions
            </h2>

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
                id="settings-new-password"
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
                Rotate Password
              </button>
            </form>

            <div className="divide-y divide-[var(--border)] border-t border-[var(--border)]">
              {sessions.map((s) => (
                <div key={s.id} className="py-3 flex items-center justify-between gap-3 text-xs font-mono">
                  <div>
                    <span className="text-[var(--text-display)]">{s.name}</span>
                    {s.current && (
                      <span className="ml-2 text-[var(--success)]">[CURRENT SESSION]</span>
                    )}
                    <div className="text-[11px] text-[var(--text-secondary)]">
                      Expires {s.expires_at}
                    </div>
                  </div>
                  {!s.current && (
                    <button
                      type="button"
                      onClick={() => api.revokeSession(s.id).then(loadAll)}
                      className="h-8 px-2.5 rounded-full border border-[var(--border-visible)] text-[var(--accent)] inline-flex items-center gap-1"
                    >
                      <Trash2 className="w-3 h-3" /> Revoke
                    </button>
                  )}
                </div>
              ))}
            </div>
          </section>

          {/* Platform Settings & Automation (Admin / Super Admin) */}
          {settings && (
            <section className="nd-section space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-doto text-xl text-[var(--text-display)]">
                  Platform Configuration
                </h2>
                {user?.role === "super_admin" && (
                  <Link href="/onboarding" className="nd-btn-secondary h-9 min-h-[36px] px-3 text-[11px]">
                    <Compass className="w-3.5 h-3.5" /> Re-run Setup Wizard
                  </Link>
                )}
              </div>

              <form onSubmit={savePlatformSettings} className="space-y-4">
                <PhotoUploader
                  value={companyLogo}
                  onChange={setCompanyLogo}
                  folder="branding"
                  label="Organization Logo"
                />
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="label-tech block mb-1.5">Company Name</label>
                    <input
                      value={companyName}
                      onChange={(e) => setCompanyName(e.target.value)}
                      className="h-11 w-full px-3.5 rounded-[10px] border border-[var(--border-visible)] bg-[var(--surface-raised)] text-sm text-[var(--text-display)]"
                    />
                  </div>
                  <div>
                    <label className="label-tech block mb-1.5">Default Tax Rate (%)</label>
                    <input
                      type="number"
                      step="0.1"
                      value={taxRate}
                      onChange={(e) => setTaxRate(e.target.value)}
                      className="h-11 w-full px-3.5 rounded-[10px] border border-[var(--border-visible)] bg-[var(--surface-raised)] text-sm font-mono text-[var(--text-display)]"
                    />
                  </div>
                </div>
                <ToggleSwitch
                  checked={autoReplenish}
                  onChange={setAutoReplenish}
                  label="Automated Reordering Engine"
                  hint="Draft Purchase Orders automatically for low-stock orderpoints"
                />
                <button type="submit" disabled={busy} className="nd-btn-primary h-11 px-6">
                  Save Platform Defaults
                </button>
              </form>
            </section>
          )}

          {/* Email & Gmail SMTP Delivery (Admin / Super Admin) */}
          {settings && (
            <section className="nd-section space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Mail className="w-4 h-4 text-[var(--accent)]" />
                  <h2 className="font-doto text-xl text-[var(--text-display)]">
                    Email &amp; Gmail SMTP
                  </h2>
                </div>
                <StatusBadge
                  value={smtpEnabled && settings.smtp_has_password ? "active" : "draft"}
                  label={smtpEnabled && settings.smtp_has_password ? "SMTP Active" : "Not Configured"}
                />
              </div>

              <p className="text-xs font-mono text-[var(--text-secondary)]">
                Dispatches order confirmations, delivery alerts, quotation emails, and password resets via Gmail SMTP (`smtp.gmail.com`). Use a 16-character Google App Password with 2-Step Verification enabled.
              </p>

              <form onSubmit={saveSmtpSettings} className="space-y-4">
                <ToggleSwitch
                  checked={smtpEnabled}
                  onChange={setSmtpEnabled}
                  label="Enable Gmail SMTP Delivery"
                  hint="When disabled, outbound messages are still recorded in the notification audit log"
                />

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="label-tech block mb-1.5">SMTP Host</label>
                    <input
                      value={smtpHost}
                      onChange={(e) => setSmtpHost(e.target.value)}
                      placeholder="smtp.gmail.com"
                      className="h-11 w-full px-3.5 rounded-[10px] border border-[var(--border-visible)] bg-[var(--surface-raised)] text-sm font-mono text-[var(--text-display)]"
                    />
                  </div>
                  <div>
                    <label className="label-tech block mb-1.5">Port</label>
                    <input
                      type="number"
                      value={smtpPort}
                      onChange={(e) => setSmtpPort(e.target.value)}
                      placeholder="587"
                      className="h-11 w-full px-3.5 rounded-[10px] border border-[var(--border-visible)] bg-[var(--surface-raised)] text-sm font-mono text-[var(--text-display)]"
                    />
                  </div>
                  <div>
                    <label className="label-tech block mb-1.5">Encryption</label>
                    <PopoverSelect
                      value={smtpEncryption}
                      onChange={(v) => {
                        setSmtpEncryption(v);
                        if (v === "ssl" && smtpPort === "587") setSmtpPort("465");
                        if (v === "tls" && smtpPort === "465") setSmtpPort("587");
                      }}
                      options={[
                        { value: "tls", label: "STARTTLS (587)" },
                        { value: "ssl", label: "SSL/TLS (465)" },
                      ]}
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="label-tech block mb-1.5">Gmail Address (Username)</label>
                    <input
                      type="email"
                      value={smtpUsername}
                      onChange={(e) => setSmtpUsername(e.target.value)}
                      placeholder="notifications@gmail.com"
                      className="h-11 w-full px-3.5 rounded-[10px] border border-[var(--border-visible)] bg-[var(--surface-raised)] text-sm font-mono text-[var(--text-display)]"
                    />
                  </div>
                  <div>
                    <label className="label-tech block mb-1.5">Gmail App Password</label>
                    <input
                      type="password"
                      value={smtpPassword}
                      onChange={(e) => setSmtpPassword(e.target.value)}
                      placeholder={settings.smtp_has_password ? "•••••••••••••••• (saved)" : "16-char Google App Password"}
                      className="h-11 w-full px-3.5 rounded-[10px] border border-[var(--border-visible)] bg-[var(--surface-raised)] text-sm font-mono text-[var(--text-display)]"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="label-tech block mb-1.5">From Address</label>
                    <input
                      type="email"
                      value={smtpFromAddress}
                      onChange={(e) => setSmtpFromAddress(e.target.value)}
                      placeholder={smtpUsername || "noreply@stockly.io"}
                      className="h-11 w-full px-3.5 rounded-[10px] border border-[var(--border-visible)] bg-[var(--surface-raised)] text-sm font-mono text-[var(--text-display)]"
                    />
                  </div>
                  <div>
                    <label className="label-tech block mb-1.5">Sender Name</label>
                    <input
                      value={smtpFromName}
                      onChange={(e) => setSmtpFromName(e.target.value)}
                      placeholder="Stockly Store"
                      className="h-11 w-full px-3.5 rounded-[10px] border border-[var(--border-visible)] bg-[var(--surface-raised)] text-sm text-[var(--text-display)]"
                    />
                  </div>
                </div>

                <button type="submit" disabled={busy} className="nd-btn-primary h-11 px-6">
                  Save SMTP Configuration
                </button>
              </form>

              <form onSubmit={handleSendTestEmail} className="pt-4 border-t border-[var(--border)] flex flex-col sm:flex-row gap-3 items-end">
                <div className="flex-1 w-full">
                  <label className="label-tech block mb-1.5">Verify SMTP Connection — Send Test Email</label>
                  <input
                    type="email"
                    required
                    value={testEmailTo}
                    onChange={(e) => setTestEmailTo(e.target.value)}
                    placeholder="recipient@gmail.com"
                    className="h-11 w-full px-3.5 rounded-[10px] border border-[var(--border-visible)] bg-[var(--surface-raised)] text-sm font-mono text-[var(--text-display)]"
                  />
                </div>
                <button type="submit" disabled={busy} className="nd-btn-secondary h-11 px-5 shrink-0 gap-2">
                  <Send className="w-3.5 h-3.5" /> Send Test Email
                </button>
              </form>
            </section>
          )}

          {jobs.length > 0 && (
            <section className="nd-section space-y-4">
              <h2 className="font-doto text-xl text-[var(--text-display)]">
                Scheduled Automation Jobs
              </h2>
              <div className="divide-y divide-[var(--border)] border-t border-[var(--border)]">
                {jobs.map((job) => (
                  <div
                    key={job.code}
                    className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div>
                      <div className="text-sm font-medium text-[var(--text-display)]">
                        {job.name}
                      </div>
                      <div className="text-xs font-mono text-[var(--text-secondary)]">
                        {job.code} · Every {job.interval_minutes}m · Status: {job.last_status}
                        {job.last_output ? ` · ${job.last_output}` : ""}
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => runJob(job.code)}
                      className="nd-btn-secondary h-9 min-h-[36px] px-3 text-[11px] shrink-0"
                    >
                      <Play className="w-3.5 h-3.5" /> Run Now
                    </button>
                  </div>
                ))}
              </div>
            </section>
          )}
        </div>
      </SkeletonProvider>
    </AppShell>
  );
}
