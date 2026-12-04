"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Compass, Database, FolderOpen, Mail, Play, RefreshCw, Send } from "lucide-react";
import { AppShell } from "@/components/shell/AppShell";
import { BrandLogo } from "@/components/ui/BrandLogo";
import { PopoverSelect } from "@/components/ui/PopoverSelect";
import { SkeletonBox, SkeletonProvider } from "@/components/ui/Skeleton";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { ToggleSwitch } from "@/components/ui/ToggleSwitch";
import {
  api,
  parseApiError,
  type AuthUser,
  type PlatformSettings,
  type RedisStats,
  type ScheduledJobItem,
} from "@/lib/api";

export default function StoreSettingsPage() {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [settings, setSettings] = useState<PlatformSettings | null>(null);
  const [redisStats, setRedisStats] = useState<RedisStats | null>(null);
  const [jobs, setJobs] = useState<ScheduledJobItem[]>([]);
  const [loading, setLoading] = useState(true);

  const [companyName, setCompanyName] = useState("");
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
    setError("");
    try {
      const [meRes, setRes, jobRes, redisRes] = await Promise.all([
        api.me(),
        api.getSettings(),
        api.listScheduledJobs(),
        api.getRedisStats().catch(() => null),
      ]);
      setUser(meRes.user);
      setTestEmailTo((prev) => prev || meRes.user.email || "");
      setSettings(setRes.settings);
      setCompanyName(setRes.settings.company_name);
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
      if (redisRes) setRedisStats(redisRes);
    } catch (err) {
      setError(parseApiError(err, "Failed to load store settings"));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  async function savePlatformSettings(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await api.updateSettings({
        company_name: companyName.trim(),
        default_tax_rate: Number(taxRate) || 0,
        auto_replenish_enabled: autoReplenish,
      });
      setNotice("[SAVED] Store defaults updated.");
      await loadAll();
    } catch (err) {
      setError(parseApiError(err, "Unable to save store settings"));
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
    <AppShell title="Store Settings">
      <SkeletonProvider loading={loading && !settings}>
        <div className="max-w-4xl space-y-8">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border)] pb-4">
            <div className="text-xs font-mono text-[var(--text-secondary)]">
              Organization defaults, local brand assets, Gmail SMTP, Redis telemetry, and workers.
            </div>
            <Link href="/account" className="nd-btn-secondary h-9 min-h-[36px] px-4 text-[11px]">
              Open Personal Account Settings →
            </Link>
          </div>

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

          {/* Local Brand Assets (No S3) */}
          <SkeletonBox className="nd-card p-5 sm:p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <FolderOpen className="w-4 h-4 text-[var(--accent)]" />
                <h2 className="font-doto text-xl text-[var(--text-display)]">
                  System Logos (Local Disk)
                </h2>
              </div>
              <StatusBadge value="active" label="Filesystem Mounted" />
            </div>

            <p className="text-xs font-mono text-[var(--text-secondary)] leading-relaxed">
              Drop your light and dark logo files directly into{" "}
              <code className="px-1.5 py-0.5 rounded bg-[var(--surface-raised)] text-[var(--text-display)]">
                web/public/brand/
              </code>{" "}
              as <code className="text-[var(--text-display)]">logo-light.png</code> (or <code>.svg</code> / <code>.webp</code>) and{" "}
              <code className="text-[var(--text-display)]">logo-dark.png</code> (or <code>.svg</code> / <code>.webp</code>). No S3 required — Docker mounts this directory read-only and serves them via <code>/api/brand/light</code> &amp; <code>/api/brand/dark</code>.
            </p>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="p-4 rounded-[10px] border border-[#E8E8E8] bg-[#F5F5F5] text-[#111111] flex items-center gap-3">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src="/api/brand/light" alt="Light theme logo" className="w-10 h-10 object-contain" />
                <div>
                  <div className="text-[10px] font-mono uppercase tracking-[0.08em] text-[#595959]">Light Surface</div>
                  <div className="text-xs font-mono">logo-light.*</div>
                </div>
              </div>
              <div className="p-4 rounded-[10px] border border-[#333333] bg-[#000000] text-[#FFFFFF] flex items-center gap-3">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src="/api/brand/dark" alt="Dark theme logo" className="w-10 h-10 object-contain" />
                <div>
                  <div className="text-[10px] font-mono uppercase tracking-[0.08em] text-[#A3A3A3]">Dark Surface</div>
                  <div className="text-xs font-mono">logo-dark.*</div>
                </div>
              </div>
              <div className="p-4 rounded-[10px] border border-[var(--border)] bg-[var(--surface-raised)] flex items-center gap-3">
                <BrandLogo className="w-10 h-10 object-contain shrink-0" />
                <div>
                  <div className="label-tech">Active Theme</div>
                  <div className="text-xs font-mono text-[var(--text-display)]">Auto-Matched</div>
                </div>
              </div>
            </div>
          </SkeletonBox>

          {/* Store Configuration */}
          {settings && (
            <section className="nd-card p-5 sm:p-6 space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-doto text-xl text-[var(--text-display)]">
                  Store &amp; Replenishment Defaults
                </h2>
                {user?.role === "super_admin" && (
                  <Link href="/onboarding" className="nd-btn-secondary h-9 min-h-[36px] px-3 text-[11px]">
                    <Compass className="w-3.5 h-3.5" /> Re-run Setup Wizard
                  </Link>
                )}
              </div>

              <form onSubmit={savePlatformSettings} className="space-y-4">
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
                  Save Store Defaults
                </button>
              </form>
            </section>
          )}

          {/* Redis Cache, TTL & Shopping Bag Telemetry */}
          {redisStats && (
            <section className="nd-card p-5 sm:p-6 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Database className="w-4 h-4 text-[var(--accent)]" />
                  <h2 className="font-doto text-xl text-[var(--text-display)]">
                    Redis Cache &amp; TTL Telemetry
                  </h2>
                </div>
                <div className="flex items-center gap-2">
                  <StatusBadge
                    value={redisStats.connected ? "active" : "cancel"}
                    label={redisStats.connected ? `Connected v${redisStats.version}` : "Disconnected"}
                  />
                  <button
                    type="button"
                    onClick={() => api.getRedisStats().then(setRedisStats).catch(() => {})}
                    aria-label="Refresh Redis metrics"
                    className="h-8 w-8 rounded-full border border-[var(--border-visible)] flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-display)]"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="p-3.5 rounded-[10px] border border-[var(--border)] bg-[var(--surface-raised)]">
                  <div className="label-tech">Hit Rate</div>
                  <div className="font-doto text-2xl text-[var(--text-display)] tabular-nums mt-1">
                    {redisStats.hit_rate_pct}%
                  </div>
                </div>
                <div className="p-3.5 rounded-[10px] border border-[var(--border)] bg-[var(--surface-raised)]">
                  <div className="label-tech">Memory Used</div>
                  <div className="font-doto text-2xl text-[var(--text-display)] tabular-nums mt-1">
                    {redisStats.used_memory_human}
                  </div>
                </div>
                <div className="p-3.5 rounded-[10px] border border-[var(--border)] bg-[var(--surface-raised)]">
                  <div className="label-tech">RBAC Epoch</div>
                  <div className="font-doto text-2xl text-[var(--text-display)] tabular-nums mt-1">
                    v{redisStats.rbac_epoch}
                  </div>
                </div>
                <div className="p-3.5 rounded-[10px] border border-[var(--border)] bg-[var(--surface-raised)]">
                  <div className="label-tech">Cache Store</div>
                  <div className="font-mono text-sm text-[var(--text-display)] uppercase mt-2">
                    {redisStats.cache_store} ({redisStats.driver})
                  </div>
                </div>
              </div>

              <div className="divide-y divide-[var(--border)] border border-[var(--border)] rounded-[10px] overflow-hidden">
                {redisStats.ttl_policies.map((pol) => (
                  <div
                    key={pol.key_pattern}
                    className="px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs font-mono bg-[var(--surface)]"
                  >
                    <div>
                      <div className="text-[var(--text-display)]">{pol.key_pattern}</div>
                      <div className="text-[11px] text-[var(--text-secondary)]">{pol.purpose}</div>
                    </div>
                    <span className="px-2 py-0.5 rounded border border-[var(--border-visible)] text-[11px] text-[var(--text-primary)] tabular-nums">
                      TTL {pol.ttl_seconds >= 86400 ? `${Math.round(pol.ttl_seconds / 86400)}d` : `${pol.ttl_seconds}s`}
                    </span>
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* Email & Gmail SMTP Delivery */}
          {settings && (
            <section className="nd-card p-5 sm:p-6 space-y-5">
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

              <form onSubmit={saveSmtpSettings} className="space-y-4">
                <ToggleSwitch
                  checked={smtpEnabled}
                  onChange={setSmtpEnabled}
                  label="Enable Gmail SMTP Delivery"
                  hint="Dispatches order receipts, staff invites, and password resets via Gmail SMTP"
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
                    <label className="label-tech block mb-1.5">Gmail Address</label>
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
                  <label className="label-tech block mb-1.5">Send Test Email</label>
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
                  <Send className="w-3.5 h-3.5" /> Send Test
                </button>
              </form>
            </section>
          )}

          {jobs.length > 0 && (
            <section className="nd-card p-5 sm:p-6 space-y-4">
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
