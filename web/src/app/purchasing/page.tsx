"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Plus, RefreshCw, Search, Truck } from "lucide-react";
import { AppShell } from "@/components/shell/AppShell";
import { ActionMenu } from "@/components/ui/ActionMenu";
import { PopoverSelect } from "@/components/ui/PopoverSelect";
import { SkeletonBox, SkeletonProvider } from "@/components/ui/Skeleton";
import { SlideDrawer } from "@/components/ui/SlideDrawer";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { ToggleSwitch } from "@/components/ui/ToggleSwitch";
import {
  api,
  parseApiError,
  type Orderpoint,
  type Product,
  type PurchaseOrder,
  type Supplier,
} from "@/lib/api";

const TEMPLATE_POS: PurchaseOrder[] = Array.from({ length: 4 }).map((_, i) => ({
  id: -(i + 1),
  name: `PO0000${i + 1}`,
  supplier_id: 1,
  supplier_name: "Atelier Textile Mill",
  warehouse_id: 1,
  warehouse_code: "WH",
  state: "purchase",
  amount_total: 1200,
  currency: "USD",
  expected_date: "",
  lines: [],
  created_at: "",
}));

export default function PurchasingPage() {
  const [tab, setTab] = useState<"replenish" | "pos" | "suppliers">("replenish");
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [poStatusFilter, setPoStatusFilter] = useState("");

  const [orderpoints, setOrderpoints] = useState<Orderpoint[]>([]);
  const [purchaseOrders, setPurchaseOrders] = useState<PurchaseOrder[]>([]);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [products, setProducts] = useState<Product[]>([]);

  const [createPoOpen, setCreatePoOpen] = useState(false);
  const [poSupplierId, setPoSupplierId] = useState("");
  const [poSku, setPoSku] = useState("");
  const [poQty, setPoQty] = useState("25");
  const [poAutoConfirm, setPoAutoConfirm] = useState(true);

  const [createSupOpen, setCreateSupOpen] = useState(false);
  const [supName, setSupName] = useState("");
  const [supCode, setSupCode] = useState("");
  const [supEmail, setSupEmail] = useState("");
  const [supCity, setSupCity] = useState("");
  const [supCountry, setSupCountry] = useState("US");
  const [supLeadDays, setSupLeadDays] = useState("5");

  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [opRes, poRes, supRes, prodRes] = await Promise.all([
        api.listOrderpoints(false),
        api.listPurchaseOrders(poStatusFilter || undefined),
        api.listSuppliers(search.trim() || undefined),
        api.listProducts({ per_page: 50 }),
      ]);
      setOrderpoints(opRes.data || []);
      setPurchaseOrders(poRes.data || []);
      setSuppliers(supRes.data || []);
      setProducts(prodRes.data || []);
      if (supRes.data[0] && !poSupplierId) setPoSupplierId(String(supRes.data[0].id));
      if (prodRes.data[0] && !poSku) setPoSku(prodRes.data[0].sku);
    } catch (err) {
      setError(parseApiError(err, "Unable to load purchasing & replenishment workspace"));
    } finally {
      setLoading(false);
    }
  }, [poStatusFilter, search, poSupplierId, poSku]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  async function handleAutoReplenish() {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const res = await api.runAutoReplenishment();
      setNotice(
        res.items_ordered > 0
          ? `[REPLENISHED] Generated ${res.purchase_orders.length} Purchase Order(s) across ${res.items_ordered} low-stock SKU(s).`
          : "[OK] All orderpoints are currently above minimum thresholds."
      );
      setTab("pos");
      await loadAll();
    } catch (err) {
      setError(parseApiError(err, "Auto-replenishment failed"));
    } finally {
      setBusy(false);
    }
  }

  async function handleReplenishOne(sku: string) {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const po = await api.replenishProduct(sku, { auto_confirm: true });
      setNotice(`[ORDERED] Created & confirmed ${po.name} for ${sku} ($${po.amount_total.toFixed(2)}).`);
      await loadAll();
    } catch (err) {
      setError(parseApiError(err, "Replenishment failed"));
    } finally {
      setBusy(false);
    }
  }

  async function handlePoAction(id: number, action: "confirm" | "receive" | "cancel") {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const updated =
        action === "confirm"
          ? await api.confirmPurchaseOrder(id)
          : action === "receive"
          ? await api.receivePurchaseOrder(id)
          : await api.cancelPurchaseOrder(id);
      setNotice(`[SAVED] ${updated.name} -> ${updated.state.toUpperCase()}`);
      await loadAll();
    } catch (err) {
      setError(parseApiError(err, `Failed to ${action} PO`));
    } finally {
      setBusy(false);
    }
  }

  async function handleCreatePo(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const created = await api.createPurchaseOrder({
        supplier_id: Number(poSupplierId),
        auto_confirm: poAutoConfirm,
        lines: [{ sku: poSku, quantity: Math.max(1, Number(poQty) || 1) }],
      });
      setCreatePoOpen(false);
      setNotice(`[CREATED] Purchase Order ${created.name}`);
      setTab("pos");
      await loadAll();
    } catch (err) {
      setError(parseApiError(err, "Failed to create Purchase Order"));
    } finally {
      setBusy(false);
    }
  }

  async function handleCreateSupplier(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const created = await api.createSupplier({
        name: supName.trim(),
        code: supCode.trim() || undefined,
        email: supEmail.trim(),
        city: supCity.trim(),
        country_code: supCountry.trim().toUpperCase(),
        lead_time_days: Math.max(1, Number(supLeadDays) || 5),
      });
      setCreateSupOpen(false);
      setSupName("");
      setSupCode("");
      setSupEmail("");
      setSupCity("");
      setNotice(`[CREATED] Supplier ${created.name} (${created.code})`);
      await loadAll();
    } catch (err) {
      setError(parseApiError(err, "Failed to create supplier"));
    } finally {
      setBusy(false);
    }
  }

  const lowOps = orderpoints.filter((op) => op.is_low_stock);
  const lowStockCount = products.filter((p) => p.is_low_stock).length;
  const visiblePOs = loading && purchaseOrders.length === 0 ? TEMPLATE_POS : purchaseOrders;

  return (
    <AppShell
      title="Procurement & Supply"
      subtitle="Auto-replenishment orderpoints, purchase orders, receipts, and supplier pricelists"
      lowStockCount={lowStockCount}
    >
      <SkeletonProvider loading={loading && orderpoints.length === 0 && suppliers.length === 0}>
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

          {/* Hero Metrics Row — only telemetry KPIs carry surface/invert weight */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="rounded-[16px] p-5 bg-[var(--surface-invert)] text-[var(--text-on-invert)]">
              <div className="text-[11px] font-mono uppercase tracking-[0.08em] opacity-70">
                Replenishment Needed
              </div>
              <div className="font-doto text-4xl font-bold mt-2 tabular-nums">
                {lowOps.length}
              </div>
              <div className="text-xs font-mono opacity-75 mt-2">
                SKUs below orderpoint min threshold
              </div>
            </div>
            <div className="nd-card p-5">
              <div className="label-tech">Open Purchase Orders</div>
              <div className="font-doto text-4xl font-bold text-[var(--text-display)] mt-2 tabular-nums">
                {purchaseOrders.filter((p) => p.state !== "done" && p.state !== "cancel").length}
              </div>
              <div className="text-xs font-mono text-[var(--text-secondary)] mt-2">
                Draft RFQs & pending warehouse receipts
              </div>
            </div>
            <div className="nd-card p-5">
              <div className="label-tech">Active Suppliers</div>
              <div className="font-doto text-4xl font-bold text-[var(--text-display)] mt-2 tabular-nums">
                {suppliers.length}
              </div>
              <div className="text-xs font-mono text-[var(--text-secondary)] mt-2">
                Verified vendor accounts with lead times
              </div>
            </div>
          </div>

          {/* Flat Filter & Navigation Strip (ZERO unnecessary container background) */}
          <div className="flex flex-wrap items-center justify-between gap-3 py-2 border-b border-[var(--border)]">
            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  { id: "replenish", label: `Replenishment (${orderpoints.length})` },
                  { id: "pos", label: `Purchase Orders (${purchaseOrders.length})` },
                  { id: "suppliers", label: `Suppliers (${suppliers.length})` },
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

            <div className="flex flex-wrap items-center gap-2">
              {tab === "replenish" && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleAutoReplenish}
                  className="nd-btn-primary h-10 px-4"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${busy ? "animate-spin" : ""}`} />
                  Run Auto-Replenishment
                </button>
              )}
              {tab === "pos" && (
                <>
                  <PopoverSelect
                    value={poStatusFilter}
                    onChange={setPoStatusFilter}
                    className="w-36"
                    options={[
                      { value: "", label: "All States" },
                      { value: "draft", label: "Draft RFQ" },
                      { value: "purchase", label: "Incoming" },
                      { value: "done", label: "Received" },
                    ]}
                  />
                  <button
                    type="button"
                    onClick={() => setCreatePoOpen(true)}
                    className="nd-btn-primary h-10 px-4"
                  >
                    <Plus className="w-4 h-4" /> New RFQ / PO
                  </button>
                </>
              )}
              {tab === "suppliers" && (
                <>
                  <div className="relative w-48">
                    <Search className="w-4 h-4 text-[var(--text-secondary)] absolute left-3 top-3" />
                    <input
                      value={search}
                      onChange={(e) => setSearch(e.target.value)}
                      placeholder="Filter supplier..."
                      className="h-10 w-full pl-9 pr-3 rounded-full border border-[var(--border-visible)] bg-transparent text-xs text-[var(--text-display)]"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => setCreateSupOpen(true)}
                    className="nd-btn-primary h-10 px-4"
                  >
                    <Plus className="w-4 h-4" /> Add Supplier
                  </button>
                </>
              )}
            </div>
          </div>

          {/* Tab 1: Replenishment Queue */}
          {tab === "replenish" && (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-[var(--border)] label-tech">
                    <th className="py-3 pr-3">SKU & Product</th>
                    <th className="py-3 px-3">On Hand</th>
                    <th className="py-3 px-3">Forecast</th>
                    <th className="py-3 px-3">Min / Max</th>
                    <th className="py-3 px-3">To Order</th>
                    <th className="py-3 px-3">Status</th>
                    <th className="py-3 pl-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border)] text-sm">
                  {orderpoints.map((op) => (
                    <tr key={op.sku}>
                      <td className="py-3.5 pr-3">
                        <div className="font-medium text-[var(--text-display)]">
                          {op.product_name}
                        </div>
                        <div className="text-[11px] font-mono text-[var(--text-secondary)]">
                          {op.sku}
                        </div>
                      </td>
                      <td className="py-3.5 px-3 font-mono tabular-nums">{Math.round(op.qty_on_hand)}</td>
                      <td className="py-3.5 px-3 font-mono tabular-nums">{Math.round(op.qty_forecast)}</td>
                      <td className="py-3.5 px-3 font-mono text-xs text-[var(--text-secondary)] tabular-nums">
                        {Math.round(op.product_min_qty)} / {Math.round(op.product_max_qty)}
                      </td>
                      <td className="py-3.5 px-3 font-mono font-bold tabular-nums text-[var(--text-display)]">
                        {Math.round(op.qty_to_order)}
                      </td>
                      <td className="py-3.5 px-3">
                        <StatusBadge
                          value={op.is_low_stock ? "low" : "sale"}
                          label={op.is_low_stock ? "Reorder Due" : "Healthy"}
                        />
                      </td>
                      <td className="py-3.5 pl-3 text-right">
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handleReplenishOne(op.sku)}
                          className="nd-btn-secondary h-9 min-h-[36px] px-3 text-[11px]"
                        >
                          <Truck className="w-3.5 h-3.5" /> Replenish Now
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {/* Tab 2: Purchase Orders */}
          {tab === "pos" && (
            <SkeletonBox className="divide-y divide-[var(--border)]">
              {visiblePOs.length === 0 ? (
                <div className="py-12 text-center text-xs font-mono text-[var(--text-secondary)]">
                  [NO PURCHASE ORDERS — CREATE AN RFQ OR RUN AUTO-REPLENISHMENT]
                </div>
              ) : (
                visiblePOs.map((po) => (
                  <div
                    key={po.id}
                    className="py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="space-y-1">
                      <div className="flex items-center gap-2.5">
                        <span className="font-mono font-bold text-sm text-[var(--text-display)]">
                          {po.name}
                        </span>
                        <StatusBadge value={po.state} />
                        {po.receipt_ref && (
                          <span className="text-[11px] font-mono text-[var(--text-secondary)]">
                            Receipt: {po.receipt_ref}
                          </span>
                        )}
                      </div>
                      <div className="text-xs font-mono text-[var(--text-secondary)]">
                        {po.supplier_name} · {po.warehouse_code} ·{" "}
                        {po.lines.map((l) => `${l.sku} x${Math.round(l.quantity)}`).join(", ")}
                      </div>
                    </div>

                    <div className="flex items-center justify-between sm:justify-end gap-3">
                      <span className="font-mono font-bold tabular-nums text-[var(--text-display)]">
                        ${po.amount_total.toFixed(2)}
                      </span>
                      <ActionMenu
                        label={`Actions for ${po.name}`}
                        items={[
                          {
                            label: "Confirm PO & Create Receipt",
                            disabled: po.state !== "draft" && po.state !== "sent",
                            onSelect: () => handlePoAction(po.id, "confirm"),
                          },
                          {
                            label: "Receive Stock into Warehouse",
                            disabled: po.state !== "purchase",
                            onSelect: () => handlePoAction(po.id, "receive"),
                          },
                          {
                            label: "Cancel PO",
                            tone: "danger",
                            disabled: po.state === "done" || po.state === "cancel",
                            onSelect: () => handlePoAction(po.id, "cancel"),
                          },
                        ]}
                      />
                    </div>
                  </div>
                ))
              )}
            </SkeletonBox>
          )}

          {/* Tab 3: Suppliers Directory */}
          {tab === "suppliers" && (
            <div className="divide-y divide-[var(--border)]">
              {suppliers.map((sup) => (
                <div
                  key={sup.id}
                  className="py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <span className="font-medium text-[var(--text-display)]">{sup.name}</span>
                      <span className="text-[11px] font-mono text-[var(--text-secondary)]">
                        {sup.code}
                      </span>
                    </div>
                    <div className="text-xs font-mono text-[var(--text-secondary)]">
                      {sup.city} ({sup.country_code}) · {sup.email} · Lead {sup.lead_time_days}d
                    </div>
                  </div>
                  <div className="flex items-center gap-3 text-xs font-mono text-[var(--text-primary)]">
                    <span>{sup.sku_count ?? 0} linked SKUs</span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </SkeletonProvider>

      {/* New Purchase Order Drawer */}
      <SlideDrawer
        open={createPoOpen}
        onClose={() => setCreatePoOpen(false)}
        title="New Request for Quotation"
        subtitle="Create Purchase Order & Incoming Receipt"
      >
        <form onSubmit={handleCreatePo} className="space-y-4">
          <div>
            <label className="label-tech block mb-1.5">Vendor / Supplier</label>
            <PopoverSelect
              value={poSupplierId}
              onChange={setPoSupplierId}
              options={suppliers.map((s) => ({
                value: String(s.id),
                label: s.name,
                hint: `${s.code} · Lead ${s.lead_time_days}d`,
              }))}
            />
          </div>
          <div>
            <label className="label-tech block mb-1.5">Product SKU</label>
            <PopoverSelect
              value={poSku}
              onChange={setPoSku}
              options={products.map((p) => ({
                value: p.sku,
                label: `${p.sku} · ${p.name}`,
                hint: `Cost $${p.standard_price.toFixed(2)}`,
              }))}
            />
          </div>
          <div>
            <label className="label-tech block mb-1.5">Order Quantity</label>
            <input
              type="number"
              min={1}
              required
              value={poQty}
              onChange={(e) => setPoQty(e.target.value)}
              className="h-11 w-full px-3.5 rounded-[10px] border border-[var(--border-visible)] bg-[var(--surface-raised)] text-sm font-mono text-[var(--text-display)]"
            />
          </div>
          <ToggleSwitch
            checked={poAutoConfirm}
            onChange={setPoAutoConfirm}
            label="Confirm immediately"
            hint="Generates incoming warehouse receipt (WH/IN) upon creation"
          />
          <button type="submit" disabled={busy} className="nd-btn-primary w-full h-11">
            {busy ? "Creating..." : "Create Purchase Order"}
          </button>
        </form>
      </SlideDrawer>

      {/* Add Supplier Drawer */}
      <SlideDrawer
        open={createSupOpen}
        onClose={() => setCreateSupOpen(false)}
        title="Add Supplier"
        subtitle="Create Vendor & Lead Time Profile"
      >
        <form onSubmit={handleCreateSupplier} className="space-y-4">
          <div>
            <label className="label-tech block mb-1.5">Vendor Name</label>
            <input
              required
              value={supName}
              onChange={(e) => setSupName(e.target.value)}
              placeholder="Seoul Knitwear Mill"
              className="h-11 w-full px-3.5 rounded-[10px] border border-[var(--border-visible)] bg-[var(--surface-raised)] text-sm text-[var(--text-display)]"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="label-tech block mb-1.5">Code (Optional)</label>
              <input
                value={supCode}
                onChange={(e) => setSupCode(e.target.value)}
                placeholder="SUP-SKM"
                className="h-11 w-full px-3.5 rounded-[10px] border border-[var(--border-visible)] bg-[var(--surface-raised)] text-sm font-mono uppercase text-[var(--text-display)]"
              />
            </div>
            <div>
              <label className="label-tech block mb-1.5">Lead Time (Days)</label>
              <input
                type="number"
                min={1}
                value={supLeadDays}
                onChange={(e) => setSupLeadDays(e.target.value)}
                className="h-11 w-full px-3.5 rounded-[10px] border border-[var(--border-visible)] bg-[var(--surface-raised)] text-sm font-mono text-[var(--text-display)]"
              />
            </div>
          </div>
          <div>
            <label className="label-tech block mb-1.5">Order Email</label>
            <input
              type="email"
              value={supEmail}
              onChange={(e) => setSupEmail(e.target.value)}
              placeholder="orders@supplier.com"
              className="h-11 w-full px-3.5 rounded-[10px] border border-[var(--border-visible)] bg-[var(--surface-raised)] text-sm text-[var(--text-display)]"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="label-tech block mb-1.5">City</label>
              <input
                value={supCity}
                onChange={(e) => setSupCity(e.target.value)}
                className="h-11 w-full px-3.5 rounded-[10px] border border-[var(--border-visible)] bg-[var(--surface-raised)] text-sm text-[var(--text-display)]"
              />
            </div>
            <div>
              <label className="label-tech block mb-1.5">Country</label>
              <input
                maxLength={3}
                value={supCountry}
                onChange={(e) => setSupCountry(e.target.value.toUpperCase())}
                className="h-11 w-full px-3.5 rounded-[10px] border border-[var(--border-visible)] bg-[var(--surface-raised)] text-sm font-mono uppercase text-[var(--text-display)]"
              />
            </div>
          </div>
          <button type="submit" disabled={busy} className="nd-btn-primary w-full h-11">
            {busy ? "Saving..." : "Save Supplier"}
          </button>
        </form>
      </SlideDrawer>
    </AppShell>
  );
}
