"use client";

import React, { useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import { PopoverSelect } from "@/components/ui/PopoverSelect";
import { parseApiError, type CrmLead, type CrmMeta, type Partner, type Product, type QuotationTemplate } from "@/lib/api";
import { acquireScrollLock, releaseScrollLock } from "@/lib/scrollLock";

function ModalFrame({
  open,
  onClose,
  title,
  subtitle,
  footer,
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  footer?: React.ReactNode;
  children: React.ReactNode;
}) {
  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    if (!open) return;
    acquireScrollLock();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onCloseRef.current();
    };
    document.addEventListener("keydown", onKey);
    return () => {
      releaseScrollLock();
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  if (!open || typeof document === "undefined") return null;

  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      <div className="fixed inset-0 bg-black/60 touch-none" onClick={onClose} />
      <div className="relative z-10 w-full sm:max-w-lg max-h-[90dvh] flex flex-col rounded-t-[16px] sm:rounded-[16px] border border-[var(--border-visible)] bg-[var(--surface)] overflow-hidden">
        <div className="px-5 py-4 border-b border-[var(--border)] flex items-start justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <h2 className="text-lg font-medium tracking-[-0.01em] text-[var(--text-display)]">
              {title}
            </h2>
            {subtitle && (
              <p className="text-xs font-mono text-[var(--text-secondary)] mt-0.5 truncate">{subtitle}</p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={`Close ${title}`}
            className="w-9 h-9 rounded-full border border-[var(--border-visible)] flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-display)] shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <div
          data-scroll-lock-allow="true"
          className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-5"
        >
          {children}
        </div>
        {footer && (
          <div
            style={{ paddingBottom: "calc(1rem + var(--app-safe-bottom, 0px))" }}
            className="px-5 pt-3.5 border-t border-[var(--border)] bg-[var(--surface)] shrink-0"
          >
            {footer}
          </div>
        )}
      </div>
    </div>,
    document.body
  );
}

export function QuickAddLeadModal({
  open,
  onClose,
  meta,
  partners,
  defaultStageId,
  defaultType,
  busy,
  onSubmit,
}: {
  open: boolean;
  onClose: () => void;
  meta: CrmMeta | null;
  partners: Partner[];
  defaultStageId?: number | null;
  defaultType: "lead" | "opportunity";
  busy: boolean;
  onSubmit: (payload: {
    name: string;
    type: "lead" | "opportunity";
    stage_id?: number;
    partner_id?: number;
    contact_name?: string;
    partner_name?: string;
    email_from?: string;
    phone?: string;
    expected_revenue: number;
    recurring_revenue?: number;
    recurring_plan_id?: number;
    priority: number;
    user_id?: number;
    team_id?: number;
    date_deadline?: string;
  }) => Promise<void>;
}) {
  const formId = useId();
  const titleInputRef = useRef<HTMLInputElement>(null);
  const [formError, setFormError] = useState("");
  const [name, setName] = useState("");
  const [partnerId, setPartnerId] = useState("");
  const [contactName, setContactName] = useState("");
  const [companyName, setCompanyName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [expectedRev, setExpectedRev] = useState("0");
  const [recurringRev, setRecurringRev] = useState("0");
  const [planId, setPlanId] = useState("");
  const [priority, setPriority] = useState("1");
  const [userId, setUserId] = useState("");
  const [teamId, setTeamId] = useState("");
  const [deadline, setDeadline] = useState("");

  useEffect(() => {
    if (!open) return;
    setFormError("");
    setName("");
    setPartnerId("");
    setContactName("");
    setCompanyName("");
    setEmail("");
    setPhone("");
    setExpectedRev("0");
    setRecurringRev("0");
    setPlanId("");
    setPriority("1");
    setUserId("");
    setTeamId("");
    setDeadline("");
  }, [open]);

  async function handleFormSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) {
      setFormError("Please enter an opportunity or lead title.");
      titleInputRef.current?.focus();
      return;
    }
    setFormError("");
    try {
      await onSubmit({
        name: name.trim(),
        type: defaultType,
        stage_id: defaultStageId || undefined,
        partner_id: partnerId ? Number(partnerId) : undefined,
        contact_name: contactName.trim() || undefined,
        partner_name: companyName.trim() || undefined,
        email_from: email.trim() || undefined,
        phone: phone.trim() || undefined,
        expected_revenue: Number(expectedRev) || 0,
        recurring_revenue: Number(recurringRev) || 0,
        recurring_plan_id: planId ? Number(planId) : undefined,
        priority: Number(priority) || 0,
        user_id: userId ? Number(userId) : undefined,
        team_id: teamId ? Number(teamId) : undefined,
        date_deadline: deadline || undefined,
      });
    } catch (err) {
      setFormError(parseApiError(err, "Unable to create record"));
    }
  }

  return (
    <ModalFrame
      open={open}
      onClose={onClose}
      title={defaultType === "lead" ? "New Lead" : "New Opportunity"}
      subtitle={
        defaultStageId
          ? `Stage: ${meta?.stages.find((s) => s.id === defaultStageId)?.name || "New"}`
          : defaultType === "lead"
          ? "Pre-qualification lead inbox"
          : "Add deal directly to pipeline"
      }
      footer={
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} className="nd-btn-secondary h-10 min-h-[40px] px-4 text-xs">
            Cancel
          </button>
          <button type="submit" form={formId} disabled={busy} className="nd-btn-primary h-10 min-h-[40px] px-5 text-xs">
            {busy ? "Creating..." : defaultType === "lead" ? "Create Lead" : "Add to Pipeline"}
          </button>
        </div>
      }
    >
      <form id={formId} onSubmit={handleFormSubmit} className="space-y-4">
        {formError && (
          <div className="px-3 py-2 rounded-[8px] border border-[var(--accent)]/40 bg-[var(--accent-subtle)] text-xs font-mono text-[var(--accent)]" role="alert">
            [ERROR: {formError}]
          </div>
        )}
        <label className="block space-y-1.5">
          <span className="label-tech">Opportunity / Lead Title *</span>
          <input
            ref={titleInputRef}
            autoFocus
            value={name}
            onChange={(e) => {
              setName(e.target.value);
              if (formError) setFormError("");
            }}
            placeholder="e.g. 50x Phone (4a) Pro Retail Deployment"
            className="w-full h-11 px-3 rounded-[10px] border border-[var(--border-visible)] bg-transparent text-sm text-[var(--text-display)]"
          />
        </label>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="space-y-1.5">
            <span className="label-tech block">Existing Contact</span>
            <PopoverSelect
              ariaLabel="Existing Contact"
              value={partnerId}
              onChange={(v) => {
                setPartnerId(v);
                const match = partners.find((p) => String(p.id) === v);
                if (match) {
                  setContactName(match.name);
                  if (match.email) setEmail(match.email);
                  if (match.phone) setPhone(match.phone);
                }
              }}
              searchable
              options={[
                { value: "", label: "Walk-in / New Contact" },
                ...partners.map((p) => ({
                  value: String(p.id),
                  label: p.name,
                  hint: p.email || p.country_code,
                })),
              ]}
            />
          </div>
          <label className="block space-y-1.5">
            <span className="label-tech">Expected Revenue ($)</span>
            <input
              type="number"
              min="0"
              step="0.01"
              value={expectedRev}
              onChange={(e) => setExpectedRev(e.target.value)}
              className="w-full h-11 px-3 rounded-[10px] border border-[var(--border-visible)] bg-transparent text-sm font-mono tabular-nums"
            />
          </label>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <label className="block space-y-1.5">
            <span className="label-tech">Contact Name</span>
            <input
              value={contactName}
              onChange={(e) => setContactName(e.target.value)}
              placeholder="Buyer name"
              className="w-full h-10 px-3 rounded-[8px] border border-[var(--border-visible)] bg-transparent text-sm"
            />
          </label>
          <label className="block space-y-1.5">
            <span className="label-tech">Company</span>
            <input
              value={companyName}
              onChange={(e) => setCompanyName(e.target.value)}
              placeholder="Organization"
              className="w-full h-10 px-3 rounded-[8px] border border-[var(--border-visible)] bg-transparent text-sm"
            />
          </label>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <label className="block space-y-1.5">
            <span className="label-tech">Email</span>
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="buyer@company.com"
              className="w-full h-10 px-3 rounded-[8px] border border-[var(--border-visible)] bg-transparent text-sm"
            />
          </label>
          <label className="block space-y-1.5">
            <span className="label-tech">Phone</span>
            <input
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="+1-415-555-0190"
              className="w-full h-10 px-3 rounded-[8px] border border-[var(--border-visible)] bg-transparent text-sm font-mono"
            />
          </label>
        </div>

        {meta?.settings.crm_use_recurring_revenues && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="block space-y-1.5">
              <span className="label-tech">Recurring Revenue ($)</span>
              <input
                type="number"
                min="0"
                step="0.01"
                value={recurringRev}
                onChange={(e) => setRecurringRev(e.target.value)}
                className="w-full h-10 px-3 rounded-[8px] border border-[var(--border-visible)] bg-transparent text-sm font-mono tabular-nums"
              />
            </label>
            <div className="space-y-1.5">
              <span className="label-tech block">Recurring Plan</span>
              <PopoverSelect
                ariaLabel="Recurring Plan"
                value={planId}
                onChange={setPlanId}
                options={[
                  { value: "", label: "No Plan" },
                  ...(meta?.recurring_plans || [])
                    .filter((pl) => pl.active)
                    .map((pl) => ({ value: String(pl.id), label: pl.name })),
                ]}
              />
            </div>
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="space-y-1.5">
            <span className="label-tech block">Salesperson</span>
            <PopoverSelect
              ariaLabel="Salesperson"
              value={userId}
              onChange={setUserId}
              options={[
                { value: "", label: "Auto / Me" },
                ...(meta?.salespeople || []).map((u) => ({ value: String(u.id), label: u.name })),
              ]}
            />
          </div>
          <div className="space-y-1.5">
            <span className="label-tech block">Sales Team</span>
            <PopoverSelect
              ariaLabel="Sales Team"
              value={teamId}
              onChange={setTeamId}
              options={[
                { value: "", label: "Default Team" },
                ...(meta?.teams || []).map((t) => ({ value: String(t.id), label: t.name })),
              ]}
            />
          </div>
          <div className="space-y-1.5">
            <span className="label-tech block">Priority</span>
            <PopoverSelect
              ariaLabel="Priority"
              value={priority}
              onChange={setPriority}
              options={[
                { value: "0", label: "Normal (0)" },
                { value: "1", label: "Medium (1★)" },
                { value: "2", label: "High (2★)" },
                { value: "3", label: "Urgent (3★)" },
              ]}
            />
          </div>
        </div>

        <label className="block space-y-1.5">
          <span className="label-tech">Expected Closing</span>
          <input
            type="date"
            value={deadline}
            onChange={(e) => setDeadline(e.target.value)}
            className="w-full h-10 px-3 rounded-[8px] border border-[var(--border-visible)] bg-transparent text-sm font-mono"
          />
        </label>
      </form>
    </ModalFrame>
  );
}

export function MarkLostModal({
  lead,
  meta,
  busy,
  onClose,
  onConfirm,
}: {
  lead: CrmLead | null;
  meta: CrmMeta | null;
  busy: boolean;
  onClose: () => void;
  onConfirm: (leadId: number, reasonId: number | null, feedback: string) => Promise<void>;
}) {
  const formId = useId();
  const [reasonId, setReasonId] = useState("");
  const [feedback, setFeedback] = useState("");

  useEffect(() => {
    if (!lead) return;
    const first = meta?.lost_reasons.find((r) => r.active);
    setReasonId(first ? String(first.id) : "");
    setFeedback("");
  }, [lead, meta]);

  return (
    <ModalFrame
      open={Boolean(lead)}
      onClose={onClose}
      title="Mark Lost"
      subtitle={lead ? `${lead.reference} · ${lead.name}` : undefined}
      footer={
        lead ? (
          <div className="flex justify-end gap-2">
            <button type="button" onClick={onClose} className="nd-btn-secondary h-10 min-h-[40px] px-4 text-xs">
              Cancel
            </button>
            <button type="submit" form={formId} disabled={busy} className="nd-btn-primary h-10 min-h-[40px] px-5 text-xs">
              {busy ? "Marking Lost..." : "Mark Lost"}
            </button>
          </div>
        ) : undefined
      }
    >
      {lead && (
        <form
          id={formId}
          onSubmit={(e) => {
            e.preventDefault();
            void onConfirm(lead.id, reasonId ? Number(reasonId) : null, feedback.trim());
          }}
          className="space-y-4"
        >
          <div className="space-y-1.5">
            <span className="label-tech block">Lost Reason</span>
            <PopoverSelect
              ariaLabel="Lost Reason"
              value={reasonId}
              onChange={setReasonId}
              options={[
                { value: "", label: "Unspecified" },
                ...(meta?.lost_reasons || [])
                  .filter((r) => r.active)
                  .map((r) => ({ value: String(r.id), label: r.name })),
              ]}
            />
          </div>
          <label className="block space-y-1.5">
            <span className="label-tech">Closing Feedback</span>
            <textarea
              rows={3}
              value={feedback}
              onChange={(e) => setFeedback(e.target.value)}
              placeholder="What stopped this deal? Pricing, lead time, or competitor terms..."
              className="w-full p-3 rounded-[10px] border border-[var(--border-visible)] bg-transparent text-sm"
            />
          </label>
        </form>
      )}
    </ModalFrame>
  );
}

export function ConvertLeadModal({
  lead,
  meta,
  partners,
  busy,
  onClose,
  onConfirm,
}: {
  lead: CrmLead | null;
  meta: CrmMeta | null;
  partners: Partner[];
  busy: boolean;
  onClose: () => void;
  onConfirm: (
    leadId: number,
    payload: {
      action: "convert" | "merge";
      partner_action: "create" | "exist" | "nothing";
      partner_id?: number;
      user_id?: number | null;
      team_id?: number | null;
    }
  ) => Promise<void>;
}) {
  const formId = useId();
  const [action, setAction] = useState<"convert" | "merge">("convert");
  const [partnerAction, setPartnerAction] = useState<"create" | "exist" | "nothing">("create");
  const [partnerId, setPartnerId] = useState("");
  const [userId, setUserId] = useState("");
  const [teamId, setTeamId] = useState("");

  useEffect(() => {
    if (!lead) return;
    setAction("convert");
    setPartnerAction(lead.partner_id ? "exist" : "create");
    setPartnerId(lead.partner_id ? String(lead.partner_id) : "");
    setUserId(lead.user_id ? String(lead.user_id) : "");
    setTeamId(lead.team_id ? String(lead.team_id) : "");
  }, [lead]);

  return (
    <ModalFrame
      open={Boolean(lead)}
      onClose={onClose}
      title="Convert to Opportunity"
      subtitle={lead ? `${lead.reference} · ${lead.name}` : undefined}
      footer={
        lead ? (
          <div className="flex justify-end gap-2">
            <button type="button" onClick={onClose} className="nd-btn-secondary h-10 min-h-[40px] px-4 text-xs">
              Cancel
            </button>
            <button type="submit" form={formId} disabled={busy} className="nd-btn-primary h-10 min-h-[40px] px-5 text-xs">
              {busy ? "Converting..." : "Create Opportunity"}
            </button>
          </div>
        ) : undefined
      }
    >
      {lead && (
        <form
          id={formId}
          onSubmit={(e) => {
            e.preventDefault();
            void onConfirm(lead.id, {
              action,
              partner_action: partnerAction,
              partner_id: partnerAction === "exist" && partnerId ? Number(partnerId) : undefined,
              user_id: userId ? Number(userId) : null,
              team_id: teamId ? Number(teamId) : null,
            });
          }}
          className="space-y-4"
        >
          <div className="space-y-1.5">
            <span className="label-tech block">Conversion Action</span>
            <PopoverSelect
              ariaLabel="Conversion Action"
              value={action}
              onChange={(v) => setAction(v as "convert" | "merge")}
              options={[
                { value: "convert", label: "Convert to Opportunity" },
                { value: "merge", label: "Convert & Merge Existing" },
              ]}
            />
          </div>

          <div className="space-y-1.5">
            <span className="label-tech block">Customer Record</span>
            <PopoverSelect
              ariaLabel="Customer Record"
              value={partnerAction}
              onChange={(v) => setPartnerAction(v as "create" | "exist" | "nothing")}
              options={[
                { value: "create", label: "Create a new customer from contact info" },
                { value: "exist", label: "Link to an existing customer" },
                { value: "nothing", label: "Do not link to a customer yet" },
              ]}
            />
          </div>

          {partnerAction === "exist" && (
            <div className="space-y-1.5">
              <span className="label-tech block">Select Customer</span>
              <PopoverSelect
                ariaLabel="Select Customer"
                value={partnerId}
                onChange={setPartnerId}
                searchable
                options={[
                  { value: "", label: "Choose contact..." },
                  ...partners.map((p) => ({ value: String(p.id), label: p.name, hint: p.email || undefined })),
                ]}
              />
            </div>
          )}

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <span className="label-tech block">Salesperson</span>
              <PopoverSelect
                ariaLabel="Salesperson"
                value={userId}
                onChange={setUserId}
                options={[
                  { value: "", label: "Current User" },
                  ...(meta?.salespeople || []).map((u) => ({ value: String(u.id), label: u.name })),
                ]}
              />
            </div>
            <div className="space-y-1.5">
              <span className="label-tech block">Sales Team</span>
              <PopoverSelect
                ariaLabel="Sales Team"
                value={teamId}
                onChange={setTeamId}
                options={[
                  { value: "", label: "Unassigned" },
                  ...(meta?.teams || []).map((t) => ({ value: String(t.id), label: t.name })),
                ]}
              />
            </div>
          </div>
        </form>
      )}
    </ModalFrame>
  );
}

export function MergeLeadsModal({
  leads,
  busy,
  onClose,
  onConfirm,
}: {
  leads: CrmLead[];
  busy: boolean;
  onClose: () => void;
  onConfirm: (leadIds: number[], targetId: number) => Promise<void>;
}) {
  const formId = useId();
  const [targetId, setTargetId] = useState("");

  useEffect(() => {
    if (leads.length === 0) return;
    const best = [...leads].sort((a, b) => b.expected_revenue - a.expected_revenue)[0];
    setTargetId(String(best.id));
  }, [leads]);

  const combinedRevenue = Math.max(...leads.map((l) => l.expected_revenue || 0), 0);

  return (
    <ModalFrame
      open={leads.length >= 2}
      onClose={onClose}
      title="Merge Opportunities"
      subtitle={`Combining ${leads.length} records into one surviving pipeline card`}
      footer={
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} className="nd-btn-secondary h-10 min-h-[40px] px-4 text-xs">
            Cancel
          </button>
          <button type="submit" form={formId} disabled={busy} className="nd-btn-primary h-10 min-h-[40px] px-5 text-xs">
            {busy ? "Merging..." : `Merge ${leads.length} Records`}
          </button>
        </div>
      }
    >
      <form
        id={formId}
        onSubmit={(e) => {
          e.preventDefault();
          void onConfirm(
            leads.map((l) => l.id),
            Number(targetId) || leads[0].id
          );
        }}
        className="space-y-4"
      >
        <div className="space-y-1.5">
          <span className="label-tech block">Surviving Destination Record</span>
          <PopoverSelect
            ariaLabel="Surviving Destination Record"
            value={targetId}
            onChange={setTargetId}
            options={leads.map((l) => ({
              value: String(l.id),
              label: `${l.reference} · ${l.name} ($${l.expected_revenue.toLocaleString()})`,
            }))}
          />
        </div>

        <div className="p-3 rounded-[10px] border border-[var(--border)] bg-[var(--surface-raised)] text-xs space-y-1">
          <div className="label-tech">Merge Outcome Preview</div>
          <div className="font-mono text-[var(--text-primary)]">
            Preserved expected revenue: ${combinedRevenue.toLocaleString()} · Re-parents quotations, activities, and chatter history. Absorbed records are archived.
          </div>
        </div>
      </form>
    </ModalFrame>
  );
}

