"use client";

import React, { useEffect, useId, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowRightLeft,
  Check,
  FilePlus2,
  FileText,
  GitMerge,
  RefreshCw,
  RotateCcw,
  Star,
  XCircle,
} from "lucide-react";
import { PopoverSelect } from "@/components/ui/PopoverSelect";
import { SlideDrawer } from "@/components/ui/SlideDrawer";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { ChatterPanel } from "@/components/views/ChatterPanel";
import type { CrmLead, CrmMeta, Partner } from "@/lib/api";

type DrawerTab = "overview" | "contact" | "quotes" | "activity";

export function LeadDetailDrawer({
  lead,
  meta,
  partners,
  canWrite,
  busy,
  onClose,
  onRefresh,
  onSave,
  onMoveStage,
  onMarkWon,
  onOpenLost,
  onRestore,
  onOpenConvert,
  onOpenMergeDuplicates,
  onOpenNewQuotation,
  onLaunchActivityPlan,
  onRecomputeProbability,
}: {
  lead: CrmLead | null;
  meta: CrmMeta | null;
  partners: Partner[];
  canWrite: boolean;
  busy: boolean;
  onClose: () => void;
  onRefresh: (id: number) => void;
  onSave: (id: number, patch: Partial<CrmLead> & { tag_ids?: number[] }) => Promise<void>;
  onMoveStage: (id: number, stageId: number) => Promise<void>;
  onMarkWon: (id: number) => Promise<void>;
  onOpenLost: (lead: CrmLead) => void;
  onRestore: (id: number) => Promise<void>;
  onOpenConvert: (lead: CrmLead) => void;
  onOpenMergeDuplicates: (leads: CrmLead[]) => void;
  onOpenNewQuotation: (lead: CrmLead) => void;
  onLaunchActivityPlan: (leadId: number, planId: number) => Promise<void>;
  onRecomputeProbability: (leadId: number) => Promise<void>;
}) {
  const formId = useId();
  const [activeTab, setActiveTab] = useState<DrawerTab>("overview");

  const [name, setName] = useState("");
  const [expectedRev, setExpectedRev] = useState("0");
  const [probability, setProbability] = useState("10");
  const [recurringRev, setRecurringRev] = useState("0");
  const [planId, setPlanId] = useState("");
  const [partnerId, setPartnerId] = useState("");
  const [contactName, setContactName] = useState("");
  const [partnerName, setPartnerName] = useState("");
  const [jobPosition, setJobPosition] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [website, setWebsite] = useState("");
  const [city, setCity] = useState("");
  const [countryCode, setCountryCode] = useState("");
  const [userId, setUserId] = useState("");
  const [teamId, setTeamId] = useState("");
  const [deadline, setDeadline] = useState("");
  const [referred, setReferred] = useState("");
  const [description, setDescription] = useState("");
  const [selectedTags, setSelectedTags] = useState<number[]>([]);
  const [activityPlanId, setActivityPlanId] = useState("");

  useEffect(() => {
    setActiveTab("overview");
  }, [lead?.id]);

  useEffect(() => {
    if (!lead) return;
    setName(lead.name);
    setExpectedRev(String(lead.expected_revenue ?? 0));
    setProbability(String(lead.probability ?? 0));
    setRecurringRev(String(lead.recurring_revenue ?? 0));
    setPlanId(lead.recurring_plan_id ? String(lead.recurring_plan_id) : "");
    setPartnerId(lead.partner_id ? String(lead.partner_id) : "");
    setContactName(lead.contact_name || "");
    setPartnerName(lead.partner_name || "");
    setJobPosition(lead.job_position || "");
    setEmail(lead.email_from || "");
    setPhone(lead.phone || "");
    setWebsite(lead.website || "");
    setCity(lead.city || "");
    setCountryCode(lead.country_code || "");
    setUserId(lead.user_id ? String(lead.user_id) : "");
    setTeamId(lead.team_id ? String(lead.team_id) : "");
    setDeadline(lead.date_deadline || "");
    setReferred(lead.referred || "");
    setDescription(lead.description || "");
    setSelectedTags((lead.tags || []).map((t) => t.id));
    setActivityPlanId(meta?.activity_plans[0] ? String(meta.activity_plans[0].id) : "");
  }, [lead, meta]);

  const stages = (meta?.stages || []).filter(
    (s) => !s.team_id || !lead?.team_id || s.team_id === lead.team_id
  );

  function toggleTag(id: number) {
    setSelectedTags((prev) => (prev.includes(id) ? prev.filter((t) => t !== id) : [...prev, id]));
  }

  function handleSaveSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!lead) return;
    void onSave(lead.id, {
      name: name.trim(),
      expected_revenue: Number(expectedRev) || 0,
      probability: Number(probability) || 0,
      recurring_revenue: Number(recurringRev) || 0,
      recurring_plan_id: planId ? Number(planId) : null,
      partner_id: partnerId ? Number(partnerId) : null,
      contact_name: contactName.trim() || null,
      partner_name: partnerName.trim() || null,
      job_position: jobPosition.trim() || null,
      email_from: email.trim() || null,
      phone: phone.trim() || null,
      website: website.trim() || null,
      city: city.trim() || null,
      country_code: countryCode.trim().toUpperCase() || null,
      user_id: userId ? Number(userId) : null,
      team_id: teamId ? Number(teamId) : null,
      date_deadline: deadline || null,
      referred: referred.trim() || null,
      description: description.trim() || null,
      tag_ids: selectedTags,
    });
  }

  const activityCount = (lead?.open_activity_count || 0) + (lead?.messages?.length || 0);
  const drawerTabs: Array<{ key: DrawerTab; label: string; badge?: number }> = [
    { key: "overview", label: "Overview" },
    { key: "contact", label: "Contact" },
    { key: "quotes", label: "Quotes & Notes", badge: lead?.quotation_count || undefined },
    { key: "activity", label: "Activity", badge: activityCount || undefined },
  ];

  const showSaveFooter = Boolean(lead && canWrite && activeTab !== "activity");

  return (
    <SlideDrawer
      open={Boolean(lead)}
      onClose={onClose}
      widthClass="md:max-w-[580px]"
      title={lead ? `${lead.reference} · ${lead.name}` : "CRM Record"}
      subtitle={lead ? `${lead.type.toUpperCase()} · Source: ${lead.source.toUpperCase()}` : undefined}
      footer={
        showSaveFooter ? (
          <div className="flex items-center justify-between gap-3">
            <span className="text-[11px] font-mono text-[var(--text-secondary)] truncate">
              {lead?.stage_name} · ${Number(expectedRev || 0).toLocaleString()} ({Number(probability || 0)}%)
            </span>
            <button
              type="submit"
              form={formId}
              disabled={busy}
              className="nd-btn-primary h-10 min-h-[40px] px-5 text-xs shrink-0"
            >
              {busy ? "Saving..." : "Save Changes"}
            </button>
          </div>
        ) : undefined
      }
    >
      {lead && (
        <div className="space-y-4">
          {/* Compact Top Status + Key Metrics Strip */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              <StatusBadge value={lead.type} />
              <StatusBadge
                value={lead.won_status === "pending" ? lead.stage_name.toLowerCase() : lead.won_status}
                label={lead.won_status === "pending" ? lead.stage_name : lead.won_status.toUpperCase()}
              />
              {lead.is_rotting && (
                <StatusBadge value="rotting" label={`Rotting · ${lead.days_in_stage}d`} />
              )}
              {lead.lost_reason_name && (
                <span className="text-[11px] font-mono text-[var(--accent)]">
                  Lost: {lead.lost_reason_name}
                </span>
              )}
            </div>
            <div className="font-mono text-xs text-[var(--text-secondary)] tabular-nums">
              Prorated <strong className="text-[var(--text-display)]">${(lead.prorated_revenue || 0).toLocaleString()}</strong>
            </div>
          </div>

          {/* Pipeline Stage Stepper */}
          {stages.length > 0 && lead.type === "opportunity" && (
            <div
              className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5"
              role="group"
              aria-label="Pipeline stage progression"
            >
              {stages.map((st) => {
                const active = st.id === lead.stage_id;
                return (
                  <button
                    key={st.id}
                    type="button"
                    disabled={busy || !canWrite}
                    onClick={() => void onMoveStage(lead.id, st.id)}
                    className={`h-8 px-3 rounded-full text-[11px] font-mono uppercase tracking-[0.04em] border whitespace-nowrap shrink-0 transition-colors ${
                      active
                        ? "bg-[var(--surface-invert)] text-[var(--text-on-invert)] border-[var(--surface-invert)]"
                        : "border-[var(--border-visible)] text-[var(--text-secondary)] hover:text-[var(--text-display)]"
                    }`}
                  >
                    {st.name}
                  </button>
                );
              })}
            </div>
          )}

          {/* Primary Deal Actions */}
          {canWrite && (
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={busy}
                onClick={() => onOpenNewQuotation(lead)}
                className="nd-btn-primary h-9 min-h-[36px] px-3.5 text-xs"
              >
                <FilePlus2 className="w-3.5 h-3.5" /> New Quotation
              </button>
              {lead.type === "lead" && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => onOpenConvert(lead)}
                  className="nd-btn-secondary h-9 min-h-[36px] px-3 text-xs"
                >
                  <ArrowRightLeft className="w-3.5 h-3.5" /> Convert
                </button>
              )}
              {lead.won_status !== "won" && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void onMarkWon(lead.id)}
                  className="nd-btn-secondary h-9 min-h-[36px] px-3 text-xs"
                >
                  <Check className="w-3.5 h-3.5" /> Won
                </button>
              )}
              {lead.won_status !== "lost" ? (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => onOpenLost(lead)}
                  className="nd-btn-secondary h-9 min-h-[36px] px-3 text-xs"
                >
                  <XCircle className="w-3.5 h-3.5" /> Lost
                </button>
              ) : (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void onRestore(lead.id)}
                  className="nd-btn-secondary h-9 min-h-[36px] px-3 text-xs"
                >
                  <RotateCcw className="w-3.5 h-3.5" /> Restore
                </button>
              )}
              {(lead.duplicate_count ?? 0) > 0 && lead.duplicates && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    const dupLeads = [lead, ...lead.duplicates!.map((d) => ({ ...lead, ...d }))];
                    onOpenMergeDuplicates(dupLeads);
                  }}
                  className="nd-btn-secondary h-9 min-h-[36px] px-3 text-xs"
                >
                  <GitMerge className="w-3.5 h-3.5" /> Merge ({lead.duplicate_count})
                </button>
              )}
            </div>
          )}

          {/* Segmented Drawer Tabs */}
          <div
            role="tablist"
            aria-label="Opportunity detail sections"
            className="flex items-center gap-1 p-1 rounded-full border border-[var(--border)] bg-[var(--surface-raised)] overflow-x-auto no-scrollbar"
          >
            {drawerTabs.map((t) => {
              const selected = activeTab === t.key;
              return (
                <button
                  key={t.key}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  onClick={() => setActiveTab(t.key)}
                  className={`flex-1 min-w-fit h-8 px-3 rounded-full text-[11px] font-mono uppercase tracking-[0.05em] whitespace-nowrap transition-colors ${
                    selected
                      ? "bg-[var(--surface-invert)] text-[var(--text-on-invert)] font-medium"
                      : "text-[var(--text-secondary)] hover:text-[var(--text-display)]"
                  }`}
                >
                  {t.label}
                  {typeof t.badge === "number" ? ` (${t.badge})` : ""}
                </button>
              );
            })}
          </div>

          {/* Form wraps Overview, Contact, and Quotes & Notes so edits stay live across tabs */}
          {activeTab !== "activity" && (
            <form id={formId} onSubmit={handleSaveSubmit} className="space-y-4">
              {activeTab === "overview" && (
                <div className="space-y-4 anim-fade-in">
                  <div className="grid grid-cols-3 gap-2">
                    <button
                      type="button"
                      onClick={() => setActiveTab("quotes")}
                      className="text-left p-2.5 rounded-[10px] border border-[var(--border)] bg-[var(--surface-raised)] hover:border-[var(--border-visible)] transition-colors"
                    >
                      <div className="label-tech">Quotations</div>
                      <div className="font-mono text-base font-bold text-[var(--text-display)] tabular-nums mt-0.5">
                        {lead.quotation_count}
                      </div>
                    </button>
                    <div className="p-2.5 rounded-[10px] border border-[var(--border)] bg-[var(--surface-raised)]">
                      <div className="label-tech">Won Sales</div>
                      <div className="font-mono text-base font-bold text-[var(--text-display)] tabular-nums mt-0.5">
                        ${(lead.sale_amount_total || 0).toLocaleString()}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setActiveTab("activity")}
                      className="text-left p-2.5 rounded-[10px] border border-[var(--border)] bg-[var(--surface-raised)] hover:border-[var(--border-visible)] transition-colors"
                    >
                      <div className="label-tech">Activities</div>
                      <div className="font-mono text-base font-bold text-[var(--text-display)] tabular-nums mt-0.5">
                        {lead.open_activity_count}
                      </div>
                    </button>
                  </div>

                  <div className="flex items-center justify-between gap-2">
                    <span className="label-tech">
                      Priority ({["Normal", "Medium", "High", "Urgent"][lead.priority] || "Normal"})
                    </span>
                    <div className="flex items-center gap-1" role="group" aria-label="Deal priority">
                      {[1, 2, 3].map((stars) => {
                        const active = lead.priority >= stars;
                        return (
                          <button
                            key={stars}
                            type="button"
                            disabled={!canWrite || busy}
                            aria-label={`Set priority ${stars} stars`}
                            aria-pressed={active}
                            onClick={() => void onSave(lead.id, { priority: lead.priority === stars ? 0 : stars })}
                            className="w-9 h-9 rounded-[6px] border border-[var(--border)] flex items-center justify-center hover:border-[var(--border-visible)]"
                          >
                            <Star
                              className={`w-4 h-4 ${
                                active ? "fill-[var(--accent)] text-[var(--accent)]" : "text-[var(--text-disabled)]"
                              }`}
                            />
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <label className="block space-y-1">
                    <span className="label-tech">Title</span>
                    <input
                      required
                      disabled={!canWrite}
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      className="w-full h-10 px-3 rounded-[8px] border border-[var(--border-visible)] bg-transparent text-sm"
                    />
                  </label>

                  <div className="grid grid-cols-2 gap-3">
                    <label className="block space-y-1">
                      <span className="label-tech">Expected Revenue ($)</span>
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        disabled={!canWrite}
                        value={expectedRev}
                        onChange={(e) => setExpectedRev(e.target.value)}
                        className="w-full h-10 px-3 rounded-[8px] border border-[var(--border-visible)] bg-transparent text-sm font-mono tabular-nums"
                      />
                    </label>

                    <div className="space-y-1">
                      <div className="flex items-center justify-between">
                        <label htmlFor="crm-prob-input" className="label-tech">
                          Probability (%)
                        </label>
                        <button
                          type="button"
                          disabled={!canWrite || busy}
                          title={`Automated PLS score: ${lead.automated_probability}% (Click to reset)`}
                          onClick={() => void onRecomputeProbability(lead.id)}
                          className="text-[10px] font-mono text-[var(--text-secondary)] hover:text-[var(--text-display)] flex items-center gap-1"
                        >
                          <RefreshCw className="w-3 h-3" />
                          {lead.is_automated_probability ? "PLS Auto" : `PLS ${lead.automated_probability}%`}
                        </button>
                      </div>
                      <input
                        id="crm-prob-input"
                        type="number"
                        step="0.1"
                        min="0"
                        max="100"
                        disabled={!canWrite}
                        value={probability}
                        onChange={(e) => setProbability(e.target.value)}
                        className="w-full h-10 px-3 rounded-[8px] border border-[var(--border-visible)] bg-transparent text-sm font-mono tabular-nums"
                      />
                    </div>
                  </div>

                  {meta?.settings.crm_use_recurring_revenues && (
                    <div className="grid grid-cols-2 gap-3">
                      <label className="block space-y-1">
                        <span className="label-tech">
                          Recurring ($){" "}
                          {lead.recurring_revenue_monthly > 0 ? `· $${lead.recurring_revenue_monthly}/mo` : ""}
                        </span>
                        <input
                          type="number"
                          step="0.01"
                          min="0"
                          disabled={!canWrite}
                          value={recurringRev}
                          onChange={(e) => setRecurringRev(e.target.value)}
                          className="w-full h-10 px-3 rounded-[8px] border border-[var(--border-visible)] bg-transparent text-sm font-mono tabular-nums"
                        />
                      </label>
                      <div className="space-y-1">
                        <span className="label-tech block">Recurring Plan</span>
                        <PopoverSelect
                          ariaLabel="Recurring Plan"
                          value={planId}
                          onChange={setPlanId}
                          options={[
                            { value: "", label: "None" },
                            ...(meta?.recurring_plans || [])
                              .filter((pl) => pl.active)
                              .map((pl) => ({ value: String(pl.id), label: `${pl.name} (${pl.number_of_months}m)` })),
                          ]}
                        />
                      </div>
                    </div>
                  )}

                  <div className="grid grid-cols-2 gap-3">
                    <div className="space-y-1">
                      <span className="label-tech block">Salesperson</span>
                      <PopoverSelect
                        ariaLabel="Salesperson"
                        value={userId}
                        onChange={setUserId}
                        options={[
                          { value: "", label: "Unassigned" },
                          ...(meta?.salespeople || []).map((u) => ({ value: String(u.id), label: u.name })),
                        ]}
                      />
                    </div>
                    <div className="space-y-1">
                      <span className="label-tech block">Sales Team</span>
                      <PopoverSelect
                        ariaLabel="Sales Team"
                        value={teamId}
                        onChange={setTeamId}
                        options={[
                          { value: "", label: "No Team" },
                          ...(meta?.teams || []).map((t) => ({ value: String(t.id), label: t.name })),
                        ]}
                      />
                    </div>
                  </div>

                  <label className="block space-y-1">
                    <span className="label-tech">Expected Closing</span>
                    <input
                      type="date"
                      disabled={!canWrite}
                      value={deadline}
                      onChange={(e) => setDeadline(e.target.value)}
                      className="w-full h-10 px-3 rounded-[8px] border border-[var(--border-visible)] bg-transparent text-xs font-mono"
                    />
                  </label>

                  {(meta?.tags || []).length > 0 && (
                    <div className="space-y-1.5">
                      <span className="label-tech">Tags</span>
                      <div className="flex flex-wrap gap-1.5">
                        {meta!.tags.map((t) => {
                          const active = selectedTags.includes(t.id);
                          return (
                            <button
                              key={t.id}
                              type="button"
                              disabled={!canWrite}
                              onClick={() => toggleTag(t.id)}
                              className={`h-7 px-2.5 rounded-full text-[11px] font-mono border transition-colors ${
                                active
                                  ? "bg-[var(--surface-invert)] text-[var(--text-on-invert)] border-[var(--surface-invert)]"
                                  : "border-[var(--border-visible)] text-[var(--text-secondary)] hover:text-[var(--text-display)]"
                              }`}
                            >
                              {t.name}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {activeTab === "contact" && (
                <div className="space-y-4 anim-fade-in">
                  <div className="space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="label-tech">Linked Customer Record</span>
                      {(partnerId || lead.partner_name) && (
                        <Link
                          href={`/contacts?search=${encodeURIComponent(
                            partners.find((p) => String(p.id) === partnerId)?.name ||
                              lead.partner_name ||
                              contactName ||
                              ""
                          )}`}
                          className="text-[11px] font-mono text-[var(--text-secondary)] hover:text-[var(--text-display)] underline"
                        >
                          Open Contact →
                        </Link>
                      )}
                    </div>
                    <PopoverSelect
                      ariaLabel="Linked Customer"
                      value={partnerId}
                      onChange={setPartnerId}
                      searchable
                      options={[
                        { value: "", label: "None / Walk-in" },
                        ...partners.map((p) => ({
                          value: String(p.id),
                          label: p.name,
                          hint: p.email || undefined,
                        })),
                      ]}
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <label className="block space-y-1">
                      <span className="label-tech">Contact Name</span>
                      <input
                        disabled={!canWrite}
                        value={contactName}
                        onChange={(e) => setContactName(e.target.value)}
                        className="w-full h-10 px-3 rounded-[8px] border border-[var(--border-visible)] bg-transparent text-sm"
                      />
                    </label>
                    <label className="block space-y-1">
                      <span className="label-tech">Job Position</span>
                      <input
                        disabled={!canWrite}
                        value={jobPosition}
                        onChange={(e) => setJobPosition(e.target.value)}
                        placeholder="Procurement Lead"
                        className="w-full h-10 px-3 rounded-[8px] border border-[var(--border-visible)] bg-transparent text-sm"
                      />
                    </label>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <label className="block space-y-1">
                      <span className="label-tech">Company Name</span>
                      <input
                        disabled={!canWrite}
                        value={partnerName}
                        onChange={(e) => setPartnerName(e.target.value)}
                        className="w-full h-10 px-3 rounded-[8px] border border-[var(--border-visible)] bg-transparent text-sm"
                      />
                    </label>
                    <label className="block space-y-1">
                      <span className="label-tech">Website</span>
                      <input
                        disabled={!canWrite}
                        value={website}
                        onChange={(e) => setWebsite(e.target.value)}
                        placeholder="https://company.com"
                        className="w-full h-10 px-3 rounded-[8px] border border-[var(--border-visible)] bg-transparent text-sm font-mono"
                      />
                    </label>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <label className="block space-y-1">
                      <span className="label-tech">
                        Email{" "}
                        {lead.email_state === "incorrect" && (
                          <AlertTriangle className="w-3 h-3 inline text-[var(--accent)]" />
                        )}
                      </span>
                      <input
                        type="email"
                        disabled={!canWrite}
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        className="w-full h-10 px-3 rounded-[8px] border border-[var(--border-visible)] bg-transparent text-sm"
                      />
                    </label>
                    <label className="block space-y-1">
                      <span className="label-tech">Phone</span>
                      <input
                        disabled={!canWrite}
                        value={phone}
                        onChange={(e) => setPhone(e.target.value)}
                        className="w-full h-10 px-3 rounded-[8px] border border-[var(--border-visible)] bg-transparent text-sm font-mono"
                      />
                    </label>
                  </div>

                  <div className="grid grid-cols-3 gap-2">
                    <label className="block space-y-1 col-span-2">
                      <span className="label-tech">City</span>
                      <input
                        disabled={!canWrite}
                        value={city}
                        onChange={(e) => setCity(e.target.value)}
                        className="w-full h-10 px-3 rounded-[8px] border border-[var(--border-visible)] bg-transparent text-sm"
                      />
                    </label>
                    <label className="block space-y-1">
                      <span className="label-tech">Country</span>
                      <input
                        maxLength={4}
                        disabled={!canWrite}
                        value={countryCode}
                        onChange={(e) => setCountryCode(e.target.value.toUpperCase())}
                        className="w-full h-10 px-3 rounded-[8px] border border-[var(--border-visible)] bg-transparent text-sm font-mono"
                      />
                    </label>
                  </div>

                  <label className="block space-y-1">
                    <span className="label-tech">Referred By</span>
                    <input
                      disabled={!canWrite}
                      value={referred}
                      onChange={(e) => setReferred(e.target.value)}
                      placeholder="Partner or colleague name"
                      className="w-full h-10 px-3 rounded-[8px] border border-[var(--border-visible)] bg-transparent text-sm"
                    />
                  </label>
                </div>
              )}

              {activeTab === "quotes" && (
                <div className="space-y-4 anim-fade-in">
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <div className="label-tech flex items-center gap-1.5">
                        <FileText className="w-3.5 h-3.5" /> Linked Quotations &amp; Orders (
                        {lead.orders?.length ?? 0})
                      </div>
                      {canWrite && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => onOpenNewQuotation(lead)}
                          className="nd-btn-secondary h-8 min-h-[32px] px-3 text-[11px]"
                        >
                          + Add Quote
                        </button>
                      )}
                    </div>

                    {lead.orders && lead.orders.length > 0 ? (
                      <div className="divide-y divide-[var(--border)] border border-[var(--border)] rounded-[10px] px-3">
                        {lead.orders.map((o) => (
                          <div key={o.id} className="py-2.5 flex items-center justify-between gap-2 text-xs">
                            <div className="flex items-center gap-2 min-w-0">
                              <Link
                                href={`/orders?search=${encodeURIComponent(o.name)}`}
                                className="font-mono font-bold text-[var(--text-display)] hover:underline"
                              >
                                {o.name} →
                              </Link>
                              <StatusBadge value={o.state} />
                            </div>
                            <span className="font-mono tabular-nums text-[var(--text-display)]">
                              ${o.amount_total.toFixed(2)}
                            </span>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <div className="p-4 rounded-[10px] border border-dashed border-[var(--border)] text-xs font-mono text-[var(--text-secondary)]">
                        No quotations linked yet. Create a quotation to pull catalog pricing and reserve inventory.
                      </div>
                    )}
                  </div>

                  <label className="block space-y-1">
                    <span className="label-tech">Internal Notes</span>
                    <textarea
                      rows={4}
                      disabled={!canWrite}
                      value={description}
                      onChange={(e) => setDescription(e.target.value)}
                      placeholder="Requirements, hardware timeline, volume commitments..."
                      className="w-full p-3 rounded-[8px] border border-[var(--border-visible)] bg-transparent text-sm"
                    />
                  </label>

                  <div className="p-3 rounded-[10px] border border-[var(--border)] text-[11px] font-mono text-[var(--text-secondary)] grid grid-cols-2 gap-2">
                    <div>Days to Assign: {lead.day_open}d</div>
                    <div>Days to Close: {lead.day_close}d</div>
                    <div>UTM Source: {lead.utm_source || "—"}</div>
                    <div>UTM Medium: {lead.utm_medium || "—"}</div>
                  </div>
                </div>
              )}
            </form>
          )}

          {/* Tab 4: Activity Plans, Follow-ups & Chatter */}
          {activeTab === "activity" && (
            <div className="space-y-4 anim-fade-in">
              {canWrite && (meta?.activity_plans || []).length > 0 && (
                <div className="flex flex-col sm:flex-row sm:items-end gap-2 p-3 rounded-[10px] border border-[var(--border)] bg-[var(--surface-raised)]">
                  <div className="flex-1 min-w-0 space-y-1">
                    <span className="label-tech block">Launch Activity Plan</span>
                    <PopoverSelect
                      ariaLabel="Launch Activity Plan"
                      value={activityPlanId}
                      onChange={setActivityPlanId}
                      options={meta!.activity_plans.map((p) => ({
                        value: String(p.id),
                        label: `${p.name} (${p.steps.length} steps)`,
                      }))}
                    />
                  </div>
                  <button
                    type="button"
                    disabled={busy || !activityPlanId}
                    onClick={() => void onLaunchActivityPlan(lead.id, Number(activityPlanId))}
                    className="nd-btn-secondary h-10 px-3 text-xs w-full sm:w-auto shrink-0"
                  >
                    Launch Plan
                  </button>
                </div>
              )}

              <ChatterPanel
                resModel="crm.lead"
                resId={lead.id}
                messages={lead.messages}
                onOrderNoteAdded={() => onRefresh(lead.id)}
              />
            </div>
          )}
        </div>
      )}
    </SlideDrawer>
  );
}
