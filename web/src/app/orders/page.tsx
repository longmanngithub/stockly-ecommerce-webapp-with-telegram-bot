"use client";

import React, { Suspense, useCallback, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { Plus, Search, Truck } from "lucide-react";
import { AppShell } from "@/components/shell/AppShell";
import { ActionMenu } from "@/components/ui/ActionMenu";
import { PaginationBar } from "@/components/ui/PaginationBar";
import { PopoverSelect } from "@/components/ui/PopoverSelect";
import { SlideDrawer } from "@/components/ui/SlideDrawer";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { ToggleSwitch } from "@/components/ui/ToggleSwitch";
import {
  api,
  parseApiError,
  type PaginationMeta,
  type Partner,
  type Product,
  type SaleOrder,
} from "@/lib/api";

function OrdersPageInner() {
  const params = useSearchParams();
  const initialSearch = params.get("search") || "";
  const openNewInitially = params.get("new") === "1";

  const [orders, setOrders] = useState<SaleOrder[]>([]);
  const [meta, setMeta] = useState<PaginationMeta | null>(null);
  const [page, setPage] = useState(1);
  const [statusFilter, setStatusFilter] = useState("");
  const [sourceFilter, setSourceFilter] = useState("");
  const [search, setSearch] = useState(initialSearch);

  const [partners, setPartners] = useState<Partner[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [selectedOrder, setSelectedOrder] = useState<SaleOrder | null>(null);
  const [createOpen, setCreateOpen] = useState(openNewInitially);

  const [partnerId, setPartnerId] = useState("");
  const [sku, setSku] = useState("");
  const [qty, setQty] = useState("2");
  const [autoConfirm, setAutoConfirm] = useState(true);
  const [busyAction, setBusyAction] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");

  const loadOrders = useCallback(async () => {
    setError("");
    try {
      const res = await api.listOrders({
        page,
        per_page: 15,
        status: statusFilter || undefined,
        source: sourceFilter || undefined,
        search: search.trim() || undefined,
      });
      setOrders(res.data);
      setMeta(res.meta || null);
    } catch (err) {
      setError(parseApiError(err, "Unable to fetch orders"));
    }
  }, [page, statusFilter, sourceFilter, search]);

  useEffect(() => {
    loadOrders();
  }, [loadOrders]);

  useEffect(() => {
    Promise.all([api.listPartners(), api.listProducts({ per_page: 50 })])
      .then(([pRes, prodRes]) => {
        setPartners(pRes.data);
        setProducts(prodRes.data);
        if (pRes.data[0] && !partnerId) setPartnerId(String(pRes.data[0].id));
        if (prodRes.data[0] && !sku) setSku(prodRes.data[0].sku);
      })
      .catch(() => {});
  }, [partnerId, sku]);

  async function inspectOrder(name: string) {
    try {
      const full = await api.getOrder(name);
      setSelectedOrder(full);
    } catch (err) {
      setError(parseApiError(err, "Unable to open order details"));
    }
  }

  async function runOrderAction(
    name: string,
    action: "confirm" | "deliver" | "cancel"
  ) {
    setBusyAction(true);
    setError("");
    setNotice("");
    try {
      const updated =
        action === "confirm"
          ? await api.confirmOrder(name)
          : action === "deliver"
          ? await api.deliverOrder(name)
          : await api.cancelOrder(name);
      setSelectedOrder(updated);
      setNotice(`Order ${name} updated (${action}).`);
      await loadOrders();
    } catch (err) {
      setError(parseApiError(err, `Order ${action} failed`));
    } finally {
      setBusyAction(false);
    }
  }

  async function handleCreateOrder(e: React.FormEvent) {
    e.preventDefault();
    setBusyAction(true);
    setError("");
    setNotice("");
    try {
      const created = await api.createOrder({
        partner_id: Number(partnerId),
        lines: [{ sku, quantity: Math.max(1, Number(qty) || 1) }],
        auto_confirm: autoConfirm,
        source: "web",
      });
      setCreateOpen(false);
      setSelectedOrder(created);
      setNotice(`Created order ${created.name}.`);
      setPage(1);
      await loadOrders();
    } catch (err) {
      setError(parseApiError(err, "Failed to create sales order"));
    } finally {
      setBusyAction(false);
    }
  }

  const lowStockCount = products.filter((p) => p.is_low_stock).length;

  return (
    <AppShell
      title="Sales Orders"
      subtitle="Order lifecycle, inventory reservation, delivery validation, and cancellation"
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

        {/* Toolbar */}
        <div className="nd-card p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            {[
              { id: "", label: "All Statuses" },
              { id: "sale", label: "Confirmed" },
              { id: "draft", label: "Draft" },
              { id: "cancel", label: "Cancelled" },
            ].map((tab) => (
              <button
                key={tab.id || "all"}
                type="button"
                onClick={() => {
                  setStatusFilter(tab.id);
                  setPage(1);
                }}
                className={`h-10 px-3.5 rounded-full text-xs font-mono uppercase tracking-[0.06em] transition-colors ${
                  statusFilter === tab.id
                    ? "bg-[var(--surface-invert)] text-[var(--text-on-invert)]"
                    : "border border-[var(--border)] text-[var(--text-secondary)] hover:text-[var(--text-display)]"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2.5 w-full lg:w-auto">
            <div className="relative flex-1 sm:w-56">
              <Search className="w-4 h-4 text-[var(--text-secondary)] absolute left-3 top-3.5" />
              <input
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(1);
                }}
                placeholder="Order #, customer..."
                className="h-11 w-full pl-9 pr-3 rounded-[10px] border border-[var(--border-visible)] bg-[var(--surface-raised)] text-sm text-[var(--text-display)]"
              />
            </div>

            <PopoverSelect
              value={sourceFilter}
              onChange={(v) => {
                setSourceFilter(v);
                setPage(1);
              }}
              className="w-36"
              ariaLabel="Filter by channel source"
              options={[
                { value: "", label: "All Channels" },
                { value: "web", label: "Web Portal" },
                { value: "telegram", label: "Telegram Bot" },
              ]}
            />

            <button
              type="button"
              onClick={() => setCreateOpen(true)}
              className="nd-btn-primary h-11 px-4 gap-2 shrink-0"
            >
              <Plus className="w-4 h-4" />
              <span>New Order</span>
            </button>
          </div>
        </div>

        {/* Orders List / Table */}
        <div className="nd-card p-5">
          {/* Mobile Order Cards */}
          <div className="md:hidden space-y-2.5">
            {orders.map((o) => (
              <div
                key={o.name}
                onClick={() => inspectOrder(o.name)}
                className="p-3.5 rounded-[12px] border border-[var(--border)] bg-[var(--surface-raised)] space-y-2 cursor-pointer"
              >
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <div className="font-mono font-bold text-sm text-[var(--text-display)]">
                      {o.name}
                    </div>
                    <div className="text-xs text-[var(--text-secondary)]">
                      {o.partner_name} · {o.source}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <StatusBadge value={o.state} />
                    <ActionMenu
                      label={`Actions for ${o.name}`}
                      items={[
                        { label: "Inspect Order", onSelect: () => inspectOrder(o.name) },
                        {
                          label: "Confirm & Reserve",
                          onSelect: () => runOrderAction(o.name, "confirm"),
                          disabled: o.state !== "draft",
                        },
                        {
                          label: "Deliver Stock",
                          onSelect: () => runOrderAction(o.name, "deliver"),
                          disabled:
                            o.state !== "sale" ||
                            o.delivery_status === "delivered" ||
                            o.delivery_status === "full",
                        },
                        {
                          label: "Cancel Order",
                          tone: "danger",
                          onSelect: () => runOrderAction(o.name, "cancel"),
                          disabled: o.state === "cancel",
                        },
                      ]}
                    />
                  </div>
                </div>
                <div className="flex items-center justify-between text-xs font-mono pt-1 border-t border-[var(--border)]">
                  <StatusBadge value={o.delivery_status} />
                  <span className="font-bold text-[var(--text-display)] tabular-nums">
                    ${o.amount_total.toFixed(2)}
                  </span>
                </div>
              </div>
            ))}
          </div>

          {/* Desktop Table */}
          <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[var(--border)] text-[10px] font-mono uppercase tracking-[0.08em] text-[var(--text-secondary)]">
                  <th className="py-2.5 pr-3">Reference</th>
                  <th className="py-2.5 px-3">Customer</th>
                  <th className="py-2.5 px-3">Channel</th>
                  <th className="py-2.5 px-3">Order Status</th>
                  <th className="py-2.5 px-3">Delivery</th>
                  <th className="py-2.5 px-3 text-right">Total</th>
                  <th className="py-2.5 pl-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border)] text-sm">
                {orders.map((o) => (
                  <tr
                    key={o.name}
                    onClick={() => inspectOrder(o.name)}
                    className="cursor-pointer hover:bg-[var(--surface-raised)] transition-colors"
                  >
                    <td className="py-3 pr-3 font-mono font-bold text-[var(--text-display)]">
                      {o.name}
                    </td>
                    <td className="py-3 px-3 text-[var(--text-primary)]">{o.partner_name}</td>
                    <td className="py-3 px-3 font-mono text-xs uppercase text-[var(--text-secondary)]">
                      {o.source}
                    </td>
                    <td className="py-3 px-3">
                      <StatusBadge value={o.state} />
                    </td>
                    <td className="py-3 px-3">
                      <StatusBadge value={o.delivery_status} />
                    </td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums text-[var(--text-display)]">
                      ${o.amount_total.toFixed(2)}
                    </td>
                    <td className="py-3 pl-3 text-right">
                      <ActionMenu
                        label={`Actions for ${o.name}`}
                        items={[
                          { label: "Inspect Order", onSelect: () => inspectOrder(o.name) },
                          {
                            label: "Confirm & Reserve",
                            onSelect: () => runOrderAction(o.name, "confirm"),
                            disabled: o.state !== "draft",
                          },
                          {
                            label: "Deliver Stock",
                            onSelect: () => runOrderAction(o.name, "deliver"),
                            disabled:
                              o.state !== "sale" ||
                              o.delivery_status === "delivered" ||
                              o.delivery_status === "full",
                          },
                          {
                            label: "Cancel Order",
                            tone: "danger",
                            onSelect: () => runOrderAction(o.name, "cancel"),
                            disabled: o.state === "cancel",
                          },
                        ]}
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {orders.length === 0 && (
            <div className="py-10 text-center text-xs font-mono text-[var(--text-secondary)]">
              No sales orders match the active filter.
            </div>
          )}

          <PaginationBar meta={meta} onPageChange={setPage} />
        </div>
      </div>

      {/* Create Order SlideDrawer */}
      <SlideDrawer
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="New Sales Order"
        subtitle="Create & Reserve Warehouse Stock"
      >
        <form onSubmit={handleCreateOrder} className="space-y-4">
          <div>
            <label className="block text-[11px] font-mono uppercase tracking-[0.08em] text-[var(--text-secondary)] mb-1.5">
              Customer Account
            </label>
            <PopoverSelect
              value={partnerId}
              onChange={setPartnerId}
              placeholder="Select customer"
              options={partners.map((p) => ({
                value: String(p.id),
                label: p.name,
                hint: `${p.country_code} · ${p.email}`,
              }))}
            />
          </div>

          <div>
            <label className="block text-[11px] font-mono uppercase tracking-[0.08em] text-[var(--text-secondary)] mb-1.5">
              Product SKU
            </label>
            <PopoverSelect
              value={sku}
              onChange={setSku}
              placeholder="Select SKU"
              options={products.map((p) => ({
                value: p.sku,
                label: `${p.sku} · ${p.name}`,
                hint: `$${p.price.toFixed(2)} · ${Math.round(p.free_qty)} free`,
              }))}
            />
          </div>

          <div>
            <label className="block text-[11px] font-mono uppercase tracking-[0.08em] text-[var(--text-secondary)] mb-1.5">
              Order Quantity
            </label>
            <input
              type="number"
              min={1}
              max={999}
              required
              value={qty}
              onChange={(e) => setQty(e.target.value)}
              className="h-11 w-full px-3.5 rounded-[10px] border border-[var(--border-visible)] bg-[var(--surface-raised)] text-sm font-mono tabular-nums text-[var(--text-display)]"
            />
          </div>

          <div className="p-3.5 rounded-[12px] border border-[var(--border)] bg-[var(--surface-raised)]">
            <ToggleSwitch
              checked={autoConfirm}
              onChange={setAutoConfirm}
              label="Auto-confirm & reserve stock"
              hint="Commits reservation moves immediately upon creation"
            />
          </div>

          <button
            type="submit"
            disabled={busyAction || !partnerId || !sku}
            className="nd-btn-primary w-full h-11 justify-center"
          >
            {busyAction ? "Submitting..." : "Create Sales Order"}
          </button>
        </form>
      </SlideDrawer>

      {/* Order Detail & Activity SlideDrawer */}
      <SlideDrawer
        open={Boolean(selectedOrder)}
        onClose={() => setSelectedOrder(null)}
        title={selectedOrder?.name || ""}
        subtitle={
          selectedOrder
            ? `${selectedOrder.partner_name} · ${selectedOrder.source.toUpperCase()}`
            : ""
        }
        footer={
          selectedOrder && (
            <div className="flex flex-wrap items-center gap-2.5">
              {selectedOrder.state === "draft" && (
                <button
                  type="button"
                  disabled={busyAction}
                  onClick={() => runOrderAction(selectedOrder.name, "confirm")}
                  className="nd-btn-primary flex-1 h-11 justify-center"
                >
                  Confirm & Reserve
                </button>
              )}
              {selectedOrder.state === "sale" &&
                selectedOrder.delivery_status !== "delivered" &&
                selectedOrder.delivery_status !== "full" && (
                  <button
                    type="button"
                    disabled={busyAction}
                    onClick={() => runOrderAction(selectedOrder.name, "deliver")}
                    className="nd-btn-primary flex-1 h-11 justify-center gap-2"
                  >
                    <Truck className="w-4 h-4" /> Mark Delivered
                  </button>
                )}
              {selectedOrder.state !== "cancel" && (
                <button
                  type="button"
                  disabled={busyAction}
                  onClick={() => runOrderAction(selectedOrder.name, "cancel")}
                  className="nd-btn-destructive h-11 px-4 justify-center"
                >
                  Cancel Order
                </button>
              )}
            </div>
          )
        }
      >
        {selectedOrder && (
          <div className="space-y-5">
            <div className="flex items-center justify-between p-4 rounded-[12px] border border-[var(--border)] bg-[var(--surface-raised)]">
              <div className="flex items-center gap-2">
                <StatusBadge value={selectedOrder.state} />
                <StatusBadge value={selectedOrder.delivery_status} />
              </div>
              <div className="text-xl font-bold font-mono tabular-nums text-[var(--text-display)]">
                ${selectedOrder.amount_total.toFixed(2)}
              </div>
            </div>

            <div className="space-y-2">
              <div className="text-[11px] font-mono uppercase tracking-[0.08em] text-[var(--text-secondary)]">
                Line Items
              </div>
              <div className="space-y-2">
                {(selectedOrder.lines || []).map((line) => (
                  <div
                    key={line.id}
                    className="p-3 rounded-[10px] border border-[var(--border)] flex items-center justify-between gap-3 text-sm"
                  >
                    <div>
                      <div className="font-medium text-[var(--text-display)]">
                        {line.product_name}
                      </div>
                      <div className="text-[11px] font-mono text-[var(--text-secondary)]">
                        {line.sku} · Qty {line.product_uom_qty} @ ${line.price_unit.toFixed(2)}
                      </div>
                    </div>
                    <div className="font-mono font-bold tabular-nums text-[var(--text-display)]">
                      ${line.price_subtotal.toFixed(2)}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {selectedOrder.messages && selectedOrder.messages.length > 0 && (
              <div className="space-y-2">
                <div className="text-[11px] font-mono uppercase tracking-[0.08em] text-[var(--text-secondary)]">
                  Activity Stream
                </div>
                <div className="space-y-2">
                  {selectedOrder.messages.map((m) => (
                    <div
                      key={m.id}
                      className="p-3 rounded-[10px] border border-[var(--border)] bg-[var(--surface-raised)] text-xs space-y-1"
                    >
                      <div className="flex items-center justify-between font-mono text-[10px] text-[var(--text-secondary)]">
                        <span>{m.channel.toUpperCase()} · {m.subject}</span>
                        <span>{m.created_at}</span>
                      </div>
                      <div className="text-[var(--text-primary)]">
                        {m.body.replace(/<\/?(?:b|code|i|strong|em)>/gi, "")}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </SlideDrawer>
    </AppShell>
  );
}

export default function OrdersPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-[var(--black)]" />}>
      <OrdersPageInner />
    </Suspense>
  );
}
