"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Lock, Plus, Trash2, Truck, Unlock, X } from "lucide-react";
import { AppShell } from "@/components/shell/AppShell";
import {
  apiFetch,
  type Partner,
  type Product,
  type SaleOrder,
} from "@/lib/api";

export default function OrdersPage() {
  const [orders, setOrders] = useState<SaleOrder[]>([]);
  const [partners, setPartners] = useState<Partner[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [selectedOrder, setSelectedOrder] = useState<SaleOrder | null>(null);
  const [cancelTarget, setCancelTarget] = useState<SaleOrder | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  // Composer state
  const [partnerId, setPartnerId] = useState<number>(1);
  const [autoConfirm, setAutoConfirm] = useState<boolean>(true);
  const [lines, setLines] = useState<Array<{ sku: string; quantity: number }>>([
    { sku: "SKU-1", quantity: 1 },
  ]);

  const load = useCallback(async () => {
    const [oRes, ptRes, prRes] = await Promise.allSettled([
      apiFetch<{ data: SaleOrder[] }>("/api/proxy/orders/api/orders"),
      apiFetch<{ data: Partner[] }>("/api/proxy/orders/api/partners"),
      apiFetch<{ data: Product[] }>("/api/proxy/inventory/api/v1/products"),
    ]);
    if (oRes.status === "fulfilled") setOrders(oRes.value.data || []);
    if (ptRes.status === "fulfilled") {
      const list = ptRes.value.data || [];
      setPartners(list);
      if (list[0]) setPartnerId((cur) => cur || list[0].id);
    }
    if (prRes.status === "fulfilled") setProducts(prRes.value.data || []);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const openDetail = async (ref: string) => {
    try {
      const detail = await apiFetch<SaleOrder>(`/api/proxy/orders/api/orders/${encodeURIComponent(ref)}`);
      setSelectedOrder(detail);
    } catch (err) {
      setStatusMsg(`[ERROR: ${err instanceof Error ? err.message : "load failed"}]`);
    }
  };

  const handleCreateOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    setStatusMsg("[PLACING ORDER...]");
    try {
      const created = await apiFetch<SaleOrder>("/api/proxy/orders/api/orders", {
        method: "POST",
        headers: {
          "Idempotency-Key": `web-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        },
        body: JSON.stringify({
          partner_id: partnerId,
          auto_confirm: autoConfirm,
          source: "web",
          lines,
        }),
      });
      setStatusMsg(`[CREATED ${created.name} · ${created.state.toUpperCase()}]`);
      setLines([{ sku: products[0]?.sku || "SKU-1", quantity: 1 }]);
      await load();
      await openDetail(created.name);
    } catch (err) {
      setStatusMsg(`[ERROR: ${err instanceof Error ? err.message : "order failed"}]`);
    }
  };

  const runAction = async (ref: string, action: "confirm" | "deliver" | "lock" | "unlock") => {
    setStatusMsg(`[RUNNING ${action.toUpperCase()} ON ${ref}...]`);
    try {
      const updated = await apiFetch<SaleOrder>(
        `/api/proxy/orders/api/orders/${encodeURIComponent(ref)}/${action}`,
        { method: "POST" }
      );
      setStatusMsg(`[${updated.name}: ${updated.state.toUpperCase()}]`);
      setSelectedOrder(updated);
      await load();
    } catch (err) {
      setStatusMsg(`[ERROR: ${err instanceof Error ? err.message : "action failed"}]`);
    }
  };

  const confirmCancel = async () => {
    if (!cancelTarget) return;
    setStatusMsg(`[CANCELLING ${cancelTarget.name} & RELEASING STOCK...]`);
    try {
      const updated = await apiFetch<SaleOrder>(
        `/api/proxy/orders/api/orders/${encodeURIComponent(cancelTarget.name)}/cancel`,
        {
          method: "POST",
          body: JSON.stringify({ reason: "Cancelled from Stockly Command Center" }),
        }
      );
      setStatusMsg(`[CANCELLED ${updated.name} · STOCK RELEASED]`);
      setCancelTarget(null);
      setSelectedOrder(updated);
      await load();
    } catch (err) {
      setStatusMsg(`[ERROR: ${err instanceof Error ? err.message : "cancel failed"}]`);
      setCancelTarget(null);
    }
  };

  return (
    <AppShell
      title="Sales Orders"
      subtitle="ODOO SALE.ORDER × SALE_STOCK RESERVATION & RELEASE"
      lowStockCount={products.filter((p) => p.is_low_stock).length}
    >
      {statusMsg && (
        <div className="mb-4 px-3 py-2 rounded-lg border border-[var(--border-visible)] bg-[var(--surface)] font-mono-tech text-xs text-[var(--text-display)]">
          {statusMsg}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Left: Orders List */}
        <section className="lg:col-span-7 nd-card p-5">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-base font-medium text-[var(--text-display)]">
              Orders & Quotations ({orders.length})
            </h2>
            <span className="label-tech">CLICK ROW FOR CHATTER & ACTIONS</span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left">
              <thead>
                <tr className="border-b border-[var(--border-visible)]">
                  <th className="py-2 pr-3 label-tech font-normal">Reference</th>
                  <th className="py-2 px-3 label-tech font-normal">Customer</th>
                  <th className="py-2 px-3 label-tech font-normal">State</th>
                  <th className="py-2 px-3 label-tech font-normal">Delivery</th>
                  <th className="py-2 pl-3 label-tech font-normal text-right">Total</th>
                </tr>
              </thead>
              <tbody>
                {orders.map((o) => {
                  const isSelected = selectedOrder?.name === o.name;
                  return (
                    <tr
                      key={o.name}
                      tabIndex={0}
                      aria-label={`Inspect order ${o.name}`}
                      onClick={() => void openDetail(o.name)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          void openDetail(o.name);
                        }
                      }}
                      className={`border-b border-[var(--border)] last:border-b-0 cursor-pointer transition-colors ${
                        isSelected ? "bg-[var(--surface-raised)]" : "hover:bg-[var(--surface-raised)]"
                      }`}
                    >
                      <td className="py-3 pr-3 font-mono-tech text-xs font-bold text-[var(--text-display)]">
                        {o.name}
                        {o.locked && (
                          <span className="ml-1.5 text-[10px] text-[var(--warning)]">[LOCKED]</span>
                        )}
                      </td>
                      <td className="py-3 px-3 text-sm">
                        <div>{o.partner_name}</div>
                        <div className="font-mono-tech text-[10px] text-[var(--text-secondary)]">
                          {o.country_code} · {o.source.toUpperCase()}
                        </div>
                      </td>
                      <td className="py-3 px-3">
                        <span
                          className={`px-2 py-0.5 rounded-full border font-mono-tech text-[10px] uppercase ${
                            o.state === "sale"
                              ? "border-[var(--success)] text-[var(--success)]"
                              : o.state === "cancel"
                              ? "border-[var(--accent)] text-[var(--accent)]"
                              : "border-[var(--border-visible)] text-[var(--text-secondary)]"
                          }`}
                        >
                          {o.state}
                        </span>
                      </td>
                      <td className="py-3 px-3 font-mono-tech text-xs text-[var(--text-secondary)] uppercase">
                        {o.delivery_status}
                      </td>
                      <td className="py-3 pl-3 text-right font-mono-tech text-sm text-[var(--text-display)]">
                        ${o.amount_total.toFixed(2)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>

        {/* Right: Order Composer & Selected Detail */}
        <div className="lg:col-span-5 space-y-5">
          {selectedOrder && (
            <section className="nd-card p-5 space-y-4">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <span className="label-tech">SELECTED ORDER</span>
                  <h2 className="font-doto text-2xl text-[var(--text-display)] mt-1">
                    {selectedOrder.name}
                  </h2>
                  <p className="font-mono-tech text-xs text-[var(--text-secondary)]">
                    {selectedOrder.partner_name} ({selectedOrder.country_code}) · Picking:{" "}
                    {selectedOrder.picking_ref || "None"}
                  </p>
                </div>
                <button
                  type="button"
                  aria-label="Close detail"
                  onClick={() => setSelectedOrder(null)}
                  className="w-8 h-8 rounded-full border border-[var(--border-visible)] flex items-center justify-center"
                >
                  <X className="w-4 h-4" strokeWidth={1.5} />
                </button>
              </div>

              <div className="border-t border-b border-[var(--border)] py-3 space-y-2">
                {selectedOrder.lines.map((ln) => (
                  <div key={ln.id} className="flex justify-between font-mono-tech text-xs">
                    <span>
                      {ln.sku} · {ln.product_name} × {ln.product_uom_qty}
                    </span>
                    <span>${ln.price_total.toFixed(2)}</span>
                  </div>
                ))}
              </div>

              <div className="flex flex-wrap gap-2">
                {selectedOrder.state === "draft" && (
                  <button
                    type="button"
                    onClick={() => void runAction(selectedOrder.name, "confirm")}
                    className="nd-btn-primary !min-h-[38px] !px-4"
                  >
                    Confirm & Reserve
                  </button>
                )}
                {selectedOrder.state === "sale" && selectedOrder.delivery_status !== "full" && (
                  <button
                    type="button"
                    onClick={() => void runAction(selectedOrder.name, "deliver")}
                    className="nd-btn-primary !min-h-[38px] !px-4"
                  >
                    <Truck className="w-3.5 h-3.5" strokeWidth={1.5} />
                    Mark Delivered
                  </button>
                )}
                {selectedOrder.state !== "cancel" && (
                  <button
                    type="button"
                    onClick={() => setCancelTarget(selectedOrder)}
                    className="nd-btn-destructive !min-h-[38px] !px-4"
                  >
                    Cancel Order
                  </button>
                )}
                <button
                  type="button"
                  onClick={() =>
                    void runAction(selectedOrder.name, selectedOrder.locked ? "unlock" : "lock")
                  }
                  className="nd-btn-secondary !min-h-[38px] !px-4"
                >
                  {selectedOrder.locked ? (
                    <>
                      <Unlock className="w-3.5 h-3.5" strokeWidth={1.5} /> Unlock
                    </>
                  ) : (
                    <>
                      <Lock className="w-3.5 h-3.5" strokeWidth={1.5} /> Lock
                    </>
                  )}
                </button>
              </div>

              {/* Chatter / Mail Thread */}
              {selectedOrder.messages && selectedOrder.messages.length > 0 && (
                <div className="pt-2">
                  <span className="label-tech block mb-2">MAIL.THREAD CHATTER</span>
                  <div className="space-y-2 max-h-44 overflow-y-auto pr-1">
                    {selectedOrder.messages.map((m) => (
                      <div key={m.id} className="p-2.5 rounded-lg border border-[var(--border)] text-xs">
                        <div className="flex justify-between font-mono-tech text-[10px] text-[var(--text-secondary)]">
                          <span>{m.channel.toUpperCase()} · {m.status.toUpperCase()}</span>
                          <span>{new Date(m.created_at).toLocaleTimeString()}</span>
                        </div>
                        <div className="font-medium text-[var(--text-display)] mt-0.5">{m.subject}</div>
                        <div className="text-[var(--text-secondary)] mt-0.5">{m.body}</div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </section>
          )}

          {/* Create Order Form */}
          <section className="nd-card p-5">
            <h2 className="text-base font-medium text-[var(--text-display)] mb-1">
              Create Sales Order
            </h2>
            <p className="label-tech mb-4">RESERVES STOCK IN GO INVENTORY ON CONFIRM</p>

            <form onSubmit={handleCreateOrder} className="space-y-3">
              <div>
                <label className="label-tech block mb-1" htmlFor="ord-partner">Customer</label>
                <select
                  id="ord-partner"
                  value={partnerId}
                  onChange={(e) => setPartnerId(Number(e.target.value))}
                  className="w-full h-11 px-3 rounded-lg border border-[var(--border-visible)] bg-[var(--black)] font-mono-tech text-xs"
                >
                  {partners.map((pt) => (
                    <option key={pt.id} value={pt.id}>
                      {pt.name} ({pt.country_code})
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="label-tech">Order Lines</span>
                  <button
                    type="button"
                    onClick={() =>
                      setLines((cur) => [...cur, { sku: products[0]?.sku || "SKU-1", quantity: 1 }])
                    }
                    className="font-mono-tech text-[11px] text-[var(--interactive)] inline-flex items-center gap-1"
                  >
                    <Plus className="w-3.5 h-3.5" strokeWidth={1.5} /> Add Line
                  </button>
                </div>
                {lines.map((ln, idx) => (
                  <div key={idx} className="flex gap-2 items-center">
                    <select
                      aria-label={`Line ${idx + 1} SKU`}
                      value={ln.sku}
                      onChange={(e) =>
                        setLines((cur) =>
                          cur.map((x, i) => (i === idx ? { ...x, sku: e.target.value } : x))
                        )
                      }
                      className="flex-1 h-11 px-2.5 rounded-lg border border-[var(--border-visible)] bg-[var(--black)] font-mono-tech text-xs"
                    >
                      {products.map((p) => (
                        <option key={p.sku} value={p.sku}>
                          {p.sku} · {p.name} (Free: {p.free_qty})
                        </option>
                      ))}
                    </select>
                    <input
                      type="number"
                      min={1}
                      aria-label={`Line ${idx + 1} quantity`}
                      value={ln.quantity}
                      onChange={(e) =>
                        setLines((cur) =>
                          cur.map((x, i) =>
                            i === idx ? { ...x, quantity: Math.max(1, Number(e.target.value)) } : x
                          )
                        )
                      }
                      className="w-20 h-11 px-2.5 rounded-lg border border-[var(--border-visible)] bg-[var(--black)] font-mono-tech text-xs"
                    />
                    {lines.length > 1 && (
                      <button
                        type="button"
                        aria-label="Remove line"
                        onClick={() => setLines((cur) => cur.filter((_, i) => i !== idx))}
                        className="w-10 h-11 rounded-lg border border-[var(--border-visible)] flex items-center justify-center text-[var(--accent)]"
                      >
                        <Trash2 className="w-4 h-4" strokeWidth={1.5} />
                      </button>
                    )}
                  </div>
                ))}
              </div>

              <label className="flex items-center gap-2.5 py-1 cursor-pointer">
                <input
                  type="checkbox"
                  checked={autoConfirm}
                  onChange={(e) => setAutoConfirm(e.target.checked)}
                  className="w-4 h-4"
                />
                <span className="font-mono-tech text-xs text-[var(--text-primary)]">
                  Auto-confirm & reserve stock immediately
                </span>
              </label>

              <button type="submit" className="nd-btn-primary w-full">
                {autoConfirm ? "Place & Reserve Order" : "Save Quotation (Draft)"}
              </button>
            </form>
          </section>
        </div>
      </div>

      {/* Destructive Action Confirmation Modal (Nothing Flat Modal + Apple HIG warning) */}
      {cancelTarget && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="cancel-dialog-title"
          onKeyDown={(e) => {
            if (e.key === "Escape") setCancelTarget(null);
          }}
          className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4"
        >
          <div className="nd-card w-full max-w-md p-6 border-[var(--border-visible)] space-y-4">
            <div className="flex items-center justify-between">
              <h3 id="cancel-dialog-title" className="text-lg font-medium text-[var(--text-display)]">
                Cancel {cancelTarget.name}?
              </h3>
              <button
                type="button"
                aria-label="Dismiss cancel dialog"
                onClick={() => setCancelTarget(null)}
                className="min-w-[44px] min-h-[44px] flex items-center justify-center font-mono-tech text-xs text-[var(--text-secondary)] hover:text-[var(--text-display)]"
              >
                [ X ]
              </button>
            </div>
            <p className="text-sm text-[var(--text-secondary)]">
              Cancelling this order will transition its state to <span className="font-mono-tech text-[var(--accent)]">CANCEL</span>, release reserved units back to Go Inventory, and notify the Admin Telegram channel.
            </p>
            <div className="p-3 rounded-lg border border-[var(--border)] font-mono-tech text-xs space-y-1">
              {cancelTarget.lines.map((l) => (
                <div key={l.id} className="flex justify-between">
                  <span>RELEASE {l.sku}</span>
                  <span>+{l.product_uom_qty} UNITS</span>
                </div>
              ))}
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setCancelTarget(null)}
                className="nd-btn-secondary !min-h-[40px]"
              >
                Keep Order
              </button>
              <button
                type="button"
                onClick={() => void confirmCancel()}
                className="nd-btn-destructive !min-h-[40px]"
              >
                Confirm Cancel
              </button>
            </div>
          </div>
        </div>
      )}
    </AppShell>
  );
}
