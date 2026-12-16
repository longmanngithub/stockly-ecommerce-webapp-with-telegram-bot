"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import dynamic from "next/dynamic";
import { ArrowUpRight, Download, RefreshCw } from "lucide-react";
import { AppShell } from "@/components/shell/AppShell";
import {
  DotMatrixHeatmap,
  HeroSparkline,
  SegmentedMeter,
} from "@/components/charts/Charts";
import { EmptyState } from "@/components/ui/EmptyState";
import { ProductThumb } from "@/components/ui/ProductThumb";
import { SkeletonBox, SkeletonProvider } from "@/components/ui/Skeleton";
import { SlideDrawer } from "@/components/ui/SlideDrawer";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { useServerEvents } from "@/lib/useServerEvents";
import {
  api,
  parseApiError,
  type CategoryShare,
  type CountryShare,
  type CrmAnalytics,
  type MonthlyOrderPoint,
  type Product,
  type SummaryReport,
} from "@/lib/api";

const MonthlyOrdersChart = dynamic(
  () => import("@/components/charts/Charts").then((m) => m.MonthlyOrdersChart),
  { ssr: false }
);
const CategoryRadialChart = dynamic(
  () => import("@/components/charts/Charts").then((m) => m.CategoryRadialChart),
  { ssr: false }
);
const CountryBarsChart = dynamic(
  () => import("@/components/charts/Charts").then((m) => m.CountryBarsChart),
  { ssr: false }
);

const TEMPLATE_PRODUCTS: Product[] = Array.from({ length: 6 }).map((_, idx) => ({
  id: -(idx + 1),
  sku: `SKU-${idx + 1}`,
  name: "Loading catalog product item",
  type: "consu",
  is_storable: true,
  category_id: 2,
  category_name: "Phones",
  price: 120,
  list_price: 120,
  old_price: 140,
  standard_price: 60,
  sale_discount_pct: 10,
  stock: 50,
  qty_available: 50,
  reserved_qty: 2,
  free_qty: 48,
  incoming_qty: 0,
  outgoing_qty: 0,
  virtual_available: 48,
  min_qty: 20,
  is_low_stock: false,
}));

