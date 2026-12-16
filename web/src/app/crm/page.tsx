"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import dynamic from "next/dynamic";
import {
  ArrowRightLeft,
  CalendarClock,
  CheckCircle2,
  GitMerge,
  Plus,
  Star,
  XCircle,
} from "lucide-react";
import { AppShell } from "@/components/shell/AppShell";
import { EmptyState } from "@/components/ui/EmptyState";
import { PopoverSelect } from "@/components/ui/PopoverSelect";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { KanbanBoard, type KanbanColumn } from "@/components/views/KanbanBoard";
import { ViewToolbar, exportRowsToCsv, type ViewMode } from "@/components/views/ViewToolbar";
import type { CalendarView as CalendarViewType } from "@/components/views/CalendarView";
import type { GraphView as GraphViewType } from "@/components/views/GraphView";
import type { PivotTable as PivotTableType } from "@/components/views/PivotTable";

const QuickAddLeadModal = dynamic(
  () => import("@/components/crm/CrmModals").then((m) => m.QuickAddLeadModal),
  { ssr: false }
);
const MarkLostModal = dynamic(
  () => import("@/components/crm/CrmModals").then((m) => m.MarkLostModal),
  { ssr: false }
);
const ConvertLeadModal = dynamic(
  () => import("@/components/crm/CrmModals").then((m) => m.ConvertLeadModal),
  { ssr: false }
);
const MergeLeadsModal = dynamic(
  () => import("@/components/crm/CrmModals").then((m) => m.MergeLeadsModal),
  { ssr: false }
);
const CreateQuotationModal = dynamic(
  () => import("@/components/crm/CrmModals").then((m) => m.CreateQuotationModal),
  { ssr: false }
);
const LeadDetailDrawer = dynamic(
  () => import("@/components/crm/LeadDetailDrawer").then((m) => m.LeadDetailDrawer),
  { ssr: false }
);
const CrmForecastView = dynamic(
  () => import("@/components/crm/CrmForecastView").then((m) => m.CrmForecastView),
  { ssr: false }
);
const CrmReportingView = dynamic(
  () => import("@/components/crm/CrmReportingView").then((m) => m.CrmReportingView),
  { ssr: false }
);
const CrmConfigView = dynamic(
  () => import("@/components/crm/CrmConfigView").then((m) => m.CrmConfigView),
  { ssr: false }
);
const CalendarView = dynamic(
  () => import("@/components/views/CalendarView").then((m) => m.CalendarView),
  { ssr: false }
) as typeof CalendarViewType;
const PivotTable = dynamic(
  () => import("@/components/views/PivotTable").then((m) => m.PivotTable),
  { ssr: false }
) as typeof PivotTableType;
const GraphView = dynamic(
  () => import("@/components/views/GraphView").then((m) => m.GraphView),
  { ssr: false }
) as typeof GraphViewType;
import { useServerEvents } from "@/lib/useServerEvents";
import {
  api,
  parseApiError,
  type ActivityItem,
  type AuthUser,
  type CrmAnalytics,
  type CrmLead,
  type CrmMeta,
  type Partner,
  type Product,
  type QuotationTemplate,
} from "@/lib/api";

type CrmTab = "pipeline" | "leads" | "forecast" | "activities" | "reporting" | "config";

