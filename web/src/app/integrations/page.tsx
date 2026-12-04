"use client";

import React, { useCallback, useEffect, useState } from "react";
import { createPortal } from "react-dom";
import {
  Bot,
  CheckCircle2,
  CreditCard,
  Eye,
  EyeOff,
  HardDrive,
  Lock,
  Mail,
  Pencil,
  Plug,
  QrCode,
  RefreshCw,
  Send,
  Trash2,
  X,
} from "lucide-react";
import { AppShell } from "@/components/shell/AppShell";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { PopoverSelect } from "@/components/ui/PopoverSelect";
import { SkeletonBox, SkeletonProvider, useSkeletonRows } from "@/components/ui/Skeleton";
import { ToggleSwitch } from "@/components/ui/ToggleSwitch";
import { acquireScrollLock, releaseScrollLock } from "@/lib/scrollLock";
import { useServerEvents } from "@/lib/useServerEvents";
import {
  api,
  parseApiError,
  type ActiveCredentialRow,
  type IntegrationProviderItem,
} from "@/lib/api";

const PLACEHOLDER_PROVIDERS: IntegrationProviderItem[] = [
  {
    provider: "stripe",
    name: "Stripe Sandbox",
    category: "PAYMENTS",
    description: "In-app card & wallet checkout powered by PaymentIntents.",
    enabled: false,
    status: "standby",
    source: "env",
    public_fields: [],
    public_config: {},
    secret_fields: [],
  },
  {
    provider: "cutluy",
    name: "CutLuy KHQR",
    category: "PAYMENTS",
    description: "Cambodia USD KHQR payment rail with HMAC webhook verification.",
    enabled: false,
    status: "standby",
    source: "env",
    public_fields: [],
    public_config: {},
    secret_fields: [],
  },
  {
    provider: "telegram",
    name: "Telegram Bot & Mini App",
    category: "CHANNELS",
    description: "Deep-link OTP login, RBAC ops commands, and dispatch alerts.",
    enabled: false,
    status: "standby",
    source: "env",
    public_fields: [],
    public_config: {},
    secret_fields: [],
  },
  {
    provider: "gmail_smtp",
    name: "Gmail SMTP",
    category: "MESSAGING",
    description: "Outbound email delivery for invitations and password resets.",
    enabled: false,
    status: "standby",
    source: "env",
    public_fields: [],
    public_config: {},
    secret_fields: [],
  },
];

const PLACEHOLDER_CREDENTIALS: ActiveCredentialRow[] = [
  {
    env_key: "STRIPE_SECRET_KEY",
    provider: "stripe",
    provider_name: "Stripe Sandbox",
    field_key: "secret_key",
    label: "Secret Key",
    is_secret: true,
    masked_value: "sk_t••••••••••••1234",
    has_value: true,
    source: "env",
  },
  {
    env_key: "CUTLUY_API_KEY",
    provider: "cutluy",
    provider_name: "CutLuy KHQR",
    field_key: "api_key",
    label: "CutLuy API Key",
    is_secret: true,
    masked_value: "ck_l••••••••••••abcd",
    has_value: true,
    source: "env",
  },
  {
    env_key: "TELEGRAM_BOT_TOKEN",
    provider: "telegram",
    provider_name: "Telegram Bot & Mini App",
    field_key: "bot_token",
    label: "BotFather Token",
    is_secret: true,
    masked_value: "1234••••••••••••XYZ9",
    has_value: true,
    source: "env",
  },
];

function providerIcon(provider: string) {
  switch (provider) {
    case "stripe":
      return <CreditCard className="w-5 h-5" />;
    case "cutluy":
      return <QrCode className="w-5 h-5" />;
    case "telegram":
      return <Bot className="w-5 h-5" />;
    case "gmail_smtp":
      return <Mail className="w-5 h-5" />;
    case "s3_storage":
      return <HardDrive className="w-5 h-5" />;
    default:
      return <Plug className="w-5 h-5" />;
  }
}

