"use client";

import React, { useState } from "react";
import { Plus, RefreshCw, Trash2, Users } from "lucide-react";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { ToggleSwitch } from "@/components/ui/ToggleSwitch";
import { api, parseApiError, type CrmMeta } from "@/lib/api";

export function CrmConfigView({
  meta,
  canManage,
  onReload,
  onStatus,
}: {
  meta: CrmMeta | null;
  canManage: boolean;
  onReload: () => Promise<void>;
  onStatus: (notice: string, error?: string) => void;
}) {
  const [busy, setBusy] = useState(false);

  const [stageName, setStageName] = useState("");
  const [stageSeq, setStageSeq] = useState("4");
  const [stageProb, setStageProb] = useState("50");
  const [stageRot, setStageRot] = useState("10");
  const [stageWon, setStageWon] = useState(false);

  const [reasonName, setReasonName] = useState("");
  const [planName, setPlanName] = useState("");
  const [planMonths, setPlanMonths] = useState("6");
  const [tagName, setTagName] = useState("");
  const [tagColor, setTagColor] = useState("#595959");

  if (!meta) return null;

  async function exec(fn: () => Promise<unknown>, okMsg: string) {
    setBusy(true);
    onStatus("", "");
    try {
      await fn();
      onStatus(okMsg, "");
      await onReload();
    } catch (err) {
      onStatus("", parseApiError(err, "Configuration update failed"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-8 anim-page-enter">
      {/* CRM Global Settings */}
      <section className="nd-card p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="label-tech">CRM Module Behavior</div>
            <h2 className="text-base font-medium text-[var(--text-display)] mt-0.5">
              Pipeline Features & Predictive Scoring
            </h2>
          </div>
          {canManage && (
            <button
              type="button"
              disabled={busy}
              onClick={() =>
                void exec(
                  () => api.updateCrmSettings({ recompute_pls: true }),
                  "[SAVED] Predictive Lead Scoring (PLS) probabilities recomputed"
                )
              }
              className="nd-btn-secondary h-9 min-h-[36px] px-3 text-xs"
            >
              <RefreshCw className="w-3.5 h-3.5" /> Recompute PLS Scores
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2 border-t border-[var(--border)]">
          <div className="flex items-center justify-between gap-3">
            <div>
              <div className="text-sm font-medium text-[var(--text-display)]">Leads Inbox</div>
              <div className="text-xs text-[var(--text-secondary)]">
                Qualify inbound inquiries in Leads before converting to Opportunities.
              </div>
            </div>
            <ToggleSwitch
              checked={meta.settings.crm_use_leads}
              disabled={!canManage || busy}
              label="Enable Leads Inbox"
              onChange={(val) =>
                void exec(
                  () => api.updateCrmSettings({ crm_use_leads: val }),
                  `[SAVED] Leads inbox ${val ? "enabled" : "disabled"}`
                )
              }
            />
          </div>

          <div className="flex items-center justify-between gap-3">
            <div>
              <div className="text-sm font-medium text-[var(--text-display)]">Recurring Revenues</div>
              <div className="text-xs text-[var(--text-secondary)]">
                Track subscription ARR/MRR plans alongside expected deal value.
              </div>
            </div>
            <ToggleSwitch
              checked={meta.settings.crm_use_recurring_revenues}
              disabled={!canManage || busy}
              label="Enable Recurring Revenues"
              onChange={(val) =>
                void exec(
                  () => api.updateCrmSettings({ crm_use_recurring_revenues: val }),
                  `[SAVED] Recurring revenues ${val ? "enabled" : "disabled"}`
                )
              }
            />
          </div>

          <div className="flex items-center justify-between gap-3">
            <div>
              <div className="text-sm font-medium text-[var(--text-display)]">Predictive Lead Scoring</div>
              <div className="text-xs text-[var(--text-secondary)]">
                Naive Bayes win probability computed from historical deals.
              </div>
            </div>
            <ToggleSwitch
              checked={meta.settings.crm_predictive_scoring}
              disabled={!canManage || busy}
              label="Enable Predictive Lead Scoring"
              onChange={(val) =>
                void exec(
                  () => api.updateCrmSettings({ crm_predictive_scoring: val, recompute_pls: true }),
                  `[SAVED] Predictive Lead Scoring ${val ? "enabled" : "disabled"}`
                )
              }
            />
          </div>

          <div className="flex items-center justify-between gap-3">
            <div>
              <div className="text-sm font-medium text-[var(--text-display)]">Rule-Based Lead Assignment</div>
              <div className="text-xs text-[var(--text-secondary)]">
                Automatically route unassigned leads respecting member capacities.
              </div>
            </div>
            <ToggleSwitch
              checked={meta.settings.crm_auto_assign}
              disabled={!canManage || busy}
              label="Enable Rule-Based Auto Assignment"
              onChange={(val) =>
                void exec(
                  () => api.updateCrmSettings({ crm_auto_assign: val }),
                  `[SAVED] Auto-assignment ${val ? "enabled" : "disabled"}`
                )
              }
            />
          </div>
        </div>
      </section>

      {/* Pipeline Stages */}
      <section className="nd-card p-5 space-y-4">
        <div className="label-tech">Pipeline Stages ({meta.stages.length})</div>
        <div className="divide-y divide-[var(--border)]">
          {meta.stages.map((st) => (
            <div key={st.id} className="py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-mono text-[var(--text-secondary)]">#{st.sequence}</span>
                <span className="font-medium text-sm text-[var(--text-display)]">{st.name}</span>
                {st.is_won && <StatusBadge value="won" label="Won Stage" />}
                {st.fold && <StatusBadge value="draft" label="Folded" />}
                <span className="font-mono text-[var(--text-secondary)]">
                  Default {st.default_probability ?? 0}% · Rot {st.rotting_threshold_days}d · {st.leads_count || 0} deals
                </span>
              </div>
              {canManage && (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() =>
                      void exec(
                        () => api.updateCrmStage(st.id, { fold: !st.fold }),
                        `[SAVED] Stage ${st.name} ${!st.fold ? "folded" : "unfolded"}`
                      )
                    }
                    className="nd-btn-secondary h-8 min-h-[32px] px-2.5 text-[11px]"
                  >
                    {st.fold ? "Unfold" : "Fold"}
                  </button>
                  <button
                    type="button"
                    disabled={busy || (st.leads_count ?? 0) > 0}
                    aria-label={`Delete stage ${st.name}`}
                    onClick={() =>
                      void exec(() => api.deleteCrmStage(st.id), `[DELETED] Stage ${st.name}`)
                    }
                    className="w-8 h-8 rounded-full border border-[var(--border-visible)] flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--accent)] disabled:opacity-40"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>

        {canManage && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!stageName.trim()) return;
              void exec(
                () =>
                  api.createCrmStage({
                    name: stageName.trim(),
                    sequence: Number(stageSeq) || 10,
                    default_probability: Number(stageProb) || 50,
                    rotting_threshold_days: Number(stageRot) || 0,
                    is_won: stageWon,
                  }),
                `[CREATED] Stage ${stageName.trim()} added`
              ).then(() => setStageName(""));
            }}
            className="grid grid-cols-2 sm:grid-cols-6 gap-2 pt-2 border-t border-[var(--border)] items-end"
          >
            <label className="col-span-2 space-y-1">
              <span className="label-tech">New Stage Name</span>
              <input
                required
                value={stageName}
                onChange={(e) => setStageName(e.target.value)}
                placeholder="e.g. Negotiation"
                className="w-full h-9 px-3 rounded-[8px] border border-[var(--border-visible)] bg-transparent text-xs"
              />
            </label>
            <label className="space-y-1">
              <span className="label-tech">Sequence</span>
              <input
                type="number"
                value={stageSeq}
                onChange={(e) => setStageSeq(e.target.value)}
                className="w-full h-9 px-2 rounded-[8px] border border-[var(--border-visible)] bg-transparent text-xs font-mono"
              />
            </label>
            <label className="space-y-1">
              <span className="label-tech">Prob %</span>
              <input
                type="number"
                min="0"
                max="100"
                value={stageProb}
                onChange={(e) => setStageProb(e.target.value)}
                className="w-full h-9 px-2 rounded-[8px] border border-[var(--border-visible)] bg-transparent text-xs font-mono"
              />
            </label>
            <label className="space-y-1">
              <span className="label-tech">Rot Days</span>
              <input
                type="number"
                min="0"
                value={stageRot}
                onChange={(e) => setStageRot(e.target.value)}
                className="w-full h-9 px-2 rounded-[8px] border border-[var(--border-visible)] bg-transparent text-xs font-mono"
              />
            </label>
            <div className="flex items-center gap-2">
              <label className="flex items-center gap-1 text-[11px] font-mono">
                <input type="checkbox" checked={stageWon} onChange={(e) => setStageWon(e.target.checked)} />
                Won
              </label>
              <button type="submit" disabled={busy || !stageName.trim()} className="nd-btn-primary h-9 px-3 text-xs flex-1 justify-center">
                <Plus className="w-3.5 h-3.5" /> Add
              </button>
            </div>
          </form>
        )}
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        {/* Lost Reasons */}
        <section className="nd-card p-5 space-y-3">
          <div className="label-tech">Lost Reasons</div>
          <div className="divide-y divide-[var(--border)]">
            {meta.lost_reasons.filter((r) => r.active).map((r) => (
              <div key={r.id} className="py-2 flex items-center justify-between text-xs">
                <span>{r.name}</span>
                {canManage && (
                  <button
                    type="button"
                    aria-label={`Archive ${r.name}`}
                    onClick={() => void exec(() => api.deleteCrmLostReason(r.id), `[ARCHIVED] ${r.name}`)}
                    className="text-[var(--text-secondary)] hover:text-[var(--accent)]"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            ))}
          </div>
          {canManage && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!reasonName.trim()) return;
                void exec(() => api.createCrmLostReason(reasonName.trim()), `[ADDED] Lost reason`)
                  .then(() => setReasonName(""));
              }}
              className="flex gap-2 pt-2"
            >
              <input
                value={reasonName}
                onChange={(e) => setReasonName(e.target.value)}
                placeholder="New lost reason"
                aria-label="New lost reason"
                className="flex-1 h-9 px-3 rounded-[8px] border border-[var(--border-visible)] bg-transparent text-xs"
              />
              <button type="submit" disabled={busy || !reasonName.trim()} className="nd-btn-secondary h-9 px-3 text-xs">
                Add
              </button>
            </form>
          )}
        </section>

        {/* Recurring Plans */}
        <section className="nd-card p-5 space-y-3">
          <div className="label-tech">Recurring Plans</div>
          <div className="divide-y divide-[var(--border)]">
            {meta.recurring_plans.filter((p) => p.active).map((p) => (
              <div key={p.id} className="py-2 flex items-center justify-between text-xs">
                <span>{p.name} ({p.number_of_months} mo)</span>
                {canManage && (
                  <button
                    type="button"
                    aria-label={`Archive ${p.name}`}
                    onClick={() => void exec(() => api.deleteCrmRecurringPlan(p.id), `[ARCHIVED] ${p.name}`)}
                    className="text-[var(--text-secondary)] hover:text-[var(--accent)]"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            ))}
          </div>
          {canManage && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!planName.trim()) return;
                void exec(
                  () => api.createCrmRecurringPlan({ name: planName.trim(), number_of_months: Number(planMonths) || 1 }),
                  `[ADDED] Recurring plan`
                ).then(() => setPlanName(""));
              }}
              className="flex gap-2 pt-2"
            >
              <input
                value={planName}
                onChange={(e) => setPlanName(e.target.value)}
                placeholder="Plan name"
                aria-label="Recurring plan name"
                className="flex-1 h-9 px-3 rounded-[8px] border border-[var(--border-visible)] bg-transparent text-xs"
              />
              <input
                type="number"
                min="1"
                value={planMonths}
                onChange={(e) => setPlanMonths(e.target.value)}
                aria-label="Months"
                className="w-16 h-9 px-2 rounded-[8px] border border-[var(--border-visible)] bg-transparent text-xs font-mono"
              />
              <button type="submit" disabled={busy || !planName.trim()} className="nd-btn-secondary h-9 px-3 text-xs">
                Add
              </button>
            </form>
          )}
        </section>

        {/* CRM Tags */}
        <section className="nd-card p-5 space-y-3">
          <div className="label-tech">Pipeline Tags</div>
          <div className="flex flex-wrap gap-1.5">
            {meta.tags.map((t) => (
              <span
                key={t.id}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border border-[var(--border-visible)] text-xs font-mono"
              >
                <span className="w-2 h-2 rounded-full" style={{ backgroundColor: t.color }} />
                {t.name}
                {canManage && (
                  <button
                    type="button"
                    aria-label={`Delete tag ${t.name}`}
                    onClick={() => void exec(() => api.deleteCrmTag(t.id), `[DELETED] Tag ${t.name}`)}
                    className="w-6 h-6 rounded-full inline-flex items-center justify-center text-[var(--text-disabled)] hover:text-[var(--accent)]"
                  >
                    ×
                  </button>
                )}
              </span>
            ))}
          </div>
          {canManage && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!tagName.trim()) return;
                void exec(
                  () => api.createCrmTag({ name: tagName.trim(), color: tagColor }),
                  `[ADDED] Tag`
                ).then(() => setTagName(""));
              }}
              className="flex gap-2 pt-2"
            >
              <input
                value={tagName}
                onChange={(e) => setTagName(e.target.value)}
                placeholder="Tag name"
                aria-label="Tag name"
                className="flex-1 h-9 px-3 rounded-[8px] border border-[var(--border-visible)] bg-transparent text-xs"
              />
              <input
                type="color"
                value={tagColor}
                onChange={(e) => setTagColor(e.target.value)}
                aria-label="Tag color"
                className="w-10 h-9 rounded-[8px] border border-[var(--border-visible)] bg-transparent p-1"
              />
              <button type="submit" disabled={busy || !tagName.trim()} className="nd-btn-secondary h-9 px-3 text-xs">
                Add
              </button>
            </form>
          )}
        </section>
      </div>

      {/* Sales Teams & Lead Assignment */}
      <section className="nd-card p-5 space-y-4">
        <div className="flex items-center gap-2">
          <Users className="w-4 h-4 text-[var(--accent)]" />
          <div className="label-tech">Sales Teams & Rule-Based Assignment</div>
        </div>
        <div className="divide-y divide-[var(--border)]">
          {meta.teams.map((t) => (
            <div key={t.id} className="py-3 flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="font-medium text-sm text-[var(--text-display)]">{t.name}</div>
                <div className="text-xs font-mono text-[var(--text-secondary)]">
                  Target: ${t.invoiced_target.toLocaleString()} · Members: {t.members?.length || 0}
                  {t.members && t.members.length > 0
                    ? ` (${t.members.map((m) => `${m.user?.name || m.user_id} max ${m.assignment_max}/mo`).join(", ")})`
                    : ""}
                </div>
              </div>
              {canManage && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() =>
                    void exec(
                      () => api.assignTeamLeads(t.id),
                      `[ASSIGNED] Executed rule-based assignment for ${t.name}`
                    )
                  }
                  className="nd-btn-secondary h-9 min-h-[36px] px-3 text-xs"
                >
                  Run Auto-Assign
                </button>
              )}
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