export function CreateQuotationModal({
  lead,
  products,
  templates,
  busy,
  onClose,
  onConfirm,
}: {
  lead: CrmLead | null;
  products: Product[];
  templates: QuotationTemplate[];
  busy: boolean;
  onClose: () => void;
  onConfirm: (
    leadId: number,
    payload: {
      template_id?: number;
      lines: Array<{ sku: string; quantity: number; discount: number }>;
      note?: string;
    }
  ) => Promise<void>;
}) {
  const formId = useId();
  const [templateId, setTemplateId] = useState("");
  const [lines, setLines] = useState<Array<{ sku: string; quantity: number; discount: number }>>([
    { sku: "SKU-1", quantity: 1, discount: 0 },
  ]);
  const [note, setNote] = useState("");

  useEffect(() => {
    if (!lead) return;
    setTemplateId("");
    setLines([{ sku: products[0]?.sku || "SKU-1", quantity: 1, discount: 0 }]);
    setNote(`Prepared from CRM opportunity ${lead.reference}`);
  }, [lead, products]);

  return (
    <ModalFrame
      open={Boolean(lead)}
      onClose={onClose}
      title="New Quotation"
      subtitle={lead ? `Linked to ${lead.reference} · ${lead.name}` : undefined}
      footer={
        lead ? (
          <div className="flex justify-end gap-2">
            <button type="button" onClick={onClose} className="nd-btn-secondary h-10 min-h-[40px] px-4 text-xs">
              Cancel
            </button>
            <button type="submit" form={formId} disabled={busy} className="nd-btn-primary h-10 min-h-[40px] px-5 text-xs">
              {busy ? "Generating..." : "Create Quotation"}
            </button>
          </div>
        ) : undefined
      }
    >
      {lead && (
        <form
          id={formId}
          onSubmit={(e) => {
            e.preventDefault();
            void onConfirm(lead.id, {
              template_id: templateId ? Number(templateId) : undefined,
              lines,
              note: note.trim() || undefined,
            });
          }}
          className="space-y-4"
        >
          {templates.length > 0 && (
            <div className="space-y-1.5">
              <span className="label-tech block">Quotation Template</span>
              <PopoverSelect
                ariaLabel="Quotation Template"
                value={templateId}
                onChange={(v) => {
                  setTemplateId(v);
                  const tpl = templates.find((t) => String(t.id) === v);
                  if (tpl && tpl.lines.length > 0) {
                    setLines(tpl.lines.map((l) => ({ sku: l.sku, quantity: l.quantity, discount: 0 })));
                  }
                }}
                options={[
                  { value: "", label: "Custom Line Items" },
                  ...templates.map((t) => ({ value: String(t.id), label: t.name })),
                ]}
              />
            </div>
          )}

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="label-tech">Product Lines</span>
              <button
                type="button"
                onClick={() => setLines((prev) => [...prev, { sku: products[0]?.sku || "SKU-1", quantity: 1, discount: 0 }])}
                className="nd-btn-secondary h-8 min-h-[32px] px-2.5 text-[11px]"
              >
                + Add Line
              </button>
            </div>
            {lines.map((ln, idx) => (
              <div key={idx} className="grid grid-cols-12 gap-2 items-center">
                <div className="col-span-6">
                  <PopoverSelect
                    ariaLabel={`Line ${idx + 1} product`}
                    value={ln.sku}
                    onChange={(v) => setLines((prev) => prev.map((it, i) => (i === idx ? { ...it, sku: v } : it)))}
                    searchable
                    options={
                      products.length > 0
                        ? products.map((p) => ({ value: p.sku, label: `${p.sku} · ${p.name}`, hint: `$${p.price}` }))
                        : [{ value: "SKU-1", label: "SKU-1" }]
                    }
                  />
                </div>
                <input
                  type="number"
                  min="1"
                  value={ln.quantity}
                  onChange={(e) =>
                    setLines((prev) => prev.map((it, i) => (i === idx ? { ...it, quantity: Number(e.target.value) || 1 } : it)))
                  }
                  aria-label={`Line ${idx + 1} quantity`}
                  className="col-span-3 h-10 px-2 rounded-[8px] border border-[var(--border-visible)] bg-transparent text-xs font-mono"
                />
                <input
                  type="number"
                  min="0"
                  max="100"
                  placeholder="Disc %"
                  value={ln.discount}
                  onChange={(e) =>
                    setLines((prev) => prev.map((it, i) => (i === idx ? { ...it, discount: Number(e.target.value) || 0 } : it)))
                  }
                  aria-label={`Line ${idx + 1} discount percent`}
                  className="col-span-3 h-10 px-2 rounded-[8px] border border-[var(--border-visible)] bg-transparent text-xs font-mono"
                />
              </div>
            ))}
          </div>

          <label className="block space-y-1.5">
            <span className="label-tech">Quotation Note</span>
            <input
              value={note}
              onChange={(e) => setNote(e.target.value)}
              className="w-full h-10 px-3 rounded-[8px] border border-[var(--border-visible)] bg-transparent text-sm"
            />
          </label>
        </form>
      )}
    </ModalFrame>
  );
}