function statusPill(status: IntegrationProviderItem["status"]) {
  if (status === "active") {
    return (
      <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full border border-[var(--success)]/40 bg-[var(--success)]/10 text-[10px] font-mono uppercase tracking-[0.06em] text-[var(--success)]">
        <span className="w-1.5 h-1.5 rounded-full bg-[var(--success)]" />
        Active
      </span>
    );
  }
  if (status === "error") {
    return (
      <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full border border-[var(--accent)]/40 bg-[var(--accent-subtle)] text-[10px] font-mono uppercase tracking-[0.06em] text-[var(--accent)]">
        <span className="w-1.5 h-1.5 rounded-full bg-[var(--accent)]" />
        Error
      </span>
    );
  }
  if (status === "standby") {
    return (
      <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full border border-[var(--border-visible)] text-[10px] font-mono uppercase tracking-[0.06em] text-[var(--text-secondary)]">
        <span className="w-1.5 h-1.5 rounded-full bg-[var(--text-disabled)]" />
        Standby
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full border border-[var(--border)] text-[10px] font-mono uppercase tracking-[0.06em] text-[var(--text-disabled)]">
      Unconfigured
    </span>
  );
}

export default function IntegrationsPage() {
  const [providers, setProviders] = useState<IntegrationProviderItem[]>([]);
  const [credentials, setCredentials] = useState<ActiveCredentialRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [testingProvider, setTestingProvider] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const [editTarget, setEditTarget] = useState<IntegrationProviderItem | null>(null);
  const [draftEnabled, setDraftEnabled] = useState(true);
  const [draftPub, setDraftPub] = useState<Record<string, string>>({});
  const [draftSecrets, setDraftSecrets] = useState<Record<string, string>>({});
  const [showSecrets, setShowSecrets] = useState<Record<string, boolean>>({});

  const [resetConfirm, setResetConfirm] = useState<IntegrationProviderItem | null>(null);
  const [revealedValues, setRevealedValues] = useState<Record<string, string>>({});
  const [revealingKey, setRevealingKey] = useState<string | null>(null);

  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");

  const [testEmailTo, setTestEmailTo] = useState("");
  const [sendingTestEmail, setSendingTestEmail] = useState(false);
  const [testEmailStatus, setTestEmailStatus] = useState<{ ok: boolean; message: string } | null>(
    null
  );

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [provRes, credRes] = await Promise.all([
        api.listIntegrations(),
        api.listIntegrationCredentials(),
      ]);
      setProviders(provRes.data || []);
      setCredentials(credRes.data || []);
    } catch (err) {
      setError(parseApiError(err, "Unable to connect to isolated Integrations Vault"));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAll();
    api
      .me()
      .then((res) => {
        if (res.user?.email) {
          setTestEmailTo((prev) => prev || res.user.email);
        }
      })
      .catch(() => {});
  }, [loadAll]);

  useServerEvents({
    events: ["integration.updated"],
    onEvent: () => {
      void loadAll();
    },
  });

  useEffect(() => {
    if (!editTarget) return;
    acquireScrollLock();
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !saving) setEditTarget(null);
    };
    document.addEventListener("keydown", onEsc);
    return () => {
      releaseScrollLock();
      document.removeEventListener("keydown", onEsc);
    };
  }, [editTarget, saving]);

  function openEdit(item: IntegrationProviderItem) {
    setError("");
    setNotice("");
    setTestEmailStatus(null);
    setDraftEnabled(item.enabled || item.status === "unconfigured");
    const pubCopy: Record<string, string> = {};
    for (const f of item.public_fields) {
      pubCopy[f.key] = item.public_config[f.key] ?? f.default_value ?? "";
    }
    setDraftPub(pubCopy);
    setDraftSecrets({});
    setShowSecrets({});
    setEditTarget(item);
  }

  async function handleSaveEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!editTarget) return;
    setSaving(true);
    setError("");
    setNotice("");
    try {
      await api.updateIntegration(editTarget.provider, {
        enabled: draftEnabled,
        public_config: draftPub,
        secrets: draftSecrets,
      });
      setNotice(
        `[SAVED TO VAULT] ${editTarget.name} credentials encrypted with AES-256-GCM and live immediately.`
      );
      setEditTarget(null);
      await loadAll();
    } catch (err) {
      setError(parseApiError(err, `Failed to update ${editTarget.name}`));
    } finally {
      setSaving(false);
    }
  }

  async function handleTest(provider: string, label: string) {
    setTestingProvider(provider);
    setError("");
    setNotice("");
    try {
      const res = await api.testIntegration(provider);
      if (res.ok) {
        setNotice(`[VERIFIED · ${res.latency_ms}ms] ${label}: ${res.message}`);
      } else {
        setError(`${label}: ${res.message}`);
      }
      await loadAll();
    } catch (err) {
      setError(parseApiError(err, `Connection test failed for ${label}`));
    } finally {
      setTestingProvider(null);
    }
  }

  async function handleConfirmReset() {
    if (!resetConfirm) return;
    setSaving(true);
    setError("");
    setNotice("");
    try {
      await api.deleteIntegration(resetConfirm.provider);
      setNotice(
        `[CLEARED] Vault override removed for ${resetConfirm.name}. Reverted to container defaults.`
      );
      setResetConfirm(null);
      await loadAll();
    } catch (err) {
      setError(parseApiError(err, `Unable to clear ${resetConfirm.name}`));
    } finally {
      setSaving(false);
    }
  }

  async function toggleReveal(row: ActiveCredentialRow) {
    const mapKey = `${row.provider}:${row.field_key}`;
    if (revealedValues[mapKey] !== undefined) {
      setRevealedValues((prev) => {
        const next = { ...prev };
        delete next[mapKey];
        return next;
      });
      return;
    }
    setRevealingKey(mapKey);
    try {
      const res = await api.revealIntegrationCredential(row.provider, row.field_key);
      setRevealedValues((prev) => ({ ...prev, [mapKey]: res.value || "(empty)" }));
      // Automatically re-mask after 15 seconds for shoulder-surfing protection
      setTimeout(() => {
        setRevealedValues((prev) => {
          const next = { ...prev };
          delete next[mapKey];
          return next;
        });
      }, 15_000);
    } catch (err) {
      setError(parseApiError(err, "Unable to reveal credential"));
    } finally {
      setRevealingKey(null);
    }
  }

  async function handleSendTestEmail() {
    if (!testEmailTo.trim()) return;
    setSendingTestEmail(true);
    setTestEmailStatus(null);
    try {
      const res = await api.sendTestEmail(testEmailTo.trim());
      setTestEmailStatus({ ok: res.ok ?? true, message: res.message });
    } catch (err) {
      setTestEmailStatus({
        ok: false,
        message: parseApiError(err, "Unable to send test email. Save active Gmail SMTP credentials first."),
      });
    } finally {
      setSendingTestEmail(false);
    }
  }

  const displayProviders = useSkeletonRows(loading, providers, PLACEHOLDER_PROVIDERS);
  const displayCreds = useSkeletonRows(loading, credentials, PLACEHOLDER_CREDENTIALS);
  const activeCount = providers.filter((p) => p.status === "active").length;

  return (
    <AppShell title="Integrations">
      <SkeletonProvider loading={loading && providers.length === 0}>
        <div className="w-full space-y-8">
          {/* Instrument Toolbar */}
          <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-[var(--border)]">
            <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono uppercase tracking-[0.08em] text-[var(--text-secondary)]">
              {!loading && (
                <span className="px-2.5 py-1 rounded-full border border-[var(--border-visible)] text-[var(--text-display)] tabular-nums">
                  {activeCount}/{providers.length} ACTIVE
                </span>
              )}
            </div>
            <button
              type="button"
              onClick={loadAll}
              disabled={loading}
              className="nd-btn-secondary h-10 min-h-[40px] px-4 text-xs"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
              Refresh Vault
            </button>
          </div>

          {notice && (
            <div
              role="status"
              className="px-4 py-3 rounded-[8px] border border-[var(--success)]/40 bg-[var(--success)]/10 text-xs font-mono text-[var(--success)]"
            >
              {notice}
            </div>
          )}
          {error && (
            <div
              role="alert"
              className="px-4 py-3 rounded-[8px] border border-[var(--accent)]/40 bg-[var(--accent-subtle)] text-xs font-mono text-[var(--accent)]"
            >
              [ERROR: {error}]
            </div>
          )}

          {/* Modular Provider Grid */}
          <SkeletonBox className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {displayProviders.map((item) => {
              const isTesting = testingProvider === item.provider;
              return (
                <div
                  key={item.provider}
                  className="rounded-[12px] border border-[var(--border-visible)] bg-[var(--surface)] p-5 flex flex-col justify-between gap-5"
                >
                  <div className="space-y-3">
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-start gap-3.5 min-w-0">
                        <div className="w-11 h-11 rounded-[10px] border border-[var(--border-visible)] bg-[var(--surface-raised)] text-[var(--text-display)] flex items-center justify-center shrink-0">
                          {providerIcon(item.provider)}
                        </div>
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <h2 className="font-doto text-lg font-bold text-[var(--text-display)] tracking-[-0.01em]">
                              {item.name}
                            </h2>
                            {statusPill(item.status)}
                          </div>
                          <div className="text-[10px] font-mono uppercase tracking-[0.08em] text-[var(--text-disabled)] mt-0.5">
                            {item.category} · SOURCE: {item.source.toUpperCase()}
                          </div>
                        </div>
                      </div>
                    </div>

                    <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
                      {item.description}
                    </p>
                  </div>

                  <div className="pt-3 border-t border-[var(--border)] flex flex-wrap items-center justify-between gap-2.5">
                    <div className="min-w-0 flex-1 text-[11px] font-mono truncate">
                      {item.last_test_ok === true ? (
                        <span className="inline-flex items-center gap-1.5 text-[var(--success)]">
                          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                          <span className="truncate">{item.last_test_message || "Verified"}</span>
                        </span>
                      ) : item.last_test_ok === false ? (
                        <span className="text-[var(--accent)] truncate block">
                          {item.last_test_message || "Connection test failed"}
                        </span>
                      ) : (
                        <span className="text-[var(--text-disabled)]">
                          {item.source === "vault"
                            ? "Encrypted in PostgreSQL Vault"
                            : item.source === "env"
                            ? "Loaded from container env"
                            : "No credentials saved"}
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      {item.source === "vault" && (
                        <button
                          type="button"
                          onClick={() => setResetConfirm(item)}
                          aria-label={`Reset ${item.name} credentials`}
                          title="Reset vault credentials"
                          className="h-9 w-9 rounded-[8px] border border-[var(--border-visible)] text-[var(--accent)] hover:border-[var(--accent)] flex items-center justify-center transition-colors"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => openEdit(item)}
                        className="nd-btn-secondary h-9 min-h-[36px] px-3 text-[11px]"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                        Edit
                      </button>
                      <button
                        type="button"
                        disabled={isTesting}
                        onClick={() => handleTest(item.provider, item.name)}
                        className="h-9 px-3 rounded-full border border-[var(--border)] text-[11px] font-mono uppercase tracking-[0.04em] text-[var(--text-primary)] hover:border-[var(--text-display)] disabled:opacity-45 transition-colors whitespace-nowrap"
                      >
                        {isTesting ? "Testing..." : "Test"}
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </SkeletonBox>

          {/* Active Credentials Masked Registry */}
          <SkeletonBox className="space-y-3">
            <div className="space-y-1">
              <div className="label-tech flex items-center gap-2">
                <Lock className="w-3.5 h-3.5" />
                <span>ACTIVE CREDENTIALS REGISTRY</span>
              </div>
              <p className="text-xs text-[var(--text-secondary)]">
                Sensitive values remain encrypted in the isolated integrations microservice and masked by default. Changes propagate immediately without container restarts; reveals are audit logged and auto-mask after 15 seconds.
              </p>
            </div>

            <div className="rounded-[12px] border border-[var(--border-visible)] bg-[var(--surface)] divide-y divide-[var(--border)] overflow-hidden">
              {displayCreds.map((row) => {
                const mapKey = `${row.provider}:${row.field_key}`;
                const revealed = revealedValues[mapKey];
                const isRevealing = revealingKey === mapKey;
                return (
                  <div
                    key={mapKey}
                    className="px-4 py-3.5 flex items-center justify-between gap-4"
                  >
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-[11px] font-mono uppercase tracking-[0.08em] text-[var(--text-secondary)]">
                          {row.env_key}
                        </span>
                        <span className="px-1.5 py-0.5 rounded-[4px] border border-[var(--border)] text-[9px] font-mono uppercase text-[var(--text-disabled)]">
                          {row.provider_name} · {row.source.toUpperCase()}
                        </span>
                      </div>
                      <div className="font-mono text-xs sm:text-sm text-[var(--text-display)] break-all">
                        {revealed !== undefined
                          ? revealed
                          : row.has_value
                          ? row.masked_value
                          : "(not set)"}
                      </div>
                    </div>

                    {row.has_value && (
                      <button
                        type="button"
                        disabled={isRevealing}
                        onClick={() => toggleReveal(row)}
                        aria-label={
                          revealed !== undefined ? `Hide ${row.env_key}` : `Reveal ${row.env_key}`
                        }
                        className="h-10 w-10 rounded-full border border-[var(--border-visible)] flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-display)] shrink-0"
                      >
                        {revealed !== undefined ? (
                          <EyeOff className="w-4 h-4" />
                        ) : (
                          <Eye className="w-4 h-4" />
                        )}
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </SkeletonBox>
        </div>
      </SkeletonProvider>

      {/* Edit Provider Credentials Modal */}
      {editTarget &&
        typeof document !== "undefined" &&
        createPortal(
        <div
          className="fixed inset-0 z-[60] flex items-end sm:items-center justify-center p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-label={`Edit ${editTarget.name}`}
        >
          <div
            className="fixed inset-0 bg-black/65 touch-none anim-fade-in"
            onClick={() => !saving && setEditTarget(null)}
          />
          <form
            onSubmit={handleSaveEdit}
            data-scroll-lock-allow="true"
            style={{ paddingBottom: "calc(1.25rem + var(--app-safe-bottom, 0px))" }}
            className="relative z-10 w-full sm:max-w-lg max-h-[90vh] overflow-y-auto overscroll-contain rounded-t-[16px] sm:rounded-[14px] border border-[var(--border-visible)] bg-[var(--surface)] p-5 sm:p-6 space-y-5 anim-modal-in"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="label-tech">{editTarget.category} {"//"} VAULT CONFIG</div>
                <h2 className="font-doto text-2xl text-[var(--text-display)] mt-1">
                  Edit {editTarget.name}
                </h2>
                <p className="text-xs text-[var(--text-secondary)] mt-0.5">
                  Changes take effect immediately across all services without restarts.
                </p>
              </div>
              <button
                type="button"
                disabled={saving}
                onClick={() => setEditTarget(null)}
                aria-label="Close modal"
                className="h-9 w-9 rounded-full border border-[var(--border)] flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-display)] shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="pt-1 border-t border-[var(--border)]">
              <ToggleSwitch
                checked={draftEnabled}
                onChange={setDraftEnabled}
                label={`Enable ${editTarget.name}`}
                hint="When disabled, credentials stay safely encrypted in the Vault in Standby mode."
              />
            </div>

            <div className="space-y-4">
              {editTarget.public_fields.map((field) => (
                <div key={field.key}>
                  <label className="label-tech block mb-1.5">{field.label}</label>
                  {field.input_type === "select" && field.options ? (
                    <PopoverSelect
                      value={draftPub[field.key] ?? field.default_value ?? ""}
                      onChange={(val) =>
                        setDraftPub((prev) => ({ ...prev, [field.key]: val }))
                      }
                      options={field.options.map((opt) => ({
                        value: opt,
                        label: opt.toUpperCase(),
                      }))}
                    />
                  ) : (
                    <input
                      type={field.input_type === "number" ? "number" : "text"}
                      value={draftPub[field.key] ?? ""}
                      onChange={(e) =>
                        setDraftPub((prev) => ({ ...prev, [field.key]: e.target.value }))
                      }
                      placeholder={field.placeholder}
                      className="h-11 w-full px-3.5 rounded-[8px] border border-[var(--border-visible)] bg-[var(--surface-raised)] text-sm font-mono text-[var(--text-display)]"
                    />
                  )}
                  {field.help_text && (
                    <p className="mt-1 text-[11px] text-[var(--text-secondary)]">
                      {field.help_text}
                    </p>
                  )}
                </div>
              ))}

              {editTarget.secret_fields.map((sec) => {
                const visible = Boolean(showSecrets[sec.key]);
                return (
                  <div key={sec.key}>
                    <div className="flex items-center justify-between gap-2 mb-1.5">
                      <label className="label-tech">{sec.label}</label>
                      {sec.has_value && (
                        <span className="text-[10px] font-mono text-[var(--success)]">
                          SAVED ({sec.masked_value})
                        </span>
                      )}
                    </div>
                    <div className="relative">
                      <input
                        type={visible ? "text" : "password"}
                        value={draftSecrets[sec.key] ?? ""}
                        onChange={(e) =>
                          setDraftSecrets((prev) => ({
                            ...prev,
                            [sec.key]: e.target.value,
                          }))
                        }
                        placeholder={
                          sec.has_value
                            ? "Leave blank to keep existing encrypted value"
                            : sec.placeholder
                        }
                        autoComplete="new-password"
                        className="h-11 w-full pl-3.5 pr-11 rounded-[8px] border border-[var(--border-visible)] bg-[var(--surface-raised)] text-sm font-mono text-[var(--text-display)]"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          setShowSecrets((prev) => ({
                            ...prev,
                            [sec.key]: !prev[sec.key],
                          }))
                        }
                        aria-label={`Toggle ${sec.label} visibility`}
                        className="absolute right-2 top-1.5 h-8 w-8 rounded-full flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-display)]"
                      >
                        {visible ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>
                );
              })}

              {editTarget.provider === "gmail_smtp" && (
                <div className="pt-4 border-t border-[var(--border)] space-y-2.5">
                  <label className="label-tech block">Send Test Email (uses saved SMTP)</label>
                  <div className="flex flex-col sm:flex-row gap-2">
                    <input
                      type="email"
                      value={testEmailTo}
                      onChange={(e) => setTestEmailTo(e.target.value)}
                      placeholder="recipient@gmail.com"
                      className="h-10 flex-1 px-3 rounded-[8px] border border-[var(--border-visible)] bg-[var(--surface-raised)] text-xs font-mono text-[var(--text-display)]"
                    />
                    <button
                      type="button"
                      disabled={sendingTestEmail || !testEmailTo.trim()}
                      onClick={handleSendTestEmail}
                      className="nd-btn-secondary h-10 min-h-[40px] px-4 text-[11px] shrink-0"
                    >
                      <Send className="w-3.5 h-3.5" />
                      {sendingTestEmail ? "Sending..." : "Send Test"}
                    </button>
                  </div>
                  {testEmailStatus && (
                    <div
                      className={`text-[11px] font-mono ${
                        testEmailStatus.ok ? "text-[var(--success)]" : "text-[var(--accent)]"
                      }`}
                    >
                      {testEmailStatus.message}
                    </div>
                  )}
                </div>
              )}
            </div>

            <div className="pt-2 grid grid-cols-2 gap-2.5">
              <button
                type="button"
                disabled={saving}
                onClick={() => setEditTarget(null)}
                className="nd-btn-secondary h-11 w-full text-xs"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="nd-btn-primary h-11 w-full text-xs"
              >
                {saving ? "[ENCRYPTING...]" : "Save"}
              </button>
            </div>
          </form>
        </div>,
        document.body
      )}

      <ConfirmDialog
        open={Boolean(resetConfirm)}
        title={`Reset ${resetConfirm?.name || ""}?`}
        description={`Clearing stored Vault credentials for ${resetConfirm?.name || "this provider"} permanently deletes its encrypted secrets from the Vault database and falls back to container environment defaults.`}
        confirmLabel="Clear Vault Secret"
        variant="destructive"
        busy={saving}
        onConfirm={handleConfirmReset}
        onCancel={() => setResetConfirm(null)}
      />
    </AppShell>
  );
}
