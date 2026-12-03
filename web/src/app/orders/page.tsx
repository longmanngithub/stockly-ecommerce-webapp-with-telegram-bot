"use client";

import React, { Suspense, useCallback, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { Check, FileText, Mail, Plus, Search, Truck } from "lucide-react";
import { AppShell } from "@/components/shell/AppShell";
import { ActionMenu } from "@/components/ui/ActionMenu";
import { PopoverSelect } from "@/components/ui/PopoverSelect";
import { SkeletonBox, SkeletonProvider } from "@/components/ui/Skeleton";
import { SlideDrawer } from "@/components/ui/SlideDrawer";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { ToggleSwitch } from "@/components/ui/ToggleSwitch";
import { useInfiniteScroll } from "@/hooks/useInfiniteScroll";
import {
  api,
  parseApiError,
  type ActivityItem,
  type Invoice,
  type Partner,
  type Product,
  type QuotationTemplate,
  type SaleOrder,
} from "@/lib/api";

const TEMPLATE_ORDERS: SaleOrder[] = Array.from({ length: 6 }).map((_, i) => ({
  id: -(i + 1),
  name: `SO0000${i + 1}`,
  partner_id: 1,
  partner_name: "Loading Customer Account",
  country_code: "US",
  state: "sale",
  locked: false,
  delivery_status: "pending",
  amount_untaxed: 180,
  amount_tax: 0,
  amount_total: 180,
  source: "web",
  lines: [],
}));

function OrdersPageInner() {
  const params = useSearchParams();
  const initialSearch = params.get("search") || "";
  const openNewInitially = params.get("new") === "1";

  const [tab, setTab] = useState<"orders" | "invoices" | "templates">("orders");
  const [orders, setOrders] = useState<SaleOrder[]>([]);
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [templates, setTemplates] = useState<QuotationTemplate[]>([]);
  const [activities, setActivities] = useState<ActivityItem[]>([]);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);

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
  const [templateId, setTemplateId] = useState("");

  const [noteInput, setNoteInput] = useState("");
  const [actSummary, setActSummary] = useState("");

  const [tplOpen, setTplOpen] = useState(false);
  const [tplName, setTplName] = useState("");
  const [tplSku, setTplSku] = useState("");
  const [tplQty, setTplQty] = useState("5");

  const [busyAction, setBusyAction] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");

  const fetchOrders = useCallback(
    async (pageNum: number, append: boolean) => {
      if (append) setLoadingMore(true);
      else setLoading(true);
      setError("");
      try {
        const res = await api.listOrders({
          page: pageNum,
          per_page: 15,
          status: statusFilter || undefined,
          source: sourceFilter || undefined,
          search: search.trim() || undefined,
        });
        setOrders((prev) => (append ? [...prev, ...res.data] : res.data));
        setHasMore(Boolean(res.meta?.has_more));
        setPage(pageNum);
      } catch (err) {
        setError(parseApiError(err, "Unable to fetch orders"));
      } finally {
        setLoading(false);
        setLoadingMore(false);
      }
    },
    [statusFilter, sourceFilter, search]
  );

  useEffect(() => {
    fetchOrders(1, false);
  }, [fetchOrders]);

  const loadAux = useCallback(async () => {
    try {
      const [pRes, prodRes, invRes, tplRes] = await Promise.all([
        api.listPartners(),
        api.listProducts({ per_page: 50 }),
        api.listInvoices({ per_page: 30 }),
        api.listQuotationTemplates(),
      ]);
      setPartners(pRes.data || []);
      setProducts(prodRes.data || []);
      setInvoices(invRes.data || []);
      setTemplates(tplRes.data || []);
      if (pRes.data[0] && !partnerId) setPartnerId(String(pRes.data[0].id));
      if (prodRes.data[0]) {
        if (!sku) setSku(prodRes.data[0].sku);
        if (!tplSku) setTplSku(prodRes.data[0].sku);
      }
    } catch {
      // silent
    }
  }, [partnerId, sku, tplSku]);

  useEffect(() => {
    loadAux();
  }, [loadAux]);

  const sentinelRef = useInfiniteScroll({
    hasMore: tab === "orders" && hasMore,
    loading: loading || loadingMore,
    onLoadMore: () => fetchOrders(page + 1, true),
  });

  async function inspectOrder(name: string) {
    try {
      const [full, actRes] = await Promise.all([
        api.getOrder(name),
        api.listActivities("sale.order", name),
      ]);
      setSelectedOrder(full);
      setActivities(actRes.data || []);
    } catch (err) {
      setError(parseApiError(err, "Unable to open order details"));
    }
  }

  async function runOrderAction(
    name: string,
    action: "confirm" | "deliver" | "cancel" | "send-quotation" | "invoice"
  ) {
    setBusyAction(true);
    setError("");
    setNotice("");
    try {
      if (action === "invoice") {
        const inv = await api.createInvoiceFromOrder(name);
        setNotice(`[INVOICE ${inv.name}] Generated from ${name}.`);
        await loadAux();
      } else {
        const updated =
          action === "confirm"
            ? await api.confirmOrder(name)
            : action === "deliver"
            ? await api.deliverOrder(name)
            : action === "send-quotation"
            ? await api.sendQuotation(name)
            : await api.cancelOrder(name);
        setSelectedOrder(updated);
        setNotice(`[SAVED] ${name} -> ${updated.state.toUpperCase()}`);
        await fetchOrders(1, false);
      }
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
      const chosenTpl = templates.find((t) => String(t.id) === templateId);
      const lines = chosenTpl
        ? chosenTpl.lines.map((l) => ({ sku: l.sku, quantity: l.quantity }))
        : [{ sku, quantity: Math.max(1, Number(qty) || 1) }];

      const created = await api.createOrder({
        partner_id: Number(partnerId),
        lines,
        auto_confirm: autoConfirm,
        source: "web",
      });
      setCreateOpen(false);
      setTemplateId("");
      setSelectedOrder(created);
      setNotice(`[CREATED] Order ${created.name}`);
      await fetchOrders(1, false);
    } catch (err) {
      setError(parseApiError(err, "Failed to create sales order"));
    } finally {
      setBusyAction(false);
    }
  }

  async function submitNote(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedOrder || !noteInput.trim()) return;
    setBusyAction(true);
    try {
      await api.addOrderNote(selectedOrder.name, { body: noteInput.trim(), channel: "note" });
      setNoteInput("");
      await inspectOrder(selectedOrder.name);
    } catch (err) {
      setError(parseApiError(err, "Failed to add note"));
    } finally {
      setBusyAction(false);
    }
  }

  async function submitActivity(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedOrder || !actSummary.trim()) return;
    setBusyAction(true);
    try {
      await api.createActivity({
        res_model: "sale.order",
        res_id: selectedOrder.name,
        activity_type: "todo",
        summary: actSummary.trim(),
      });
      setActSummary("");
      await inspectOrder(selectedOrder.name);
    } catch (err) {
      setError(parseApiError(err, "Failed to schedule activity"));
    } finally {
      setBusyAction(false);
    }
  }

  async function handleCreateTemplate(e: React.FormEvent) {
    e.preventDefault();
    setBusyAction(true);
    try {
      await api.createQuotationTemplate({
        name: tplName.trim(),
        lines: [{ sku: tplSku, quantity: Math.max(1, Number(tplQty) || 1) }],
      });
      setTplOpen(false);
      setTplName("");
      await loadAux();
      setNotice("[CREATED] Quotation template saved.");
    } catch (err) {
      setError(parseApiError(err, "Failed to create template"));
    } finally {
      setBusyAction(false);
    }
  }

  const lowStockCount = products.filter((p) => p.is_low_stock).length;
  const displayOrders = loading && orders.length === 0 ? TEMPLATE_ORDERS : orders;

  return (
    <AppShell
      title="Sales & Quotes"
      subtitle="Quotations, sales orders, stock reservation, invoicing, templates, and customer follow-up activities"
      lowStockCount={lowStockCount}
    >
      <SkeletonProvider loading={loading && orders.length === 0}>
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

          {/* Tab & Filter Strip directly on canvas */}
          <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[var(--border)]">
            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  { id: "orders", label: "Orders & Quotes" },
                  { id: "invoices", label: `Invoices (${invoices.length})` },
                  { id: "templates", label: `Templates (${templates.length})` },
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

            {tab === "orders" && (
              <div className="flex flex-wrap items-center gap-2 w-full lg:w-auto">
                <div className="relative flex-1 sm:w-48">
                  <Search className="w-4 h-4 text-[var(--text-secondary)] absolute left-3 top-3.5" />
                  <input
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Order #, customer..."
                    className="h-11 w-full pl-9 pr-3 rounded-full border border-[var(--border-visible)] bg-transparent text-sm text-[var(--text-display)]"
                  />
                </div>
                <PopoverSelect
                  value={statusFilter}
                  onChange={setStatusFilter}
                  className="w-36"
                  options={[
                    { value: "", label: "All States" },
                    { value: "draft", label: "Draft Quote" },
                    { value: "sent", label: "Sent Quote" },
                    { value: "sale", label: "Confirmed" },
                    { value: "cancel", label: "Cancelled" },
                  ]}
                />
                <PopoverSelect
                  value={sourceFilter}
                  onChange={setSourceFilter}
                  className="w-32"
                  options={[
                    { value: "", label: "All Sources" },
                    { value: "web", label: "Web" },
                    { value: "telegram", label: "Telegram" },
                  ]}
                />
                <button
                  type="button"
                  onClick={() => setCreateOpen(true)}
                  className="nd-btn-primary h-11 px-4 shrink-0"
                >
                  <Plus className="w-4 h-4" /> New Order
                </button>
              </div>
            )}

            {tab === "templates" && (
              <button
                type="button"
                onClick={() => setTplOpen(true)}
                className="nd-btn-primary h-10 px-4"
              >
                <Plus className="w-4 h-4" /> New Template
              </button>
            )}
          </div>

          {/* Orders & Quotes Tab */}
          {tab === "orders" && (
            <SkeletonBox>
              <div className="md:hidden divide-y divide-[var(--border)]">
                {displayOrders.map((o) => (
                  <div
                    key={o.name}
                    onClick={() => inspectOrder(o.name)}
                    className="py-4 space-y-2 cursor-pointer"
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
                              label: "Send Quotation",
                              onSelect: () => runOrderAction(o.name, "send-quotation"),
                              disabled: o.state !== "draft",
                            },
                            {
                              label: "Confirm & Reserve",
                              onSelect: () => runOrderAction(o.name, "confirm"),
                              disabled: o.state !== "draft" && o.state !== "sent",
                            },
                            {
                              label: "Create Invoice",
                              onSelect: () => runOrderAction(o.name, "invoice"),
                              disabled: o.state !== "sale" && o.state !== "confirmed",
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
                    <div className="flex items-center justify-between text-xs font-mono">
                      <StatusBadge value={o.delivery_status} />
                      <span className="font-bold text-[var(--text-display)] tabular-nums">
                        ${o.amount_total.toFixed(2)}
                      </span>
                    </div>
                  </div>
                ))}
              </div>

              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-[var(--border)] label-tech">
                      <th className="py-3 pr-3">Reference</th>
                      <th className="py-3 px-3">Customer</th>
                      <th className="py-3 px-3">Channel</th>
                      <th className="py-3 px-3">Status</th>
                      <th className="py-3 px-3">Delivery</th>
                      <th className="py-3 px-3 text-right">Total</th>
                      <th className="py-3 pl-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border)] text-sm">
                    {displayOrders.map((o) => (
                      <tr
                        key={o.name}
                        onClick={() => inspectOrder(o.name)}
                        className="cursor-pointer hover:bg-[var(--surface)] transition-colors"
                      >
                        <td className="py-3.5 pr-3 font-mono font-bold text-[var(--text-display)]">
                          {o.name}
                        </td>
                        <td className="py-3.5 px-3 text-[var(--text-primary)]">{o.partner_name}</td>
                        <td className="py-3.5 px-3 font-mono text-xs uppercase text-[var(--text-secondary)]">
                          {o.source}
                        </td>
                        <td className="py-3.5 px-3">
                          <StatusBadge value={o.state} />
                        </td>
                        <td className="py-3.5 px-3">
                          <StatusBadge value={o.delivery_status} />
                        </td>
                        <td className="py-3.5 px-3 text-right font-mono tabular-nums text-[var(--text-display)]">
                          ${o.amount_total.toFixed(2)}
                        </td>
                        <td className="py-3.5 pl-3 text-right">
                          <ActionMenu
                            label={`Actions for ${o.name}`}
                            items={[
                              { label: "Inspect Order", onSelect: () => inspectOrder(o.name) },
                              {
                                label: "Send Quotation",
                                onSelect: () => runOrderAction(o.name, "send-quotation"),
                                disabled: o.state !== "draft",
                              },
                              {
                                label: "Confirm & Reserve",
                                onSelect: () => runOrderAction(o.name, "confirm"),
                                disabled: o.state !== "draft" && o.state !== "sent",
                              },
                              {
                                label: "Create Invoice",
                                onSelect: () => runOrderAction(o.name, "invoice"),
                                disabled: o.state !== "sale" && o.state !== "confirmed",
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

              <div ref={sentinelRef} className="py-4 text-center text-xs font-mono text-[var(--text-secondary)]">
                {loadingMore ? "[LOADING MORE ORDERS...]" : hasMore ? "Scroll for more orders" : ""}
              </div>
            </SkeletonBox>
          )}

          {/* Invoices Tab */}
          {tab === "invoices" && (
            <div className="divide-y divide-[var(--border)]">
              {invoices.length === 0 ? (
                <div className="py-12 text-center text-xs font-mono text-[var(--text-secondary)]">
                  [NO INVOICES ISSUED YET — USE CREATE INVOICE ON ANY CONFIRMED ORDER]
                </div>
              ) : (
                invoices.map((inv) => (
                  <div
                    key={inv.id}
                    className="py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="space-y-1">
                      <div className="flex items-center gap-2.5">
                        <span className="font-mono font-bold text-sm text-[var(--text-display)]">
                          {inv.name}
                        </span>
                        <StatusBadge value={inv.state} />
                      </div>
                      <div className="text-xs font-mono text-[var(--text-secondary)]">
                        {inv.order_name} · {inv.partner_name} · Due {inv.due_date || "N/A"}
                      </div>
                    </div>
                    <div className="flex items-center gap-3">
                      <span className="font-mono font-bold tabular-nums text-[var(--text-display)]">
                        ${inv.amount_total.toFixed(2)}
                      </span>
                      {inv.state === "draft" && (
                        <button
                          type="button"
                          disabled={busyAction}
                          onClick={() => api.postInvoice(inv.id).then(loadAux)}
                          className="nd-btn-secondary h-9 min-h-[36px] px-3 text-[11px]"
                        >
                          Post
                        </button>
                      )}
                      {(inv.state === "draft" || inv.state === "posted") && (
                        <button
                          type="button"
                          disabled={busyAction}
                          onClick={() => api.payInvoice(inv.id, "card").then(loadAux)}
                          className="nd-btn-primary h-9 min-h-[36px] px-3 text-[11px]"
                        >
                          Register Payment
                        </button>
                      )}
                    </div>
                  </div>
                ))
              )}
            </div>
          )}

          {/* Quotation Templates Tab */}
          {tab === "templates" && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {templates.map((tpl) => (
                <div key={tpl.id} className="nd-card p-5 space-y-3">
                  <div className="flex items-start justify-between">
                    <div>
                      <div className="text-base font-medium text-[var(--text-display)]">
                        {tpl.name}
                      </div>
                      <div className="text-xs font-mono text-[var(--text-secondary)]">
                        Valid {tpl.validity_days} days · {tpl.lines.length} line(s)
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setTemplateId(String(tpl.id));
                        setCreateOpen(true);
                      }}
                      className="nd-btn-secondary h-9 min-h-[36px] px-3 text-[11px]"
                    >
                      Use Template
                    </button>
                  </div>
                  <div className="space-y-1 text-xs font-mono text-[var(--text-secondary)]">
                    {tpl.lines.map((l) => (
                      <div key={l.id}>
                        {l.sku} · {l.product_name} x{l.quantity}
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </SkeletonProvider>

      {/* Create Order Drawer */}
      <SlideDrawer
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="New Quotation / Sales Order"
        subtitle="Create Draft Quote or Instant Stock Reservation"
      >
        <form onSubmit={handleCreateOrder} className="space-y-4">
          {templates.length > 0 && (
            <div>
              <label className="label-tech block mb-1.5">Quotation Template (Optional)</label>
              <PopoverSelect
                value={templateId}
                onChange={setTemplateId}
                options={[
                  { value: "", label: "Custom Line Item" },
                  ...templates.map((t) => ({ value: String(t.id), label: t.name })),
                ]}
              />
            </div>
          )}

          <div>
            <label className="label-tech block mb-1.5">Customer Account</label>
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

          {!templateId && (
            <>
              <div>
                <label className="label-tech block mb-1.5">Product SKU</label>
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
                <label className="label-tech block mb-1.5">Order Quantity</label>
                <input
                  type="number"
                  min={1}
                  max={999}
                  required
                  value={qty}
                  onChange={(e) => setQty(e.target.value)}
                  className="h-11 w-full px-3.5 rounded-[10px] border border-[var(--border-visible)] bg-[var(--surface-raised)] text-sm font-mono text-[var(--text-display)]"
                />
              </div>
            </>
          )}

          <ToggleSwitch
            checked={autoConfirm}
            onChange={setAutoConfirm}
            label="Confirm order & reserve stock immediately"
            hint="Leave off to create a Draft Quotation first"
          />

          <button type="submit" disabled={busyAction || !partnerId} className="nd-btn-primary w-full h-11">
            {busyAction ? "Submitting..." : autoConfirm ? "Create & Reserve Order" : "Save Draft Quotation"}
          </button>
        </form>
      </SlideDrawer>

      {/* Order Detail Drawer with Chatter Notes & Activities */}
      <SlideDrawer
        open={Boolean(selectedOrder)}
        onClose={() => setSelectedOrder(null)}
        title={selectedOrder?.name || ""}
        subtitle={selectedOrder ? `${selectedOrder.partner_name} · ${selectedOrder.source.toUpperCase()}` : ""}
        footer={
          selectedOrder && (
            <div className="flex flex-wrap items-center gap-2">
              {selectedOrder.state === "draft" && (
                <button
                  type="button"
                  disabled={busyAction}
                  onClick={() => runOrderAction(selectedOrder.name, "send-quotation")}
                  className="nd-btn-secondary h-10 px-3 text-xs"
                >
                  <Mail className="w-3.5 h-3.5" /> Send Quote
                </button>
              )}
              {(selectedOrder.state === "draft" || selectedOrder.state === "sent") && (
                <button
                  type="button"
                  disabled={busyAction}
                  onClick={() => runOrderAction(selectedOrder.name, "confirm")}
                  className="nd-btn-primary flex-1 h-10"
                >
                  Confirm & Reserve
                </button>
              )}
              {selectedOrder.state === "sale" && (
                <button
                  type="button"
                  disabled={busyAction}
                  onClick={() => runOrderAction(selectedOrder.name, "invoice")}
                  className="nd-btn-secondary h-10 px-3 text-xs"
                >
                  <FileText className="w-3.5 h-3.5" /> Invoice
                </button>
              )}
              {selectedOrder.state === "sale" &&
                selectedOrder.delivery_status !== "delivered" &&
                selectedOrder.delivery_status !== "full" && (
                  <button
                    type="button"
                    disabled={busyAction}
                    onClick={() => runOrderAction(selectedOrder.name, "deliver")}
                    className="nd-btn-primary flex-1 h-10 gap-1.5"
                  >
                    <Truck className="w-4 h-4" /> Deliver
                  </button>
                )}
              {selectedOrder.state !== "cancel" && (
                <button
                  type="button"
                  disabled={busyAction}
                  onClick={() => runOrderAction(selectedOrder.name, "cancel")}
                  className="nd-btn-destructive h-10 px-3 text-xs"
                >
                  Cancel
                </button>
              )}
            </div>
          )
        }
      >
        {selectedOrder && (
          <div className="space-y-5">
            <div className="flex items-center justify-between py-3 border-b border-[var(--border)]">
              <div className="flex items-center gap-2">
                <StatusBadge value={selectedOrder.state} />
                <StatusBadge value={selectedOrder.delivery_status} />
              </div>
              <div className="font-doto text-2xl font-bold tabular-nums text-[var(--text-display)]">
                ${selectedOrder.amount_total.toFixed(2)}
              </div>
            </div>

            <div className="space-y-2">
              <div className="label-tech">Line Items</div>
              <div className="divide-y divide-[var(--border)] border-y border-[var(--border)]">
                {(selectedOrder.lines || []).map((line) => (
                  <div key={line.id} className="py-2.5 flex items-center justify-between gap-3 text-sm">
                    <div>
                      <div className="font-medium text-[var(--text-display)]">{line.product_name}</div>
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

            {/* Scheduled Activities */}
            <div className="space-y-2">
              <div className="label-tech">Follow-Up Activities ({activities.length})</div>
              <form onSubmit={submitActivity} className="flex gap-2">
                <input
                  value={actSummary}
                  onChange={(e) => setActSummary(e.target.value)}
                  placeholder="Schedule follow-up task..."
                  className="h-10 flex-1 px-3 rounded-[10px] border border-[var(--border-visible)] bg-[var(--surface-raised)] text-xs text-[var(--text-display)]"
                />
                <button type="submit" disabled={busyAction} className="nd-btn-secondary h-10 min-h-[40px] px-3 text-[11px]">
                  Add
                </button>
              </form>
              <div className="space-y-1.5">
                {activities.map((a) => (
                  <div key={a.id} className="p-2.5 rounded-[8px] border border-[var(--border)] flex items-center justify-between gap-2 text-xs">
                    <div>
                      <div className="text-[var(--text-display)]">{a.summary}</div>
                      <div className="font-mono text-[10px] text-[var(--text-secondary)]">
                        {a.activity_type.toUpperCase()} · Due {a.due_date || "N/A"}
                      </div>
                    </div>
                    {a.state === "open" ? (
                      <button
                        type="button"
                        onClick={() => api.completeActivity(a.id).then(() => inspectOrder(selectedOrder.name))}
                        className="h-7 px-2 rounded-full border border-[var(--border-visible)] text-[10px] font-mono inline-flex items-center gap-1"
                      >
                        <Check className="w-3 h-3" /> Done
                      </button>
                    ) : (
                      <StatusBadge value="done" />
                    )}
                  </div>
                ))}
              </div>
            </div>

            {/* Chatter Notes */}
            <div className="space-y-2">
              <div className="label-tech">Internal Chatter & Dispatch Log</div>
              <form onSubmit={submitNote} className="flex gap-2">
                <input
                  value={noteInput}
                  onChange={(e) => setNoteInput(e.target.value)}
                  placeholder="Log internal note on order..."
                  className="h-10 flex-1 px-3 rounded-[10px] border border-[var(--border-visible)] bg-[var(--surface-raised)] text-xs text-[var(--text-display)]"
                />
                <button type="submit" disabled={busyAction} className="nd-btn-secondary h-10 min-h-[40px] px-3 text-[11px]">
                  Log
                </button>
              </form>
              <div className="space-y-2">
                {(selectedOrder.messages || []).map((m) => (
                  <div
                    key={m.id}
                    className="p-3 rounded-[10px] border border-[var(--border)] text-xs space-y-1"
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
          </div>
        )}
      </SlideDrawer>

      {/* New Template Drawer */}
      <SlideDrawer
        open={tplOpen}
        onClose={() => setTplOpen(false)}
        title="New Quotation Template"
        subtitle="Reusable Order Preset"
      >
        <form onSubmit={handleCreateTemplate} className="space-y-4">
          <div>
            <label className="label-tech block mb-1.5">Template Name</label>
            <input
              required
              value={tplName}
              onChange={(e) => setTplName(e.target.value)}
              placeholder="Wholesale Trial Kit"
              className="h-11 w-full px-3.5 rounded-[10px] border border-[var(--border-visible)] bg-[var(--surface-raised)] text-sm text-[var(--text-display)]"
            />
          </div>
          <div>
            <label className="label-tech block mb-1.5">Product SKU</label>
            <PopoverSelect
              value={tplSku}
              onChange={setTplSku}
              options={products.map((p) => ({ value: p.sku, label: `${p.sku} · ${p.name}` }))}
            />
          </div>
          <div>
            <label className="label-tech block mb-1.5">Default Qty</label>
            <input
              type="number"
              min={1}
              value={tplQty}
              onChange={(e) => setTplQty(e.target.value)}
              className="h-11 w-full px-3.5 rounded-[10px] border border-[var(--border-visible)] bg-[var(--surface-raised)] text-sm font-mono text-[var(--text-display)]"
            />
          </div>
          <button type="submit" disabled={busyAction} className="nd-btn-primary w-full h-11">
            Save Quotation Template
          </button>
        </form>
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
