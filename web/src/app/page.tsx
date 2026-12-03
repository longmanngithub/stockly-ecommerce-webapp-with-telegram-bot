"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { ArrowUpRight, Download, RefreshCw } from "lucide-react";
import { AppShell } from "@/components/shell/AppShell";
import {
  CategoryRadialChart,
  CountryBarsChart,
  DotMatrixHeatmap,
  HeroSparkline,
  MonthlyOrdersChart,
  SegmentedMeter,
} from "@/components/charts/Charts";
import { ProductThumb } from "@/components/ui/ProductThumb";
import { SlideDrawer } from "@/components/ui/SlideDrawer";
import { StatusBadge } from "@/components/ui/StatusBadge";
import {
  api,
  parseApiError,
  type CategoryShare,
  type CountryShare,
  type MonthlyOrderPoint,
  type Product,
  type SummaryReport,
} from "@/lib/api";

export default function DashboardPage() {
  const [period, setPeriod] = useState<"all" | "weekly" | "monthly">("all");
  const [summary, setSummary] = useState<SummaryReport | null>(null);
  const [monthly, setMonthly] = useState<MonthlyOrderPoint[]>([]);
  const [categories, setCategories] = useState<CategoryShare[]>([]);
  const [countries, setCountries] = useState<CountryShare[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [selectedSku, setSelectedSku] = useState<Product | null>(null);
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [error, setError] = useState("");

  const loadData = useCallback(async (selectedPeriod: "all" | "weekly" | "monthly") => {
    setLoading(true);
    setError("");
    try {
      const [sumRes, monRes, catRes, ctryRes, prodRes] = await Promise.all([
        api.summary(selectedPeriod),
        api.monthlyOrders(),
        api.topCategories(selectedPeriod),
        api.salesByCountry(selectedPeriod),
        api.listProducts({ per_page: 25, sort: "stock" }),
      ]);
      setSummary(sumRes);
      setMonthly(monRes.data);
      setCategories(catRes.data);
      setCountries(ctryRes.data);
      setProducts(prodRes.data);
    } catch (err) {
      setError(parseApiError(err, "Failed to load dashboard telemetry"));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData(period);
  }, [period, loadData]);

  async function handleSync() {
    setSyncing(true);
    setError("");
    try {
      await api.syncReports();
      await loadData(period);
    } catch (err) {
      setError(parseApiError(err, "Sync failed"));
    } finally {
      setSyncing(false);
    }
  }

  const lowStockCount = products.filter((p) => p.is_low_stock).length;

  return (
    <AppShell
      title="Retail Inventory"
      subtitle="Unified stock, reservation, fulfillment, and revenue telemetry"
      lowStockCount={lowStockCount}
    >
      <div className="space-y-5">
        {error && (
          <div className="nd-card p-3.5 border-[var(--accent)] text-xs font-mono text-[var(--accent)]">
            {error}
          </div>
        )}

        {/* Top Controls */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-1 p-1 rounded-full border border-[var(--border-visible)] bg-[var(--surface)]">
            {(["all", "weekly", "monthly"] as const).map((tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => setPeriod(tab)}
                className={`h-9 px-4 rounded-full text-xs font-mono uppercase tracking-[0.06em] transition-colors ${
                  period === tab
                    ? "bg-[var(--surface-invert)] text-[var(--text-on-invert)]"
                    : "text-[var(--text-secondary)] hover:text-[var(--text-display)]"
                }`}
              >
                {tab === "all" ? "All Time" : tab}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={handleSync}
              disabled={syncing}
              className="nd-btn-secondary h-10 px-4 gap-2"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${syncing ? "animate-spin" : ""}`} />
              <span>{syncing ? "Syncing..." : "Sync Orders"}</span>
            </button>
            <a href={api.exportCsvUrl()} className="nd-btn-primary h-10 px-4 gap-2">
              <Download className="w-3.5 h-3.5" />
              <span>Export CSV</span>
            </a>
          </div>
        </div>

        {/* 3 Hero Telemetry Cards */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="rounded-[16px] p-5 bg-[var(--surface-invert)] text-[var(--text-on-invert)] border border-[var(--border-visible)] space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="text-[11px] font-mono uppercase tracking-[0.08em] opacity-70">
                  Total Revenue
                </div>
                <div className="text-3xl font-bold tracking-[-0.03em] tabular-nums mt-1">
                  ${(summary?.total_revenue ?? 0).toLocaleString("en-US", {
                    minimumFractionDigits: 2,
                    maximumFractionDigits: 2,
                  })}
                </div>
              </div>
              <span className="px-2.5 py-1 rounded-full bg-white/15 text-[11px] font-mono tabular-nums whitespace-nowrap">
                {(summary?.orders_delta_pct ?? 0) >= 0 ? "+" : ""}
                {summary?.orders_delta_pct ?? 0}% MoM
              </span>
            </div>
            <HeroSparkline points={summary?.sparkline || []} inverted />
          </div>

          <div className="rounded-[16px] p-5 bg-[var(--accent)] text-white border border-[var(--accent)] space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="text-[11px] font-mono uppercase tracking-[0.08em] text-white/80">
                  Confirmed Orders
                </div>
                <div className="text-3xl font-bold tracking-[-0.03em] tabular-nums mt-1">
                  {summary?.total_orders ?? 0}
                </div>
              </div>
              <span className="px-2.5 py-1 rounded-full bg-black/20 text-[11px] font-mono tabular-nums whitespace-nowrap">
                {summary?.total_customers ?? 0} Customers
              </span>
            </div>
            <SegmentedMeter
              value={summary?.total_orders ?? 0}
              max={Math.max((summary?.total_orders ?? 1) + 10, 50)}
              segments={20}
              tone="invert"
              heightClass="h-3"
              label="Confirmed order volume"
            />
            <div className="flex items-center justify-between text-[11px] font-mono text-white/85">
              <span>Fulfillment Velocity</span>
              <span className="tabular-nums">{summary?.total_customers ?? 0} accounts active</span>
            </div>
          </div>

          <div className="nd-card p-5 space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="text-[11px] font-mono uppercase tracking-[0.08em] text-[var(--text-secondary)]">
                  Weekly Order Cadence
                </div>
                <div className="text-3xl font-bold tracking-[-0.03em] text-[var(--text-display)] tabular-nums mt-1">
                  {summary?.heatmap_7d.reduce((s, d) => s + d.orders, 0) ?? 0}
                </div>
              </div>
              <Link
                href="/reports"
                className="text-[11px] font-mono uppercase tracking-[0.06em] text-[var(--text-secondary)] hover:text-[var(--text-display)] inline-flex items-center gap-1"
              >
                Reports <ArrowUpRight className="w-3.5 h-3.5" />
              </Link>
            </div>
            <DotMatrixHeatmap days={summary?.heatmap_7d || []} />
          </div>
        </div>

        {/* Asymmetric 12-Col Analytics & Product Table */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          <div className="lg:col-span-8 space-y-5">
            <div className="nd-card p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-base font-medium text-[var(--text-display)]">
                    Monthly Order Throughput
                  </h2>
                  <p className="text-xs font-mono text-[var(--text-secondary)]">
                    Confirmed orders vs cancelled returns by month
                  </p>
                </div>
                <div className="flex items-center gap-4 text-[11px] font-mono text-[var(--text-secondary)]">
                  <span className="flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 bg-[var(--text-display)]" /> Confirmed
                  </span>
                  <span className="flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 hatch-fill border border-[var(--border-visible)]" /> Cancelled
                  </span>
                </div>
              </div>
              <MonthlyOrdersChart data={monthly} />
            </div>

            <div className="nd-card p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-base font-medium text-[var(--text-display)]">
                    Product Availability & Pricing
                  </h2>
                  <p className="text-xs font-mono text-[var(--text-secondary)]">
                    Click any item to inspect live reservation and reorder thresholds
                  </p>
                </div>
                <Link
                  href="/catalog"
                  className="text-xs font-mono uppercase tracking-[0.06em] text-[var(--text-secondary)] hover:text-[var(--text-display)] inline-flex items-center gap-1"
                >
                  Open Catalog <ArrowUpRight className="w-3.5 h-3.5" />
                </Link>
              </div>

              {loading && products.length === 0 ? (
                <div className="py-10 text-center text-xs font-mono text-[var(--text-secondary)]">
                  Loading catalog metrics...
                </div>
              ) : (
                <>
                  {/* Mobile Stacked Cards */}
                  <div className="md:hidden space-y-2.5">
                    {products.slice(0, 8).map((p) => (
                      <button
                        key={p.sku}
                        type="button"
                        onClick={() => setSelectedSku(p)}
                        className="w-full text-left p-3.5 rounded-[12px] border border-[var(--border)] bg-[var(--surface-raised)] space-y-2.5"
                      >
                        <div className="flex items-center justify-between gap-3">
                          <div className="flex items-center gap-3 min-w-0">
                            <ProductThumb sku={p.sku} categoryName={p.category_name} imageUrl={p.image_url} size="sm" />
                            <div className="min-w-0">
                              <div className="text-sm font-medium text-[var(--text-display)] truncate">
                                {p.name}
                              </div>
                              <div className="text-[11px] font-mono text-[var(--text-secondary)]">
                                {p.sku} · {p.category_name}
                              </div>
                            </div>
                          </div>
                          {p.is_low_stock ? (
                            <StatusBadge value="low" label="Low Stock" />
                          ) : (
                            <span className="text-xs font-mono font-bold tabular-nums text-[var(--text-display)]">
                              ${p.price.toFixed(2)}
                            </span>
                          )}
                        </div>
                        <div className="flex items-center justify-between text-xs font-mono text-[var(--text-secondary)]">
                          <span>Free: {Math.round(p.free_qty)} units</span>
                          <span>Reserved: {Math.round(p.reserved_qty)}</span>
                        </div>
                      </button>
                    ))}
                  </div>

                  {/* Desktop Table */}
                  <div className="hidden md:block overflow-x-auto">
                    <table className="w-full text-left border-collapse">
                      <thead>
                        <tr className="border-b border-[var(--border)] text-[10px] font-mono uppercase tracking-[0.08em] text-[var(--text-secondary)]">
                          <th className="py-2.5 pr-3">Product</th>
                          <th className="py-2.5 px-3">Free Stock</th>
                          <th className="py-2.5 px-3">Reserved</th>
                          <th className="py-2.5 px-3">Sale Price</th>
                          <th className="py-2.5 pl-3 text-right">Status</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[var(--border)] text-sm">
                        {products.slice(0, 8).map((p) => (
                          <tr
                            key={p.sku}
                            onClick={() => setSelectedSku(p)}
                            className="cursor-pointer hover:bg-[var(--surface-raised)] transition-colors"
                          >
                            <td className="py-3 pr-3">
                              <div className="flex items-center gap-3">
                                <ProductThumb
                                  sku={p.sku}
                                  categoryName={p.category_name}
                                  imageUrl={p.image_url}
                                  size="sm"
                                />
                                <div className="min-w-0">
                                  <div className="font-medium text-[var(--text-display)] truncate max-w-[220px]">
                                    {p.name}
                                  </div>
                                  <div className="text-[11px] font-mono text-[var(--text-secondary)]">
                                    {p.sku} · {p.category_name}
                                  </div>
                                </div>
                              </div>
                            </td>
                            <td className="py-3 px-3 font-mono tabular-nums text-[var(--text-display)]">
                              {Math.round(p.free_qty)}
                            </td>
                            <td className="py-3 px-3 font-mono tabular-nums text-[var(--text-secondary)]">
                              {Math.round(p.reserved_qty)}
                            </td>
                            <td className="py-3 px-3 font-mono tabular-nums text-[var(--text-display)]">
                              ${p.price.toFixed(2)}
                            </td>
                            <td className="py-3 pl-3 text-right">
                              <StatusBadge
                                value={p.is_low_stock ? "low" : "sale"}
                                label={p.is_low_stock ? "Low Stock" : "Healthy"}
                              />
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </>
              )}
            </div>
          </div>

          <div className="lg:col-span-4 space-y-5">
            <div className="nd-card p-5 space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-base font-medium text-[var(--text-display)]">
                  Top Categories
                </h2>
                <Link
                  href="/reports"
                  className="text-[11px] font-mono uppercase tracking-[0.06em] text-[var(--text-secondary)] hover:text-[var(--text-display)]"
                >
                  Details →
                </Link>
              </div>
              <CategoryRadialChart data={categories} />
            </div>

            <div className="nd-card p-5 space-y-4">
              <h2 className="text-base font-medium text-[var(--text-display)]">
                Sales by Country
              </h2>
              <CountryBarsChart data={countries} />
            </div>

            <div className="nd-card p-5 space-y-3 bg-[var(--surface-raised)]">
              <div className="text-[11px] font-mono uppercase tracking-[0.08em] text-[var(--text-secondary)]">
                Quick Operations
              </div>
              <div className="grid grid-cols-1 gap-2">
                <Link href="/orders?new=1" className="nd-btn-primary h-11 justify-center">
                  Create Sales Order
                </Link>
                <Link href="/inventory" className="nd-btn-secondary h-11 justify-center">
                  Inspect Warehouse Quants
                </Link>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Product Quick Inspect SlideDrawer */}
      <SlideDrawer
        open={Boolean(selectedSku)}
        onClose={() => setSelectedSku(null)}
        title={selectedSku?.name || ""}
        subtitle={selectedSku ? `${selectedSku.sku} · ${selectedSku.category_name}` : ""}
        footer={
          selectedSku && (
            <div className="grid grid-cols-2 gap-2.5">
              <Link
                href={`/inventory?search=${encodeURIComponent(selectedSku.sku)}`}
                className="nd-btn-secondary h-11 justify-center"
              >
                Adjust Stock
              </Link>
              <Link
                href={`/catalog?search=${encodeURIComponent(selectedSku.sku)}`}
                className="nd-btn-primary h-11 justify-center"
              >
                Edit Catalog
              </Link>
            </div>
          )
        }
      >
        {selectedSku && (
          <div className="space-y-5">
            <div className="flex items-center gap-4">
              <ProductThumb
                sku={selectedSku.sku}
                categoryName={selectedSku.category_name}
                imageUrl={selectedSku.image_url}
                size="lg"
              />
              <div>
                <div className="text-2xl font-bold tabular-nums text-[var(--text-display)]">
                  ${selectedSku.price.toFixed(2)}
                </div>
                <div className="mt-1">
                  <StatusBadge
                    value={selectedSku.is_low_stock ? "low" : "sale"}
                    label={selectedSku.is_low_stock ? "Below Reorder Point" : "Healthy Stock"}
                  />
                </div>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              {[
                { label: "On Hand", value: Math.round(selectedSku.qty_available) },
                { label: "Reserved", value: Math.round(selectedSku.reserved_qty) },
                { label: "Free to Promise", value: Math.round(selectedSku.free_qty) },
                { label: "Reorder Min", value: Math.round(selectedSku.min_qty) },
              ].map((stat) => (
                <div
                  key={stat.label}
                  className="p-3.5 rounded-[12px] border border-[var(--border)] bg-[var(--surface-raised)]"
                >
                  <div className="text-[10px] font-mono uppercase tracking-[0.08em] text-[var(--text-secondary)]">
                    {stat.label}
                  </div>
                  <div className="text-xl font-bold font-mono tabular-nums text-[var(--text-display)] mt-1">
                    {stat.value}
                  </div>
                </div>
              ))}
            </div>

            {selectedSku.description && (
              <div className="p-4 rounded-[12px] border border-[var(--border)] bg-[var(--surface-raised)] text-sm text-[var(--text-secondary)]">
                {selectedSku.description}
              </div>
            )}
          </div>
        )}
      </SlideDrawer>
    </AppShell>
  );
}
