"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Download, RefreshCw } from "lucide-react";
import { AppShell } from "@/components/shell/AppShell";
import { apiFetch, type DailySaleRow, type SummaryReport } from "@/lib/api";

export default function ReportsPage() {
  const [daily, setDaily] = useState<DailySaleRow[]>([]);
  const [summary, setSummary] = useState<SummaryReport | null>(null);
  const [syncMsg, setSyncMsg] = useState<string | null>(null);

  const load = useCallback(async () => {
    const [dRes, sRes] = await Promise.allSettled([
      apiFetch<DailySaleRow[]>("/api/proxy/reports/api/reports/daily-sales"),
      apiFetch<SummaryReport>("/api/proxy/reports/api/reports/summary?period=monthly"),
    ]);
    if (dRes.status === "fulfilled") setDaily(dRes.value || []);
    if (sRes.status === "fulfilled") setSummary(sRes.value);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const handleSync = async () => {
    setSyncMsg("[RUNNING SYNC_ORDERS...]");
    try {
      const res = await apiFetch<{ synced_orders: number; synced_lines: number }>(
        "/api/proxy/reports/api/reports/sync",
        { method: "POST" }
      );
      setSyncMsg(`[SYNCED ${res.synced_orders} ORDERS · ${res.synced_lines} LINES]`);
      await load();
    } catch (err) {
      setSyncMsg(`[ERROR: ${err instanceof Error ? err.message : "sync failed"}]`);
    }
  };

  return (
    <AppShell
      title="Sales Analysis"
      subtitle="ODOO SALE.REPORT // DJANGO ORM AGGREGATION"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
        <div className="flex items-center gap-3">
          <span className="label-tech">
            30D REVENUE: ${(summary?.total_revenue ?? 0).toFixed(2)} · ORDERS: {summary?.total_orders ?? 0}
          </span>
          {syncMsg && <span className="font-mono-tech text-xs">{syncMsg}</span>}
        </div>
        <div className="flex gap-2">
          <button type="button" onClick={handleSync} className="nd-btn-primary !min-h-[38px] !px-4">
            <RefreshCw className="w-3.5 h-3.5" strokeWidth={1.5} />
            Sync Orders
          </button>
          <a
            href="/api/proxy/reports/api/reports/export.csv"
            download="stockly-sales-report.csv"
            className="nd-btn-secondary !min-h-[38px] !px-4"
          >
            <Download className="w-3.5 h-3.5" strokeWidth={1.5} />
            Export CSV
          </a>
        </div>
      </div>

      <section className="nd-card p-5">
        <h2 className="text-base font-medium text-[var(--text-display)] mb-1">
          Daily Sales Breakdown (`/api/reports/daily-sales`)
        </h2>
        <p className="label-tech mb-4">
          EXCLUDES CANCELLED ORDERS · AGGREGATED IN POSTGRESQL VIA TRUNCDATE &amp; SUM
        </p>

        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left">
            <thead>
              <tr className="border-b border-[var(--border-visible)]">
                <th className="py-2.5 pr-3 label-tech font-normal">Date</th>
                <th className="py-2.5 px-3 label-tech font-normal">SKU</th>
                <th className="py-2.5 px-3 label-tech font-normal">Product</th>
                <th className="py-2.5 px-3 label-tech font-normal text-right">Units</th>
                <th className="py-2.5 pl-3 label-tech font-normal text-right">Revenue</th>
              </tr>
            </thead>
            <tbody>
              {daily.map((r, idx) => (
                <tr key={`${r.day}-${r.sku}-${idx}`} className="border-b border-[var(--border)] last:border-b-0">
                  <td className="py-3 pr-3 font-mono-tech text-xs text-[var(--text-secondary)]">
                    {r.day}
                  </td>
                  <td className="py-3 px-3 font-mono-tech text-xs font-bold text-[var(--text-display)]">
                    {r.sku}
                  </td>
                  <td className="py-3 px-3 text-sm">{r.product_name}</td>
                  <td className="py-3 px-3 text-right font-mono-tech text-sm">{r.units}</td>
                  <td className="py-3 pl-3 text-right font-mono-tech text-sm text-[var(--text-display)]">
                    ${Number(r.revenue).toFixed(2)}
                  </td>
                </tr>
              ))}
              {daily.length === 0 && (
                <tr>
                  <td colSpan={5} className="py-10 text-center font-mono-tech text-xs text-[var(--text-disabled)]">
                    [NO DAILY SALES SYNCED YET — CLICK SYNC ORDERS]
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>
    </AppShell>
  );
}
