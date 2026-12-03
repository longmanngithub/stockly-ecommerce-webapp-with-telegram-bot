"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ArrowDownRight, ArrowUpRight, Download, RefreshCw } from "lucide-react";
import { AppShell } from "@/components/shell/AppShell";
import {
  CategoryRadialChart,
  CountryBarsChart,
  DotMatrixHeatmap,
  HeroSparkline,
  MonthlyOrdersChart,
  SegmentedMeter,
} from "@/components/charts/Charts";
import {
  apiFetch,
  type CategoryShare,
  type CountryShare,
  type MonthlyOrderPoint,
  type Product,
  type ProductSaleRow,
  type SummaryReport,
} from "@/lib/api";

type PeriodFilter = "all" | "weekly" | "monthly";

export default function OverviewPage() {
  const [search, setSearch] = useState("");
  const [catPeriod, setCatPeriod] = useState<PeriodFilter>("monthly");
  const [countryPeriod, setCountryPeriod] = useState<PeriodFilter>("all");
  const [sortBy, setSortBy] = useState<"items_sold" | "stock" | "new_price">("items_sold");
  const [loading, setLoading] = useState(true);
  const [syncStatus, setSyncStatus] = useState<string | null>(null);

  const [products, setProducts] = useState<Product[]>([]);
  const [summary, setSummary] = useState<SummaryReport | null>(null);
  const [monthly, setMonthly] = useState<MonthlyOrderPoint[]>([]);
  const [categories, setCategories] = useState<CategoryShare[]>([]);
  const [countries, setCountries] = useState<CountryShare[]>([]);
  const [productSales, setProductSales] = useState<ProductSaleRow[]>([]);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [prodRes, sumRes, monRes, catRes, ctryRes, psRes] = await Promise.allSettled([
        apiFetch<{ data: Product[] }>("/api/proxy/inventory/api/v1/products"),
        apiFetch<SummaryReport>("/api/proxy/reports/api/reports/summary?period=monthly"),
        apiFetch<{ data: MonthlyOrderPoint[] }>("/api/proxy/reports/api/reports/monthly-orders"),
        apiFetch<{ data: CategoryShare[] }>(`/api/proxy/reports/api/reports/top-categories?period=${catPeriod}`),
        apiFetch<{ data: CountryShare[] }>(`/api/proxy/reports/api/reports/sales-by-country?period=${countryPeriod}`),
        apiFetch<{ data: ProductSaleRow[] }>("/api/proxy/reports/api/reports/product-sales"),
      ]);

      if (prodRes.status === "fulfilled") setProducts(prodRes.value.data || []);
      if (sumRes.status === "fulfilled") setSummary(sumRes.value);
      if (monRes.status === "fulfilled") setMonthly(monRes.value.data || []);
      if (catRes.status === "fulfilled") setCategories(catRes.value.data || []);
      if (ctryRes.status === "fulfilled") setCountries(ctryRes.value.data || []);
      if (psRes.status === "fulfilled") setProductSales(psRes.value.data || []);
    } finally {
      setLoading(false);
    }
  }, [catPeriod, countryPeriod]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const handleSyncReports = async () => {
    setSyncStatus("[SYNCING...]");
    try {
      const res = await apiFetch<{ synced_orders: number }>("/api/proxy/reports/api/reports/sync", {
        method: "POST",
      });
      setSyncStatus(`[SYNCED ${res.synced_orders} ORDERS]`);
      await loadData();
    } catch (err) {
      setSyncStatus(`[ERROR: ${err instanceof Error ? err.message : "sync failed"}]`);
    }
  };

  const lowStockCount = useMemo(
    () => products.filter((p) => p.is_low_stock).length,
    [products]
  );

  const mergedRows = useMemo(() => {
    const salesBySku = new Map(productSales.map((r) => [r.sku.toUpperCase(), r]));
    const q = search.trim().toLowerCase();

    const rows = products.map((p) => {
      const sale = salesBySku.get(p.sku.toUpperCase());
      return {
        sku: p.sku,
        name: p.name,
        category: p.category_name,
        stock: p.free_qty,
        minQty: p.min_qty,
        isLow: p.is_low_stock,
        oldPrice: p.old_price || p.list_price,
        salePct: p.sale_discount_pct,
        newPrice: p.list_price,
        itemsSold: sale?.items_sold ?? 0,
      };
    });

    const filtered = q
      ? rows.filter((r) => r.sku.toLowerCase().includes(q) || r.name.toLowerCase().includes(q))
      : rows;

    return filtered.sort((a, b) => {
      if (sortBy === "stock") return b.stock - a.stock;
      if (sortBy === "new_price") return b.newPrice - a.newPrice;
      return b.itemsSold - a.itemsSold;
    });
  }, [products, productSales, search, sortBy]);

  const ordersDelta = summary?.orders_delta_pct ?? 0;
  const custDelta = summary?.customers_delta_pct ?? 0;
  const revDelta = summary?.revenue_delta_pct ?? 0;

  return (
    <AppShell
      title="Retail Inventory"
      subtitle="ODOO 20 PORT // GO INVENTORY · LARAVEL ORDERS · DJANGO REPORTS"
      lowStockCount={lowStockCount}
      searchQuery={search}
      onSearchChange={setSearch}
    >
      {/* Top Action Strip */}
      <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
        <div className="flex items-center gap-3">
          <span className="label-tech">
            {loading ? "[LOADING TELEMETRY...]" : `SYNC: ${summary?.last_sync?.finished_at ? new Date(summary.last_sync.finished_at).toLocaleTimeString() : "READY"}`}
          </span>
          {syncStatus && (
            <span className="font-mono-tech text-[11px] text-[var(--text-primary)]">
              {syncStatus}
            </span>
          )}
        </div>
        <div className="flex items-center gap-2">
          <button type="button" onClick={handleSyncReports} className="nd-btn-secondary !min-h-[38px] !px-4">
            <RefreshCw className="w-3.5 h-3.5" strokeWidth={1.5} />
            Sync Reports
          </button>
          <Link href="/orders" className="nd-btn-primary !min-h-[38px] !px-4">
            New Order
          </Link>
        </div>
      </div>

      {/* Main Bento Grid: 12-col layout matching reference screenshot */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        {/* Left 9 columns */}
        <div className="xl:col-span-9 space-y-5">
          {/* 3 KPI Hero Cards */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {/* KPI 1: Total Orders (Monochrome Inverted Hero) */}
            <section className="nd-card-invert p-5 flex flex-col justify-between gap-4">
              <div>
                <div className="flex items-center justify-between">
                  <span className="font-mono-tech text-[11px] tracking-[0.08em] uppercase opacity-75">
                    Total Orders (30D)
                  </span>
                  <span
                    className={`font-mono-tech text-[11px] inline-flex items-center gap-0.5 ${
                      ordersDelta >= 0 ? "text-[var(--success)]" : "text-[var(--accent)]"
                    }`}
                  >
                    {ordersDelta >= 0 ? (
                      <ArrowUpRight className="w-3.5 h-3.5" strokeWidth={1.5} />
                    ) : (
                      <ArrowDownRight className="w-3.5 h-3.5" strokeWidth={1.5} />
                    )}
                    {Math.abs(ordersDelta)}%
                  </span>
                </div>
                <div className="mt-2 font-doto text-[44px] leading-none tracking-[-0.03em]">
                  {summary?.total_orders ?? 0}
                </div>
                <p className="mt-1 font-mono-tech text-[11px] opacity-65">
                  {summary?.prev_orders ?? 0} prior period · {summary?.cancelled_orders ?? 0} cancelled
                </p>
              </div>
              <HeroSparkline points={summary?.sparkline ?? []} inverted />
            </section>

            {/* KPI 2: Total Customers (AA-Compliant Monochrome + Segmented Bar) */}
            <section className="nd-card p-5 flex flex-col justify-between gap-4">
              <div>
                <div className="flex items-center justify-between">
                  <span className="label-tech">Total Customers</span>
                  <span
                    className={`font-mono-tech text-[11px] inline-flex items-center gap-0.5 ${
                      custDelta >= 0 ? "text-[var(--success)]" : "text-[var(--accent)]"
                    }`}
                  >
                    <ArrowUpRight className="w-3.5 h-3.5" strokeWidth={1.5} />
                    {Math.abs(custDelta)}%
                  </span>
                </div>
                <div className="mt-2 font-doto text-[44px] leading-none tracking-[-0.03em] text-[var(--text-display)]">
                  {summary?.total_customers ?? 0}
                </div>
                <p className="mt-1 font-mono-tech text-[11px] text-[var(--text-secondary)]">
                  {summary?.prev_customers ?? 0} active prior period
                </p>
              </div>

              <div className="space-y-2">
                <SegmentedMeter
                  value={summary?.source_split.web_pct ?? 75}
                  max={100}
                  segments={18}
                  heightClass="h-4"
                  label="Web vs Telegram order split"
                />
                <div className="flex items-center justify-between font-mono-tech text-[11px] text-[var(--text-secondary)]">
                  <span>WEB {summary?.source_split.web_pct ?? 0}%</span>
                  <span>TELEGRAM {summary?.source_split.telegram_pct ?? 0}%</span>
                </div>
              </div>
            </section>

            {/* KPI 3: Total Revenue (Dot-Matrix 7-Day Heatmap) */}
            <section className="nd-card p-5 flex flex-col justify-between gap-4">
              <div>
                <div className="flex items-center justify-between">
                  <span className="label-tech">Total Revenue</span>
                  <span
                    className={`font-mono-tech text-[11px] inline-flex items-center gap-0.5 ${
                      revDelta >= 0 ? "text-[var(--success)]" : "text-[var(--accent)]"
                    }`}
                  >
                    <ArrowUpRight className="w-3.5 h-3.5" strokeWidth={1.5} />
                    {Math.abs(revDelta)}%
                  </span>
                </div>
                <div className="mt-2 font-doto text-[40px] leading-none tracking-[-0.03em] text-[var(--text-display)]">
                  ${Math.round(summary?.total_revenue ?? 0).toLocaleString()}
                </div>
                <p className="mt-1 font-mono-tech text-[11px] text-[var(--text-secondary)]">
                  ${Math.round(summary?.prev_revenue ?? 0).toLocaleString()} prior period
                </p>
              </div>
              <DotMatrixHeatmap days={summary?.heatmap_7d ?? []} />
            </section>
          </div>

          {/* Monthly Orders Bar Chart */}
          <section className="nd-card p-5">
            <div className="flex flex-wrap items-center justify-between gap-3 mb-2">
              <div>
                <h2 className="text-base font-medium text-[var(--text-display)]">
                  Total Orders
                </h2>
                <p className="label-tech mt-0.5">MONTHLY CONFIRMED VS CANCELLED</p>
              </div>
              <div className="flex items-center gap-4 font-mono-tech text-[11px] text-[var(--text-secondary)]">
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 bg-[var(--text-display)] inline-block" aria-hidden="true" />
                  CONFIRMED
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 hatch-fill border border-[var(--border-visible)] inline-block" aria-hidden="true" />
                  CANCELLED
                </span>
              </div>
            </div>
            <MonthlyOrdersChart data={monthly} />
          </section>

          {/* Product Sales Table */}
          <section className="nd-card p-5">
            <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
              <div>
                <h2 className="text-base font-medium text-[var(--text-display)]">
                  Product Sales & Live Stock
                </h2>
                <p className="label-tech mt-0.5">
                  GO INVENTORY QUANTS × DJANGO SALES ANALYSIS
                </p>
              </div>
              <div className="inline-flex items-center gap-1 rounded-full border border-[var(--border-visible)] p-0.5">
                {(
                  [
                    ["items_sold", "SOLD"],
                    ["stock", "STOCK"],
                    ["new_price", "PRICE"],
                  ] as const
                ).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setSortBy(key)}
                    className={`h-7 px-3 rounded-full font-mono-tech text-[10px] tracking-[0.08em] ${
                      sortBy === key
                        ? "bg-[var(--text-display)] text-[var(--black)]"
                        : "text-[var(--text-secondary)]"
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left">
                <thead>
                  <tr className="border-b border-[var(--border-visible)]">
                    <th className="py-2.5 pr-4 label-tech font-normal">Item</th>
                    <th className="py-2.5 px-3 label-tech font-normal text-right">Stock</th>
                    <th className="py-2.5 px-3 label-tech font-normal text-right">Old Price</th>
                    <th className="py-2.5 px-3 label-tech font-normal text-right">Sale</th>
                    <th className="py-2.5 px-3 label-tech font-normal text-right">New Price</th>
                    <th className="py-2.5 pl-3 label-tech font-normal text-right">Items Sold</th>
                  </tr>
                </thead>
                <tbody>
                  {mergedRows.map((row) => (
                    <tr
                      key={row.sku}
                      className="border-b border-[var(--border)] last:border-b-0 hover:bg-[var(--surface-raised)] transition-colors"
                    >
                      <td className="py-3 pr-4">
                        <div className="flex items-center gap-2.5">
                          <span
                            className={`w-2 h-2 rounded-full shrink-0 ${
                              row.isLow ? "bg-[var(--accent)]" : "bg-[var(--border-visible)]"
                            }`}
                            title={row.isLow ? "Low stock alert" : "Stock healthy"}
                          />
                          <div>
                            <div className="text-sm font-medium text-[var(--text-display)]">
                              {row.name}
                            </div>
                            <div className="font-mono-tech text-[11px] text-[var(--text-secondary)]">
                              {row.sku} · {row.category}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="py-3 px-3 text-right font-mono-tech text-sm">
                        <span className={row.isLow ? "text-[var(--accent)] font-bold" : "text-[var(--text-primary)]"}>
                          {row.stock}
                        </span>
                      </td>
                      <td className="py-3 px-3 text-right font-mono-tech text-sm text-[var(--text-secondary)]">
                        ${row.oldPrice.toFixed(2)}
                      </td>
                      <td className="py-3 px-3 text-right font-mono-tech text-sm text-[var(--success)]">
                        {row.salePct > 0 ? `${row.salePct}%` : "—"}
                      </td>
                      <td className="py-3 px-3 text-right font-mono-tech text-sm text-[var(--text-display)]">
                        ${row.newPrice.toFixed(2)}
                      </td>
                      <td className="py-3 pl-3 text-right font-mono-tech text-sm text-[var(--text-display)]">
                        {row.itemsSold}
                      </td>
                    </tr>
                  ))}
                  {mergedRows.length === 0 && (
                    <tr>
                      <td colSpan={6} className="py-10 text-center font-mono-tech text-xs text-[var(--text-disabled)]">
                        [NO MATCHING PRODUCTS]
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </section>
        </div>

        {/* Right 3 columns */}
        <div className="xl:col-span-3 space-y-5">
          {/* Top Categories */}
          <section className="nd-card p-5 flex flex-col justify-between gap-5">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-medium text-[var(--text-display)]">
                Top Categories
              </h2>
              <Link href="/catalog" className="label-tech hover:text-[var(--text-display)]">
                VIEW ↗
              </Link>
            </div>
            <CategoryRadialChart data={categories} />
            <div className="grid grid-cols-3 gap-1 p-1 rounded-full border border-[var(--border-visible)]">
              {(["all", "weekly", "monthly"] as PeriodFilter[]).map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => setCatPeriod(p)}
                  className={`h-8 rounded-full font-mono-tech text-[10px] tracking-[0.06em] uppercase ${
                    catPeriod === p
                      ? "bg-[var(--text-display)] text-[var(--black)]"
                      : "text-[var(--text-secondary)]"
                  }`}
                >
                  {p === "all" ? "All Time" : p}
                </button>
              ))}
            </div>
          </section>

          {/* Sales by Country */}
          <section className="nd-card p-5 flex flex-col justify-between gap-4">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-medium text-[var(--text-display)]">
                Sales by Country
              </h2>
              <Link href="/reports" className="label-tech hover:text-[var(--text-display)]">
                REPORT ↗
              </Link>
            </div>
            <CountryBarsChart data={countries} />
            <div className="grid grid-cols-3 gap-1 p-1 rounded-full border border-[var(--border-visible)]">
              {(["all", "weekly", "monthly"] as PeriodFilter[]).map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => setCountryPeriod(p)}
                  className={`h-8 rounded-full font-mono-tech text-[10px] tracking-[0.06em] uppercase ${
                    countryPeriod === p
                      ? "bg-[var(--text-display)] text-[var(--black)]"
                      : "text-[var(--text-secondary)]"
                  }`}
                >
                  {p === "all" ? "All Time" : p}
                </button>
              ))}
            </div>
          </section>

          {/* Export Statistics CTA */}
          <a
            href="/api/proxy/reports/api/reports/export.csv"
            download="stockly-sales-report.csv"
            className="nd-btn-primary w-full justify-center"
          >
            <Download className="w-4 h-4" strokeWidth={1.5} />
            Export Statistics
          </a>
        </div>
      </div>
    </AppShell>
  );
}
