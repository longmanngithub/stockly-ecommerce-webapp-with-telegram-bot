"use client";

import React, { useState } from "react";
import type { CategoryShare, CountryShare, MonthlyOrderPoint } from "@/lib/api";

export function SegmentedMeter({
  value,
  max,
  segments = 20,
  tone = "neutral",
  heightClass = "h-2.5",
  label,
}: {
  value: number;
  max: number;
  segments?: number;
  tone?: "neutral" | "good" | "warning" | "danger" | "invert";
  heightClass?: string;
  label?: string;
}) {
  const safeMax = max <= 0 ? 1 : max;
  const ratio = Math.max(0, Math.min(1, value / safeMax));
  const filled = Math.round(ratio * segments);

  const fillColor =
    tone === "good"
      ? "bg-[var(--success)]"
      : tone === "warning"
      ? "bg-[var(--warning)]"
      : tone === "danger"
      ? "bg-[var(--accent)]"
      : tone === "invert"
      ? "bg-[var(--text-on-invert)]"
      : "bg-[var(--text-display)]";

  const emptyColor = tone === "invert" ? "bg-white/20" : "bg-[var(--bar-empty)]";

  return (
    <div
      className="flex items-center gap-[2px] w-full"
      role="progressbar"
      aria-label={label || "Progress meter"}
      aria-valuenow={Math.round(value)}
      aria-valuemin={0}
      aria-valuemax={Math.round(safeMax)}
    >
      {Array.from({ length: segments }).map((_, idx) => (
        <span
          key={idx}
          className={`flex-1 ${heightClass} ${idx < filled ? fillColor : emptyColor}`}
        />
      ))}
    </div>
  );
}

export function HeroSparkline({
  points,
  inverted = true,
}: {
  points: Array<{ date: string; revenue: number; orders: number }>;
  inverted?: boolean;
}) {
  const safe = points.length >= 2 ? points : [
    { date: "D-3", revenue: 120, orders: 2 },
    { date: "D-2", revenue: 210, orders: 3 },
    { date: "D-1", revenue: 175, orders: 2 },
    { date: "Now", revenue: 290, orders: 4 },
  ];

  const width = 280;
  const height = 74;
  const padX = 8;
  const padY = 10;
  const maxVal = Math.max(...safe.map((p) => p.revenue), 1);
  const minVal = Math.min(...safe.map((p) => p.revenue), 0);
  const span = Math.max(maxVal - minVal, 1);

  const coords = safe.map((p, idx) => {
    const x = padX + (idx / Math.max(safe.length - 1, 1)) * (width - padX * 2);
    const y = height - padY - ((p.revenue - minVal) / span) * (height - padY * 2);
    return { x, y, ...p };
  });

  const pathD = coords
    .map((c, idx) => (idx === 0 ? `M ${c.x} ${c.y}` : `L ${c.x} ${c.y}`))
    .join(" ");

  const last = coords[coords.length - 1];
  const strokeColor = inverted ? "currentColor" : "var(--text-display)";

  return (
    <div className="w-full">
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="w-full h-[74px] overflow-visible"
        role="img"
        aria-label="Order revenue trend sparkline"
      >
        <line
          x1={padX}
          y1={height - padY}
          x2={width - padX}
          y2={height - padY}
          stroke="currentColor"
          strokeOpacity={0.18}
          strokeDasharray="2 3"
        />
        <path
          d={pathD}
          fill="none"
          stroke={strokeColor}
          strokeWidth={1.75}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <circle cx={last.x} cy={last.y} r={3.5} fill={strokeColor} />
      </svg>
      <div className="flex justify-between font-mono-tech text-[10px] opacity-65 mt-1">
        <span>{safe[0]?.date.slice(5) || "START"}</span>
        <span>${last.revenue.toFixed(0)}</span>
        <span>{safe[safe.length - 1]?.date.slice(5) || "NOW"}</span>
      </div>
    </div>
  );
}

