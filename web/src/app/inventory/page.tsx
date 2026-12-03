"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Check, RefreshCw } from "lucide-react";
import { AppShell } from "@/components/shell/AppShell";
import { SegmentedMeter } from "@/components/charts/Charts";
import {
  apiFetch,
  type Orderpoint,
  type Picking,
  type Product,
  type Quant,
} from "@/lib/api";

export default function InventoryPage() {
  const [quants, setQuants] = useState<Quant[]>([]);
  const [pickings, setPickings] = useState<Picking[]>([]);
  const [orderpoints, setOrderpoints] = useState<Orderpoint[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [status, setStatus] = useState<string | null>(null);

  const [adjSku, setAdjSku] = useState("SKU-8");
  const [adjQty, setAdjQty] = useState("45");

  const [opSku, setOpSku] = useState("SKU-8");
  const [opMin, setOpMin] = useState("20");
  const [opMax, setOpMax] = useState("80");

  const load = useCallback(async () => {
    const [qRes, pkRes, opRes, prRes] = await Promise.allSettled([
      apiFetch<{ data: Quant[] }>("/api/proxy/inventory/api/v1/stock/quants"),
      apiFetch<{ data: Picking[] }>("/api/proxy/inventory/api/v1/stock/pickings"),
      apiFetch<{ data: Orderpoint[] }>("/api/proxy/inventory/api/v1/stock/orderpoints"),
      apiFetch<{ data: Product[] }>("/api/proxy/inventory/api/v1/products"),
    ]);
    if (qRes.status === "fulfilled") setQuants(qRes.value.data || []);
    if (pkRes.status === "fulfilled") setPickings(pkRes.value.data || []);
    if (opRes.status === "fulfilled") setOrderpoints(opRes.value.data || []);
    if (prRes.status === "fulfilled") setProducts(prRes.value.data || []);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const handleAdjust = async (e: React.FormEvent) => {
    e.preventDefault();
    setStatus("[ADJUSTING QUANT...]");
    try {
      await apiFetch("/api/proxy/inventory/api/v1/stock/adjustments", {
        method: "POST",
        body: JSON.stringify({ sku: adjSku, new_quantity: Number(adjQty), reason: "Manual cycle count" }),
      });
      setStatus(`[ADJUSTED ${adjSku} -> ${adjQty}]`);
      await load();
    } catch (err) {
      setStatus(`[ERROR: ${err instanceof Error ? err.message : "adjustment failed"}]`);
    }
  };

  const handleSaveOrderpoint = async (e: React.FormEvent) => {
    e.preventDefault();
    setStatus("[UPDATING ORDERPOINT...]");
    try {
      await apiFetch(`/api/proxy/inventory/api/v1/stock/orderpoints/${encodeURIComponent(opSku)}`, {
        method: "PUT",
        body: JSON.stringify({ product_min_qty: Number(opMin), product_max_qty: Number(opMax) }),
      });
      setStatus(`[SAVED ORDERPOINT ${opSku}]`);
      await load();
    } catch (err) {
      setStatus(`[ERROR: ${err instanceof Error ? err.message : "update failed"}]`);
    }
  };

  const handleValidatePicking = async (pickingId: number) => {
    setStatus(`[VALIDATING PICKING #${pickingId}...]`);
    try {
      await apiFetch(`/api/proxy/inventory/api/v1/stock/pickings/${pickingId}/validate`, {
        method: "POST",
      });
      setStatus(`[PICKING #${pickingId} DONE]`);
      await load();
    } catch (err) {
      setStatus(`[ERROR: ${err instanceof Error ? err.message : "validation failed"}]`);
    }
  };

  const lowStockOps = orderpoints.filter((o) => o.is_low_stock);

  return (
    <AppShell
      title="Warehouse Inventory"
      subtitle="ODOO STOCK.QUANT · STOCK.PICKING · STOCK.WAREHOUSE.ORDERPOINT"
      lowStockCount={lowStockOps.length}
    >
      <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
        <div className="flex items-center gap-3">
          <span className="label-tech">
            LOW-STOCK ALERTS: {lowStockOps.length}
          </span>
          {status && <span className="font-mono-tech text-xs">{status}</span>}
        </div>
        <button type="button" onClick={() => void load()} className="nd-btn-secondary !min-h-[38px] !px-4">
          <RefreshCw className="w-3.5 h-3.5" strokeWidth={1.5} />
          Refresh Ledger
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Stock Quants Ledger */}
        <section className="lg:col-span-8 space-y-5">
          <div className="nd-card p-5">
            <h2 className="text-base font-medium text-[var(--text-display)] mb-4">
              Stock Quants (`WH/Stock`)
            </h2>
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left">
                <thead>
                  <tr className="border-b border-[var(--border-visible)]">
                    <th className="py-2 pr-3 label-tech font-normal">SKU / Item</th>
                    <th className="py-2 px-3 label-tech font-normal text-right">On Hand</th>
                    <th className="py-2 px-3 label-tech font-normal text-right">Reserved</th>
                    <th className="py-2 px-3 label-tech font-normal text-right">Free</th>
                    <th className="py-2 pl-3 label-tech font-normal w-32">Reservation</th>
                  </tr>
                </thead>
                <tbody>
                  {quants.map((q) => (
                    <tr key={q.sku} className="border-b border-[var(--border)] last:border-b-0">
                      <td className="py-3 pr-3">
                        <div className="text-sm font-medium text-[var(--text-display)]">{q.product_name}</div>
                        <div className="font-mono-tech text-[11px] text-[var(--text-secondary)]">
                          {q.sku} · {q.location_name}
                        </div>
                      </td>
                      <td className="py-3 px-3 text-right font-mono-tech text-sm">{q.quantity}</td>
                      <td className="py-3 px-3 text-right font-mono-tech text-sm text-[var(--warning)]">
                        {q.reserved_quantity}
                      </td>
                      <td className="py-3 px-3 text-right font-mono-tech text-sm font-bold text-[var(--text-display)]">
                        {q.available_quantity}
                      </td>
                      <td className="py-3 pl-3">
                        <SegmentedMeter
                          value={q.available_quantity}
                          max={Math.max(q.quantity, 1)}
                          segments={10}
                          tone={q.available_quantity < 20 ? "danger" : "neutral"}
                          label={`${q.sku} available ratio`}
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Stock Pickings */}
          <div className="nd-card p-5">
            <h2 className="text-base font-medium text-[var(--text-display)] mb-4">
              Warehouse Transfers (`stock.picking`)
            </h2>
            {pickings.length === 0 ? (
              <div className="py-8 text-center font-mono-tech text-xs text-[var(--text-disabled)]">
                [NO PICKINGS YET — PLACE OR CONFIRM AN ORDER TO GENERATE WH/OUT]
              </div>
            ) : (
              <div className="space-y-3">
                {pickings.map((pk) => (
                  <div
                    key={pk.id}
                    className="p-3.5 rounded-xl border border-[var(--border)] flex flex-wrap items-center justify-between gap-3"
                  >
                    <div>
                      <div className="font-mono-tech text-xs font-bold text-[var(--text-display)]">
                        {pk.name} · ORIGIN: {pk.origin || "MANUAL"}
                      </div>
                      <div className="font-mono-tech text-[11px] text-[var(--text-secondary)] mt-0.5">
                        {pk.picking_type.toUpperCase()} ·{" "}
                        {pk.moves.map((m) => `${m.sku} × ${m.product_uom_qty}`).join(", ")}
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <span
                        className={`px-2.5 py-1 rounded-full border font-mono-tech text-[10px] uppercase ${
                          pk.state === "done"
                            ? "border-[var(--success)] text-[var(--success)]"
                            : pk.state === "cancel"
                            ? "border-[var(--accent)] text-[var(--accent)]"
                            : "border-[var(--border-visible)] text-[var(--text-primary)]"
                        }`}
                      >
                        {pk.state}
                      </span>
                      {(pk.state === "assigned" || pk.state === "confirmed") && (
                        <button
                          type="button"
                          onClick={() => void handleValidatePicking(pk.id)}
                          className="nd-btn-primary !min-h-[34px] !px-3.5 !text-[10px]"
                        >
                          <Check className="w-3.5 h-3.5" strokeWidth={1.5} />
                          Validate
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>

        {/* Right Column: Orderpoints + Adjustments */}
        <div className="lg:col-span-4 space-y-5">
          {/* Low-Stock Alerts */}
          <section className="nd-card p-5">
            <h2 className="text-base font-medium text-[var(--text-display)] mb-1">
              Reordering Rules (`orderpoint`)
            </h2>
            <p className="label-tech mb-4">ALERT WHEN FORECAST &lt; MIN QTY</p>
            <div className="space-y-2.5 mb-4">
              {orderpoints.map((op) => (
                <div
                  key={op.sku}
                  className={`p-3 rounded-lg border ${
                    op.is_low_stock
                      ? "border-[var(--accent)] bg-[var(--accent-subtle)]"
                      : "border-[var(--border)]"
                  }`}
                >
                  <div className="flex items-center justify-between font-mono-tech text-xs">
                    <span className="font-bold text-[var(--text-display)]">{op.sku}</span>
                    <span className={op.is_low_stock ? "text-[var(--accent)] font-bold" : "text-[var(--success)]"}>
                      {op.is_low_stock ? `REORDER ${op.qty_to_order}` : "HEALTHY"}
                    </span>
                  </div>
                  <div className="font-mono-tech text-[11px] text-[var(--text-secondary)] mt-1">
                    Forecast {op.qty_forecast} / Min {op.product_min_qty} / Max {op.product_max_qty}
                  </div>
                </div>
              ))}
            </div>

            <form onSubmit={handleSaveOrderpoint} className="space-y-2.5 pt-3 border-t border-[var(--border)]">
              <label className="label-tech block">Edit Threshold</label>
              <select
                aria-label="Orderpoint SKU"
                value={opSku}
                onChange={(e) => setOpSku(e.target.value)}
                className="w-full h-11 px-3 rounded-lg border border-[var(--border-visible)] bg-[var(--black)] font-mono-tech text-xs"
              >
                {products.map((p) => (
                  <option key={p.sku} value={p.sku}>
                    {p.sku} — {p.name}
                  </option>
                ))}
              </select>
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="number"
                  aria-label="Minimum quantity"
                  value={opMin}
                  onChange={(e) => setOpMin(e.target.value)}
                  placeholder="Min"
                  className="h-11 px-3 rounded-lg border border-[var(--border-visible)] bg-[var(--black)] font-mono-tech text-xs"
                />
                <input
                  type="number"
                  aria-label="Maximum quantity"
                  value={opMax}
                  onChange={(e) => setOpMax(e.target.value)}
                  placeholder="Max"
                  className="h-11 px-3 rounded-lg border border-[var(--border-visible)] bg-[var(--black)] font-mono-tech text-xs"
                />
              </div>
              <button type="submit" className="nd-btn-secondary w-full">
                Update Rule
              </button>
            </form>
          </section>

          {/* Stock Adjustment */}
          <section className="nd-card p-5">
            <h2 className="text-base font-medium text-[var(--text-display)] mb-3">
              Cycle Count Adjustment
            </h2>
            <form onSubmit={handleAdjust} className="space-y-3">
              <select
                aria-label="Adjustment SKU"
                value={adjSku}
                onChange={(e) => setAdjSku(e.target.value)}
                className="w-full h-11 px-3 rounded-lg border border-[var(--border-visible)] bg-[var(--black)] font-mono-tech text-xs"
              >
                {products.map((p) => (
                  <option key={p.sku} value={p.sku}>
                    {p.sku} — {p.name} (OnHand: {p.qty_available})
                  </option>
                ))}
              </select>
              <input
                type="number"
                aria-label="New on-hand quantity"
                min={0}
                value={adjQty}
                onChange={(e) => setAdjQty(e.target.value)}
                className="w-full h-11 px-3 rounded-lg border border-[var(--border-visible)] bg-[var(--black)] font-mono-tech text-xs"
              />
              <button type="submit" className="nd-btn-primary w-full">
                Apply On-Hand Count
              </button>
            </form>
          </section>
        </div>
      </div>
    </AppShell>
  );
}
