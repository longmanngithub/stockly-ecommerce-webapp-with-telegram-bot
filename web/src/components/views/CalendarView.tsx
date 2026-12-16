"use client";

import React, { useMemo, useState } from "react";
import { Calendar, ChevronLeft, ChevronRight } from "lucide-react";
import { EmptyState } from "@/components/ui/EmptyState";

export interface CalendarEventItem<T> {
  id: string | number;
  date: string; // YYYY-MM-DD or ISO
  label: string;
  sublabel?: string;
  tone?: "default" | "accent" | "success";
  raw: T;
}

export function CalendarView<T>({
  events,
  onSelectEvent,
}: {
  events: CalendarEventItem<T>[];
  onSelectEvent?: (item: T) => void;
}) {
  const [cursor, setCursor] = useState(() => {
    const d = new Date();
    return new Date(d.getFullYear(), d.getMonth(), 1);
  });

  const year = cursor.getFullYear();
  const month = cursor.getMonth();
  const monthLabel = cursor.toLocaleDateString("en-US", { month: "long", year: "numeric" });

  const days = useMemo(() => {
    const firstDow = new Date(year, month, 1).getDay();
    const totalDays = new Date(year, month + 1, 0).getDate();
    const cells: Array<{ day: number | null; iso: string }> = [];
    for (let i = 0; i < firstDow; i++) cells.push({ day: null, iso: `pad-start-${i}` });
    for (let d = 1; d <= totalDays; d++) {
      const m = String(month + 1).padStart(2, "0");
      const dd = String(d).padStart(2, "0");
      cells.push({ day: d, iso: `${year}-${m}-${dd}` });
    }
    while (cells.length % 7 !== 0) cells.push({ day: null, iso: `pad-end-${cells.length}` });
    return cells;
  }, [year, month]);

  const byDate = useMemo(() => {
    const map = new Map<string, CalendarEventItem<T>[]>();
    for (const ev of events) {
      const d = (ev.date || "").slice(0, 10);
      if (!d) continue;
      const list = map.get(d) || [];
      list.push(ev);
      map.set(d, list);
    }
    return map;
  }, [events]);

  const monthPrefix = `${year}-${String(month + 1).padStart(2, "0")}-`;
  const monthEventCount = useMemo(
    () => events.filter((ev) => (ev.date || "").startsWith(monthPrefix)).length,
    [events, monthPrefix]
  );

  if (events.length === 0) {
    return (
      <EmptyState
        icon={Calendar}
        title="No scheduled records"
        description="Records with scheduled dates matching your current filters will appear on the calendar."
      />
    );
  }

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <div className="font-doto text-xl text-[var(--text-display)]">{monthLabel}</div>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setCursor(new Date(year, month - 1, 1))}
            className="w-9 h-9 rounded-full border border-[var(--border-visible)] flex items-center justify-center text-[var(--text-primary)]"
            aria-label="Previous month"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => {
              const now = new Date();
              setCursor(new Date(now.getFullYear(), now.getMonth(), 1));
            }}
            className="nd-btn-secondary h-9 min-h-[36px] px-3 text-[11px]"
          >
            Today
          </button>
          <button
            type="button"
            onClick={() => setCursor(new Date(year, month + 1, 1))}
            className="w-9 h-9 rounded-full border border-[var(--border-visible)] flex items-center justify-center text-[var(--text-primary)]"
            aria-label="Next month"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      </div>

      {monthEventCount === 0 ? (
        <EmptyState
          compact
          icon={Calendar}
          title={`No events in ${monthLabel}`}
          description="Use the month controls above or jump back to Today to view scheduled items."
        />
      ) : (
        <div className="border border-[var(--border)] rounded-[12px] overflow-hidden">
        <div className="grid grid-cols-7 border-b border-[var(--border)] text-[10px] font-mono uppercase tracking-[0.08em] text-[var(--text-secondary)]">
          {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((d) => (
            <div key={d} className="py-2 px-2 text-center border-r last:border-r-0 border-[var(--border)]">
              {d}
            </div>
          ))}
        </div>
        <div className="grid grid-cols-7">
          {days.map((c) => {
            const list = c.day ? byDate.get(c.iso) || [] : [];
            return (
              <div
                key={c.iso}
                className="min-h-[86px] p-1.5 border-r border-b border-[var(--border)] [&:nth-child(7n)]:border-r-0 space-y-1"
              >
                {c.day && (
                  <div className="text-[10px] font-mono text-[var(--text-secondary)] tabular-nums">
                    {c.day}
                  </div>
                )}
                {list.slice(0, 3).map((ev) => (
                  <button
                    key={ev.id}
                    type="button"
                    onClick={() => onSelectEvent?.(ev.raw)}
                    className={`w-full text-left px-1.5 py-1 rounded-[4px] border text-[10px] font-mono truncate block ${
                      ev.tone === "accent"
                        ? "border-[var(--accent)]/40 bg-[var(--accent-subtle)] text-[var(--accent)]"
                        : ev.tone === "success"
                        ? "border-[var(--success)]/40 bg-[var(--success)]/10 text-[var(--success)]"
                        : "border-[var(--border-visible)] bg-[var(--surface)] text-[var(--text-display)]"
                    }`}
                  >
                    {ev.label}
                  </button>
                ))}
                {list.length > 3 && (
                  <div className="text-[9px] font-mono text-[var(--text-secondary)]">
                    +{list.length - 3} more
                  </div>
                )}
              </div>
            );
          })}
        </div>
        </div>
      )}
    </div>
  );
}