export default function DashboardPage() {
  const [period, setPeriod] = useState<"all" | "weekly" | "monthly">("all");
  const [summary, setSummary] = useState<SummaryReport | null>(null);
  const [monthly, setMonthly] = useState<MonthlyOrderPoint[]>([]);
  const [categories, setCategories] = useState<CategoryShare[]>([]);
  const [countries, setCountries] = useState<CountryShare[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [crmStats, setCrmStats] = useState<CrmAnalytics | null>(null);
  const [selectedSku, setSelectedSku] = useState<Product | null>(null);
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [error, setError] = useState("");

  const loadData = useCallback(async (selectedPeriod: "all" | "weekly" | "monthly") => {
    setLoading(true);
    setError("");
    try {
      const [sumRes, monRes, catRes, ctryRes, prodRes, crmRes] = await Promise.all([
        api.summary(selectedPeriod).catch(() => null),
        api.monthlyOrders().catch(() => null),
        api.topCategories(selectedPeriod).catch(() => null),
        api.salesByCountry(selectedPeriod).catch(() => null),
        api.listProducts({ per_page: 25, sort: "stock" }),
        api.getCrmAnalytics().catch(() => null),
      ]);
      setSummary(sumRes);
      setMonthly(monRes?.data || []);
      setCategories(catRes?.data || []);
      setCountries(ctryRes?.data || []);
      setProducts(prodRes.data);
      setCrmStats(crmRes);
    } catch (err) {
      setError(parseApiError(err, "Failed to load dashboard telemetry"));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData(period);
  }, [period, loadData]);

  const sseRefreshTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useServerEvents({
    events: ["order.confirmed", "order.delivered", "order.cancelled", "crm.lead.created", "crm.lead.won", "crm.lead.lost"],
    onEvent: () => {
      if (sseRefreshTimer.current) clearTimeout(sseRefreshTimer.current);
      sseRefreshTimer.current = setTimeout(() => {
        void loadData(period);
      }, 500);
    },
  });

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
  const displayProducts = loading && products.length === 0 ? TEMPLATE_PRODUCTS : products;

  return (
    <AppShell
      title="Retail Inventory"
      subtitle="Unified stock, reservation, procurement, and revenue telemetry"
      lowStockCount={lowStockCount}
    >
      <SkeletonProvider loading={loading && products.length === 0}>
        <div className="space-y-8">
          {error && (
            <div className="py-2.5 border-b border-[var(--accent)] text-xs font-mono text-[var(--accent)]">
              [ERROR: {error}]
            </div>
          )}

          {/* Top Controls directly on canvas */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-1.5">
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

          {/* Primary Layer: 3 Hero Telemetry Cards */}
          <SkeletonBox className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="min-w-0 overflow-hidden rounded-[16px] p-5 bg-[var(--surface-invert)] text-[var(--text-on-invert)] border border-[var(--border-visible)] space-y-4">
              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-[11px] font-mono uppercase tracking-[0.08em] opacity-70">
                    Total Revenue
                  </div>
                  <span
                    style={{
                      backgroundColor: "color-mix(in srgb, var(--text-on-invert) 14%, transparent)",
                    }}
                    className="px-2.5 py-1 rounded-full text-[11px] font-mono tabular-nums whitespace-nowrap shrink-0"
                  >
                    {(summary?.orders_delta_pct ?? 0) >= 0 ? "+" : ""}
                    {summary?.orders_delta_pct ?? 0}% MoM
                  </span>
                </div>
                <div className="font-doto text-3xl xl:text-4xl font-bold tracking-[-0.03em] tabular-nums leading-none truncate">
                  ${(summary?.total_revenue ?? 0).toLocaleString("en-US", {
                    minimumFractionDigits: 2,
                    maximumFractionDigits: 2,
                  })}
                </div>
              </div>
              <HeroSparkline points={summary?.sparkline || []} inverted />
            </div>

            <div className="min-w-0 overflow-hidden rounded-[16px] p-5 bg-[var(--accent)] text-white border border-[var(--accent)] space-y-4">
              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-[11px] font-mono uppercase tracking-[0.08em] text-white/80">
                    Confirmed Orders
                  </div>
                  <span className="px-2.5 py-1 rounded-full bg-black/20 text-[11px] font-mono tabular-nums whitespace-nowrap shrink-0">
                    {summary?.total_customers ?? 0} Customers
                  </span>
                </div>
                <div className="font-doto text-3xl xl:text-4xl font-bold tracking-[-0.03em] tabular-nums leading-none truncate">
                  {summary?.total_orders ?? 0}
                </div>
              </div>
              <SegmentedMeter
                value={summary?.total_orders ?? 0}
                max={Math.max((summary?.total_orders ?? 1) + 10, 50)}
                segments={20}
                tone="invert"
                heightClass="h-3"
                label="Confirmed order volume"
              />
              <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5 text-[11px] font-mono text-white/85">
                <span>Fulfillment Velocity</span>
                <span className="tabular-nums">{summary?.total_customers ?? 0} accounts active</span>
              </div>
            </div>

            <div className="min-w-0 overflow-hidden nd-card p-5 space-y-4">
              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="label-tech">Weekly Cadence</div>
                  <Link
                    href="/reports"
                    className="label-tech hover:text-[var(--text-display)] inline-flex items-center gap-1 shrink-0"
                  >
                    Reports <ArrowUpRight className="w-3.5 h-3.5" />
                  </Link>
                </div>
                <div className="font-doto text-3xl xl:text-4xl font-bold tracking-[-0.03em] text-[var(--text-display)] tabular-nums leading-none truncate">
                  {summary?.heatmap_7d.reduce((s, d) => s + d.orders, 0) ?? 0}
                </div>
              </div>
              <DotMatrixHeatmap days={summary?.heatmap_7d || []} />
            </div>
          </SkeletonBox>

          {/* Secondary & Tertiary Architectural Sections — Flat on Canvas (No Redundant Card Backgrounds) */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
            <div className="lg:col-span-8 space-y-8">
              <section className="nd-section space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="text-lg font-medium text-[var(--text-display)]">
                      Monthly Order Throughput
                    </h2>
                    <p className="text-xs font-mono text-[var(--text-secondary)]">
                      Confirmed volume vs cancelled orders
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
              </section>

              <section className="nd-section space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="text-lg font-medium text-[var(--text-display)]">
                      Product Availability & Pricing
                    </h2>
                    <p className="text-xs font-mono text-[var(--text-secondary)]">
                      Click any SKU to inspect live warehouse reservations or replenish
                    </p>
                  </div>
                  <Link
                    href="/catalog"
                    className="label-tech hover:text-[var(--text-display)] inline-flex items-center gap-1"
                  >
                    Open Catalog <ArrowUpRight className="w-3.5 h-3.5" />
                  </Link>
                </div>

                <SkeletonBox>
                  {!loading && products.length === 0 ? (
                    <EmptyState
                      compact
                      title="No catalog SKUs yet"
                      description="Create products in the catalog to monitor warehouse stock levels and fulfillment velocity."
                      action={
                        <Link href="/catalog" className="nd-btn-primary h-9 px-4 text-xs">
                          Open Catalog
                        </Link>
                      }
                    />
                  ) : (
                  <>
                  <div className="md:hidden divide-y divide-[var(--border)]">
                    {displayProducts.slice(0, 8).map((p) => (
                      <button
                        key={p.sku}
                        type="button"
                        onClick={() => setSelectedSku(p)}
                        className="w-full text-left py-3.5 space-y-2"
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

                  <div className="hidden md:block overflow-x-auto">
                    <table className="w-full text-left border-collapse">
                      <thead>
                        <tr className="border-b border-[var(--border)] label-tech">
                          <th className="py-3 pr-3">Product</th>
                          <th className="py-3 px-3">Free</th>
                          <th className="py-3 px-3">Reserved</th>
                          <th className="py-3 px-3">Price</th>
                          <th className="py-3 pl-3 text-right">Status</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[var(--border)] text-sm">
                        {displayProducts.slice(0, 8).map((p) => (
                          <tr
                            key={p.sku}
                            onClick={() => setSelectedSku(p)}
                            className="cursor-pointer hover:bg-[var(--surface)] transition-colors"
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
                </SkeletonBox>
              </section>
            </div>

            <div className="lg:col-span-4 space-y-8">
              <section className="nd-section space-y-4">
                <div className="flex items-center justify-between">
                  <h2 className="text-lg font-medium text-[var(--text-display)]">
                    Top Categories
                  </h2>
                  <Link href="/reports" className="label-tech hover:text-[var(--text-display)]">
                    Details →
                  </Link>
                </div>
                <CategoryRadialChart data={categories} />
              </section>

              <section className="nd-section space-y-4">
                <h2 className="text-lg font-medium text-[var(--text-display)]">
                  Sales by Country
                </h2>
                <CountryBarsChart data={countries} />
              </section>

              <section className="nd-section space-y-3">
                <div className="flex items-center justify-between">
                  <div className="label-tech">CRM Pipeline Snapshot</div>
                  <Link href="/crm" className="label-tech hover:text-[var(--text-display)]">
                    Open CRM →
                  </Link>
                </div>
                {crmStats ? (
                  <div className="grid grid-cols-2 gap-2.5 text-xs">
                    <Link href="/crm" className="p-3 rounded-[10px] border border-[var(--border)] bg-[var(--surface-raised)] hover:border-[var(--border-visible)]">
                      <div className="label-tech">Pipeline</div>
                      <div className="font-mono font-bold text-base text-[var(--text-display)] tabular-nums mt-0.5">
                        ${(crmStats.kpis.expected_pipeline ?? 0).toLocaleString()}
                      </div>
                    </Link>
                    <Link href="/crm?tab=leads" className="p-3 rounded-[10px] border border-[var(--border)] bg-[var(--surface-raised)] hover:border-[var(--border-visible)]">
                      <div className="label-tech">Open / Win Rate</div>
                      <div className="font-mono font-bold text-base text-[var(--text-display)] tabular-nums mt-0.5">
                        {crmStats.kpis.open_opportunities ?? 0} · {crmStats.kpis.win_rate ?? 0}%
                      </div>
                    </Link>
                  </div>
                ) : (
                  <div className="text-xs font-mono text-[var(--text-secondary)]">
                    Track incoming storefront &amp; Telegram inquiries in <Link href="/crm" className="underline">CRM</Link>.
                  </div>
                )}
              </section>

              <section className="nd-section space-y-3">
                <div className="label-tech">Quick Operations</div>
                <div className="grid grid-cols-1 gap-2">
                  <Link href="/crm" className="nd-btn-secondary h-11 justify-center">
                    CRM Pipeline &amp; Leads
                  </Link>
                  <Link href="/orders?new=1" className="nd-btn-primary h-11 justify-center">
                    Create Sales Order
                  </Link>
                  <Link href="/purchasing" className="nd-btn-secondary h-11 justify-center">
                    Procurement & Replenishment
                  </Link>
                </div>
              </section>
            </div>
          </div>
        </div>
      </SkeletonProvider>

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
                href="/purchasing"
                className="nd-btn-primary h-11 justify-center"
              >
                Replenish SKU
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
                <div className="font-doto text-3xl font-bold tabular-nums text-[var(--text-display)]">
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
                  className="p-3.5 rounded-[10px] border border-[var(--border-visible)]"
                >
                  <div className="label-tech">{stat.label}</div>
                  <div className="font-doto text-2xl font-bold tabular-nums text-[var(--text-display)] mt-1">
                    {stat.value}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </SlideDrawer>
    </AppShell>
  );
}
