"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import dynamic from "next/dynamic";
import {
  Check,
  Copy,
  FileText,
  Lock,
  PenTool,
  Plus,
  Send,
  ShieldCheck,
  Truck,
  Unlock,
  XCircle,
} from "lucide-react";
import { AppShell } from "@/components/shell/AppShell";
import { ActionMenu } from "@/components/ui/ActionMenu";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { EmptyState } from "@/components/ui/EmptyState";
import { PopoverSelect } from "@/components/ui/PopoverSelect";
import { SkeletonBox, SkeletonProvider } from "@/components/ui/Skeleton";
import { SlideDrawer } from "@/components/ui/SlideDrawer";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { KanbanBoard } from "@/components/views/KanbanBoard";
import { ViewToolbar, exportRowsToCsv, type ViewMode } from "@/components/views/ViewToolbar";
import type { CalendarView as CalendarViewType } from "@/components/views/CalendarView";
import type { CardGrid as CardGridType } from "@/components/views/CardGrid";
import type { GraphView as GraphViewType } from "@/components/views/GraphView";
import type { PivotTable as PivotTableType } from "@/components/views/PivotTable";

const CalendarView = dynamic(() => import("@/components/views/CalendarView").then((m) => m.CalendarView), { ssr: false }) as typeof CalendarViewType;
const CardGrid = dynamic(() => import("@/components/views/CardGrid").then((m) => m.CardGrid), { ssr: false }) as typeof CardGridType;
const ChatterPanel = dynamic(() => import("@/components/views/ChatterPanel").then((m) => m.ChatterPanel), { ssr: false });
const GraphView = dynamic(() => import("@/components/views/GraphView").then((m) => m.GraphView), { ssr: false }) as typeof GraphViewType;
const PivotTable = dynamic(() => import("@/components/views/PivotTable").then((m) => m.PivotTable), { ssr: false }) as typeof PivotTableType;
import { useInfiniteScroll } from "@/hooks/useInfiniteScroll";
import { useServerEvents } from "@/lib/useServerEvents";
import {
  api,
  parseApiError,
  type FiscalPosition,
  type Partner,
  type PaymentTerm,
  type Pricelist,
  type Product,
  type QuotationTemplate,
  type SaleOrder,
  type SalesTeam,
  type TaxDef,
} from "@/lib/api";

