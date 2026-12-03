"use client";

import React, { Suspense, useCallback, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { Search, SlidersHorizontal } from "lucide-react";
import { AppShell } from "@/components/shell/AppShell";
import { ActionMenu } from "@/components/ui/ActionMenu";
import { SlideDrawer } from "@/components/ui/SlideDrawer";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { SegmentedMeter } from "@/components/charts/Charts";
import {
  api,
  parseApiError,
  type Orderpoint,
  type Picking,
  type Product,
  type Quant,
} from "@/lib/api";

function InventoryPageInner() {
  const params = useSearchParams();
  const [search, setSearch] = useState(params.get("search") || "");
  const [tab, setTab] = useState<"quants" | "pickings" | "rules">("quants");
  const [products, setProducts] = useState<Product[]>([]);
  const [quants, setQuants] = useState<Quant[]>([]);
  const [pickings, setPickings] = useState<Picking[]>([]);
  const [rules, setRules] = useState<Orderpoint[]>([]);

  const [adjustTarget, setAdjustTarget] = useState<Quant | null>(null);
  const [newQty, setNewQty] = useState("0");
  const [adjustReason, setAdjustReason] = useState("Cycle count");

  const [ruleTarget, setRuleTarget] = useState<Orderpoint | null>(null);
  const [minQty, setMinQty] = useState("10");
  const [maxQty, setMaxQty] = useState("50");

  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");

  const loadAll = useCallback(async () => {
    setError("");
    try {
      const [prodRes, qRes, pRes, rRes] = await Promise.all([
        api.listProducts({ per_page: 50 }),
        api.listQuants(),
        api.listPickings(),
        api.listOrderpoints(),
      ]);
      setProducts(prodRes.data);
      setQuants(qRes.data);
      setPickings(pRes.data);
      setRules(rRes.data);
    } catch (err) {
      setError(parseApiError(err, "Unable to fetch warehouse inventory"));
    }
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const ruleMap = new Map(rules.map((r) => [r.sku, r]));
  const qLower = search.trim().toLowerCase();

  const filteredQuants = quants.filter((q) =>
    qLower
      ? q.sku.toLowerCase().includes(qLower) ||
        q.product_name.toLowerCase().includes(qLower) ||
        q.location_name.toLowerCase().includes(qLower)
      : true
  );

  const filteredPickings = pickings.filter((p) =>
    qLower
      ? p.name.toLowerCase().includes(qLower) ||
        p.origin.toLowerCase().includes(qLower)
      : true
  );

  async function submitAdjustment(e: React.FormEvent) {
    e.preventDefault();
    if (!adjustTarget) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await api.adjustStock({
        sku: adjustTarget.sku,
        new_quantity: Math.max(0, Number(newQty) || 0),
        reason: adjustReason.trim() || "Cycle count",
      });
      setNotice(`Adjusted on-hand stock for ${adjustTarget.sku} to ${newQty}.`);
      setAdjustTarget(null);
      await loadAll();
    } catch (err) {
      setError(parseApiError(err, "Stock adjustment failed"));
    } finally {
      setBusy(false);
    }
  }

  async function submitRule(e: React.FormEvent) {
    e.preventDefault();
    if (!ruleTarget) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await api.updateOrderpoint(ruleTarget.sku, {
        product_min_qty: Math.max(0, Number(minQty) || 0),
        product_max_qty: Math.max(1, Number(maxQty) || 1),
      });
      setNotice(`Updated reorder thresholds for ${ruleTarget.sku}.`);
      setRuleTarget(null);
      await loadAll();
    } catch (err) {
      setError(parseApiError(err, "Failed to update reorder rule"));
    } finally {
      setBusy(false);
    }
  }

  async function handleValidatePicking(id: number, name: string) {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await api.validatePicking(id);
      setNotice(`Validated transfer ${name}.`);
      await loadAll();
    } catch (err) {
      setError(parseApiError(err, "Transfer validation failed"));
    } finally {
      setBusy(false);
    }
  }

  const lowStockCount = products.filter((p) => p.is_low_stock).length;

  return (
    <AppShell
      title="Warehouse Inventory"
      subtitle="Live stock quants, transfer pickings, cycle counts, and automated reorder points"
      lowStockCount={lowStockCount}
    >
      <div className="space-y-4">
        {notice && (
          <div className="nd-card p-3.5 border-[var(--success)] text-xs font-mono text-[var(--success)]">
            {notice}
          </div>
        )}
        {error && (
          <div className="nd-card p-3.5 border-[var(--accent)] text-xs font-mono text-[var(--accent)]">
            {error}
          </div>
        )}

        {/* Controls */}
        <div className="nd-card p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { id: "quants", label: `Stock Quants (${filteredQuants.length})` },
                { id: "pickings", label: `Transfers (${filteredPickings.length})` },
                { id: "rules", label: `Reorder Rules (${rules.length})` },
              ] as const
            ).map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`h-10 px-4 rounded-full text-xs font-mono uppercase tracking-[0.06em] transition-colors ${
                  tab === item.id
                    ? "bg-[var(--surface-invert)] text-[var(--text-on-invert)]"
                    : "border border-[var(--border)] text-[var(--text-secondary)] hover:text-[var(--text-display)]"
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>

          <div className="relative w-full sm:w-64">
            <Search className="w-4 h-4 text-[var(--text-secondary)] absolute left-3 top-3.5" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Filter SKU, product, picking..."
              className="h-11 w-full pl-9 pr-3 rounded-[10px] border border-[var(--border-visible)] bg-[var(--surface-raised)] text-sm text-[var(--text-display)]"
            />
          </div>
        </div>

        {/* Stock Quants View */}
        {tab === "quants" && (
          <div className="nd-card p-5">
            <div className="md:hidden space-y-2.5">
              {filteredQuants.map((q) => {
                const rule = ruleMap.get(q.sku);
                const threshold = rule?.product_min_qty ?? 10;
                const isLow = q.available_quantity < threshold;
                return (
                  <div
                    key={q.id}
                    className="p-3.5 rounded-[12px] border border-[var(--border)] bg-[var(--surface-raised)] space-y-2.5"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="text-sm font-medium text-[var(--text-display)]">
                          {q.product_name}
                        </div>
                        <div className="text-[11px] font-mono text-[var(--text-secondary)]">
                          {q.sku} · {q.location_name}
                        </div>
                      </div>
                      <ActionMenu
                        label={`Actions for ${q.sku}`}
                        items={[
                          {
                            label: "Cycle Count Adjust",
                            onSelect: () => {
                              setAdjustTarget(q);
                              setNewQty(String(Math.round(q.quantity)));
                            },
                          },
                          ...(rule
                            ? [
                                {
                                  label: "Edit Reorder Rule",
                                  onSelect: () => {
                                    setRuleTarget(rule);
                                    setMinQty(String(rule.product_min_qty));
                                    setMaxQty(String(rule.product_max_qty));
                                  },
                                },
                              ]
                            : []),
                        ]}
                      />
                    </div>
                    <SegmentedMeter
                      value={q.available_quantity}
                      max={Math.max(threshold * 4, q.quantity, 40)}
                      segments={16}
                      tone={isLow ? "danger" : "good"}
                    />
                    <div className="flex items-center justify-between text-xs font-mono text-[var(--text-secondary)]">
                      <span>On hand: {Math.round(q.quantity)}</span>
                      <span>Reserved: {Math.round(q.reserved_quantity)}</span>
                      <span className="font-bold text-[var(--text-display)]">
                        Free: {Math.round(q.available_quantity)}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-[var(--border)] text-[10px] font-mono uppercase tracking-[0.08em] text-[var(--text-secondary)]">
                    <th className="py-2.5 pr-3">SKU & Product</th>
                    <th className="py-2.5 px-3">Location</th>
                    <th className="py-2.5 px-3">On Hand</th>
                    <th className="py-2.5 px-3">Reserved</th>
                    <th className="py-2.5 px-3">Free</th>
                    <th className="py-2.5 px-3 w-44">Health</th>
                    <th className="py-2.5 pl-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border)] text-sm">
                  {filteredQuants.map((q) => {
                    const rule = ruleMap.get(q.sku);
                    const threshold = rule?.product_min_qty ?? 10;
                    const isLow = q.available_quantity < threshold;
                    return (
                      <tr key={q.id} className="hover:bg-[var(--surface-raised)]">
                        <td className="py-3 pr-3">
                          <div className="font-medium text-[var(--text-display)]">
                            {q.product_name}
                          </div>
                          <div className="text-[11px] font-mono text-[var(--text-secondary)]">
                            {q.sku} · Min {Math.round(threshold)}
                          </div>
                        </td>
                        <td className="py-3 px-3 text-xs font-mono text-[var(--text-secondary)]">
                          {q.location_name}
                        </td>
                        <td className="py-3 px-3 font-mono tabular-nums">
                          {Math.round(q.quantity)}
                        </td>
                        <td className="py-3 px-3 font-mono tabular-nums text-[var(--text-secondary)]">
                          {Math.round(q.reserved_quantity)}
                        </td>
                        <td className="py-3 px-3 font-mono font-bold tabular-nums text-[var(--text-display)]">
                          {Math.round(q.available_quantity)}
                        </td>
                        <td className="py-3 px-3">
                          <SegmentedMeter
                            value={q.available_quantity}
                            max={Math.max(threshold * 4, q.quantity, 40)}
                            segments={16}
                            tone={isLow ? "danger" : "good"}
                          />
                        </td>
                        <td className="py-3 pl-3 text-right">
                          <ActionMenu
                            label={`Actions for ${q.sku}`}
                            items={[
                              {
                                label: "Cycle Count Adjust",
                                onSelect: () => {
                                  setAdjustTarget(q);
                                  setNewQty(String(Math.round(q.quantity)));
                                },
                              },
                              ...(rule
                                ? [
                                    {
                                      label: "Edit Reorder Rule",
                                      onSelect: () => {
                                        setRuleTarget(rule);
                                        setMinQty(String(rule.product_min_qty));
                                        setMaxQty(String(rule.product_max_qty));
                                      },
                                    },
                                  ]
                                : []),
                            ]}
                          />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* Transfers / Pickings */}
        {tab === "pickings" && (
          <div className="nd-card p-5 space-y-3">
            {filteredPickings.map((pk) => (
              <div
                key={pk.id}
                className="p-4 rounded-[12px] border border-[var(--border)] bg-[var(--surface-raised)] flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="space-y-1">
                  <div className="flex items-center gap-2.5">
                    <span className="font-mono font-bold text-sm text-[var(--text-display)]">
                      {pk.name}
                    </span>
                    <StatusBadge value={pk.state} />
                  </div>
                  <div className="text-xs font-mono text-[var(--text-secondary)]">
                    Origin {pk.origin || "Manual"} · {pk.picking_type} ·{" "}
                    {pk.moves.map((m) => `${m.sku} x${m.product_uom_qty}`).join(", ")}
                  </div>
                </div>
                {pk.state === "assigned" && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => handleValidatePicking(pk.id, pk.name)}
                    className="nd-btn-primary h-10 px-4 shrink-0"
                  >
                    Validate Transfer
                  </button>
                )}
              </div>
            ))}
          </div>
        )}

        {/* Reorder Rules */}
        {tab === "rules" && (
          <div className="nd-card p-5 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
            {rules.map((r) => (
              <div
                key={r.sku}
                className="p-4 rounded-[12px] border border-[var(--border)] bg-[var(--surface-raised)] space-y-3"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="text-sm font-medium text-[var(--text-display)]">
                      {r.product_name}
                    </div>
                    <div className="text-[11px] font-mono text-[var(--text-secondary)]">
                      {r.sku}
                    </div>
                  </div>
                  {r.is_low_stock ? (
                    <StatusBadge value="low" label="Reorder Due" />
                  ) : (
                    <StatusBadge value="sale" label="Optimal" />
                  )}
                </div>
                <div className="flex items-center justify-between text-xs font-mono text-[var(--text-secondary)]">
                  <span>Min: {Math.round(r.product_min_qty)}</span>
                  <span>Max: {Math.round(r.product_max_qty)}</span>
                  <span>Forecast: {Math.round(r.qty_forecast)}</span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setRuleTarget(r);
                    setMinQty(String(r.product_min_qty));
                    setMaxQty(String(r.product_max_qty));
                  }}
                  className="nd-btn-secondary w-full h-10 justify-center gap-2"
                >
                  <SlidersHorizontal className="w-3.5 h-3.5" /> Edit Thresholds
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Adjust Stock Drawer */}
      <SlideDrawer
        open={Boolean(adjustTarget)}
        onClose={() => setAdjustTarget(null)}
        title={`Cycle Count · ${adjustTarget?.sku || ""}`}
        subtitle={adjustTarget?.product_name}
      >
        <form onSubmit={submitAdjustment} className="space-y-4">
          <div>
            <label className="block text-[11px] font-mono uppercase tracking-[0.08em] text-[var(--text-secondary)] mb-1.5">
              Counted On-Hand Quantity
            </label>
            <input
              type="number"
              min={0}
              required
              value={newQty}
              onChange={(e) => setNewQty(e.target.value)}
              className="h-11 w-full px-3.5 rounded-[10px] border border-[var(--border-visible)] bg-[var(--surface-raised)] text-sm font-mono tabular-nums text-[var(--text-display)]"
            />
          </div>
          <div>
            <label className="block text-[11px] font-mono uppercase tracking-[0.08em] text-[var(--text-secondary)] mb-1.5">
              Audit Reason
            </label>
            <input
              type="text"
              required
              value={adjustReason}
              onChange={(e) => setAdjustReason(e.target.value)}
              className="h-11 w-full px-3.5 rounded-[10px] border border-[var(--border-visible)] bg-[var(--surface-raised)] text-sm text-[var(--text-display)]"
            />
          </div>
          <button
            type="submit"
            disabled={busy}
            className="nd-btn-primary w-full h-11 justify-center"
          >
            {busy ? "Recording..." : "Apply Stock Adjustment"}
          </button>
        </form>
      </SlideDrawer>

      {/* Edit Reorder Rule Drawer */}
      <SlideDrawer
        open={Boolean(ruleTarget)}
        onClose={() => setRuleTarget(null)}
        title={`Reorder Rule · ${ruleTarget?.sku || ""}`}
        subtitle={ruleTarget?.product_name}
      >
        <form onSubmit={submitRule} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-mono uppercase tracking-[0.08em] text-[var(--text-secondary)] mb-1.5">
                Minimum Qty
              </label>
              <input
                type="number"
                min={0}
                required
                value={minQty}
                onChange={(e) => setMinQty(e.target.value)}
                className="h-11 w-full px-3.5 rounded-[10px] border border-[var(--border-visible)] bg-[var(--surface-raised)] text-sm font-mono tabular-nums text-[var(--text-display)]"
              />
            </div>
            <div>
              <label className="block text-[11px] font-mono uppercase tracking-[0.08em] text-[var(--text-secondary)] mb-1.5">
                Maximum Qty
              </label>
              <input
                type="number"
                min={1}
                required
                value={maxQty}
                onChange={(e) => setMaxQty(e.target.value)}
                className="h-11 w-full px-3.5 rounded-[10px] border border-[var(--border-visible)] bg-[var(--surface-raised)] text-sm font-mono tabular-nums text-[var(--text-display)]"
              />
            </div>
          </div>
          <button
            type="submit"
            disabled={busy}
            className="nd-btn-primary w-full h-11 justify-center"
          >
            {busy ? "Saving..." : "Save Reorder Rule"}
          </button>
        </form>
      </SlideDrawer>
    </AppShell>
  );
}

export default function InventoryPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-[var(--black)]" />}>
      <InventoryPageInner />
    </Suspense>
  );
}
