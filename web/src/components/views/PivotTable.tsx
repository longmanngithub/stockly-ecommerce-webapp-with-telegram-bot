"use client";

import React, { useMemo, useState } from "react";
import { Download } from "lucide-react";
import { EmptyState } from "@/components/ui/EmptyState";
import { PopoverSelect } from "@/components/ui/PopoverSelect";
import { exportRowsToCsv } from "@/components/views/ViewToolbar";

export interface PivotDimension<T> {
  key: string;
  label: string;
  getValue: (item: T) => string;
}

export interface PivotMeasure<T> {
  key: string;
  label: string;
  getValue: (item: T) => number;
  format?: (val: number) => string;
}

export function PivotTable<T>({
  items,
  dimensions,
  measures,
  defaultRowDim,
  defaultColDim,
  defaultMeasure,
  filename = "pivot-export.csv",
}: {
  items: T[];
  dimensions: PivotDimension<T>[];
  measures: PivotMeasure<T>[];
  defaultRowDim?: string;
  defaultColDim?: string;
  defaultMeasure?: string;
  filename?: string;
}) {
  const [rowKey, setRowKey] = useState(defaultRowDim || dimensions[0]?.key || "");
  const [colKey, setColKey] = useState(defaultColDim || dimensions[1]?.key || dimensions[0]?.key || "");
  const [measureKey, setMeasureKey] = useState(defaultMeasure || measures[0]?.key || "");

  const rowDim = dimensions.find((d) => d.key === rowKey) || dimensions[0];
  const colDim = dimensions.find((d) => d.key === colKey) || dimensions[1] || dimensions[0];
  const measure = measures.find((m) => m.key === measureKey) || measures[0];

  const matrix = useMemo(() => {
    const rowSet = new Set<string>();
    const colSet = new Set<string>();
    const cells = new Map<string, number>();

    for (const it of items) {
      const r = rowDim?.getValue(it) || "Unassigned";
      const c = colDim?.getValue(it) || "All";
      const v = measure?.getValue(it) ?? 1;
      rowSet.add(r);
      colSet.add(c);
      const k = `${r}|||${c}`;
      cells.set(k, (cells.get(k) || 0) + v);
    }

    const rows = Array.from(rowSet).sort();
    const cols = Array.from(colSet).sort();
    return { rows, cols, cells };
  }, [items, rowDim, colDim, measure]);

  const fmt = (n: number) =>
    measure?.format ? measure.format(n) : n.toLocaleString(undefined, { maximumFractionDigits: 2 });

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1.5">
            <span className="label-tech">Rows</span>
            <PopoverSelect
              value={rowKey}
              onChange={setRowKey}
              className="w-36"
              options={dimensions.map((d) => ({ value: d.key, label: d.label }))}
            />
          </div>
          <div className="flex items-center gap-1.5">
            <span className="label-tech">Cols</span>
            <PopoverSelect
              value={colKey}
              onChange={setColKey}
              className="w-36"
              options={dimensions.map((d) => ({ value: d.key, label: d.label }))}
            />
          </div>
          <div className="flex items-center gap-1.5">
            <span className="label-tech">Measure</span>
            <PopoverSelect
              value={measureKey}
              onChange={setMeasureKey}
              className="w-40"
              options={measures.map((m) => ({ value: m.key, label: m.label }))}
            />
          </div>
        </div>

        <button
          type="button"
          onClick={() => {
            const headers = [rowDim?.label || "Row", ...matrix.cols, "Total"];
            const exportRows = matrix.rows.map((r) => {
              const vals = matrix.cols.map((c) => matrix.cells.get(`${r}|||${c}`) || 0);
              const tot = vals.reduce((a, b) => a + b, 0);
              return [r, ...vals, tot];
            });
            exportRowsToCsv(filename, headers, exportRows);
          }}
          className="nd-btn-secondary h-9 min-h-[36px] px-3 text-[11px]"
        >
          <Download className="w-3.5 h-3.5" /> Export Matrix CSV
        </button>
      </div>

      {matrix.rows.length === 0 ? (
        <EmptyState
          compact
          title="No pivot rows"
          description="No records match the current filters for this pivot matrix."
        />
      ) : (
      <div className="overflow-x-auto border border-[var(--border)] rounded-[12px]">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="border-b border-[var(--border)] text-[10px] font-mono uppercase tracking-[0.08em] text-[var(--text-secondary)]">
              <th className="py-3 px-4">{rowDim?.label} / {colDim?.label}</th>
              {matrix.cols.map((c) => (
                <th key={c} className="py-3 px-3 text-right">{c}</th>
              ))}
              <th className="py-3 px-4 text-right text-[var(--text-display)]">Total</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--border)] text-xs font-mono">
            {matrix.rows.map((r) => {
              let rTotal = 0;
              return (
                <tr key={r} className="hover:bg-[var(--surface)]">
                  <td className="py-2.5 px-4 font-sans font-medium text-[var(--text-display)]">{r}</td>
                  {matrix.cols.map((c) => {
                    const v = matrix.cells.get(`${r}|||${c}`) || 0;
                    rTotal += v;
                    return (
                      <td key={c} className="py-2.5 px-3 text-right tabular-nums text-[var(--text-primary)]">
                        {v === 0 ? "—" : fmt(v)}
                      </td>
                    );
                  })}
                  <td className="py-2.5 px-4 text-right tabular-nums font-bold text-[var(--text-display)]">
                    {fmt(rTotal)}
                  </td>
                </tr>
              );
            })}
            <tr className="border-t border-[var(--border-visible)] font-bold bg-[var(--surface)]">
              <td className="py-3 px-4 uppercase tracking-[0.06em] text-[var(--text-display)]">Grand Total</td>
              {matrix.cols.map((c) => {
                const cTot = matrix.rows.reduce((s, r) => s + (matrix.cells.get(`${r}|||${c}`) || 0), 0);
                return (
                  <td key={c} className="py-3 px-3 text-right tabular-nums text-[var(--text-display)]">
                    {fmt(cTot)}
                  </td>
                );
              })}
              <td className="py-3 px-4 text-right tabular-nums text-[var(--accent)]">
                {fmt(
                  matrix.rows.reduce(
                    (s, r) => s + matrix.cols.reduce((cs, c) => cs + (matrix.cells.get(`${r}|||${c}`) || 0), 0),
                    0
                  )
                )}
              </td>
            </tr>
          </tbody>
        </table>
      </div>
      )}
    </div>
  );
}
