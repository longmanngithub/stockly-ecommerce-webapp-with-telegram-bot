"use client";

import React from "react";
import { SegmentedMeter } from "@/components/charts/Charts";
import { EmptyState } from "@/components/ui/EmptyState";
import type { CrmAnalytics } from "@/lib/api";

export function CrmReportingView({ analytics }: { analytics: CrmAnalytics | null }) {
  if (!analytics) {
    return (
      <div className="py-16 text-center text-xs font-mono text-[var(--text-secondary)]">
        [LOADING CRM ANALYTICS...]
      </div>
    );
  }

  const { kpis, stage_funnel, lost_reasons, by_team, by_source, forecast_months } = analytics;
  const maxStage = Math.max(...stage_funnel.map((s) => s.expected_revenue), 1);
  const maxLost = Math.max(...lost_reasons.map((r) => r.count), 1);
  const maxForecast = Math.max(...forecast_months.map((f) => f.expected_revenue), 1);

  return (
    <div className="space-y-8 anim-page-enter">
      {/* KPI Strip */}
      <section className="grid grid-cols-2 lg:grid-cols-6 gap-4 pb-6 border-b border-[var(--border)]">
        <div className="col-span-2 lg:col-span-1">
          <div className="label-tech">Win Rate</div>
          <div className="font-doto text-4xl text-[var(--text-display)] tabular-nums mt-1">
            {kpis.win_rate}%
          </div>
        </div>
        <div>
          <div className="label-tech">Expected Pipeline</div>
          <div className="font-mono text-xl text-[var(--text-display)] tabular-nums mt-1">
            ${kpis.expected_pipeline.toLocaleString()}
          </div>
        </div>
        <div>
          <div className="label-tech">Prorated Pipeline</div>
          <div className="font-mono text-xl text-[var(--text-display)] tabular-nums mt-1">
            ${kpis.prorated_pipeline.toLocaleString()}
          </div>
        </div>
        <div>
          <div className="label-tech">Won Revenue</div>
          <div className="font-mono text-xl text-[var(--success)] tabular-nums mt-1">
            ${kpis.won_revenue.toLocaleString()}
          </div>
        </div>
        <div>
          <div className="label-tech">Avg Days to Assign</div>
          <div className="font-mono text-xl text-[var(--text-display)] tabular-nums mt-1">
            {kpis.avg_days_to_assign}d
          </div>
        </div>
        <div>
          <div className="label-tech">Avg Days to Close</div>
          <div className="font-mono text-xl text-[var(--text-display)] tabular-nums mt-1">
            {kpis.avg_days_to_close}d
          </div>
        </div>
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Stage Funnel */}
        <section className="nd-card p-5 space-y-4">
          <div className="label-tech">Pipeline Stage Funnel</div>
          {stage_funnel.length === 0 ? (
            <EmptyState compact title="No pipeline stages configured" />
          ) : (
            <div className="space-y-3">
              {stage_funnel.map((s) => (
                <div key={s.stage_id} className="space-y-1">
                  <div className="flex items-center justify-between text-xs font-mono">
                    <span className="text-[var(--text-display)]">
                      {s.name} ({s.count})
                    </span>
                    <span className="text-[var(--text-secondary)] tabular-nums">
                      ${s.expected_revenue.toLocaleString()} (${s.prorated_revenue.toLocaleString()} prorated)
                    </span>
                  </div>
                  <SegmentedMeter
                    value={s.expected_revenue}
                    max={maxStage}
                    segments={20}
                    tone={s.is_won ? "danger" : "neutral"}
                    heightClass="h-2.5"
                    label={s.name}
                  />
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Forecast Timeline */}
        <section className="nd-card p-5 space-y-4">
          <div className="label-tech">6-Month Expected Closing Forecast</div>
          <div className="space-y-3">
            {forecast_months.map((m) => (
              <div key={m.month} className="space-y-1">
                <div className="flex items-center justify-between text-xs font-mono">
                  <span className="text-[var(--text-display)]">
                    {m.label} ({m.count})
                  </span>
                  <span className="text-[var(--text-secondary)] tabular-nums">
                    ${m.prorated_revenue.toLocaleString()} / ${m.expected_revenue.toLocaleString()}
                  </span>
                </div>
                <SegmentedMeter
                  value={m.expected_revenue}
                  max={maxForecast}
                  segments={20}
                  tone="neutral"
                  heightClass="h-2.5"
                  label={m.label}
                />
              </div>
            ))}
          </div>
        </section>

        {/* Lost Reasons */}
        <section className="nd-card p-5 space-y-4">
          <div className="label-tech">Lost Reason Analysis ({kpis.lost_count} lost)</div>
          {lost_reasons.length === 0 ? (
            <EmptyState
              compact
              title="No lost deals recorded"
              description="Lost deal reasons appear here once opportunities are marked lost."
            />
          ) : (
            <div className="space-y-3">
              {lost_reasons.map((r, idx) => (
                <div key={r.reason} className="space-y-1">
                  <div className="flex items-center justify-between text-xs font-mono">
                    <span className="text-[var(--text-display)]">{r.reason}</span>
                    <span className="text-[var(--text-secondary)] tabular-nums">
                      {r.count} · ${r.expected_revenue.toLocaleString()}
                    </span>
                  </div>
                  <SegmentedMeter
                    value={r.count}
                    max={maxLost}
                    segments={16}
                    tone={idx === 0 ? "danger" : "neutral"}
                    heightClass="h-2"
                    label={r.reason}
                  />
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Sales Team Target Attainment + Acquisition Source */}
        <section className="nd-card p-5 space-y-5">
          <div className="space-y-2">
            <div className="label-tech">Sales Team Pipeline vs Target</div>
            {by_team.length === 0 ? (
              <EmptyState compact title="No sales team metrics yet" />
            ) : (
              <div className="divide-y divide-[var(--border)]">
                {by_team.map((t) => (
                  <div key={t.team} className="py-2 flex items-center justify-between text-xs font-mono">
                    <div>
                      <div className="text-[var(--text-display)]">{t.team}</div>
                      <div className="text-[10px] text-[var(--text-secondary)]">
                        {t.open_count} open · {t.won_count} won
                      </div>
                    </div>
                    <div className="text-right tabular-nums">
                      <div className="text-[var(--text-display)]">${t.won_revenue.toLocaleString()} won</div>
                      <div className="text-[10px] text-[var(--text-secondary)]">
                        Pipeline ${t.pipeline_revenue.toLocaleString()}
                        {t.invoiced_target > 0 ? ` / Target $${t.invoiced_target.toLocaleString()}` : ""}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="space-y-2 pt-2 border-t border-[var(--border)]">
            <div className="label-tech">Lead Capture Sources (UTM / Channel)</div>
            {by_source.length === 0 ? (
              <EmptyState compact title="No attributed lead sources yet" />
            ) : (
              <div className="divide-y divide-[var(--border)]">
                {by_source.map((s) => (
                  <div key={s.source} className="py-1.5 flex items-center justify-between text-xs font-mono">
                    <span className="uppercase text-[var(--text-display)]">{s.source}</span>
                    <span className="text-[var(--text-secondary)] tabular-nums">
                      {s.total} leads · {s.won} won · ${s.expected_revenue.toLocaleString()}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