export function DotMatrixHeatmap({
  days,
}: {
  days: Array<{ date: string; label: string; revenue: number; orders: number }>;
}) {
  const safe = days.length === 7 ? days : [
    { date: "Mon", label: "Mon", revenue: 120, orders: 1 },
    { date: "Tue", label: "Tue", revenue: 320, orders: 3 },
    { date: "Wed", label: "Wed", revenue: 210, orders: 2 },
    { date: "Thu", label: "Thu", revenue: 440, orders: 4 },
    { date: "Fri", label: "Fri", revenue: 690, orders: 6 },
    { date: "Sat", label: "Sat", revenue: 280, orders: 2 },
    { date: "Sun", label: "Sun", revenue: 190, orders: 2 },
  ];
  const maxRev = Math.max(...safe.map((d) => d.revenue), 1);
  const peakIdx = safe.reduce((best, cur, i, arr) => (cur.revenue > arr[best].revenue ? i : best), 0);
  const rows = 6;

  return (
    <div className="w-full" role="img" aria-label="7-day revenue dot matrix">
      <div className="grid grid-cols-7 gap-1.5 items-end">
        {safe.map((d, colIdx) => {
          const level = d.revenue <= 0 ? 0 : Math.max(1, Math.round((d.revenue / maxRev) * rows));
          const isPeak = colIdx === peakIdx && d.revenue > 0;
          return (
            <div key={d.date} className="flex flex-col items-center gap-[3px]">
              <div className="flex flex-col-reverse gap-[3px]" title={`${d.label}: $${d.revenue.toFixed(2)} (${d.orders} orders)`}>
                {Array.from({ length: rows }).map((_, rowIdx) => {
                  const active = rowIdx < level;
                  return (
                    <span
                      key={rowIdx}
                      className={`w-3.5 h-2 rounded-[2px] ${
                        active
                          ? isPeak
                            ? "bg-[var(--text-display)]"
                            : "bg-[var(--text-secondary)]"
                          : "bg-[var(--bar-empty)]"
                      }`}
                    />
                  );
                })}
              </div>
              <span className="font-mono-tech text-[10px] text-[var(--text-secondary)] mt-1">
                {d.label.slice(0, 3)}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function MonthlyOrdersChart({ data }: { data: MonthlyOrderPoint[] }) {
  const [hovered, setHovered] = useState<MonthlyOrderPoint | null>(null);
  const maxTotal = Math.max(...data.map((d) => d.sold + d.returned), 1);
  const midTick = Math.ceil(maxTotal / 2);

  if (data.length === 0) {
    return (
      <div className="h-52 flex items-center justify-center font-mono-tech text-xs text-[var(--text-disabled)]">
        [NO ORDER SERIES SYNCED YET]
      </div>
    );
  }

  return (
    <div className="relative">
      {hovered ? (
        <div className="mb-3 px-3 py-2 rounded-lg border border-[var(--border-visible)] bg-[var(--surface-invert)] text-[var(--text-on-invert)] inline-flex flex-wrap items-center gap-4 font-mono-tech text-[11px]">
          <span>{hovered.month.toUpperCase()}</span>
          <span>CONFIRMED: {hovered.sold}</span>
          <span className="text-[var(--accent)]">CANCELLED: {hovered.returned}</span>
          <span className="tabular-nums">${hovered.revenue.toFixed(2)}</span>
        </div>
      ) : (
        <div className="mb-3 h-[33px] flex items-center justify-between text-[11px] font-mono text-[var(--text-secondary)]">
          <span>Hover or focus any month for breakdown</span>
          <span className="tabular-nums">Peak {maxTotal} orders</span>
        </div>
      )}

      <div className="relative pl-8">
        <div className="pointer-events-none absolute inset-x-0 top-9 bottom-7 left-0 flex flex-col justify-between">
          {[maxTotal, midTick, 0].map((tick, idx) => (
            <div key={`${tick}-${idx}`} className="flex items-center gap-2">
              <span className="w-6 text-right font-mono-tech text-[10px] text-[var(--text-disabled)] tabular-nums">
                {tick}
              </span>
              <span className="flex-1 border-t border-dashed border-[var(--border)]" />
            </div>
          ))}
        </div>

        <div
          className="relative z-10 h-56 grid gap-2 items-end pt-9"
          style={{ gridTemplateColumns: `repeat(${data.length}, minmax(0, 1fr))` }}
        >
          {data.map((pt) => {
            const total = pt.sold + pt.returned;
            const soldPct = Math.round((pt.sold / maxTotal) * 100);
            const retPct = Math.round((pt.returned / maxTotal) * 100);
            return (
              <button
                key={pt.month_iso}
                type="button"
                onMouseEnter={() => setHovered(pt)}
                onFocus={() => setHovered(pt)}
                onMouseLeave={() => setHovered(null)}
                className="h-full flex flex-col justify-end items-center gap-1 group focus:outline-none"
                aria-label={`${pt.month}: ${pt.sold} confirmed, ${pt.returned} cancelled`}
              >
                <span className="font-mono-tech text-[10px] text-[var(--text-secondary)] group-hover:text-[var(--text-display)] tabular-nums">
                  {total > 0 ? total : ""}
                </span>
                <div className="w-full max-w-[26px] h-[152px] flex flex-col justify-end gap-[2px]">
                  {pt.returned > 0 && (
                    <div
                      className="w-full hatch-fill border border-[var(--border-visible)]"
                      style={{ height: `${Math.max(retPct, 6)}%` }}
                    />
                  )}
                  <div
                    className="w-full bg-[var(--text-display)] group-hover:bg-[var(--accent)] transition-colors"
                    style={{ height: `${Math.max(soldPct, pt.sold > 0 ? 8 : 2)}%` }}
                  />
                </div>
                <span className="font-mono-tech text-[10px] text-[var(--text-secondary)] py-1">
                  {pt.month}
                </span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}

export function CategoryRadialChart({ data }: { data: CategoryShare[] }) {
  const top = data.slice(0, 4);
  if (top.length === 0) {
    return (
      <div className="h-44 flex items-center justify-center font-mono-tech text-xs text-[var(--text-disabled)]">
        [NO CATEGORY DATA]
      </div>
    );
  }

  const size = 152;
  const cx = size / 2;
  const cy = size / 2;
  const r = 52;
  const circ = 2 * Math.PI * r;

  const strokes = [
    "var(--text-display)",
    "var(--accent)",
    "var(--text-secondary)",
    "var(--border-visible)",
  ];

  let offset = 0;

  return (
    <div className="flex flex-col lg:flex-row items-center gap-5">
      <svg
        width={size}
        height={size}
        viewBox={`0 0 ${size} ${size}`}
        className="shrink-0"
        role="img"
        aria-label="Top categories distribution"
      >
        <circle cx={cx} cy={cy} r={r} fill="none" stroke="var(--bar-empty)" strokeWidth={18} />
        {top.map((item, idx) => {
          const pct = Math.max(item.share_pct, 1) / 100;
          const dash = pct * circ;
          const curOffset = offset;
          offset += dash;
          return (
            <circle
              key={item.category}
              cx={cx}
              cy={cy}
              r={r}
              fill="none"
              stroke={strokes[idx % strokes.length]}
              strokeWidth={18}
              strokeDasharray={`${Math.max(dash - 3, 2)} ${circ}`}
              strokeDashoffset={-curOffset}
              transform={`rotate(-90 ${cx} ${cy})`}
            />
          );
        })}
        <text
          x={cx}
          y={cy - 2}
          textAnchor="middle"
          className="fill-[var(--text-display)] font-mono-tech text-[16px] font-bold"
        >
          {top[0]?.share_pct ?? 0}%
        </text>
        <text
          x={cx}
          y={cy + 14}
          textAnchor="middle"
          className="fill-[var(--text-secondary)] font-mono-tech text-[9px]"
        >
          {(top[0]?.category || "").slice(0, 11).toUpperCase()}
        </text>
      </svg>

      <div className="flex-1 w-full min-w-0 space-y-2.5">
        {top.map((item, idx) => (
          <div
            key={item.category}
            className="flex items-center justify-between gap-3 text-xs border-b border-[var(--border)] pb-2"
          >
            <div className="flex items-center gap-2 min-w-0">
              <span
                className="w-2.5 h-2.5 rounded-full shrink-0"
                style={{ backgroundColor: strokes[idx % strokes.length] }}
                aria-hidden="true"
              />
              <span className="text-[var(--text-primary)] truncate">{item.category}</span>
            </div>
            <span className="font-mono-tech text-[var(--text-secondary)] whitespace-nowrap tabular-nums shrink-0">
              {item.share_pct}% · ${item.revenue.toFixed(0)}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

export function CountryBarsChart({ data }: { data: CountryShare[] }) {
  const top = data.slice(0, 5);
  if (top.length === 0) {
    return (
      <div className="h-36 flex items-center justify-center font-mono-tech text-xs text-[var(--text-disabled)]">
        [NO REGIONAL SALES DATA]
      </div>
    );
  }
  const maxPct = Math.max(...top.map((d) => d.share_pct), 1);

  return (
    <div
      className="h-36 grid gap-3 items-end pt-3"
      style={{ gridTemplateColumns: `repeat(${top.length}, minmax(0, 1fr))` }}
      role="img"
      aria-label="Sales share by country"
    >
      {top.map((c) => {
        const h = Math.max(12, Math.round((c.share_pct / maxPct) * 86));
        return (
          <div key={c.country} className="flex flex-col items-center gap-1.5">
            <span className="font-mono-tech text-[11px] text-[var(--text-primary)]">
              {c.share_pct}%
            </span>
            <div className="w-4 bg-[var(--bar-empty)] h-[86px] flex items-end">
              <div
                className="w-full bg-[var(--text-display)]"
                style={{ height: `${h}px` }}
                title={`${c.country}: $${c.revenue.toFixed(2)} (${c.orders} orders)`}
              />
            </div>
            <span className="font-mono-tech text-[10px] text-[var(--text-secondary)]">
              {c.country}
            </span>
          </div>
        );
      })}
    </div>
  );
}
