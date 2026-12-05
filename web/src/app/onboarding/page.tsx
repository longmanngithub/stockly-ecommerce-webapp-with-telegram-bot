"use client";

import React, { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft, ArrowRight, CheckCircle2 } from "lucide-react";
import { AppShell } from "@/components/shell/AppShell";
import { PhotoUploader } from "@/components/ui/PhotoUploader";
import { PopoverSelect } from "@/components/ui/PopoverSelect";
import { SkeletonBox, SkeletonProvider } from "@/components/ui/Skeleton";
import { ToggleSwitch } from "@/components/ui/ToggleSwitch";
import { api, parseApiError } from "@/lib/api";

const STEPS = [
  "Organization",
  "Warehouse",
  "Supply Chain",
  "Integrations",
  "Activate",
];

export default function OnboardingPage() {
  const router = useRouter();
  const [step, setStep] = useState(0);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [alreadyDone, setAlreadyDone] = useState(false);

  const [companyName, setCompanyName] = useState("Stockly Enterprise");
  const [logoUrl, setLogoUrl] = useState("");
  const [currency, setCurrency] = useState("USD");
  const [taxRate, setTaxRate] = useState("8.5");
  const [countryCode, setCountryCode] = useState("US");
  const [timezone, setTimezone] = useState("UTC");

  const [warehouseCode, setWarehouseCode] = useState("WH");
  const [warehouseName, setWarehouseName] = useState("Main Retail Warehouse");

  const [supplierName, setSupplierName] = useState("");
  const [supplierEmail, setSupplierEmail] = useState("");
  const [autoReplenish, setAutoReplenish] = useState(true);

  const [s3Enabled, setS3Enabled] = useState(true);
  const [botUsername, setBotUsername] = useState("");

  useEffect(() => {
    api
      .onboardingStatus()
      .then((res) => {
        if (res.completed) {
          setAlreadyDone(true);
          router.replace("/dashboard");
          return;
        }
        setAlreadyDone(false);
        const s = res.settings;
        if (s) {
          setCompanyName(s.company_name || "Stockly Enterprise");
          setLogoUrl(s.company_logo_url || "");
          setCurrency(s.currency || "USD");
          setTaxRate(String(s.default_tax_rate ?? 0));
          setCountryCode(s.country_code || "US");
          setTimezone(s.timezone || "UTC");
          setWarehouseCode(s.default_warehouse_code || "WH");
          setAutoReplenish(Boolean(s.auto_replenish_enabled));
          setS3Enabled(Boolean(s.s3_enabled));
          setBotUsername(s.telegram_bot_username || "");
        }
      })
      .catch((err) => setError(parseApiError(err, "Unable to read onboarding state")))
      .finally(() => setLoading(false));
  }, [router]);

  async function handleComplete() {
    setSubmitting(true);
    setError("");
    try {
      await api.completeOnboarding({
        company_name: companyName.trim(),
        company_logo_url: logoUrl || undefined,
        currency,
        default_tax_rate: Number(taxRate) || 0,
        country_code: countryCode.trim().toUpperCase(),
        timezone,
        default_warehouse_code: warehouseCode.trim().toUpperCase(),
        default_warehouse_name: warehouseName.trim(),
        default_supplier_name: supplierName.trim() || undefined,
        default_supplier_email: supplierEmail.trim() || undefined,
        auto_replenish_enabled: autoReplenish,
        s3_enabled: s3Enabled,
        telegram_bot_username: botUsername.trim() || undefined,
      });
      router.push("/dashboard");
      router.refresh();
    } catch (err) {
      setError(parseApiError(err, "Super Admin permissions required to activate onboarding"));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <AppShell
      title="Platform Setup"
      subtitle="Super Admin onboarding wizard for organization defaults, warehouse, supply chain, and storage"
    >
      <SkeletonProvider loading={loading}>
        <div className="w-full space-y-8">
          {error && (
            <div className="p-3.5 rounded-[10px] border border-[var(--accent)] text-xs font-mono text-[var(--accent)]">
              [ERROR: {error}]
            </div>
          )}

          {alreadyDone && (
            <div className="p-3.5 rounded-[10px] border border-[var(--success)]/40 text-xs font-mono text-[var(--success)] flex items-center justify-between gap-3">
              <span>[ACTIVE] Platform onboarding already completed. Re-running updates enterprise defaults.</span>
            </div>
          )}

          {/* Stepper Indicator (border-only, zero background clutter) */}
          <div className="flex items-center gap-2 overflow-x-auto pb-2 border-b border-[var(--border)]">
            {STEPS.map((label, idx) => {
              const active = idx === step;
              const done = idx < step;
              return (
                <button
                  key={label}
                  type="button"
                  onClick={() => setStep(idx)}
                  className={`h-9 px-3.5 rounded-full text-xs font-mono uppercase tracking-[0.06em] whitespace-nowrap shrink-0 flex items-center gap-2 transition-colors ${
                    active
                      ? "bg-[var(--surface-invert)] text-[var(--text-on-invert)]"
                      : done
                      ? "border border-[var(--border-visible)] text-[var(--text-display)]"
                      : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                  }`}
                >
                  <span>0{idx + 1}</span>
                  <span>{label}</span>
                </button>
              );
            })}
          </div>

          <SkeletonBox className="space-y-6">
            {step === 0 && (
              <div className="space-y-5">
                <div>
                  <div className="label-tech">Step 01 // Organization Identity</div>
                  <h2 className="font-doto text-2xl text-[var(--text-display)] mt-1">
                    Company Profile & Fiscal Rules
                  </h2>
                </div>

                <PhotoUploader
                  value={logoUrl}
                  onChange={setLogoUrl}
                  folder="branding"
                  label="Company Logo (S3 Object Storage)"
                />

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="label-tech block mb-1.5">Organization Name</label>
                    <input
                      value={companyName}
                      onChange={(e) => setCompanyName(e.target.value)}
                      className="h-11 w-full px-3.5 rounded-[10px] border border-[var(--border-visible)] bg-[var(--surface-raised)] text-sm text-[var(--text-display)]"
                    />
                  </div>
                  <div>
                    <label className="label-tech block mb-1.5">Default Currency</label>
                    <PopoverSelect
                      value={currency}
                      onChange={setCurrency}
                      options={[
                        { value: "USD", label: "USD — US Dollar" },
                        { value: "EUR", label: "EUR — Euro" },
                        { value: "GBP", label: "GBP — British Pound" },
                        { value: "JPY", label: "JPY — Japanese Yen" },
                      ]}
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
                  <div>
                    <label className="label-tech block mb-1.5">Country / Region</label>
                    <input
                      maxLength={3}
                      value={countryCode}
                      onChange={(e) => setCountryCode(e.target.value.toUpperCase())}
                      className="h-11 w-full px-3.5 rounded-[10px] border border-[var(--border-visible)] bg-[var(--surface-raised)] text-sm font-mono uppercase text-[var(--text-display)]"
                    />
                  </div>
                </div>
              </div>
            )}

            {step === 1 && (
              <div className="space-y-5">
                <div>
                  <div className="label-tech">Step 02 // Logistics & Routing</div>
                  <h2 className="font-doto text-2xl text-[var(--text-display)] mt-1">
                    Primary Warehouse Hub
                  </h2>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="label-tech block mb-1.5">Warehouse Code</label>
                    <input
                      maxLength={8}
                      value={warehouseCode}
                      onChange={(e) => setWarehouseCode(e.target.value.toUpperCase())}
                      className="h-11 w-full px-3.5 rounded-[10px] border border-[var(--border-visible)] bg-[var(--surface-raised)] text-sm font-mono uppercase text-[var(--text-display)]"
                    />
                  </div>
                  <div>
                    <label className="label-tech block mb-1.5">Warehouse Name</label>
                    <input
                      value={warehouseName}
                      onChange={(e) => setWarehouseName(e.target.value)}
                      className="h-11 w-full px-3.5 rounded-[10px] border border-[var(--border-visible)] bg-[var(--surface-raised)] text-sm text-[var(--text-display)]"
                    />
                  </div>
                </div>
              </div>
            )}

            {step === 2 && (
              <div className="space-y-5">
                <div>
                  <div className="label-tech">Step 03 // Suppliers & Reordering</div>
                  <h2 className="font-doto text-2xl text-[var(--text-display)] mt-1">
                    Procurement & Auto-Replenishment
                  </h2>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="label-tech block mb-1.5">Add Optional Supplier</label>
                    <input
                      value={supplierName}
                      onChange={(e) => setSupplierName(e.target.value)}
                      placeholder="e.g. Milan Outerwear Partners"
                      className="h-11 w-full px-3.5 rounded-[10px] border border-[var(--border-visible)] bg-[var(--surface-raised)] text-sm text-[var(--text-display)]"
                    />
                  </div>
                  <div>
                    <label className="label-tech block mb-1.5">Supplier Order Email</label>
                    <input
                      type="email"
                      value={supplierEmail}
                      onChange={(e) => setSupplierEmail(e.target.value)}
                      placeholder="orders@vendor.com"
                      className="h-11 w-full px-3.5 rounded-[10px] border border-[var(--border-visible)] bg-[var(--surface-raised)] text-sm text-[var(--text-display)]"
                    />
                  </div>
                </div>
                <div className="pt-2 border-t border-[var(--border)]">
                  <ToggleSwitch
                    checked={autoReplenish}
                    onChange={setAutoReplenish}
                    label="Enable scheduled auto-replenishment"
                    hint="Automatically draft Purchase Orders whenever forecasted SKU availability drops below min_qty"
                  />
                </div>
              </div>
            )}

            {step === 3 && (
              <div className="space-y-5">
                <div>
                  <div className="label-tech">Step 04 // Media & Channels</div>
                  <h2 className="font-doto text-2xl text-[var(--text-display)] mt-1">
                    Object Storage & Telegram Integration
                  </h2>
                </div>
                <ToggleSwitch
                  checked={s3Enabled}
                  onChange={setS3Enabled}
                  label="S3-Compatible Object Storage (MinIO / R2 / S3)"
                  hint="Store product photography, organization branding, and user avatars in S3 buckets"
                />
                <div>
                  <label className="label-tech block mb-1.5">Telegram Bot Handle (Optional)</label>
                  <input
                    value={botUsername}
                    onChange={(e) => setBotUsername(e.target.value)}
                    placeholder="@stockly_enterprise_bot"
                    className="h-11 w-full px-3.5 rounded-[10px] border border-[var(--border-visible)] bg-[var(--surface-raised)] text-sm font-mono text-[var(--text-display)]"
                  />
                </div>
              </div>
            )}

            {step === 4 && (
              <div className="space-y-4">
                <div>
                  <div className="label-tech">Step 05 // Final Verification</div>
                  <h2 className="font-doto text-2xl text-[var(--text-display)] mt-1">
                    Ready to Activate Workspace
                  </h2>
                </div>
                <div className="divide-y divide-[var(--border)] border-y border-[var(--border)] text-sm">
                  <div className="py-3 flex items-center justify-between">
                    <span className="label-tech">Company</span>
                    <span className="font-medium text-[var(--text-display)]">{companyName}</span>
                  </div>
                  <div className="py-3 flex items-center justify-between">
                    <span className="label-tech">Fiscal</span>
                    <span className="font-mono text-[var(--text-display)]">
                      {currency} · Tax {taxRate}% · {countryCode}
                    </span>
                  </div>
                  <div className="py-3 flex items-center justify-between">
                    <span className="label-tech">Warehouse</span>
                    <span className="font-mono text-[var(--text-display)]">
                      {warehouseCode} — {warehouseName}
                    </span>
                  </div>
                  <div className="py-3 flex items-center justify-between">
                    <span className="label-tech">Automation</span>
                    <span className="font-mono text-[var(--text-display)]">
                      Auto-Replenish: {autoReplenish ? "ON" : "OFF"} · S3: {s3Enabled ? "ON" : "OFF"}
                    </span>
                  </div>
                </div>
              </div>
            )}
          </SkeletonBox>

          <div className="pt-4 border-t border-[var(--border)] flex items-center justify-between gap-3">
            <button
              type="button"
              disabled={step === 0}
              onClick={() => setStep((s) => Math.max(0, s - 1))}
              className="nd-btn-secondary h-11 px-5 disabled:opacity-35"
            >
              <ArrowLeft className="w-4 h-4" /> Previous
            </button>

            {step < STEPS.length - 1 ? (
              <button
                type="button"
                onClick={() => setStep((s) => Math.min(STEPS.length - 1, s + 1))}
                className="nd-btn-primary h-11 px-5"
              >
                Continue <ArrowRight className="w-4 h-4" />
              </button>
            ) : (
              <button
                type="button"
                disabled={submitting}
                onClick={handleComplete}
                className="nd-btn-primary h-11 px-6"
              >
                <CheckCircle2 className="w-4 h-4" />
                {submitting ? "Activating..." : "Activate Platform"}
              </button>
            )}
          </div>
        </div>
      </SkeletonProvider>
    </AppShell>
  );
}
