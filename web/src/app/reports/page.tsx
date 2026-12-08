"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { BarChart3, Download, RefreshCw } from "lucide-react";
import { AppShell } from "@/components/shell/AppShell";
import { CountryBarsChart, MonthlyOrdersChart } from "@/components/charts/Charts";
import { EmptyState } from "@/components/ui/EmptyState";
import { PopoverSelect } from "@/components/ui/PopoverSelect";
import { SkeletonBox, SkeletonProvider } from "@/components/ui/Skeleton";
import {
  api,
  parseApiError,
  type CountryShare,
  type CrmAnalytics,
  type DailySaleRow,
  type MonthlyOrderPoint,
  type Product,
  type ProductSaleRow,
  type SummaryReport,
} from "@/lib/api";

export default function ReportsPage() {
  const [period, setPeriod] = useState<"all" | "weekly" | "monthly">("all");
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [skuFilter, setSkuFilter] = useState("");
  const [loading, setLoading] = useState(true);

  const [summary, setSummary] = useState<SummaryReport | null>(null);
  const [monthly, setMonthly] = useState<MonthlyOrderPoint[]>([]);
  const [countries, setCountries] = useState<CountryShare[]>([]);
  const [productSales, setProductSales] = useState<ProductSaleRow[]>([]);
  const [dailyRows, setDailyRows] = useState<DailySaleRow[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [crmStats, setCrmStats] = useState<CrmAnalytics | null>(null);
  const [syncing, setSyncing] = useState(false);
  const [error, setError] = useState("");

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [sumRes, monRes, ctryRes, psRes, dsRes, prodRes, crmRes] = await Promise.all([
        api.summary(period),
        api.monthlyOrders(),
        api.salesByCountry(period),
        api.productSales(),
        api.dailySales({
          from: fromDate || undefined,
          to: toDate || undefined,
          sku: skuFilter || undefined,
        }),
        api.listProducts({ per_page: 50 }),
        api.getCrmAnalytics().catch(() => null),
      ]);
      setSummary(sumRes);
      setMonthly(monRes.data);
      setCountries(ctryRes.data);
      setProductSales(psRes.data);
      setDailyRows(Array.isArray(dsRes) ? dsRes : []);
      setProducts(prodRes.data);
      setCrmStats(crmRes);
    } catch (err) {
      setError(parseApiError(err, "Unable to fetch analytics data"));
    } finally {
      setLoading(false);
    }
  }, [period, fromDate, toDate, skuFilter]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  async function handleSync() {
    setSyncing(true);
    setError("");
    try {
      await api.syncReports();
      await loadAll();
    } catch (err) {
      setError(parseApiError(err, "Analytics sync failed"));
    } finally {
      setSyncing(false);
    }
  }

  const lowStockCount = products.filter((p) => p.is_low_stock).length;

  return (
    <AppShell
      title="Analytics & Reports"
      subtitle="Cohort breakdowns, daily sales ledger, regional revenue, and CSV exports"
      lowStockCount={lowStockCount}
    >
      <SkeletonProvider loading={loading && !summary}>
        <div className="space-y-8">
          {error && (
            <div className="py-2.5 border-b border-[var(--accent)]/40 text-xs font-mono text-[var(--accent)]">
              [ERROR: {error}]
            </div>
          )}

          {/* Filter & Export Strip directly on canvas */}
          <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[var(--border)]">
            <div className="flex flex-wrap items-center gap-1.5">
              {(["all", "weekly", "monthly"] as const).map((tab) => (
                <button
                  key={tab}
                  type="button"
                  onClick={() => setPeriod(tab)}
                  className={`h-10 px-4 rounded-full text-xs font-mono uppercase tracking-[0.06em] transition-colors ${
                    period === tab
                      ? "bg-[var(--surface-invert)] text-[var(--text-on-invert)]"
                      : "border border-[var(--border-visible)] text-[var(--text-secondary)] hover:text-[var(--text-display)]"
                  }`}
                >
                  {tab === "all" ? "All Time" : tab}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <input
                type="date"
                aria-label="From date"
                value={fromDate}
                onChange={(e) => setFromDate(e.target.value)}
                className="h-10 px-3 rounded-full border border-[var(--border-visible)] bg-transparent text-xs font-mono text-[var(--text-display)]"
              />
              <input
                type="date"
                aria-label="To date"
                value={toDate}
                onChange={(e) => setToDate(e.target.value)}
                className="h-10 px-3 rounded-full border border-[var(--border-visible)] bg-transparent text-xs font-mono text-[var(--text-display)]"
              />
              <PopoverSelect
                value={skuFilter}
                onChange={setSkuFilter}
                className="w-40"
                ariaLabel="Filter by SKU"
                options={[
                  { value: "", label: "All SKUs" },
                  ...products.map((p) => ({ value: p.sku, label: `${p.sku} · ${p.name}` })),
                ]}
              />
              <button
                type="button"
                onClick={handleSync}
                disabled={syncing}
                className="nd-btn-secondary h-10 px-4 gap-2"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${syncing ? "animate-spin" : ""}`} />
                <span>{syncing ? "Syncing..." : "Sync"}</span>
              </button>
              <a href={api.exportCsvUrl()} className="nd-btn-primary h-10 px-4 gap-2">
                <Download className="w-3.5 h-3.5" />
                <span>Export CSV</span>
              </a>
            </div>
          </div>

          <SkeletonBox className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            {[
              {
                label: "Total Revenue",
                val: `$${(summary?.total_revenue ?? 0).toLocaleString("en-US", { minimumFractionDigits: 2 })}`,
              },
              { label: "Confirmed Orders", val: String(summary?.total_orders ?? 0) },
              { label: "Cancelled Orders", val: String(summary?.cancelled_orders ?? 0) },
              {
                label: "Telegram Share",
                val: `${summary?.source_split?.telegram_pct ?? 0}% (${summary?.source_split?.telegram_count ?? 0})`,
              },
            ].map((k) => (
              <div key={k.label} className="nd-card p-4">
                <div className="label-tech">{k.label}</div>
                <div className="font-doto text-2xl sm:text-3xl font-bold tabular-nums text-[var(--text-display)] mt-1.5">
                  {k.val}
                </div>
              </div>
            ))}
          </SkeletonBox>

          {crmStats && (
            <section className="nd-card p-5 flex flex-wrap items-center justify-between gap-4">
              <div className="space-y-1">
                <div className="label-tech">CRM Pipeline &amp; Conversion Telemetry</div>
                <div className="flex flex-wrap items-baseline gap-4 font-mono text-xs text-[var(--text-secondary)]">
                  <span>
                    Expected:{" "}
                    <strong className="text-[var(--text-display)]">
                      ${(crmStats.kpis.expected_pipeline ?? 0).toLocaleString()}
                    </strong>
                  </span>
                  <span>
                    Prorated:{" "}
                    <strong className="text-[var(--text-display)]">
                      ${(crmStats.kpis.prorated_pipeline ?? 0).toLocaleString()}
                    </strong>
                  </span>
                  <span>
                    Win Rate:{" "}
                    <strong className="text-[var(--text-display)]">
                      {crmStats.kpis.win_rate ?? 0}%
                    </strong>
                  </span>
                  <span>
                    Open Deals:{" "}
                    <strong className="text-[var(--text-display)]">
                      {crmStats.kpis.open_opportunities ?? 0}
                    </strong>
                  </span>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Link href="/crm?tab=forecast" className="nd-btn-secondary h-9 min-h-[36px] px-3 text-xs">
                  Forecast →
                </Link>
                <Link href="/crm?tab=reporting" className="nd-btn-primary h-9 min-h-[36px] px-3 text-xs">
                  CRM Analytics →
                </Link>
              </div>
            </section>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
            <section className="lg:col-span-8 nd-section space-y-3">
              <h2 className="text-lg font-medium text-[var(--text-display)]">
                Monthly Orders & Returns
              </h2>
              <MonthlyOrdersChart data={monthly} />
            </section>
            <section className="lg:col-span-4 nd-section space-y-3">
              <h2 className="text-lg font-medium text-[var(--text-display)]">
                Regional Breakdown
              </h2>
              <CountryBarsChart data={countries} />
            </section>
          </div>

          <section className="nd-section space-y-3">
            <h2 className="text-lg font-medium text-[var(--text-display)]">
              SKU Sales Performance
            </h2>
            <div className="md:hidden divide-y divide-[var(--border)]">
              {productSales.map((row) => (
                <div key={row.sku} className="py-3.5 space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-medium text-sm text-[var(--text-display)]">
                      {row.name}
                    </span>
                    <span className="font-mono font-bold text-sm tabular-nums text-[var(--text-display)]">
                      ${row.revenue.toFixed(2)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-xs font-mono text-[var(--text-secondary)]">
                    <span>
                      {row.sku} · {row.category}
                    </span>
                    <span>{row.items_sold} sold</span>
                  </div>
                </div>
              ))}
            </div>

            {!loading && productSales.length === 0 ? (
              <EmptyState
                icon={BarChart3}
                title="No Product Sales Recorded"
                description="Confirmed sales orders have not been synced into the analytics warehouse yet."
                action={
                  <button
                    type="button"
                    onClick={handleSync}
                    disabled={syncing}
                    className="nd-btn-secondary h-9 px-4 gap-2 text-xs"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${syncing ? "animate-spin" : ""}`} />
                    <span>{syncing ? "Syncing..." : "Sync Analytics Now"}</span>
                  </button>
                }
              />
            ) : (
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-[var(--border)] label-tech">
                      <th className="py-3 pr-3">SKU</th>
                      <th className="py-3 px-3">Product</th>
                      <th className="py-3 px-3">Category</th>
                      <th className="py-3 px-3 text-right">Units Sold</th>
                      <th className="py-3 px-3 text-right">Unit Price</th>
                      <th className="py-3 pl-3 text-right">Revenue</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border)] text-sm">
                    {productSales.map((row) => (
                      <tr key={row.sku}>
                        <td className="py-3 pr-3 font-mono font-bold text-[var(--text-display)]">
                          {row.sku}
                        </td>
                        <td className="py-3 px-3 text-[var(--text-primary)]">{row.name}</td>
                        <td className="py-3 px-3 text-xs font-mono text-[var(--text-secondary)]">
                          {row.category}
                        </td>
                        <td className="py-3 px-3 text-right font-mono tabular-nums">
                          {row.items_sold}
                        </td>
                        <td className="py-3 px-3 text-right font-mono tabular-nums text-[var(--text-secondary)]">
                          ${row.new_price.toFixed(2)}
                        </td>
                        <td className="py-3 pl-3 text-right font-mono font-bold tabular-nums text-[var(--text-display)]">
                          ${row.revenue.toFixed(2)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          <section className="nd-section space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-medium text-[var(--text-display)]">
                Daily Sales Ledger ({dailyRows.length})
              </h2>
              {(fromDate || toDate || skuFilter) && (
                <button
                  type="button"
                  onClick={() => {
                    setFromDate("");
                    setToDate("");
                    setSkuFilter("");
                  }}
                  className="text-xs font-mono text-[var(--accent)] hover:underline"
                >
                  Clear filters
                </button>
              )}
            </div>

            <div className="md:hidden divide-y divide-[var(--border)]">
              {dailyRows.slice(0, 30).map((r, i) => (
                <div
                  key={`${r.day}-${r.sku}-${i}`}
                  className="py-3 flex items-center justify-between text-xs font-mono"
                >
                  <div>
                    <div className="text-[var(--text-display)] font-bold">{r.sku}</div>
                    <div className="text-[var(--text-secondary)]">
                      {r.day || "—"} · {r.units} units
                    </div>
                  </div>
                  <span className="font-bold tabular-nums text-[var(--text-display)]">
                    ${r.revenue.toFixed(2)}
                  </span>
                </div>
              ))}
            </div>

            {!loading && dailyRows.length === 0 ? (
              <EmptyState
                icon={BarChart3}
                title="No Daily Sales Entries"
                description={
                  fromDate || toDate || skuFilter
                    ? "No sales match your active date or SKU filters."
                    : "Sync confirmed orders to populate the daily sales ledger."
                }
                action={
                  fromDate || toDate || skuFilter ? (
                    <button
                      type="button"
                      onClick={() => {
                        setFromDate("");
                        setToDate("");
                        setSkuFilter("");
                      }}
                      className="nd-btn-secondary h-9 px-4 text-xs"
                    >
                      Clear Filters
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={handleSync}
                      disabled={syncing}
                      className="nd-btn-secondary h-9 px-4 gap-2 text-xs"
                    >
                      <RefreshCw className={`w-3.5 h-3.5 ${syncing ? "animate-spin" : ""}`} />
                      <span>{syncing ? "Syncing..." : "Sync Analytics Now"}</span>
                    </button>
                  )
                }
              />
            ) : (
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-[var(--border)] label-tech">
                      <th className="py-3 pr-3">Date</th>
                      <th className="py-3 px-3">SKU</th>
                      <th className="py-3 px-3">Product</th>
                      <th className="py-3 px-3 text-right">Units</th>
                      <th className="py-3 pl-3 text-right">Revenue</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border)] text-sm">
                    {dailyRows.slice(0, 40).map((r, i) => (
                      <tr key={`${r.day}-${r.sku}-${i}`}>
                        <td className="py-2.5 pr-3 font-mono text-xs text-[var(--text-secondary)]">
                          {r.day || "—"}
                        </td>
                        <td className="py-2.5 px-3 font-mono font-bold text-[var(--text-display)]">
                          {r.sku}
                        </td>
                        <td className="py-2.5 px-3 text-[var(--text-primary)]">{r.product_name}</td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums">{r.units}</td>
                        <td className="py-2.5 pl-3 text-right font-mono font-bold tabular-nums text-[var(--text-display)]">
                          ${r.revenue.toFixed(2)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      </SkeletonProvider>
    </AppShell>
  );
}