export default function OrdersPage() {
  const [tab, setTab] = useState<"orders" | "settings">("orders");
  const [viewMode, setViewMode] = useState<ViewMode>("list");
  const [statusFilter, setStatusFilter] = useState("");
  const [search, setSearch] = useState("");
  const [urlReady, setUrlReady] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);

  const [orders, setOrders] = useState<SaleOrder[]>([]);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);

  const [partners, setPartners] = useState<Partner[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [pricelists, setPricelists] = useState<Pricelist[]>([]);
  const [templates, setTemplates] = useState<QuotationTemplate[]>([]);
  const [salesTeams, setSalesTeams] = useState<SalesTeam[]>([]);
  const [taxes, setTaxes] = useState<TaxDef[]>([]);
  const [paymentTerms, setPaymentTerms] = useState<PaymentTerm[]>([]);
  const [fiscalPositions, setFiscalPositions] = useState<FiscalPosition[]>([]);

  const [selected, setSelected] = useState<SaleOrder | null>(null);

  // Create Quotation Drawer
  const [createOpen, setCreateOpen] = useState(false);
  const [qPartnerId, setQPartnerId] = useState("");
  const [qTeamId, setQTeamId] = useState("");
  const [qPricelistId, setQPricelistId] = useState("1");
  const [qPaymentTermId, setQPaymentTermId] = useState("");
  const [qFiscalId, setQFiscalId] = useState("");
  const [qTemplateId, setQTemplateId] = useState("");
  const [qPolicy, setQPolicy] = useState<"ordered" | "delivered">("ordered");
  const [qValidity, setQValidity] = useState("");
  const [qUtmSource, setQUtmSource] = useState("");
  const [qAutoConfirm, setQAutoConfirm] = useState(false);
  const [qLines, setQLines] = useState<Array<{ sku: string; quantity: number; discount: number; tax_id?: number; uom_name: string }>>([
    { sku: "SKU-1", quantity: 1, discount: 0, uom_name: "Units" },
  ]);

  // Digital Sign & Invoice Drawers
  const [acceptTarget, setAcceptTarget] = useState<SaleOrder | null>(null);
  const [signerName, setSignerName] = useState("");
  const [invTarget, setInvTarget] = useState<SaleOrder | null>(null);
  const [invType, setInvType] = useState<"regular" | "down_payment_percent" | "down_payment_fixed">("regular");
  const [invValue, setInvValue] = useState("30");

  // Team create
  const [teamName, setTeamName] = useState("");
  const [teamTarget, setTeamTarget] = useState("100000");

  const [busy, setBusy] = useState(false);
  const [cancelOrderTarget, setCancelOrderTarget] = useState<SaleOrder | null>(null);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");

  const fetchOrdersPage = useCallback(
    async (pg: number, append: boolean) => {
      if (append) setLoadingMore(true);
      else setLoading(true);
      try {
        const res = await api.listOrders({
          page: pg,
          per_page: 25,
          status: statusFilter || undefined,
          search: search.trim() || undefined,
        });
        setOrders((prev) => (append ? [...prev, ...(res.data || [])] : res.data || []));
        setPage(pg);
        setHasMore(Boolean(res.meta?.has_more));
      } catch (err) {
        setError(parseApiError(err, "Unable to load sales orders"));
      } finally {
        setLoading(false);
        setLoadingMore(false);
      }
    },
    [statusFilter, search]
  );

  const loadDeps = useCallback(async () => {
    try {
      const [pRes, prRes, plRes, tplRes, stRes, txRes, ptRes, fpRes] = await Promise.all([
        api.listPartners().catch(() => ({ data: [] as Partner[] })),
        api.listProducts({ per_page: 100 }),
        api.listPricelists().catch(() => ({ data: [] as Pricelist[] })),
        api.listQuotationTemplates().catch(() => ({ data: [] as QuotationTemplate[] })),
        api.listSalesTeams().catch(() => ({ data: [] as SalesTeam[] })),
        api.listTaxes().catch(() => ({ data: [] as TaxDef[] })),
        api.listPaymentTerms().catch(() => ({ data: [] as PaymentTerm[] })),
        api.listFiscalPositions().catch(() => ({ data: [] as FiscalPosition[] })),
      ]);
      setPartners(pRes.data || []);
      setProducts(prRes.data || []);
      setPricelists(plRes.data || []);
      setTemplates(tplRes.data || []);
      setSalesTeams(stRes.data || []);
      setTaxes(txRes.data || []);
      setPaymentTerms(ptRes.data || []);
      setFiscalPositions(fpRes.data || []);
    } catch {
      // keep existing deps
    }
  }, []);

  useEffect(() => {
    if (typeof window !== "undefined") {
      const sp = new URLSearchParams(window.location.search);
      const q = sp.get("search");
      if (q) setSearch(q);
      if (sp.get("new") === "1") setCreateOpen(true);
      const openRef = sp.get("open");
      if (openRef) {
        void api.getOrder(openRef).then(setSelected).catch(() => {});
      }
    }
    setUrlReady(true);
  }, []);

  useEffect(() => {
    if (!urlReady) return;
    void fetchOrdersPage(1, false);
  }, [urlReady, fetchOrdersPage]);

  useEffect(() => {
    void loadDeps();
  }, [loadDeps]);

  const sseRefreshTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useServerEvents({
    events: ["order.confirmed", "order.delivered", "order.cancelled", "payment.updated"],
    onEvent: () => {
      if (sseRefreshTimer.current) clearTimeout(sseRefreshTimer.current);
      sseRefreshTimer.current = setTimeout(() => {
        void fetchOrdersPage(1, false);
      }, 400);
    },
  });

  const sentinelRef = useInfiniteScroll({
    hasMore: tab === "orders" && viewMode === "list" && hasMore,
    loading: loading || loadingMore,
    onLoadMore: () => fetchOrdersPage(page + 1, true),
  });

  async function refreshSelected(name: string) {
    try {
      const detail = await api.getOrder(name);
      setSelected(detail);
    } catch {
      // ignore
    }
  }

  async function runAction(fn: () => Promise<unknown>, okMsg: string, detailName?: string) {
    setBusy(true);
    setError("");
    try {
      await fn();
      setNotice(okMsg);
      await fetchOrdersPage(1, false);
      if (detailName) await refreshSelected(detailName);
    } catch (err) {
      setError(parseApiError(err, "Order action failed"));
    } finally {
      setBusy(false);
    }
  }

  async function handleSendQuote(orderName: string) {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const res = await api.sendQuotation(orderName);
      const d = res.delivery;
      const deliveredVia: string[] = [];
      if (d?.email_status === "sent") {
        deliveredVia.push(`Email (${d.email_recipient || "customer"})`);
      }
      if (d?.telegram_status === "sent") {
        deliveredVia.push("Telegram");
      }

      if (deliveredVia.length > 0) {
        setNotice(`[SENT] Quotation ${orderName} delivered via ${deliveredVia.join(" & ")}.`);
      } else if (d?.email_status === "failed") {
        setError(
          `Quotation ${orderName} marked Sent, but SMTP email delivery failed. Check Gmail SMTP credentials in Integrations.`
        );
      } else {
        setError(
          `Quotation ${orderName} marked Sent, but no external channel delivered it (configure Gmail SMTP in Integrations or link the customer's Telegram chat).`
        );
      }
      await fetchOrdersPage(1, false);
      if (selected?.name === orderName) await refreshSelected(orderName);
    } catch (err) {
      setError(parseApiError(err, "Unable to send quotation"));
    } finally {
      setBusy(false);
    }
  }

  async function submitQuotation(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const created = await api.createOrder({
        partner_id: qPartnerId ? Number(qPartnerId) : undefined,
        pricelist_id: qPricelistId ? Number(qPricelistId) : undefined,
        sales_team_id: qTeamId ? Number(qTeamId) : undefined,
        payment_term_id: qPaymentTermId ? Number(qPaymentTermId) : undefined,
        fiscal_position_id: qFiscalId ? Number(qFiscalId) : undefined,
        template_id: qTemplateId ? Number(qTemplateId) : undefined,
        invoicing_policy: qPolicy,
        validity_date: qValidity || undefined,
        utm_source: qUtmSource.trim() || undefined,
        auto_confirm: qAutoConfirm,
        source: "web",
        lines: qLines.map((l) => ({ sku: l.sku, quantity: l.quantity, discount: l.discount, tax_id: l.tax_id, uom_name: l.uom_name })),
      });
      setNotice(`[CREATED] ${created.name} (${created.state.toUpperCase()})`);
      setCreateOpen(false);
      await fetchOrdersPage(1, false);
    } catch (err) {
      setError(parseApiError(err, "Failed to create quotation"));
    } finally {
      setBusy(false);
    }
  }

  const kanbanCols = [
    { key: "draft", label: "Quotation" },
    { key: "sent", label: "Sent" },
    { key: "sale", label: "Sales Order" },
    { key: "done", label: "Locked / Done" },
    { key: "cancel", label: "Cancelled" },
  ].map((c) => {
    const list = orders.filter((o) => o.state === c.key);
    return { key: c.key, label: c.label, items: list, totalAmount: list.reduce((s, o) => s + o.amount_total, 0) };
  });

  return (
    <AppShell
      title="Sales & Quotations"
      subtitle="Full quote-to-cash workflow: templates, teams, taxes, margins, digital sign, down payments & chatter"
    >
      <SkeletonProvider loading={loading && orders.length === 0}>
        <div className="space-y-6">
          {notice && <div className="py-2.5 border-b border-[var(--success)]/40 text-xs font-mono text-[var(--success)]">{notice}</div>}
          {error && <div className="py-2.5 border-b border-[var(--accent)]/40 text-xs font-mono text-[var(--accent)]">[ERROR: {error}]</div>}

          <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[var(--border)]">
            <div className="flex flex-wrap items-center gap-1.5">
              {[
                { id: "orders", label: `Orders & Quotes (${orders.length})` },
                { id: "settings", label: `Global Settings (${templates.length + salesTeams.length})` },
              ].map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setTab(t.id as "orders" | "settings")}
                  className={`h-9 px-3.5 rounded-full text-[11px] font-mono uppercase tracking-[0.05em] transition-all ${
                    tab === t.id
                      ? "bg-[var(--surface-invert)] text-[var(--text-on-invert)]"
                      : "border border-[var(--border-visible)] text-[var(--text-secondary)] hover:text-[var(--text-display)]"
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>

            <button type="button" onClick={() => setCreateOpen(true)} className="nd-btn-primary h-10 px-4 text-xs">
              <Plus className="w-4 h-4" /> New Quotation
            </button>
          </div>

          {tab === "orders" && (
            <div className="space-y-4">
              <ViewToolbar
                search={search}
                onSearchChange={setSearch}
                searchPlaceholder="Search SO00001 or customer..."
                activeFilter={statusFilter}
                onFilterChange={setStatusFilter}
                filters={[
                  { value: "", label: "All States" },
                  { value: "draft", label: "Quotation" },
                  { value: "sent", label: "Sent" },
                  { value: "sale", label: "Confirmed" },
                  { value: "cancel", label: "Cancelled" },
                ]}
                modes={["list", "kanban", "card", "calendar", "pivot", "graph"]}
                viewMode={viewMode}
                onViewModeChange={setViewMode}
                onExportCsv={() =>
                  exportRowsToCsv(
                    "sales-orders.csv",
                    ["Reference", "Customer", "Team", "Subtotal", "Tax", "Total", "Margin", "State", "Delivery"],
                    orders.map((o) => [o.name, o.partner_name, o.sales_team_name || "", o.amount_untaxed, o.amount_tax, o.amount_total, o.margin_total || 0, o.state, o.delivery_status])
                  )
                }
              />

              <SkeletonBox className="w-full">
                {viewMode === "kanban" && (
                  <KanbanBoard
                    columns={kanbanCols}
                    onCardClick={(o) => {
                      setSelected(o);
                      void refreshSelected(o.name);
                    }}
                    renderCard={(o) => (
                      <>
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono text-xs font-bold text-[var(--text-display)]">{o.name}</span>
                          <StatusBadge value={o.state} />
                        </div>
                        <div className="text-sm font-medium text-[var(--text-display)] truncate">{o.partner_name}</div>
                        <div className="flex items-center justify-between text-xs font-mono text-[var(--text-secondary)]">
                          <span>{o.sales_team_name || o.source.toUpperCase()}</span>
                          <span className="font-bold text-[var(--text-display)]">${o.amount_total.toFixed(2)}</span>
                        </div>
                      </>
                    )}
                  />
                )}

                {viewMode === "card" && (
                  <CardGrid
                    items={orders}
                    keyExtractor={(o) => o.id}
                    renderCard={(o) => (
                      <div onClick={() => { setSelected(o); void refreshSelected(o.name); }} className="nd-card p-4 space-y-2.5 cursor-pointer">
                        <div className="flex items-center justify-between"><span className="font-mono text-xs font-bold">{o.name}</span><StatusBadge value={o.state} /></div>
                        <div className="font-medium text-sm text-[var(--text-display)]">{o.partner_name}</div>
                        <div className="text-xs font-mono text-[var(--text-secondary)]">
                          Terms: {o.payment_terms || "immediate"} · Margin: ${(o.margin_total || 0).toFixed(2)}
                        </div>
                        <div className="pt-2 border-t border-[var(--border)] flex items-center justify-between">
                          <StatusBadge value={o.delivery_status} />
                          <span className="font-doto text-xl text-[var(--text-display)]">${o.amount_total.toFixed(2)}</span>
                        </div>
                      </div>
                    )}
                  />
                )}

                {viewMode === "calendar" && (
                  <CalendarView
                    events={orders.map((o) => ({
                      id: o.id,
                      date: o.validity_date || o.date_order || o.created_at || new Date().toISOString(),
                      label: `${o.name} · $${o.amount_total.toFixed(0)}`,
                      tone: o.state === "sale" || o.state === "done" ? "success" : o.state === "cancel" ? "accent" : "default",
                      raw: o,
                    }))}
                    onSelectEvent={(o) => { setSelected(o); void refreshSelected(o.name); }}
                  />
                )}

                {viewMode === "pivot" && (
                  <PivotTable
                    items={orders}
                    filename="orders-pivot.csv"
                    dimensions={[
                      { key: "customer", label: "Customer", getValue: (o) => o.partner_name },
                      { key: "team", label: "Sales Team", getValue: (o) => o.sales_team_name || "Direct" },
                      { key: "state", label: "Stage", getValue: (o) => o.state },
                    ]}
                    measures={[
                      { key: "total", label: "Revenue ($)", getValue: (o) => o.amount_total, format: (v) => `$${v.toFixed(2)}` },
                      { key: "margin", label: "Margin ($)", getValue: (o) => o.margin_total || 0, format: (v) => `$${v.toFixed(2)}` },
                      { key: "count", label: "Order Count", getValue: () => 1 },
                    ]}
                  />
                )}

                {viewMode === "graph" && (
                  <GraphView
                    title="Order Revenue by Customer"
                    items={orders}
                    metrics={[
                      { key: "rev", label: "Order Total ($)", groupBy: (o) => o.partner_name, valueOf: (o) => o.amount_total, format: (v) => `$${v.toFixed(2)}` },
                      { key: "team", label: "By Sales Team ($)", groupBy: (o) => o.sales_team_name || "Unassigned", valueOf: (o) => o.amount_total, format: (v) => `$${v.toFixed(2)}` },
                    ]}
                  />
                )}

                {viewMode === "list" && (
                  !loading && orders.length === 0 ? (
                    <EmptyState
                      icon={FileText}
                      title="No sales orders found"
                      description="Create a quotation to get started or clear any active search and state filters."
                      action={
                        <div className="flex flex-wrap items-center justify-center gap-2">
                          {(search || statusFilter) && (
                            <button
                              type="button"
                              onClick={() => {
                                setSearch("");
                                setStatusFilter("");
                              }}
                              className="nd-btn-secondary h-9 px-4 text-xs"
                            >
                              Clear Filters
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => setCreateOpen(true)}
                            className="nd-btn-primary h-9 px-4 text-xs"
                          >
                            <Plus className="w-3.5 h-3.5" /> New Quotation
                          </button>
                        </div>
                      }
                    />
                  ) : (
                    <div className="divide-y divide-[var(--border)]">
                      {orders.map((o) => (
                      <div key={o.id} className="py-4 flex flex-wrap items-center justify-between gap-3">
                        <button type="button" onClick={() => { setSelected(o); void refreshSelected(o.name); }} className="text-left min-w-0 space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-mono text-sm font-bold text-[var(--text-display)]">{o.name}</span>
                            <StatusBadge value={o.state} />
                            <StatusBadge
                              value={o.payment_state || "unpaid"}
                              label={o.payment_state === "pending" ? "PAY PENDING" : undefined}
                            />
                            <StatusBadge
                              value={o.delivery_status}
                              label={o.delivery_status === "pending" ? "TO DELIVER" : undefined}
                            />
                            {o.signed_by && <StatusBadge value="sale" label={`SIGNED: ${o.signed_by}`} />}
                            {o.opportunity_id && o.opportunity_ref && (
                              <Link
                                href={`/crm?lead=${o.opportunity_id}`}
                                onClick={(e) => e.stopPropagation()}
                                className="inline-flex items-center px-2 py-0.5 rounded-[4px] border border-[var(--border-visible)] text-[10px] font-mono uppercase tracking-[0.06em] text-[var(--text-display)] hover:border-[var(--accent)]"
                              >
                                CRM: {o.opportunity_ref}
                              </Link>
                            )}
                          </div>
                          <div className="text-xs font-mono text-[var(--text-secondary)]">
                            {o.partner_name} · {o.sales_team_name || "Direct"} · Terms: {o.payment_terms || "immediate"} · Margin: ${(o.margin_total || 0).toFixed(2)}
                          </div>
                        </button>

                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono text-sm font-bold text-[var(--text-display)] tabular-nums">${o.amount_total.toFixed(2)}</span>
                          {o.state === "draft" && (
                            <button type="button" disabled={busy} onClick={() => void handleSendQuote(o.name)} className="nd-btn-secondary h-9 min-h-[36px] px-3 text-[11px]">
                              <Send className="w-3.5 h-3.5" /> Send Quote
                            </button>
                          )}
                          {(o.state === "draft" || o.state === "sent") && (
                            <button type="button" disabled={busy} onClick={() => void runAction(() => api.confirmOrder(o.name), `[CONFIRMED] ${o.name} confirmed`)} className="nd-btn-primary h-9 min-h-[36px] px-3 text-[11px]">
                              <Check className="w-3.5 h-3.5" /> Confirm
                            </button>
                          )}
                          {(o.state === "sale" || o.state === "done") && o.delivery_status !== "full" && (
                            <button type="button" disabled={busy} onClick={() => void runAction(() => api.deliverOrder(o.name), `[DELIVERED] ${o.name}`)} className="nd-btn-secondary h-9 min-h-[36px] px-3 text-[11px]">
                              <Truck className="w-3.5 h-3.5" /> Deliver
                            </button>
                          )}
                          <ActionMenu
                            label={`Actions for ${o.name}`}
                            items={[
                              { label: "Inspect, Activities & Chatter", onSelect: () => { setSelected(o); void refreshSelected(o.name); } },
                              ...(o.state === "sent"
                                ? [{ label: "Resend Quotation", onSelect: () => void handleSendQuote(o.name) }]
                                : []),
                              ...(o.state === "draft" || o.state === "sent"
                                ? [{ label: "Digital Accept / Sign", onSelect: () => { setSignerName(o.partner_name); setAcceptTarget(o); } }]
                                : []),
                              ...(o.state === "sale" || o.state === "done"
                                ? [{ label: "Create Invoice / Down Payment", onSelect: () => { setInvTarget(o); setInvType("regular"); } }]
                                : []),
                              { label: "Duplicate Quote", onSelect: () => void runAction(() => api.duplicateOrder(o.name), `[CLONED] Duplicated ${o.name}`) },
                              ...(!o.locked && o.state !== "cancel"
                                ? [{ label: "Cancel Order", tone: "danger" as const, onSelect: () => setCancelOrderTarget(o) }]
                                : []),
                            ]}
                          />
                        </div>
                      </div>
                    ))}
                      <div ref={sentinelRef} className="py-4 text-center text-xs font-mono text-[var(--text-secondary)]">
                        {loadingMore ? "[LOADING MORE ORDERS...]" : hasMore ? "Scroll for more" : ""}
                      </div>
                    </div>
                  )
                )}
              </SkeletonBox>
            </div>
          )}

          {tab === "settings" && (
            <div className="space-y-8 anim-page-enter">
              <section className="space-y-3">
                <div className="label-tech">Quotation Templates ({templates.length})</div>
                {templates.length === 0 ? (
                  <EmptyState
                    compact
                    icon={FileText}
                    title="No quotation templates"
                    description="Reusable quotation templates will list here for one-click sales proposals."
                  />
                ) : (
                  <div className="divide-y divide-[var(--border)] border-y border-[var(--border)]">
                    {templates.map((tpl) => (
                      <div key={tpl.id} className="py-3.5 flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <div className="font-medium text-sm text-[var(--text-display)]">{tpl.name} (Valid {tpl.validity_days}d)</div>
                          <div className="text-xs font-mono text-[var(--text-secondary)]">
                            {tpl.lines.map((l) => `${l.sku}×${l.quantity}@$${l.price_unit}`).join(", ")}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            setQTemplateId(String(tpl.id));
                            setQLines(tpl.lines.map((l) => ({ sku: l.sku, quantity: l.quantity, discount: 0, uom_name: "Units" })));
                            setCreateOpen(true);
                          }}
                          className="nd-btn-secondary h-9 px-3 text-xs"
                        >
                          Use Template
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </section>

              <section className="space-y-4">
                <div className="label-tech">Sales Teams ({salesTeams.length})</div>
                {salesTeams.length === 0 ? (
                  <EmptyState compact icon={ShieldCheck} title="No sales teams configured" />
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {salesTeams.map((t) => (
                      <div key={t.id} className="nd-card p-5 space-y-1.5">
                        <div className="label-tech flex items-center gap-1.5"><ShieldCheck className="w-3.5 h-3.5 text-[var(--accent)]" /> Sales Team</div>
                        <div className="text-base font-medium text-[var(--text-display)]">{t.name}</div>
                        <div className="font-doto text-2xl text-[var(--text-display)]">${t.invoiced_target.toLocaleString()} Target</div>
                      </div>
                    ))}
                  </div>
                )}
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    void runAction(() => api.createSalesTeam({ name: teamName, invoiced_target: Number(teamTarget) || 50000 }), `[TEAM] Added ${teamName}`).then(() => { setTeamName(""); void loadDeps(); });
                  }}
                  className="flex flex-wrap gap-2 pt-2"
                >
                  <input required value={teamName} onChange={(e) => setTeamName(e.target.value)} placeholder="New sales team name..." className="h-10 px-3 rounded-[8px] border border-[var(--border-visible)] bg-transparent text-xs" />
                  <input type="number" value={teamTarget} onChange={(e) => setTeamTarget(e.target.value)} className="w-32 h-10 px-3 rounded-[8px] border border-[var(--border-visible)] bg-transparent text-xs font-mono" />
                  <button type="submit" disabled={busy} className="nd-btn-secondary h-10 px-4 text-xs">Add Team</button>
                </form>
              </section>
            </div>
          )}
        </div>
      </SkeletonProvider>

      {/* CREATE QUOTATION DRAWER */}
      <SlideDrawer open={createOpen} onClose={() => setCreateOpen(false)} title="New Sales Quotation" subtitle="Templates, pricelists, taxes, payment terms, and live margins">
        <form onSubmit={submitQuotation} className="space-y-3.5">
          <div className="grid grid-cols-2 gap-2.5">
            <label className="block space-y-1"><span className="label-tech">Customer</span><PopoverSelect value={qPartnerId} onChange={setQPartnerId} options={[{ value: "", label: "Retail Guest" }, ...partners.map((p) => ({ value: String(p.id), label: p.name }))]} /></label>
            <label className="block space-y-1"><span className="label-tech">Template</span><PopoverSelect value={qTemplateId} onChange={setQTemplateId} options={[{ value: "", label: "Blank Quote" }, ...templates.map((t) => ({ value: String(t.id), label: t.name }))]} /></label>
          </div>
          <div className="grid grid-cols-2 gap-2.5">
            <label className="block space-y-1"><span className="label-tech">Pricelist</span><PopoverSelect value={qPricelistId} onChange={setQPricelistId} options={pricelists.map((pl) => ({ value: String(pl.id), label: pl.name }))} /></label>
            <label className="block space-y-1"><span className="label-tech">Sales Team</span><PopoverSelect value={qTeamId} onChange={setQTeamId} options={[{ value: "", label: "Default Team" }, ...salesTeams.map((st) => ({ value: String(st.id), label: st.name }))]} /></label>
          </div>
          <div className="grid grid-cols-2 gap-2.5">
            <label className="block space-y-1"><span className="label-tech">Payment Terms</span><PopoverSelect value={qPaymentTermId} onChange={setQPaymentTermId} options={[{ value: "", label: "Immediate" }, ...paymentTerms.map((pt) => ({ value: String(pt.id), label: pt.name }))]} /></label>
            <label className="block space-y-1"><span className="label-tech">Fiscal Position</span><PopoverSelect value={qFiscalId} onChange={setQFiscalId} options={[{ value: "", label: "Standard" }, ...fiscalPositions.map((fp) => ({ value: String(fp.id), label: fp.name }))]} /></label>
          </div>
          <div className="grid grid-cols-3 gap-2">
            <label className="block space-y-1"><span className="label-tech">Invoicing</span><PopoverSelect value={qPolicy} onChange={(v) => setQPolicy(v as "ordered" | "delivered")} options={[{ value: "ordered", label: "Ordered Qty" }, { value: "delivered", label: "Delivered Qty" }]} /></label>
            <label className="block space-y-1"><span className="label-tech">Expiration</span><input type="date" value={qValidity} onChange={(e) => setQValidity(e.target.value)} className="w-full h-10 px-2 rounded-[8px] border border-[var(--border-visible)] bg-transparent text-xs font-mono" /></label>
            <label className="block space-y-1"><span className="label-tech">UTM Source</span><input value={qUtmSource} onChange={(e) => setQUtmSource(e.target.value)} placeholder="web / email" className="w-full h-10 px-2 rounded-[8px] border border-[var(--border-visible)] bg-transparent text-xs" /></label>
          </div>

          <div className="space-y-2 pt-2 border-t border-[var(--border)]">
            <div className="flex items-center justify-between">
              <span className="label-tech">Order Lines</span>
              <button type="button" onClick={() => setQLines([...qLines, { sku: products[0]?.sku || "SKU-1", quantity: 1, discount: 0, uom_name: "Units" }])} className="text-xs font-mono text-[var(--accent)]">+ Add Line</button>
            </div>
            {qLines.map((ln, idx) => (
              <div key={idx} className="grid grid-cols-12 gap-1.5 items-center">
                <div className="col-span-5"><PopoverSelect value={ln.sku} onChange={(v) => setQLines(qLines.map((r, i) => (i === idx ? { ...r, sku: v } : r)))} options={products.map((p) => ({ value: p.sku, label: `${p.sku} · $${p.price}` }))} /></div>
                <input type="number" min={1} value={ln.quantity} onChange={(e) => setQLines(qLines.map((r, i) => (i === idx ? { ...r, quantity: Number(e.target.value) } : r)))} className="col-span-2 h-10 px-2 rounded-[8px] border border-[var(--border-visible)] bg-transparent text-xs font-mono" />
                <input type="number" min={0} max={100} value={ln.discount} onChange={(e) => setQLines(qLines.map((r, i) => (i === idx ? { ...r, discount: Number(e.target.value) } : r)))} placeholder="Disc%" className="col-span-2 h-10 px-2 rounded-[8px] border border-[var(--border-visible)] bg-transparent text-xs font-mono" />
                <div className="col-span-3"><PopoverSelect value={String(ln.tax_id || "")} onChange={(v) => setQLines(qLines.map((r, i) => (i === idx ? { ...r, tax_id: v ? Number(v) : undefined } : r)))} options={[{ value: "", label: "No Tax" }, ...taxes.map((t) => ({ value: String(t.id), label: `${t.amount}%` }))]} /></div>
              </div>
            ))}
          </div>

          <label className="flex items-center gap-2 text-xs font-mono">
            <input type="checkbox" checked={qAutoConfirm} onChange={(e) => setQAutoConfirm(e.target.checked)} />
            Auto-Confirm Sales Order immediately (otherwise Draft Quote)
          </label>
          <button type="submit" disabled={busy} className="nd-btn-primary w-full h-11 justify-center">Create Quotation</button>
        </form>
      </SlideDrawer>

      {/* DIGITAL SIGN DRAWER */}
      <SlideDrawer open={Boolean(acceptTarget)} onClose={() => setAcceptTarget(null)} title={`Accept & Sign · ${acceptTarget?.name || ""}`}>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!acceptTarget) return;
            void runAction(() => api.acceptOrder(acceptTarget.name, signerName), `[SIGNED] ${acceptTarget.name} accepted by ${signerName}`, acceptTarget.name).then(() => setAcceptTarget(null));
          }}
          className="space-y-4"
        >
          <label className="block space-y-1.5"><span className="label-tech">Full Legal Signature Name *</span><input required value={signerName} onChange={(e) => setSignerName(e.target.value)} className="w-full h-11 px-3 rounded-[10px] border border-[var(--border-visible)] bg-transparent text-sm" /></label>
          <button type="submit" disabled={busy} className="nd-btn-primary w-full h-11 justify-center"><PenTool className="w-4 h-4" /> Sign & Confirm Order</button>
        </form>
      </SlideDrawer>

      {/* INVOICE / DOWN PAYMENT DRAWER */}
      <SlideDrawer open={Boolean(invTarget)} onClose={() => setInvTarget(null)} title={`Create Invoice · ${invTarget?.name || ""}`}>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!invTarget) return;
            void runAction(
              () => api.createInvoiceFromOrder(invTarget.name, { invoice_type: invType, down_payment_value: invType === "regular" ? undefined : Number(invValue) || 30 }),
              `[INVOICED] Created ${invType} invoice for ${invTarget.name}`,
              invTarget.name
            ).then(() => setInvTarget(null));
          }}
          className="space-y-4"
        >
          <label className="block space-y-1.5">
            <span className="label-tech">Invoice Type</span>
            <PopoverSelect
              value={invType}
              onChange={(v) => setInvType(v as typeof invType)}
              options={[
                { value: "regular", label: "Regular Invoice (100%)" },
                { value: "down_payment_percent", label: "Down Payment (%)" },
                { value: "down_payment_fixed", label: "Down Payment (Fixed $)" },
              ]}
            />
          </label>
          {invType !== "regular" && (
            <label className="block space-y-1.5">
              <span className="label-tech">{invType === "down_payment_percent" ? "Percentage (%)" : "Amount ($)"}</span>
              <input type="number" step="0.01" required value={invValue} onChange={(e) => setInvValue(e.target.value)} className="w-full h-11 px-3 rounded-[10px] border border-[var(--border-visible)] bg-transparent text-sm font-mono" />
            </label>
          )}
          <button type="submit" disabled={busy} className="nd-btn-primary w-full h-11 justify-center"><FileText className="w-4 h-4" /> Create Draft Invoice</button>
        </form>
      </SlideDrawer>

      {/* ORDER DETAIL + CHATTER DRAWER */}
      <SlideDrawer open={Boolean(selected)} onClose={() => setSelected(null)} title={selected?.name || ""} subtitle={selected?.partner_name}>
        {selected && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-2">
              <StatusBadge value={selected.state} />
              <StatusBadge value={selected.delivery_status} />
              {selected.invoice_status && <StatusBadge value={selected.invoice_status === "invoiced" ? "paid" : "waiting"} label={`INV:${selected.invoice_status.toUpperCase()}`} />}
              {selected.opportunity_id && selected.opportunity_ref && (
                <Link
                  href={`/crm?lead=${selected.opportunity_id}`}
                  className="inline-flex items-center px-2 py-0.5 rounded-[4px] border border-[var(--border-visible)] text-[10px] font-mono uppercase tracking-[0.06em] text-[var(--text-display)] hover:border-[var(--accent)]"
                >
                  CRM: {selected.opportunity_ref} →
                </Link>
              )}
              <Link
                href={`/contacts?search=${encodeURIComponent(selected.partner_name)}`}
                className="inline-flex items-center px-2 py-0.5 rounded-[4px] border border-[var(--border-visible)] text-[10px] font-mono uppercase tracking-[0.06em] text-[var(--text-secondary)] hover:text-[var(--text-display)]"
              >
                Contact →
              </Link>
              <Link
                href={`/invoicing?search=${encodeURIComponent(selected.name)}`}
                className="inline-flex items-center px-2 py-0.5 rounded-[4px] border border-[var(--border-visible)] text-[10px] font-mono uppercase tracking-[0.06em] text-[var(--text-secondary)] hover:text-[var(--text-display)]"
              >
                Invoices →
              </Link>
            </div>
            <div className="divide-y divide-[var(--border)] border-y border-[var(--border)]">
              {selected.lines.map((l) => (
                <div key={l.id} className="py-2 flex items-center justify-between text-xs font-mono">
                  <span>{l.sku} · {l.product_name} ({l.product_uom_qty} {l.uom_name || "Units"})</span>
                  <span>${l.price_total.toFixed(2)}</span>
                </div>
              ))}
            </div>
            <div className="flex flex-wrap gap-2">
              {(selected.state === "draft" || selected.state === "sent") && (
                <button type="button" onClick={() => { setSignerName(selected.partner_name); setAcceptTarget(selected); }} className="nd-btn-primary h-9 px-3 text-xs"><PenTool className="w-3.5 h-3.5" /> Sign & Accept</button>
              )}
              {(selected.state === "sale" || selected.state === "done") && (
                <button type="button" onClick={() => setInvTarget(selected)} className="nd-btn-primary h-9 px-3 text-xs"><FileText className="w-3.5 h-3.5" /> Invoice</button>
              )}
              <button type="button" onClick={() => void runAction(() => api.duplicateOrder(selected.name), `[CLONED] ${selected.name}`)} className="nd-btn-secondary h-9 px-3 text-xs"><Copy className="w-3.5 h-3.5" /> Duplicate</button>
              {!selected.locked ? (
                <button type="button" onClick={() => void runAction(() => api.confirmOrder(selected.name), `[CONFIRMED] ${selected.name}`, selected.name)} className="nd-btn-secondary h-9 px-3 text-xs"><Lock className="w-3.5 h-3.5" /> Confirm</button>
              ) : (
                <span className="text-xs font-mono text-[var(--text-secondary)] flex items-center gap-1"><Unlock className="w-3.5 h-3.5" /> Locked</span>
              )}
              {selected.state !== "cancel" && (
                <button type="button" onClick={() => setCancelOrderTarget(selected)} className="nd-btn-destructive h-9 px-3 text-xs"><XCircle className="w-3.5 h-3.5" /> Cancel</button>
              )}
            </div>
            <ChatterPanel resModel="sale.order" resId={selected.name} messages={selected.messages} onOrderNoteAdded={() => void refreshSelected(selected.name)} />
          </div>
        )}
      </SlideDrawer>

      <ConfirmDialog
        open={Boolean(cancelOrderTarget)}
        title={`Cancel ${cancelOrderTarget?.name || ""}?`}
        description={`Cancelling ${cancelOrderTarget?.name || "this sales order"} releases any reserved warehouse inventory and voids open fulfillment moves.`}
        confirmLabel="Confirm Cancel"
        variant="destructive"
        busy={busy}
        onConfirm={async () => {
          if (!cancelOrderTarget) return;
          const targetName = cancelOrderTarget.name;
          await runAction(() => api.cancelOrder(targetName), `[CANCELLED] ${targetName}`, selected?.name === targetName ? targetName : undefined);
          setCancelOrderTarget(null);
        }}
        onCancel={() => setCancelOrderTarget(null)}
      />
    </AppShell>
  );
}
