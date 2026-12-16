"use client";

import React, { useMemo, useState } from "react";
import { SegmentedMeter } from "@/components/charts/Charts";
import { EmptyState } from "@/components/ui/EmptyState";
import { PopoverSelect } from "@/components/ui/PopoverSelect";

export interface GraphMetric<T> {
  key: string;
  label: string;
  groupBy: (item: T) => string;
  valueOf: (item: T) => number;
  format?: (v: number) => string;
}

export function GraphView<T>({
  items,
  metrics,
  title = "Distribution",
}: {
  items: T[];
  metrics: GraphMetric<T>[];
  title?: string;
}) {
  const [metricKey, setMetricKey] = useState(metrics[0]?.key || "");
  const active = metrics.find((m) => m.key === metricKey) || metrics[0];

  const series = useMemo(() => {
    const map = new Map<string, number>();
    for (const it of items) {
      const k = active?.groupBy(it) || "Other";
      map.set(k, (map.get(k) || 0) + (active?.valueOf(it) ?? 1));
    }
    return Array.from(map.entries())
      .map(([label, value]) => ({ label, value }))
      .sort((a, b) => b.value - a.value);
  }, [items, active]);

  const maxVal = Math.max(...series.map((s) => s.value), 1);
  const total = series.reduce((s, r) => s + r.value, 0);

  return (
    <div className="nd-section space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="label-tech">{title}</div>
          <div className="font-doto text-2xl text-[var(--text-display)] tabular-nums mt-0.5">
            {active?.format ? active.format(total) : total.toLocaleString()}
          </div>
        </div>
        {metrics.length > 1 && (
          <PopoverSelect
            value={metricKey}
            onChange={setMetricKey}
            className="w-52"
            options={metrics.map((m) => ({ value: m.key, label: m.label }))}
          />
        )}
      </div>

      {series.length === 0 ? (
        <EmptyState
          compact
          title="No data to plot"
          description="Records matching your active filters will plot here."
        />
      ) : (
        <div className="space-y-3">
          {series.map((s, idx) => (
            <div key={s.label} className="space-y-1">
              <div className="flex items-center justify-between text-xs font-mono">
                <span className="text-[var(--text-display)] truncate pr-3">{s.label}</span>
                <span className="text-[var(--text-secondary)] tabular-nums">
                  {active?.format ? active.format(s.value) : s.value.toLocaleString()}
                </span>
              </div>
              <SegmentedMeter
                value={s.value}
                max={maxVal}
                segments={24}
                tone={idx === 0 ? "danger" : "neutral"}
                heightClass="h-3"
                label={s.label}
              />
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
