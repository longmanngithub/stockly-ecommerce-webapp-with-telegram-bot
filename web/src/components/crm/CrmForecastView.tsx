"use client";

import React, { useMemo } from "react";
import { KanbanBoard, type KanbanColumn } from "@/components/views/KanbanBoard";
import { StatusBadge } from "@/components/ui/StatusBadge";
import type { CrmLead } from "@/lib/api";

function getMonthKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  return `${y}-${m}`;
}

export function CrmForecastView({
  leads,
  canWrite,
  onSelectLead,
  onChangeDeadline,
}: {
  leads: CrmLead[];
  canWrite: boolean;
  onSelectLead: (lead: CrmLead) => void;
  onChangeDeadline: (lead: CrmLead, nextDeadline: string | null) => Promise<void>;
}) {
  const openOpps = useMemo(
    () => leads.filter((l) => l.type === "opportunity" && l.active && l.won_status !== "lost"),
    [leads]
  );

  const buckets = useMemo(() => {
    const now = new Date();
    const curStart = new Date(now.getFullYear(), now.getMonth(), 1);
    const months = Array.from({ length: 4 }).map((_, i) => {
      const d = new Date(curStart.getFullYear(), curStart.getMonth() + i, 1);
      return {
        key: getMonthKey(d),
        label: d.toLocaleDateString("en-US", { month: "short", year: "numeric" }),
        targetDate: `${getMonthKey(d)}-28`,
      };
    });
    const lastKey = months[months.length - 1].key;
    const firstKey = months[0].key;

    const map: Record<string, CrmLead[]> = {
      overdue: [],
      no_date: [],
      later: [],
    };
    for (const m of months) map[m.key] = [];

    for (const opp of openOpps) {
      if (!opp.date_deadline) {
        map.no_date.push(opp);
        continue;
      }
      const ym = opp.date_deadline.slice(0, 7);
      if (ym < firstKey) {
        map.overdue.push(opp);
      } else if (ym > lastKey) {
        map.later.push(opp);
      } else if (map[ym]) {
        map[ym].push(opp);
      } else {
        map.later.push(opp);
      }
    }

    const cols: Array<{ col: KanbanColumn<CrmLead>; targetDate: string | null }> = [
      {
        col: {
          key: "overdue",
          label: "Overdue",
          items: map.overdue,
          totalAmount: map.overdue.reduce((s, l) => s + (l.prorated_revenue || 0), 0),
          subAmount: `Expected $${map.overdue.reduce((s, l) => s + (l.expected_revenue || 0), 0).toLocaleString()}`,
        },
        targetDate: null,
      },
      ...months.map((m) => ({
        col: {
          key: m.key,
          label: m.label,
          items: map[m.key],
          totalAmount: map[m.key].reduce((s, l) => s + (l.prorated_revenue || 0), 0),
          subAmount: `Expected $${map[m.key].reduce((s, l) => s + (l.expected_revenue || 0), 0).toLocaleString()}`,
        },
        targetDate: m.targetDate,
      })),
      {
        col: {
          key: "later",
          label: "Later",
          items: map.later,
          totalAmount: map.later.reduce((s, l) => s + (l.prorated_revenue || 0), 0),
          subAmount: `Expected $${map.later.reduce((s, l) => s + (l.expected_revenue || 0), 0).toLocaleString()}`,
        },
        targetDate: `${getMonthKey(new Date(curStart.getFullYear(), curStart.getMonth() + 5, 1))}-15`,
      },
      {
        col: {
          key: "no_date",
          label: "No Closing Date",
          items: map.no_date,
          totalAmount: map.no_date.reduce((s, l) => s + (l.prorated_revenue || 0), 0),
          subAmount: `Expected $${map.no_date.reduce((s, l) => s + (l.expected_revenue || 0), 0).toLocaleString()}`,
        },
        targetDate: null,
      },
    ];

    return cols;
  }, [openOpps]);

  return (
    <div className="space-y-4">
      <div className="text-xs font-mono text-[var(--text-secondary)]">
        Forecast groups open opportunities by Expected Closing month and totals Prorated Revenue (Expected × Probability). Drag cards across months to reschedule closing dates.
      </div>
      <KanbanBoard
        columns={buckets.map((b) => b.col)}
        onCardClick={onSelectLead}
        onMoveItem={
          canWrite
            ? async (lead, targetKey) => {
                if (targetKey === "overdue") return;
                const match = buckets.find((b) => b.col.key === targetKey);
                await onChangeDeadline(lead, match?.targetDate ?? null);
              }
            : undefined
        }
        emptyLabel="No Deals"
        renderCard={(lead) => (
          <div className="space-y-1.5">
            <div className="flex items-start justify-between gap-2">
              <div className="text-sm font-medium text-[var(--text-display)] leading-snug">{lead.name}</div>
              <StatusBadge value={lead.stage_name.toLowerCase()} label={lead.stage_name} />
            </div>
            <div className="text-xs text-[var(--text-secondary)] truncate">
              {lead.partner_name_resolved || lead.contact_name || "Prospect"}
            </div>
            <div className="flex items-center justify-between pt-1 text-xs font-mono tabular-nums">
              <span className="text-[var(--text-display)] font-bold">
                ${lead.prorated_revenue.toLocaleString()} prorated
              </span>
              <span className="text-[var(--text-secondary)]">{lead.probability}%</span>
            </div>
            <div className="text-[10px] font-mono text-[var(--text-disabled)] flex justify-between">
              <span>{lead.date_deadline || "No date"}</span>
              <span>{lead.salesperson_name || "Unassigned"}</span>
            </div>
          </div>
        )}
      />
    </div>
  );
}
