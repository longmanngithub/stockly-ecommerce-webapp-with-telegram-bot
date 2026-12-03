"use client";

import React, { Suspense, useCallback, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { Plus, RotateCcw, Search, SlidersHorizontal, Trash2, Truck } from "lucide-react";
import { AppShell } from "@/components/shell/AppShell";
import { ActionMenu } from "@/components/ui/ActionMenu";
import { PopoverSelect } from "@/components/ui/PopoverSelect";
import { SkeletonBox, SkeletonProvider } from "@/components/ui/Skeleton";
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
  type StockLot,
  type StockScrap,
  type Warehouse,
} from "@/lib/api";

function InventoryPageInner() {
  const params = useSearchParams();
  const [search, setSearch] = useState(params.get("search") || "");
  const [tab, setTab] = useState<"quants" | "pickings" | "rules" | "lots" | "scrap">("quants");
  const [loading, setLoading] = useState(true);

  const [products, setProducts] = useState<Product[]>([]);
  const [quants, setQuants] = useState<Quant[]>([]);
  const [pickings, setPickings] = useState<Picking[]>([]);
  const [rules, setRules] = useState<Orderpoint[]>([]);
  const [lots, setLots] = useState<StockLot[]>([]);
  const [scraps, setScraps] = useState<StockScrap[]>([]);
  const [warehouses, setWarehouses] = useState<Warehouse[]>([]);

  const [adjustTarget, setAdjustTarget] = useState<Quant | null>(null);
  const [newQty, setNewQty] = useState("0");
  const [adjustReason, setAdjustReason] = useState("Cycle count");

  const [ruleTarget, setRuleTarget] = useState<Orderpoint | null>(null);
  const [minQty, setMinQty] = useState("10");
  const [maxQty, setMaxQty] = useState("50");

  const [lotOpen, setLotOpen] = useState(false);
  const [lotSku, setLotSku] = useState("");
  const [lotName, setLotName] = useState("");
  const [lotQty, setLotQty] = useState("25");
  const [lotNote, setLotNote] = useState("");

  const [scrapOpen, setScrapOpen] = useState(false);
  const [scrapSku, setScrapSku] = useState("");
  const [scrapQty, setScrapQty] = useState("1");
  const [scrapReason, setScrapReason] = useState("Damaged in transit");

  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [prodRes, qRes, pRes, rRes, lotRes, scrapRes, whRes] = await Promise.all([
        api.listProducts({ per_page: 50 }),
        api.listQuants(),
        api.listPickings(),
        api.listOrderpoints(),
        api.listLots(),
        api.listScraps(),
        api.listWarehouses(),
      ]);
      setProducts(prodRes.data);
      setQuants(qRes.data);
      setPickings(pRes.data);
      setRules(rRes.data);
      setLots(lotRes.data || []);
      setScraps(scrapRes.data || []);
      setWarehouses(whRes.data || []);
      if (prodRes.data[0]) {
        if (!lotSku) setLotSku(prodRes.data[0].sku);
        if (!scrapSku) setScrapSku(prodRes.data[0].sku);
      }
    } catch (err) {
      setError(parseApiError(err, "Unable to fetch warehouse inventory"));
    } finally {
      setLoading(false);
    }
  }, [lotSku, scrapSku]);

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
    try {
      await api.adjustStock({
        sku: adjustTarget.sku,
        new_quantity: Math.max(0, Number(newQty) || 0),
        reason: adjustReason.trim() || "Cycle count",
      });
      setNotice(`[SAVED] Adjusted ${adjustTarget.sku} on-hand stock to ${newQty}`);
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
    try {
      await api.updateOrderpoint(ruleTarget.sku, {
        product_min_qty: Math.max(0, Number(minQty) || 0),
        product_max_qty: Math.max(1, Number(maxQty) || 1),
      });
      setNotice(`[SAVED] Updated reorder rule for ${ruleTarget.sku}`);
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
    try {
      await api.validatePicking(id);
      setNotice(`[VALIDATED] Transfer ${name} completed.`);
      await loadAll();
    } catch (err) {
      setError(parseApiError(err, "Transfer validation failed"));
    } finally {
      setBusy(false);
    }
  }

  async function handleReturnPicking(id: number, name: string) {
    setBusy(true);
    setError("");
    try {
      const ret = await api.returnPicking(id);
      setNotice(`[RETURNED] Created reverse picking ${ret.name} for ${name}.`);
      await loadAll();
    } catch (err) {
      setError(parseApiError(err, "Return transfer failed"));
    } finally {
      setBusy(false);
    }
  }

  async function handleReplenish(sku: string) {
    setBusy(true);
    setError("");
    try {
      const po = await api.replenishProduct(sku, { auto_confirm: true });
      setNotice(`[REPLENISHED] Created & confirmed ${po.name} for ${sku}.`);
      await loadAll();
    } catch (err) {
      setError(parseApiError(err, "Replenish failed"));
    } finally {
      setBusy(false);
    }
  }

  async function handleCreateLot(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const lot = await api.createLot({
        sku: lotSku,
        name: lotName.trim() || undefined,
        quantity: Math.max(1, Number(lotQty) || 1),
        note: lotNote.trim() || undefined,
      });
      setLotOpen(false);
      setLotName("");
      setLotNote("");
      setNotice(`[CREATED] Lot ${lot.name} registered for ${lot.sku}`);
      await loadAll();
    } catch (err) {
      setError(parseApiError(err, "Failed to register lot"));
    } finally {
      setBusy(false);
    }
  }

  async function handleCreateScrap(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const sc = await api.createScrap({
        sku: scrapSku,
        quantity: Math.max(1, Number(scrapQty) || 1),
        reason: scrapReason.trim() || "Damaged stock",
      });
      setScrapOpen(false);
      setNotice(`[SCRAPPED] ${sc.name} deducted ${sc.quantity} of ${sc.sku}`);
      await loadAll();
    } catch (err) {
      setError(parseApiError(err, "Scrap deduction failed"));
    } finally {
      setBusy(false);
    }
  }

  const lowStockCount = products.filter((p) => p.is_low_stock).length;

  return (
    <AppShell
      title="Warehouse Inventory"
      subtitle="Multi-warehouse stock quants, transfers & returns, reorder rules, lots, and scrap"
      lowStockCount={lowStockCount}
    >
      <SkeletonProvider loading={loading && quants.length === 0}>
        <div className="space-y-6">
          {notice && (
            <div className="py-2.5 border-b border-[var(--success)]/40 text-xs font-mono text-[var(--success)]">
              {notice}
            </div>
          )}
          {error && (
            <div className="py-2.5 border-b border-[var(--accent)]/40 text-xs font-mono text-[var(--accent)]">
              [ERROR: {error}]
            </div>
          )}

          {/* Warehouse Summary Strip */}
          {warehouses.length > 0 && (
            <div className="flex flex-wrap items-center gap-3 text-xs font-mono text-[var(--text-secondary)]">
              <span className="label-tech">Warehouses:</span>
              {warehouses.map((w) => (
                <span key={w.id} className="px-2.5 py-1 rounded-full border border-[var(--border-visible)] text-[var(--text-display)]">
                  {w.code} · {w.name}
                </span>
              ))}
            </div>
          )}

          {/* Controls directly on canvas */}
          <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[var(--border)]">
            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  { id: "quants", label: `Quants (${filteredQuants.length})` },
                  { id: "pickings", label: `Transfers (${filteredPickings.length})` },
                  { id: "rules", label: `Reorder (${rules.length})` },
                  { id: "lots", label: `Lots (${lots.length})` },
                  { id: "scrap", label: `Scrap (${scraps.length})` },
                ] as const
              ).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setTab(item.id)}
                  className={`h-10 px-4 rounded-full text-xs font-mono uppercase tracking-[0.06em] transition-colors ${
                    tab === item.id
                      ? "bg-[var(--surface-invert)] text-[var(--text-on-invert)]"
                      : "border border-[var(--border-visible)] text-[var(--text-secondary)] hover:text-[var(--text-display)]"
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-2 w-full sm:w-auto">
              <div className="relative flex-1 sm:w-56">
                <Search className="w-4 h-4 text-[var(--text-secondary)] absolute left-3 top-3.5" />
                <input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Filter SKU or transfer..."
                  className="h-11 w-full pl-9 pr-3 rounded-full border border-[var(--border-visible)] bg-transparent text-sm text-[var(--text-display)]"
                />
              </div>
              {tab === "lots" && (
                <button type="button" onClick={() => setLotOpen(true)} className="nd-btn-primary h-11 px-4 shrink-0">
                  <Plus className="w-4 h-4" /> New Lot
                </button>
              )}
              {tab === "scrap" && (
                <button type="button" onClick={() => setScrapOpen(true)} className="nd-btn-destructive h-11 px-4 shrink-0">
                  <Trash2 className="w-4 h-4" /> Scrap Stock
                </button>
              )}
            </div>
          </div>

          <SkeletonBox>
            {tab === "quants" && (
              <div>
                <div className="md:hidden divide-y divide-[var(--border)]">
                  {filteredQuants.map((q) => {
                    const rule = ruleMap.get(q.sku);
                    const threshold = rule?.product_min_qty ?? 10;
                    const isLow = q.available_quantity < threshold;
                    return (
                      <div key={q.id} className="py-4 space-y-2.5">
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
                              { label: "Quick Replenish", onSelect: () => handleReplenish(q.sku) },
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
                      <tr className="border-b border-[var(--border)] label-tech">
                        <th className="py-3 pr-3">SKU & Product</th>
                        <th className="py-3 px-3">Location</th>
                        <th className="py-3 px-3">On Hand</th>
                        <th className="py-3 px-3">Reserved</th>
                        <th className="py-3 px-3">Free</th>
                        <th className="py-3 px-3 w-44">Health</th>
                        <th className="py-3 pl-3 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--border)] text-sm">
                      {filteredQuants.map((q) => {
                        const rule = ruleMap.get(q.sku);
                        const threshold = rule?.product_min_qty ?? 10;
                        const isLow = q.available_quantity < threshold;
                        return (
                          <tr key={q.id} className="hover:bg-[var(--surface)]">
                            <td className="py-3.5 pr-3">
                              <div className="font-medium text-[var(--text-display)]">
                                {q.product_name}
                              </div>
                              <div className="text-[11px] font-mono text-[var(--text-secondary)]">
                                {q.sku} · Min {Math.round(threshold)}
                              </div>
                            </td>
                            <td className="py-3.5 px-3 text-xs font-mono text-[var(--text-secondary)]">
                              {q.location_name}
                            </td>
                            <td className="py-3.5 px-3 font-mono tabular-nums">{Math.round(q.quantity)}</td>
                            <td className="py-3.5 px-3 font-mono tabular-nums text-[var(--text-secondary)]">
                              {Math.round(q.reserved_quantity)}
                            </td>
                            <td className="py-3.5 px-3 font-mono font-bold tabular-nums text-[var(--text-display)]">
                              {Math.round(q.available_quantity)}
                            </td>
                            <td className="py-3.5 px-3">
                              <SegmentedMeter
                                value={q.available_quantity}
                                max={Math.max(threshold * 4, q.quantity, 40)}
                                segments={16}
                                tone={isLow ? "danger" : "good"}
                              />
                            </td>
                            <td className="py-3.5 pl-3 text-right">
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
                                  { label: "Replenish Stock", onSelect: () => handleReplenish(q.sku) },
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

            {tab === "pickings" && (
              <div className="divide-y divide-[var(--border)]">
                {filteredPickings.map((pk) => (
                  <div
                    key={pk.id}
                    className="py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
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
                    <div className="flex items-center gap-2">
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
                      {pk.state === "done" && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handleReturnPicking(pk.id, pk.name)}
                          className="nd-btn-secondary h-10 px-4 shrink-0"
                        >
                          <RotateCcw className="w-3.5 h-3.5" /> Return Stock
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}

            {tab === "rules" && (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {rules.map((r) => (
                  <div key={r.sku} className="nd-card p-4 space-y-3">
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
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setRuleTarget(r);
                          setMinQty(String(r.product_min_qty));
                          setMaxQty(String(r.product_max_qty));
                        }}
                        className="nd-btn-secondary h-9 min-h-[36px] text-[11px]"
                      >
                        <SlidersHorizontal className="w-3.5 h-3.5" /> Edit
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleReplenish(r.sku)}
                        className="nd-btn-primary h-9 min-h-[36px] text-[11px]"
                      >
                        <Truck className="w-3.5 h-3.5" /> Replenish
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {tab === "lots" && (
              <div className="divide-y divide-[var(--border)]">
                {lots.map((l) => (
                  <div key={l.id} className="py-3.5 flex items-center justify-between gap-3">
                    <div>
                      <div className="font-mono font-bold text-sm text-[var(--text-display)]">
                        {l.name}
                      </div>
                      <div className="text-xs font-mono text-[var(--text-secondary)]">
                        {l.sku} · {l.product_name} {l.note ? `· ${l.note}` : ""}
                      </div>
                    </div>
                    <span className="font-mono font-bold tabular-nums text-[var(--text-display)]">
                      {Math.round(l.quantity)} units
                    </span>
                  </div>
                ))}
              </div>
            )}

            {tab === "scrap" && (
              <div className="divide-y divide-[var(--border)]">
                {scraps.length === 0 ? (
                  <div className="py-10 text-center text-xs font-mono text-[var(--text-secondary)]">
                    [NO SCRAP ORDERS LOGGED]
                  </div>
                ) : (
                  scraps.map((s) => (
                    <div key={s.id} className="py-3.5 flex items-center justify-between gap-3">
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="font-mono font-bold text-sm text-[var(--text-display)]">
                            {s.name}
                          </span>
                          <StatusBadge value={s.state} />
                        </div>
                        <div className="text-xs font-mono text-[var(--text-secondary)]">
                          {s.sku} · {s.product_name} · Reason: {s.reason}
                        </div>
                      </div>
                      <span className="font-mono font-bold text-[var(--accent)] tabular-nums">
                        -{Math.round(s.quantity)}
                      </span>
                    </div>
                  ))
                )}
              </div>
            )}
          </SkeletonBox>
        </div>
      </SkeletonProvider>

      {/* Drawers */}
      <SlideDrawer
        open={Boolean(adjustTarget)}
        onClose={() => setAdjustTarget(null)}
        title={`Cycle Count · ${adjustTarget?.sku || ""}`}
        subtitle={adjustTarget?.product_name}
      >
        <form onSubmit={submitAdjustment} className="space-y-4">
          <div>
            <label className="label-tech block mb-1.5">Counted On-Hand Quantity</label>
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
            <label className="label-tech block mb-1.5">Audit Reason</label>
            <input
              type="text"
              required
              value={adjustReason}
              onChange={(e) => setAdjustReason(e.target.value)}
              className="h-11 w-full px-3.5 rounded-[10px] border border-[var(--border-visible)] bg-[var(--surface-raised)] text-sm text-[var(--text-display)]"
            />
          </div>
          <button type="submit" disabled={busy} className="nd-btn-primary w-full h-11 justify-center">
            {busy ? "Recording..." : "Apply Stock Adjustment"}
          </button>
        </form>
      </SlideDrawer>

      <SlideDrawer
        open={Boolean(ruleTarget)}
        onClose={() => setRuleTarget(null)}
        title={`Reorder Rule · ${ruleTarget?.sku || ""}`}
        subtitle={ruleTarget?.product_name}
      >
        <form onSubmit={submitRule} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="label-tech block mb-1.5">Minimum Qty</label>
              <input
                type="number"
                min={0}
                required
                value={minQty}
                onChange={(e) => setMinQty(e.target.value)}
                className="h-11 w-full px-3.5 rounded-[10px] border border-[var(--border-visible)] bg-[var(--surface-raised)] text-sm font-mono text-[var(--text-display)]"
              />
            </div>
            <div>
              <label className="label-tech block mb-1.5">Maximum Qty</label>
              <input
                type="number"
                min={1}
                required
                value={maxQty}
                onChange={(e) => setMaxQty(e.target.value)}
                className="h-11 w-full px-3.5 rounded-[10px] border border-[var(--border-visible)] bg-[var(--surface-raised)] text-sm font-mono text-[var(--text-display)]"
              />
            </div>
          </div>
          <button type="submit" disabled={busy} className="nd-btn-primary w-full h-11 justify-center">
            {busy ? "Saving..." : "Save Reorder Rule"}
          </button>
        </form>
      </SlideDrawer>

      <SlideDrawer
        open={lotOpen}
        onClose={() => setLotOpen(false)}
        title="Register Lot / Batch"
        subtitle="Traceability Tracking Number"
      >
        <form onSubmit={handleCreateLot} className="space-y-4">
          <div>
            <label className="label-tech block mb-1.5">Product SKU</label>
            <PopoverSelect
              value={lotSku}
              onChange={setLotSku}
              options={products.map((p) => ({ value: p.sku, label: `${p.sku} · ${p.name}` }))}
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="label-tech block mb-1.5">Lot Number</label>
              <input
                value={lotName}
                onChange={(e) => setLotName(e.target.value)}
                placeholder="LOT-2026-009"
                className="h-11 w-full px-3.5 rounded-[10px] border border-[var(--border-visible)] bg-[var(--surface-raised)] text-sm font-mono text-[var(--text-display)]"
              />
            </div>
            <div>
              <label className="label-tech block mb-1.5">Batch Qty</label>
              <input
                type="number"
                min={1}
                value={lotQty}
                onChange={(e) => setLotQty(e.target.value)}
                className="h-11 w-full px-3.5 rounded-[10px] border border-[var(--border-visible)] bg-[var(--surface-raised)] text-sm font-mono text-[var(--text-display)]"
              />
            </div>
          </div>
          <div>
            <label className="label-tech block mb-1.5">Notes</label>
            <input
              value={lotNote}
              onChange={(e) => setLotNote(e.target.value)}
              placeholder="Origin mill batch certificate"
              className="h-11 w-full px-3.5 rounded-[10px] border border-[var(--border-visible)] bg-[var(--surface-raised)] text-sm text-[var(--text-display)]"
            />
          </div>
          <button type="submit" disabled={busy} className="nd-btn-primary w-full h-11">
            Register Lot
          </button>
        </form>
      </SlideDrawer>

      <SlideDrawer
        open={scrapOpen}
        onClose={() => setScrapOpen(false)}
        title="Record Scrap Stock"
        subtitle="Deduct Damaged Stock to Virtual/Scrap"
      >
        <form onSubmit={handleCreateScrap} className="space-y-4">
          <div>
            <label className="label-tech block mb-1.5">Product SKU</label>
            <PopoverSelect
              value={scrapSku}
              onChange={setScrapSku}
              options={products.map((p) => ({
                value: p.sku,
                label: `${p.sku} · ${p.name}`,
                hint: `${Math.round(p.free_qty)} free`,
              }))}
            />
          </div>
          <div>
            <label className="label-tech block mb-1.5">Scrap Quantity</label>
            <input
              type="number"
              min={1}
              required
              value={scrapQty}
              onChange={(e) => setScrapQty(e.target.value)}
              className="h-11 w-full px-3.5 rounded-[10px] border border-[var(--border-visible)] bg-[var(--surface-raised)] text-sm font-mono text-[var(--text-display)]"
            />
          </div>
          <div>
            <label className="label-tech block mb-1.5">Scrap Reason</label>
            <input
              required
              value={scrapReason}
              onChange={(e) => setScrapReason(e.target.value)}
              className="h-11 w-full px-3.5 rounded-[10px] border border-[var(--border-visible)] bg-[var(--surface-raised)] text-sm text-[var(--text-display)]"
            />
          </div>
          <button type="submit" disabled={busy} className="nd-btn-destructive w-full h-11">
            Confirm Scrap Deduction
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
