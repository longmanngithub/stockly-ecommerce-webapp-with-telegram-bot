"use client";

import React from "react";
import {
  BarChart3,
  CalendarDays,
  Download,
  Kanban,
  LayoutGrid,
  List,
  Search,
  Table2,
} from "lucide-react";
import { PopoverSelect } from "@/components/ui/PopoverSelect";

export type ViewMode = "list" | "kanban" | "card" | "calendar" | "pivot" | "graph";

const MODE_META: Record<
  ViewMode,
  { label: string; icon: React.ComponentType<{ className?: string }> }
> = {
  list: { label: "List", icon: List },
  kanban: { label: "Kanban", icon: Kanban },
  card: { label: "Card", icon: LayoutGrid },
  calendar: { label: "Calendar", icon: CalendarDays },
  pivot: { label: "Pivot", icon: Table2 },
  graph: { label: "Graph", icon: BarChart3 },
};

export interface FilterChip {
  value: string;
  label: string;
  count?: number;
}

export function ViewToolbar({
  search,
  onSearchChange,
  searchPlaceholder = "Search records...",
  filters,
  activeFilter,
  onFilterChange,
  groupBy,
  onGroupByChange,
  groupByOptions,
  modes,
  viewMode,
  onViewModeChange,
  onExportCsv,
  actions,
}: {
  search?: string;
  onSearchChange?: (val: string) => void;
  searchPlaceholder?: string;
  filters?: FilterChip[];
  activeFilter?: string;
  onFilterChange?: (val: string) => void;
  groupBy?: string;
  onGroupByChange?: (val: string) => void;
  groupByOptions?: Array<{ value: string; label: string }>;
  modes: ViewMode[];
  viewMode: ViewMode;
  onViewModeChange: (mode: ViewMode) => void;
  onExportCsv?: () => void;
  actions?: React.ReactNode;
}) {
  return (
    <div className="space-y-3 py-2 border-b border-[var(--border)]">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-2 min-w-0 flex-1">
          {onSearchChange && (
            <div className="relative w-full sm:w-64">
              <Search className="w-4 h-4 text-[var(--text-secondary)] absolute left-3 top-3" />
              <input
                value={search ?? ""}
                onChange={(e) => onSearchChange(e.target.value)}
                placeholder={searchPlaceholder}
                className="h-10 w-full pl-9 pr-3 rounded-full border border-[var(--border-visible)] bg-transparent text-xs text-[var(--text-display)]"
              />
            </div>
          )}

          {groupByOptions && groupByOptions.length > 0 && onGroupByChange && (
            <PopoverSelect
              value={groupBy ?? groupByOptions[0].value}
              onChange={onGroupByChange}
              className="w-full sm:w-44"
              options={groupByOptions}
            />
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between sm:justify-end gap-2">
          {actions}

          {onExportCsv && (
            <button
              type="button"
              onClick={onExportCsv}
              className="nd-btn-secondary h-9 min-h-[36px] px-3 text-[11px]"
              title="Export CSV"
            >
              <Download className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">CSV</span>
            </button>
          )}

          <div
            role="group"
            aria-label="Switch data view"
            className="inline-flex items-center p-0.5 rounded-full border border-[var(--border-visible)]"
          >
            {modes.map((m) => {
              const Icon = MODE_META[m].icon;
              const active = viewMode === m;
              return (
                <button
                  key={m}
                  type="button"
                  onClick={() => onViewModeChange(m)}
                  aria-pressed={active}
                  title={MODE_META[m].label}
                  className={`h-8 px-2.5 rounded-full inline-flex items-center gap-1.5 text-[11px] font-mono uppercase tracking-[0.04em] transition-all duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] active:scale-95 ${
                    active
                      ? "bg-[var(--surface-invert)] text-[var(--text-on-invert)]"
                      : "text-[var(--text-secondary)] hover:text-[var(--text-display)]"
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span className="hidden md:inline">{MODE_META[m].label}</span>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {filters && filters.length > 0 && onFilterChange && (
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5 sm:flex-wrap">
          {filters.map((f) => {
            const active = (activeFilter ?? "") === f.value;
            return (
              <button
                key={f.value || "__all"}
                type="button"
                onClick={() => onFilterChange(f.value)}
                className={`h-8 px-3 rounded-full text-[11px] font-mono uppercase tracking-[0.06em] whitespace-nowrap shrink-0 transition-all duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] active:scale-95 ${
                  active
                    ? "bg-[var(--surface-invert)] text-[var(--text-on-invert)]"
                    : "border border-[var(--border-visible)] text-[var(--text-secondary)] hover:text-[var(--text-display)]"
                }`}
              >
                {f.label}
                {typeof f.count === "number" ? ` (${f.count})` : ""}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

export function exportRowsToCsv(filename: string, headers: string[], rows: Array<Array<string | number>>) {
  const esc = (v: string | number) => {
    const s = String(v ?? "");
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const csv = [headers.map(esc).join(","), ...rows.map((r) => r.map(esc).join(","))].join("\n");
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}
