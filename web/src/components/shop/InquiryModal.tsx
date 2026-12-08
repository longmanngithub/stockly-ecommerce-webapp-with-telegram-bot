"use client";

import React, { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { ArrowRight, CheckCircle2, X } from "lucide-react";
import { api, parseApiError } from "@/lib/api";
import { acquireScrollLock, releaseScrollLock } from "@/lib/scrollLock";

export function InquiryModal({
  open,
  onClose,
  defaultSubject = "",
}: {
  open: boolean;
  onClose: () => void;
  defaultSubject?: string;
}) {
  const [name, setName] = useState("");
  const [contactName, setContactName] = useState("");
  const [partnerName, setPartnerName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [countryCode, setCountryCode] = useState("US");
  const [expectedRev, setExpectedRev] = useState("");
  const [description, setDescription] = useState("");
  const [hp, setHp] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [reference, setReference] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setName(defaultSubject);
    setError("");
    setReference(null);
    acquireScrollLock();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => {
      releaseScrollLock();
      document.removeEventListener("keydown", onKey);
    };
  }, [open, defaultSubject, onClose]);

  if (!open || typeof document === "undefined") return null;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const sp = new URLSearchParams(window.location.search);
      const res = await api.submitPublicInquiry({
        name: name.trim(),
        contact_name: contactName.trim(),
        partner_name: partnerName.trim() || undefined,
        email_from: email.trim(),
        phone: phone.trim() || undefined,
        country_code: countryCode.trim().toUpperCase() || "US",
        expected_revenue: expectedRev ? Number(expectedRev) : undefined,
        description: description.trim() || undefined,
        utm_source: sp.get("utm_source") || "storefront",
        utm_medium: sp.get("utm_medium") || "quote_modal",
        utm_campaign: sp.get("utm_campaign") || undefined,
        company_website_hp: hp,
      });
      setReference(res.reference);
    } catch (err) {
      setError(parseApiError(err, "Unable to submit quote request"));
    } finally {
      setBusy(false);
    }
  }

  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Request B2B or Custom Quote"
    >
      <div className="fixed inset-0 bg-black/65 touch-none" onClick={onClose} />
      <div className="relative z-10 w-full sm:max-w-lg max-h-[90dvh] flex flex-col rounded-t-[16px] sm:rounded-[16px] border border-[var(--border-visible)] bg-[var(--surface)] overflow-hidden">
        <div className="px-6 py-4 border-b border-[var(--border)] flex items-start justify-between gap-3 shrink-0">
          <div>
            <div className="label-tech">Direct Sales Desk</div>
            <h2 className="text-xl font-medium tracking-[-0.01em] text-[var(--text-display)] mt-0.5">
              Request Quote
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close quote request dialog"
            className="w-10 h-10 rounded-full border border-[var(--border-visible)] flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-display)]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div
          data-scroll-lock-allow="true"
          className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-6"
        >
          {reference ? (
            <div className="space-y-4 py-4">
              <div className="flex items-center gap-2 text-[var(--success)] font-mono text-xs uppercase tracking-[0.06em]">
                <CheckCircle2 className="w-4 h-4" /> Inquiry Received
              </div>
              <div className="font-doto text-4xl text-[var(--text-display)] tabular-nums">
                {reference}
              </div>
              <p className="text-sm text-[var(--text-secondary)]">
                Your inquiry is logged in Stockly CRM. Our sales team will review hardware availability and send a formal quotation to {email}.
              </p>
              <button type="button" onClick={onClose} className="nd-btn-primary w-full h-11 justify-center">
                Done
              </button>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4">
              {error && (
                <div className="text-xs font-mono text-[var(--accent)]" role="alert">
                  [ERROR: {error}]
                </div>
              )}

              {/* Hidden honeypot against automated bots */}
              <input
                type="text"
                name="company_website_hp"
                tabIndex={-1}
                autoComplete="off"
                aria-hidden="true"
                value={hp}
                onChange={(e) => setHp(e.target.value)}
                className="hidden"
              />

              <label className="block space-y-1.5">
                <span className="label-tech">Project / Hardware Request *</span>
                <input
                  required
                  minLength={3}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. 40x Phone (4a) Pro + 20x Ear (a) Corporate Rollout"
                  className="w-full h-11 px-3 rounded-[10px] border border-[var(--border-visible)] bg-transparent text-sm text-[var(--text-display)]"
                />
              </label>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="block space-y-1.5">
                  <span className="label-tech">Your Name *</span>
                  <input
                    required
                    minLength={2}
                    value={contactName}
                    onChange={(e) => setContactName(e.target.value)}
                    placeholder="Alex Rivera"
                    className="w-full h-11 px-3 rounded-[10px] border border-[var(--border-visible)] bg-transparent text-sm"
                  />
                </label>
                <label className="block space-y-1.5">
                  <span className="label-tech">Company / Studio</span>
                  <input
                    value={partnerName}
                    onChange={(e) => setPartnerName(e.target.value)}
                    placeholder="Optional"
                    className="w-full h-11 px-3 rounded-[10px] border border-[var(--border-visible)] bg-transparent text-sm"
                  />
                </label>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="block space-y-1.5">
                  <span className="label-tech">Work Email *</span>
                  <input
                    required
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="alex@company.com"
                    className="w-full h-11 px-3 rounded-[10px] border border-[var(--border-visible)] bg-transparent text-sm"
                  />
                </label>
                <label className="block space-y-1.5">
                  <span className="label-tech">Phone</span>
                  <input
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="+1-415-555-0190"
                    className="w-full h-11 px-3 rounded-[10px] border border-[var(--border-visible)] bg-transparent text-sm font-mono"
                  />
                </label>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <label className="block space-y-1.5">
                  <span className="label-tech">Estimated Budget (USD)</span>
                  <input
                    type="number"
                    min="0"
                    step="100"
                    value={expectedRev}
                    onChange={(e) => setExpectedRev(e.target.value)}
                    placeholder="15000"
                    className="w-full h-10 px-3 rounded-[8px] border border-[var(--border-visible)] bg-transparent text-sm font-mono tabular-nums"
                  />
                </label>
                <label className="block space-y-1.5">
                  <span className="label-tech">Country</span>
                  <input
                    maxLength={4}
                    value={countryCode}
                    onChange={(e) => setCountryCode(e.target.value.toUpperCase())}
                    className="w-full h-10 px-3 rounded-[8px] border border-[var(--border-visible)] bg-transparent text-sm font-mono"
                  />
                </label>
              </div>

              <label className="block space-y-1.5">
                <span className="label-tech">Delivery Timeline & Notes</span>
                <textarea
                  rows={3}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Preferred SKUs, delivery region, invoicing terms..."
                  className="w-full p-3 rounded-[10px] border border-[var(--border-visible)] bg-transparent text-sm"
                />
              </label>

              <button type="submit" disabled={busy} className="nd-btn-primary w-full h-11 justify-center text-xs">
                {busy ? "Sending Inquiry..." : "Submit Quote Request"}
                <ArrowRight className="w-4 h-4" />
              </button>
            </form>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
}