export default function CrmPage() {
  const [tab, setTab] = useState<CrmTab>("pipeline");
  const [viewMode, setViewMode] = useState<ViewMode>("kanban");
  const [filterChip, setFilterChip] = useState<string>("open");
  const [teamFilter, setTeamFilter] = useState<string>("");
  const [search, setSearch] = useState("");
  const [partnerFilter, setPartnerFilter] = useState<number | undefined>(undefined);

  const [user, setUser] = useState<AuthUser | null>(null);
  const [meta, setMeta] = useState<CrmMeta | null>(null);
  const [leads, setLeads] = useState<CrmLead[]>([]);
  const [analytics, setAnalytics] = useState<CrmAnalytics | null>(null);
  const [activities, setActivities] = useState<ActivityItem[]>([]);
  const [partners, setPartners] = useState<Partner[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [templates, setTemplates] = useState<QuotationTemplate[]>([]);

  const [selectedLead, setSelectedLead] = useState<CrmLead | null>(null);
  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const [foldedStageIds, setFoldedStageIds] = useState<number[]>([]);

  // Modals / Wizards
  const [quickAddOpen, setQuickAddOpen] = useState(false);
  const [quickAddStageId, setQuickAddStageId] = useState<number | null>(null);
  const [quickAddType, setQuickAddType] = useState<"lead" | "opportunity">("opportunity");
  const [lostTarget, setLostTarget] = useState<CrmLead | null>(null);
  const [convertTarget, setConvertTarget] = useState<CrmLead | null>(null);
  const [mergeTargets, setMergeTargets] = useState<CrmLead[]>([]);
  const [quoteTarget, setQuoteTarget] = useState<CrmLead | null>(null);

  const [urlReady, setUrlReady] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    if (typeof window !== "undefined") {
      const sp = new URLSearchParams(window.location.search);
      const tabParam = sp.get("tab");
      if (
        tabParam === "pipeline" ||
        tabParam === "leads" ||
        tabParam === "forecast" ||
        tabParam === "activities" ||
        tabParam === "reporting" ||
        tabParam === "config"
      ) {
        setTab(tabParam);
      }
      const qParam = sp.get("search");
      if (qParam) {
        setSearch(qParam);
      }
      const pid = sp.get("partner_id");
      if (pid && Number.isFinite(Number(pid))) {
        setPartnerFilter(Number(pid));
      }
      const leadParam = sp.get("lead");
      if (leadParam && Number.isFinite(Number(leadParam))) {
        void api.getCrmLead(Number(leadParam)).then(setSelectedLead).catch(() => {});
      }
    }
    setUrlReady(true);
  }, []);

  const canWrite = useMemo(() => {
    if (!user) return false;
    if (user.role === "super_admin") return true;
    return Boolean(user.permissions?.includes("crm.write"));
  }, [user]);

  const canManage = useMemo(() => {
    if (!user) return false;
    if (user.role === "super_admin") return true;
    return Boolean(user.permissions?.includes("crm.manage"));
  }, [user]);

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [meRes, metaRes, leadsRes, analyticsRes, actRes] = await Promise.all([
        api.me().catch(() => null),
        api.getCrmMeta(),
        api.listCrmLeads({
          active: filterChip === "lost" || filterChip === "all" ? "all" : "1",
          won_status: filterChip === "won" ? "won" : filterChip === "lost" ? "lost" : undefined,
          mine: filterChip === "mine",
          unassigned: filterChip === "unassigned",
          rotting: filterChip === "rotting",
          priority: filterChip === "high" ? 2 : undefined,
          team_id: teamFilter ? Number(teamFilter) : undefined,
          partner_id: partnerFilter,
          search: search.trim() || undefined,
          per_page: "all",
        }),
        api.getCrmAnalytics({ team_id: teamFilter ? Number(teamFilter) : undefined }),
        api.listActivities("crm.lead", undefined, { state: "open" }).catch(() => ({ data: [] as ActivityItem[] })),
      ]);

      if (meRes?.user) setUser(meRes.user);
      setMeta(metaRes);
      setLeads(leadsRes.data || []);
      setAnalytics(analyticsRes);
      setActivities(actRes.data || []);

      if (metaRes.stages) {
        setFoldedStageIds((prev) =>
          prev.length > 0 ? prev : metaRes.stages.filter((s) => s.fold).map((s) => s.id)
        );
      }
    } catch (err) {
      setError(parseApiError(err, "Unable to load CRM pipeline"));
    } finally {
      setLoading(false);
    }
  }, [filterChip, teamFilter, partnerFilter, search]);

  const loadDeps = useCallback(async () => {
    try {
      const [pRes, prRes, tplRes] = await Promise.all([
        api.listPartners().catch(() => ({ data: [] as Partner[] })),
        api.listProducts({ per_page: 100 }).catch(() => ({ data: [] as Product[] })),
        api.listQuotationTemplates().catch(() => ({ data: [] as QuotationTemplate[] })),
      ]);
      setPartners(pRes.data || []);
      setProducts(prRes.data || []);
      setTemplates(tplRes.data || []);
    } catch {
      // silent
    }
  }, []);

  useEffect(() => {
    if (!urlReady) return;
    void loadAll();
  }, [urlReady, loadAll]);

  useEffect(() => {
    void loadDeps();
  }, [loadDeps]);

  const sseTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useServerEvents({
    events: ["crm.lead.created", "crm.lead.updated", "crm.lead.won", "crm.lead.lost"],
    onEvent: () => {
      if (sseTimer.current) clearTimeout(sseTimer.current);
      sseTimer.current = setTimeout(() => {
        void loadAll();
      }, 350);
    },
  });

  async function refreshSelected(id: number) {
    try {
      const detail = await api.getCrmLead(id);
      setSelectedLead(detail);
    } catch {
      // ignore
    }
  }

  async function runAction(fn: () => Promise<unknown>, okMsg: string, detailId?: number) {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await fn();
      setNotice(okMsg);
      await loadAll();
      if (detailId) await refreshSelected(detailId);
    } catch (err) {
      setError(parseApiError(err, "CRM action failed"));
    } finally {
      setBusy(false);
    }
  }

  const pipelineItems = useMemo(
    () =>
      leads.filter((l) => {
        if (filterChip === "lost") return l.won_status === "lost";
        if (filterChip === "won") return l.won_status === "won";
        return l.type === "opportunity";
      }),
    [leads, filterChip]
  );

  const leadInboxItems = useMemo(
    () => leads.filter((l) => l.type === "lead" && l.active),
    [leads]
  );

  const stages = useMemo(() => {
    const all = meta?.stages || [];
    if (!teamFilter) return all.filter((s) => !s.team_id);
    const tid = Number(teamFilter);
    return all.filter((s) => !s.team_id || s.team_id === tid);
  }, [meta, teamFilter]);

  const kanbanColumns: KanbanColumn<CrmLead>[] = useMemo(
    () =>
      stages.map((st) => {
        const items = pipelineItems.filter((l) => l.stage_id === st.id);
        const total = items.reduce((s, it) => s + (it.expected_revenue || 0), 0);
        const prorated = items.reduce((s, it) => s + (it.prorated_revenue || 0), 0);
        return {
          key: String(st.id),
          label: st.name,
          items,
          totalAmount: total,
          subAmount: `$${Math.round(prorated).toLocaleString()} prorated · Rot ${st.rotting_threshold_days || 0}d`,
          tooltip: st.requirements || undefined,
          folded: foldedStageIds.includes(st.id),
          onToggleFold: () =>
            setFoldedStageIds((prev) =>
              prev.includes(st.id) ? prev.filter((id) => id !== st.id) : [...prev, st.id]
            ),
          onQuickAdd: canWrite
            ? () => {
                setQuickAddType("opportunity");
                setQuickAddStageId(st.id);
                setQuickAddOpen(true);
              }
            : undefined,
        };
      }),
    [stages, pipelineItems, foldedStageIds, canWrite]
  );

  function toggleSelection(id: number) {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  }

  const todayIso = new Date().toISOString().slice(0, 10);
  const groupedActivities = useMemo(() => {
    const overdue = activities.filter((a) => a.due_date && a.due_date < todayIso);
    const today = activities.filter((a) => a.due_date === todayIso);
    const upcoming = activities.filter((a) => !a.due_date || a.due_date > todayIso);
    return { overdue, today, upcoming };
  }, [activities, todayIso]);

  const tabs: Array<{ key: CrmTab; label: string; count?: number }> = [
    { key: "pipeline", label: "Pipeline", count: pipelineItems.length },
    ...(meta?.settings.crm_use_leads !== false
      ? [{ key: "leads" as const, label: "Leads", count: leadInboxItems.length }]
      : []),
    { key: "forecast", label: "Forecast" },
    { key: "activities", label: "Activities", count: activities.length },
    { key: "reporting", label: "Reporting" },
    { key: "config", label: "Configuration" },
  ];

  return (
    <AppShell title="CRM Pipeline & Leads">
      <div className="space-y-6">
        {/* Header & Primary KPI Strip (Nothing Design 3-Layer Hierarchy) */}
        <header className="flex flex-wrap items-end justify-between gap-4 pb-5 border-b border-[var(--border)]">
          <div className="space-y-1.5 min-w-0">
            <div className="label-tech">Revenue · Customer Relationship Management</div>
            <div className="flex flex-wrap items-baseline gap-4 mt-1">
              <h1 className="font-doto text-3xl sm:text-4xl uppercase tracking-[-0.02em] text-[var(--text-display)] tabular-nums">
                ${(analytics?.kpis.expected_pipeline ?? 0).toLocaleString()}
              </h1>
              <span className="text-xs font-mono text-[var(--text-secondary)]">
                Expected · ${(analytics?.kpis.prorated_pipeline ?? 0).toLocaleString()} Weighted ·{" "}
                <strong className="text-[var(--success)]">{analytics?.kpis.win_rate ?? 0}% Won</strong>
                {meta?.settings.crm_use_recurring_revenues && analytics?.kpis.expected_mrr
                  ? ` · $${analytics.kpis.expected_mrr.toLocaleString()}/mo MRR`
                  : ""}
              </span>
            </div>
            {(analytics?.kpis.expected_pipeline ?? 0) > 0 && (
              <div className="h-1 max-w-xs rounded-full bg-[var(--border)] overflow-hidden" title="Weighted pipeline ratio">
                <div
                  className="h-full bg-[var(--success)] transition-all duration-300"
                  style={{
                    width: `${Math.min(
                      100,
                      Math.max(
                        4,
                        Math.round(
                          ((analytics?.kpis.prorated_pipeline ?? 0) /
                            Math.max(1, analytics?.kpis.expected_pipeline ?? 1)) *
                            100
                        )
                      )
                    )}%`,
                  }}
                />
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {partnerFilter && (
              <button
                type="button"
                onClick={() => setPartnerFilter(undefined)}
                className="nd-btn-secondary h-9 px-3 text-xs"
              >
                Partner Filter #{partnerFilter} ×
              </button>
            )}
            <PopoverSelect
              value={teamFilter}
              onChange={setTeamFilter}
              className="w-48"
              options={[
                { value: "", label: "All Sales Teams" },
                ...(meta?.teams || []).map((t) => ({ value: String(t.id), label: t.name })),
              ]}
            />
            {canWrite && (
              <button
                type="button"
                onClick={() => {
                  setQuickAddType(tab === "leads" ? "lead" : "opportunity");
                  setQuickAddStageId(stages[0]?.id ?? null);
                  setQuickAddOpen(true);
                }}
                className="nd-btn-primary h-10 px-4 text-xs"
              >
                <Plus className="w-4 h-4" />
                {tab === "leads" ? "New Lead" : "New Opportunity"}
              </button>
            )}
          </div>
        </header>

        {/* Inline Status Banner (Nothing Design: inline text, no toasts) */}
        {(notice || error) && (
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-mono py-2 px-3 rounded-[8px] border border-[var(--border)] bg-[var(--surface)]">
            <span className={error ? "text-[var(--accent)]" : "text-[var(--success)]"}>
              {error ? `[ERROR: ${error}]` : notice}
            </span>
            <button
              type="button"
              onClick={() => {
                setNotice("");
                setError("");
              }}
              className="text-[var(--text-secondary)] hover:text-[var(--text-display)]"
            >
              Dismiss
            </button>
          </div>
        )}

        {/* Navigation Tabs */}
        <nav aria-label="CRM Workspace Sections" className="flex items-center gap-1.5 overflow-x-auto no-scrollbar border-b border-[var(--border)] pb-3">
          {tabs.map((t) => {
            const active = tab === t.key;
            return (
              <button
                key={t.key}
                type="button"
                onClick={() => setTab(t.key)}
                className={`h-9 px-4 rounded-full text-xs font-mono uppercase tracking-[0.06em] whitespace-nowrap shrink-0 transition-colors ${
                  active
                    ? "bg-[var(--surface-invert)] text-[var(--text-on-invert)]"
                    : "border border-[var(--border-visible)] text-[var(--text-secondary)] hover:text-[var(--text-display)]"
                }`}
              >
                {t.label}
                {typeof t.count === "number" ? ` (${t.count})` : ""}
              </button>
            );
          })}
        </nav>

        {/* TAB 1: PIPELINE */}
        {tab === "pipeline" && (
          <div className="space-y-4">
            <ViewToolbar
              search={search}
              onSearchChange={setSearch}
              searchPlaceholder="Search CRM00001, deal, contact..."
              activeFilter={filterChip}
              onFilterChange={setFilterChip}
              filters={[
                { value: "open", label: "Open Pipeline" },
                { value: "mine", label: "My Pipeline" },
                { value: "unassigned", label: "Unassigned" },
                { value: "rotting", label: `Rotting (${analytics?.kpis.rotting_count ?? 0})` },
                { value: "high", label: "High Priority" },
                { value: "won", label: "Won" },
                { value: "lost", label: "Lost" },
              ]}
              modes={["kanban", "list", "calendar", "pivot", "graph"]}
              viewMode={viewMode}
              onViewModeChange={setViewMode}
              onExportCsv={() => {
                const headers = [
                  "Reference",
                  "Title",
                  "Stage",
                  "Status",
                  "Customer",
                  "Email",
                  "Expected Revenue",
                  "Probability %",
                  "Prorated Revenue",
                  "Expected MRR",
                  "Salesperson",
                  "Sales Team",
                  "Expected Closing",
                ];
                const rows = pipelineItems.map((l) => [
                  l.reference,
                  l.name,
                  l.stage_name,
                  l.won_status,
                  l.partner_name_resolved || "",
                  l.email_from || "",
                  l.expected_revenue,
                  l.probability,
                  l.prorated_revenue,
                  l.recurring_revenue_monthly,
                  l.salesperson_name || "",
                  l.team_name || "",
                  l.date_deadline || "",
                ]);
                exportRowsToCsv("stockly-crm-pipeline.csv", headers, rows);
              }}
              actions={
                canWrite && selectedIds.length >= 2 ? (
                  <button
                    type="button"
                    onClick={() => {
                      const chosen = leads.filter((l) => selectedIds.includes(l.id));
                      setMergeTargets(chosen);
                    }}
                    className="nd-btn-secondary h-9 min-h-[36px] px-3 text-[11px]"
                  >
                    <GitMerge className="w-3.5 h-3.5" /> Merge ({selectedIds.length})
                  </button>
                ) : undefined
              }
            />

            {loading && leads.length === 0 ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-2">
                {Array.from({ length: 4 }).map((_, idx) => (
                  <div key={idx} className="rounded-[12px] border border-[var(--border)] p-3.5 space-y-3 animate-pulse">
                    <div className="h-4 w-24 rounded bg-[var(--surface-raised)]" />
                    <div className="h-20 rounded-[10px] bg-[var(--surface-raised)]" />
                    <div className="h-20 rounded-[10px] bg-[var(--surface-raised)]" />
                  </div>
                ))}
              </div>
            ) : (
              <>
                {viewMode === "kanban" && (
                  <KanbanBoard
                    columns={kanbanColumns}
                    onCardClick={(item) => {
                      setSelectedLead(item);
                      void refreshSelected(item.id);
                    }}
                    onMoveItem={
                      canWrite
                        ? async (item, targetKey) => {
                            const nextStageId = Number(targetKey);
                            const nextStage = meta?.stages.find((s) => s.id === nextStageId);
                            const previousLeads = leads;
                            // Instant optimistic update for stage totals, counts & prorated revenue
                            setLeads((curr) =>
                              curr.map((lead) => {
                                if (lead.id !== item.id) return lead;
                                const nextProb = nextStage?.is_won
                                  ? 100
                                  : lead.probability;
                                return {
                                  ...lead,
                                  stage_id: nextStageId,
                                  stage_name: nextStage?.name ?? lead.stage_name,
                                  probability: nextProb,
                                  prorated_revenue: (lead.expected_revenue * nextProb) / 100,
                                  won_status: nextStage?.is_won ? "won" : "pending",
                                };
                              })
                            );
                            try {
                              await api.moveCrmLeadStage(item.id, nextStageId);
                              setNotice(`[MOVED] ${item.reference} updated stage`);
                              void loadAll();
                              if (selectedLead?.id === item.id) void refreshSelected(item.id);
                            } catch (err) {
                              setLeads(previousLeads);
                              setError(parseApiError(err, "Unable to move opportunity stage"));
                              throw err;
                            }
                          }
                        : undefined
                    }
                    emptyLabel="Empty Stage"
                    renderCard={(l) => (
                      <div className="space-y-2">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="text-[11px] font-mono text-[var(--text-secondary)]">
                              {l.reference}
                            </div>
                            <div className="font-medium text-sm text-[var(--text-display)] leading-snug">
                              {l.name}
                            </div>
                          </div>
                          <span className="font-mono text-xs font-bold text-[var(--text-display)] tabular-nums shrink-0">
                            ${l.expected_revenue.toLocaleString()}
                          </span>
                        </div>

                        <div className="text-xs text-[var(--text-secondary)] truncate">
                          {l.partner_name_resolved || l.contact_name || l.email_from || "Prospect"}
                        </div>

                        {l.tags && l.tags.length > 0 && (
                          <div className="flex flex-wrap gap-1">
                            {l.tags.slice(0, 3).map((t) => (
                              <span
                                key={t.id}
                                className="px-1.5 py-0.5 rounded-[4px] border border-[var(--border)] text-[11px] font-mono text-[var(--text-secondary)]"
                              >
                                {t.name}
                              </span>
                            ))}
                          </div>
                        )}

                        <div className="flex items-center justify-between pt-1.5 border-t border-[var(--border)] text-[11px] font-mono">
                          <div className="flex items-center gap-1" aria-label={`Priority ${l.priority} of 3`}>
                            {[1, 2, 3].map((s) => (
                              <Star
                                key={s}
                                className={`w-3 h-3 ${
                                  l.priority >= s ? "fill-[var(--accent)] text-[var(--accent)]" : "text-[var(--text-disabled)]"
                                }`}
                              />
                            ))}
                          </div>
                          <div className="flex items-center gap-1.5">
                            {l.is_rotting && (
                              <StatusBadge value="rotting" label={`ROT ${l.days_in_stage}D`} />
                            )}
                            {l.next_activity_state !== "none" && (
                              <StatusBadge value={l.next_activity_state} />
                            )}
                            <span className="text-[var(--text-secondary)]">
                              {l.salesperson_name ? l.salesperson_name.split(" ")[0] : "Unassigned"}
                            </span>
                          </div>
                        </div>
                      </div>
                    )}
                  />
                )}

                {viewMode === "list" && (
                  pipelineItems.length === 0 ? (
                    <EmptyState
                      title="No matching opportunities"
                      description="Adjust your pipeline filter or capture a new deal."
                    />
                  ) : (
                    <div className="divide-y divide-[var(--border)] border-y border-[var(--border)]">
                      {pipelineItems.map((l) => (
                        <div key={l.id} className="py-3.5 flex flex-wrap items-center justify-between gap-3">
                          <div className="flex items-start gap-3 min-w-0">
                            {canWrite && (
                              <input
                                type="checkbox"
                                checked={selectedIds.includes(l.id)}
                                onChange={() => toggleSelection(l.id)}
                                aria-label={`Select ${l.reference}`}
                                className="mt-1"
                              />
                            )}
                            <button
                              type="button"
                              onClick={() => {
                                setSelectedLead(l);
                                void refreshSelected(l.id);
                              }}
                              className="text-left min-w-0 space-y-1"
                            >
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="font-mono text-xs text-[var(--text-secondary)]">{l.reference}</span>
                                <span className="font-medium text-sm text-[var(--text-display)]">{l.name}</span>
                                <StatusBadge
                                  value={l.won_status === "pending" ? l.stage_name.toLowerCase() : l.won_status}
                                  label={l.won_status === "pending" ? l.stage_name : l.won_status.toUpperCase()}
                                />
                                {l.is_rotting && <StatusBadge value="rotting" label={`Rotting ${l.days_in_stage}d`} />}
                              </div>
                              <div className="text-xs font-mono text-[var(--text-secondary)]">
                                {l.partner_name_resolved || "Prospect"} · {l.email_from || "No email"} ·{" "}
                                {l.salesperson_name || "Unassigned"} · {l.probability}% prob · Expected Closing:{" "}
                                {l.date_deadline || "—"}
                              </div>
                            </button>
                          </div>

                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-mono text-sm font-bold text-[var(--text-display)] tabular-nums">
                              ${l.expected_revenue.toLocaleString()}
                            </span>
                            {canWrite && l.won_status === "pending" && (
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => setLostTarget(l)}
                                className="nd-btn-secondary h-8 min-h-[32px] px-2.5 text-[11px]"
                              >
                                <XCircle className="w-3.5 h-3.5" /> Lost
                              </button>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  )
                )}

                {viewMode === "calendar" && (
                  <CalendarView
                    events={pipelineItems
                      .filter((l) => l.date_deadline)
                      .map((l) => ({
                        id: l.id,
                        date: l.date_deadline!,
                        label: `${l.reference} · ${l.name}`,
                        sublabel: `$${l.expected_revenue.toLocaleString()}`,
                        tone: l.won_status === "won" ? "success" : l.is_rotting ? "accent" : "default",
                        raw: l,
                      }))}
                    onSelectEvent={(l) => {
                      setSelectedLead(l);
                      void refreshSelected(l.id);
                    }}
                  />
                )}

                {viewMode === "pivot" && (
                  <PivotTable
                    items={pipelineItems}
                    filename="crm-pipeline-pivot.csv"
                    dimensions={[
                      { key: "stage", label: "Stage", getValue: (l) => l.stage_name },
                      { key: "salesperson", label: "Salesperson", getValue: (l) => l.salesperson_name || "Unassigned" },
                      { key: "team", label: "Sales Team", getValue: (l) => l.team_name || "No Team" },
                      { key: "country", label: "Country", getValue: (l) => l.country_code || "Unknown" },
                      { key: "source", label: "Source", getValue: (l) => l.source },
                    ]}
                    measures={[
                      {
                        key: "expected",
                        label: "Expected Revenue",
                        getValue: (l) => l.expected_revenue,
                        format: (v) => `$${v.toLocaleString(undefined, { maximumFractionDigits: 0 })}`,
                      },
                      {
                        key: "prorated",
                        label: "Prorated Revenue",
                        getValue: (l) => l.prorated_revenue,
                        format: (v) => `$${v.toLocaleString(undefined, { maximumFractionDigits: 0 })}`,
                      },
                      { key: "count", label: "Deal Count", getValue: () => 1 },
                    ]}
                    defaultRowDim="stage"
                    defaultColDim="team"
                  />
                )}

                {viewMode === "graph" && (
                  <GraphView
                    items={pipelineItems}
                    title="Pipeline Value Distribution"
                    metrics={[
                      {
                        key: "stage_rev",
                        label: "Expected Revenue by Stage",
                        groupBy: (l) => l.stage_name,
                        valueOf: (l) => l.expected_revenue,
                        format: (v) => `$${v.toLocaleString(undefined, { maximumFractionDigits: 0 })}`,
                      },
                      {
                        key: "team_rev",
                        label: "Prorated Revenue by Team",
                        groupBy: (l) => l.team_name || "Unassigned",
                        valueOf: (l) => l.prorated_revenue,
                        format: (v) => `$${v.toLocaleString(undefined, { maximumFractionDigits: 0 })}`,
                      },
                      {
                        key: "source_cnt",
                        label: "Deals by Source",
                        groupBy: (l) => l.source.toUpperCase(),
                        valueOf: () => 1,
                      },
                    ]}
                  />
                )}
              </>
            )}
          </div>
        )}

        {/* TAB 2: LEADS INBOX */}
        {tab === "leads" && (
          <div className="space-y-4 anim-page-enter">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs font-mono text-[var(--text-secondary)]">
                Pre-qualification leads captured from Storefront Quote Modal, Telegram Bot `/inquiry`, or manual entry.
              </div>
              {canWrite && selectedIds.length >= 2 && (
                <button
                  type="button"
                  onClick={() => setMergeTargets(leads.filter((l) => selectedIds.includes(l.id)))}
                  className="nd-btn-secondary h-9 px-3 text-xs"
                >
                  <GitMerge className="w-3.5 h-3.5" /> Merge Selected ({selectedIds.length})
                </button>
              )}
            </div>

            <div className="divide-y divide-[var(--border)] border-y border-[var(--border)]">
              {leadInboxItems.length === 0 ? (
                <EmptyState
                  title="Lead inbox clear"
                  description="No open leads awaiting qualification. All leads have been converted or archived."
                />
              ) : (
                leadInboxItems.map((l) => (
                  <div key={l.id} className="py-4 flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-start gap-3 min-w-0">
                      {canWrite && (
                        <input
                          type="checkbox"
                          checked={selectedIds.includes(l.id)}
                          onChange={() => toggleSelection(l.id)}
                          aria-label={`Select lead ${l.reference}`}
                          className="mt-1"
                        />
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedLead(l);
                          void refreshSelected(l.id);
                        }}
                        className="text-left min-w-0 space-y-1"
                      >
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono text-xs text-[var(--text-secondary)]">{l.reference}</span>
                          <span className="font-medium text-sm text-[var(--text-display)]">{l.name}</span>
                          <StatusBadge value="lead" label={l.source.toUpperCase()} />
                          {l.email_state === "incorrect" && (
                            <StatusBadge value="rotting" label="Bad Email" />
                          )}
                        </div>
                        <div className="text-xs font-mono text-[var(--text-secondary)]">
                          {l.contact_name || "Unknown"} {l.partner_name ? `(${l.partner_name})` : ""} ·{" "}
                          {l.email_from || "No email"} · {l.phone || "No phone"} · Est. $
                          {l.expected_revenue.toLocaleString()}
                        </div>
                      </button>
                    </div>

                    {canWrite && (
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => setConvertTarget(l)}
                          className="nd-btn-primary h-9 min-h-[36px] px-3 text-xs"
                        >
                          <ArrowRightLeft className="w-3.5 h-3.5" /> Convert
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => setLostTarget(l)}
                          className="nd-btn-secondary h-9 min-h-[36px] px-3 text-xs"
                        >
                          Lost
                        </button>
                      </div>
                    )}
                  </div>
                ))
              )}
            </div>
          </div>
        )}

        {/* TAB 3: FORECAST */}
        {tab === "forecast" && (
          <CrmForecastView
            leads={leads}
            canWrite={canWrite}
            onSelectLead={(l) => {
              setSelectedLead(l);
              void refreshSelected(l.id);
            }}
            onChangeDeadline={async (lead, nextDeadline) => {
              await runAction(
                () => api.updateCrmLead(lead.id, { date_deadline: nextDeadline }),
                `[RESCHEDULED] ${lead.reference} closing date updated`
              );
            }}
          />
        )}

        {/* TAB 4: MY ACTIVITIES */}
        {tab === "activities" && (
          <div className="space-y-6 anim-page-enter">
            {(
              [
                { label: "Overdue", items: groupedActivities.overdue, tone: "overdue" },
                { label: "Due Today", items: groupedActivities.today, tone: "today" },
                { label: "Planned", items: groupedActivities.upcoming, tone: "planned" },
              ] as const
            ).map((group) => (
              <section key={group.label} className="space-y-2">
                <div className="label-tech flex items-center gap-1.5">
                  <CalendarClock className="w-3.5 h-3.5 text-[var(--accent)]" />
                  {group.label} ({group.items.length})
                </div>
                <div className="divide-y divide-[var(--border)] border-y border-[var(--border)]">
                  {group.items.length === 0 ? (
                    <EmptyState
                      compact
                      icon={CalendarClock}
                      title={`No ${group.label.toLowerCase()} activities`}
                    />
                  ) : (
                    group.items.map((a) => {
                      const matchLead = leads.find((l) => String(l.id) === String(a.res_id));
                      return (
                        <div key={a.id} className="py-3 flex flex-wrap items-center justify-between gap-2">
                          <div>
                            <div className="flex items-center gap-2">
                              <StatusBadge value={group.tone} label={a.activity_type.toUpperCase()} />
                              <span className="text-sm font-medium text-[var(--text-display)]">{a.summary}</span>
                            </div>
                            <div className="text-xs font-mono text-[var(--text-secondary)] mt-0.5">
                              {matchLead ? `${matchLead.reference} · ${matchLead.name}` : `Lead #${a.res_id}`} · Due{" "}
                              {a.due_date || "—"} · {a.assigned_to_name || "Unassigned"}
                            </div>
                          </div>
                          <div className="flex items-center gap-2">
                            {matchLead && (
                              <button
                                type="button"
                                onClick={() => {
                                  setSelectedLead(matchLead);
                                  void refreshSelected(matchLead.id);
                                }}
                                className="nd-btn-secondary h-8 min-h-[32px] px-2.5 text-[11px]"
                              >
                                Open Deal
                              </button>
                            )}
                            {canWrite && (
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() =>
                                  void runAction(() => api.completeActivity(a.id), `[DONE] ${a.summary} completed`)
                                }
                                className="nd-btn-primary h-8 min-h-[32px] px-2.5 text-[11px]"
                              >
                                <CheckCircle2 className="w-3.5 h-3.5" /> Done
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </section>
            ))}
          </div>
        )}

        {/* TAB 5: REPORTING */}
        {tab === "reporting" && <CrmReportingView analytics={analytics} />}

        {/* TAB 6: CONFIGURATION */}
        {tab === "config" && (
          <CrmConfigView
            meta={meta}
            canManage={canManage}
            onReload={loadAll}
            onStatus={(n, e) => {
              if (n) setNotice(n);
              if (e) setError(e);
            }}
          />
        )}

        {!canManage && !canWrite && (
          <div className="text-xs font-mono text-[var(--text-secondary)]">
            Read-only CRM view. Ask an administrator for <Link href="/rbac" className="underline">crm.write</Link> access to edit deals.
          </div>
        )}
      </div>

      {/* Drawers & Modals */}
      <LeadDetailDrawer
        lead={selectedLead}
        meta={meta}
        partners={partners}
        canWrite={canWrite}
        busy={busy}
        onClose={() => setSelectedLead(null)}
        onRefresh={(id) => void refreshSelected(id)}
        onSave={async (id, patch) => {
          await runAction(() => api.updateCrmLead(id, patch), "[SAVED] CRM deal updated", id);
        }}
        onMoveStage={async (id, stageId) => {
          await runAction(() => api.moveCrmLeadStage(id, stageId), "[SAVED] Stage updated", id);
        }}
        onMarkWon={async (id) => {
          await runAction(() => api.markCrmLeadWon(id), "[WON] Opportunity marked Won", id);
        }}
        onOpenLost={(l) => setLostTarget(l)}
        onRestore={async (id) => {
          await runAction(() => api.restoreCrmLead(id), "[RESTORED] Returned to active pipeline", id);
        }}
        onOpenConvert={(l) => setConvertTarget(l)}
        onOpenMergeDuplicates={(dups) => setMergeTargets(dups)}
        onOpenNewQuotation={(l) => setQuoteTarget(l)}
        onLaunchActivityPlan={async (leadId, planId) => {
          await runAction(
            () => api.launchCrmActivityPlan(leadId, planId),
            "[SCHEDULED] Activity plan tasks created",
            leadId
          );
        }}
        onRecomputeProbability={async (leadId) => {
          await runAction(
            () => api.recomputeCrmProbability(leadId),
            "[PLS] Reset to automated probability",
            leadId
          );
        }}
      />

      <QuickAddLeadModal
        open={quickAddOpen}
        onClose={() => setQuickAddOpen(false)}
        meta={meta}
        partners={partners}
        defaultStageId={quickAddStageId}
        defaultType={quickAddType}
        busy={busy}
        onSubmit={async (payload) => {
          setBusy(true);
          setError("");
          setNotice("");
          try {
            await api.createCrmLead(payload);
            setQuickAddOpen(false);
            setNotice(`[CREATED] Added ${payload.name}`);
            await loadAll();
          } finally {
            setBusy(false);
          }
        }}
      />

      <MarkLostModal
        lead={lostTarget}
        meta={meta}
        busy={busy}
        onClose={() => setLostTarget(null)}
        onConfirm={async (leadId, reasonId, feedback) => {
          await runAction(async () => {
            await api.markCrmLeadLost(leadId, { lost_reason_id: reasonId, lost_feedback: feedback });
            setLostTarget(null);
            if (selectedLead?.id === leadId) setSelectedLead(null);
          }, "[LOST] Marked deal lost");
        }}
      />

      <ConvertLeadModal
        lead={convertTarget}
        meta={meta}
        partners={partners}
        busy={busy}
        onClose={() => setConvertTarget(null)}
        onConfirm={async (leadId, payload) => {
          await runAction(async () => {
            const converted = await api.convertCrmLead(leadId, payload);
            setConvertTarget(null);
            setTab("pipeline");
            setSelectedLead(converted);
          }, "[CONVERTED] Promoted Lead to Opportunity", leadId);
        }}
      />

      <MergeLeadsModal
        leads={mergeTargets}
        busy={busy}
        onClose={() => setMergeTargets([])}
        onConfirm={async (ids, targetId) => {
          await runAction(async () => {
            const survivor = await api.mergeCrmLeads(ids, targetId);
            setMergeTargets([]);
            setSelectedIds([]);
            setSelectedLead(survivor);
          }, `[MERGED] Combined ${ids.length} records into survivor`);
        }}
      />

      <CreateQuotationModal
        lead={quoteTarget}
        products={products}
        templates={templates}
        busy={busy}
        onClose={() => setQuoteTarget(null)}
        onConfirm={async (leadId, payload) => {
          setBusy(true);
          setError("");
          setNotice("");
          try {
            const res = await api.createCrmQuotation(leadId, payload);
            setQuoteTarget(null);
            setSelectedLead(res.opportunity);
            setNotice(`[QUOTED] Created quotation ${res.order_name} ($${res.amount_total.toFixed(2)})`);
            await loadAll();
          } catch (err) {
            setError(parseApiError(err, "Unable to create quotation"));
          } finally {
            setBusy(false);
          }
        }}
      />
    </AppShell>
  );
}
