"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import dynamic from "next/dynamic";
import { Check, CreditCard, Plus, Receipt, RotateCcw } from "lucide-react";
import { AppShell } from "@/components/shell/AppShell";
import { ActionMenu } from "@/components/ui/ActionMenu";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { EmptyState } from "@/components/ui/EmptyState";
import { PopoverSelect } from "@/components/ui/PopoverSelect";
import { SkeletonBox, SkeletonProvider } from "@/components/ui/Skeleton";
import { SlideDrawer } from "@/components/ui/SlideDrawer";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { ViewToolbar, exportRowsToCsv, type ViewMode } from "@/components/views/ViewToolbar";
import type { CalendarView as CalendarViewType } from "@/components/views/CalendarView";
import type { CardGrid as CardGridType } from "@/components/views/CardGrid";
import type { GraphView as GraphViewType } from "@/components/views/GraphView";
import type { KanbanBoard as KanbanBoardType } from "@/components/views/KanbanBoard";
import type { PivotTable as PivotTableType } from "@/components/views/PivotTable";

const CalendarView = dynamic(() => import("@/components/views/CalendarView").then((m) => m.CalendarView), { ssr: false }) as typeof CalendarViewType;
const CardGrid = dynamic(() => import("@/components/views/CardGrid").then((m) => m.CardGrid), { ssr: false }) as typeof CardGridType;
const GraphView = dynamic(() => import("@/components/views/GraphView").then((m) => m.GraphView), { ssr: false }) as typeof GraphViewType;
const KanbanBoard = dynamic(() => import("@/components/views/KanbanBoard").then((m) => m.KanbanBoard), { ssr: false }) as typeof KanbanBoardType;
const PivotTable = dynamic(() => import("@/components/views/PivotTable").then((m) => m.PivotTable), { ssr: false }) as typeof PivotTableType;
import {
  api,
  parseApiError,
  type CurrencyDef,
  type FiscalPosition,
  type Invoice,
  type JournalDef,
  type Partner,
  type PaymentItem,
  type PaymentTerm,
  type PurchaseOrder,
  type TaxDef,
} from "@/lib/api";

export default function InvoicingPage() {
  const [tab, setTab] = useState<"entries" | "payments" | "config">("entries");
  const [viewMode, setViewMode] = useState<ViewMode>("list");
  const [moveFilter, setMoveFilter] = useState<string>("");
  const [search, setSearch] = useState("");
  const [urlReady, setUrlReady] = useState(false);
  const [groupBy, setGroupBy] = useState("state");
  const [loading, setLoading] = useState(true);

  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [payments, setPayments] = useState<PaymentItem[]>([]);
  const [vendors, setVendors] = useState<Partner[]>([]);
  const [purchaseOrders, setPurchaseOrders] = useState<PurchaseOrder[]>([]);
  const [taxes, setTaxes] = useState<TaxDef[]>([]);
  const [terms, setTerms] = useState<PaymentTerm[]>([]);
  const [journals, setJournals] = useState<JournalDef[]>([]);
  const [currencies, setCurrencies] = useState<CurrencyDef[]>([]);
  const [fiscalPositions, setFiscalPositions] = useState<FiscalPosition[]>([]);

  const [selected, setSelected] = useState<Invoice | null>(null);

  // Payment drawer
  const [payTarget, setPayTarget] = useState<Invoice | null>(null);
  const [payAmount, setPayAmount] = useState("");
  const [payJournalId, setPayJournalId] = useState("");
  const [payMethod, setPayMethod] = useState("bank_transfer");
  const [payMemo, setPayMemo] = useState("");

  // Vendor bill drawer
  const [billOpen, setBillOpen] = useState(false);
  const [billSupplierName, setBillSupplierName] = useState("");
  const [billPOId, setBillPOId] = useState("");
  const [billUntaxed, setBillUntaxed] = useState("250");
  const [billTax, setBillTax] = useState("0");
  const [billOrderedQty, setBillOrderedQty] = useState("10");
  const [billReceivedQty, setBillReceivedQty] = useState("10");
  const [billBilledQty, setBillBilledQty] = useState("10");

  // Tax create form
  const [taxName, setTaxName] = useState("");
  const [taxRate, setTaxRate] = useState("8.5");

  const [busy, setBusy] = useState(false);
  const [creditNoteTarget, setCreditNoteTarget] = useState<Invoice | null>(null);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [invRes, payRes, vRes, poRes, tRes, ptRes, jRes, cRes, fpRes] = await Promise.all([
        api.listInvoices({ per_page: 100, move_type: moveFilter || undefined, search: search.trim() || undefined }),
        api.listPayments().catch(() => ({ data: [] as PaymentItem[] })),
        api.listPartners({ partner_type: "vendor" }).catch(() => ({ data: [] as Partner[] })),
        api.listPurchaseOrders().catch(() => ({ data: [] as PurchaseOrder[] })),
        api.listTaxes().catch(() => ({ data: [] as TaxDef[] })),
        api.listPaymentTerms().catch(() => ({ data: [] as PaymentTerm[] })),
        api.listJournals().catch(() => ({ data: [] as JournalDef[] })),
        api.listCurrencies().catch(() => ({ data: [] as CurrencyDef[] })),
        api.listFiscalPositions().catch(() => ({ data: [] as FiscalPosition[] })),
      ]);
      setInvoices(invRes.data || []);
      setPayments(payRes.data || []);
      setVendors(vRes.data || []);
      setPurchaseOrders(poRes.data || []);
      setTaxes(tRes.data || []);
      setTerms(ptRes.data || []);
      setJournals(jRes.data || []);
      setCurrencies(cRes.data || []);
      setFiscalPositions(fpRes.data || []);
    } catch (err) {
      setError(parseApiError(err, "Unable to load accounting ledger"));
    } finally {
      setLoading(false);
    }
  }, [moveFilter, search]);

  useEffect(() => {
    if (typeof window !== "undefined") {
      const sp = new URLSearchParams(window.location.search);
      const q = sp.get("search");
      if (q) setSearch(q);
      const mt = sp.get("move_type");
      if (mt) setMoveFilter(mt);
    }
    setUrlReady(true);
  }, []);

  useEffect(() => {
    if (!urlReady) return;
    void loadAll();
  }, [urlReady, loadAll]);

  const totalReceivable = invoices
    .filter((i) => i.move_type === "out_invoice" && i.state !== "cancel")
    .reduce((s, i) => s + (i.amount_residual ?? Math.max(0, i.amount_total - i.amount_paid)), 0);

  const totalPayable = invoices
    .filter((i) => i.move_type === "in_invoice" && i.state !== "cancel")
    .reduce((s, i) => s + (i.amount_residual ?? Math.max(0, i.amount_total - i.amount_paid)), 0);

  async function handlePost(inv: Invoice) {
    setBusy(true);
    setError("");
    try {
      await api.postInvoice(inv.id);
      setNotice(`[POSTED] Journal entry ${inv.name} confirmed`);
      await loadAll();
    } catch (err) {
      setError(parseApiError(err, "Failed to post journal entry"));
    } finally {
      setBusy(false);
    }
  }

  async function handleSendEmail(inv: Invoice) {
    setBusy(true);
    setError("");
    try {
      const res = await api.sendInvoice(inv.id);
      setNotice(`[EMAILED] Invoice ${inv.name} sent to ${res.recipient}`);
    } catch (err) {
      setError(parseApiError(err, "Failed to email invoice"));
    } finally {
      setBusy(false);
    }
  }

  async function handleCreditNote(inv: Invoice) {
    setBusy(true);
    setError("");
    try {
      const cn = await api.createCreditNote(inv.id);
      setNotice(`[REVERSED] Created credit note ${cn.name} for ${inv.name}`);
      await loadAll();
    } catch (err) {
      setError(parseApiError(err, "Failed to create credit note"));
    } finally {
      setBusy(false);
    }
  }

  function openPaymentDrawer(inv: Invoice) {
    setPayTarget(inv);
    setPayAmount(String(inv.amount_residual ?? Math.max(0, inv.amount_total - inv.amount_paid)));
    const bank = journals.find((j) => j.type === "bank");
    setPayJournalId(bank ? String(bank.id) : "");
    setPayMemo(inv.name);
  }

  async function submitPayment(e: React.FormEvent) {
    e.preventDefault();
    if (!payTarget) return;
    setBusy(true);
    setError("");
    try {
      const res = await api.registerPayment(payTarget.id, {
        amount: Math.max(0.01, Number(payAmount) || 0),
        journal_id: payJournalId ? Number(payJournalId) : undefined,
        payment_method: payMethod,
        memo: payMemo,
      });
      setNotice(`[PAYMENT] ${res.payment.name} applied to ${payTarget.name}`);
      setPayTarget(null);
      await loadAll();
    } catch (err) {
      setError(parseApiError(err, "Payment registration failed"));
    } finally {
      setBusy(false);
    }
  }

  async function submitBill(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const po = purchaseOrders.find((p) => String(p.id) === billPOId);
      const created = await api.createBill({
        supplier_name: po ? po.supplier_name : billSupplierName || vendors[0]?.name || "Vendor Partner",
        purchase_order_id: po ? po.id : undefined,
        purchase_order_ref: po ? po.name : undefined,
        amount_untaxed: Number(billUntaxed) || 0,
        amount_tax: Number(billTax) || 0,
        ordered_qty: Number(billOrderedQty) || undefined,
        received_qty: Number(billReceivedQty) || undefined,
        billed_qty: Number(billBilledQty) || undefined,
      });
      setNotice(`[BILL] Created ${created.name} (${created.three_way_match || "n/a"})`);
      setBillOpen(false);
      await loadAll();
    } catch (err) {
      setError(parseApiError(err, "Failed to record vendor bill"));
    } finally {
      setBusy(false);
    }
  }

  async function submitTax(e: React.FormEvent) {
    e.preventDefault();
    if (!taxName.trim()) return;
    setBusy(true);
    try {
      await api.createTax({ name: taxName.trim(), type_tax_use: "sale", amount: Number(taxRate) || 0 });
      setTaxName("");
      await loadAll();
    } catch (err) {
      setError(parseApiError(err, "Failed to create tax"));
    } finally {
      setBusy(false);
    }
  }

  const stageColumns = [
    { key: "draft", label: "Draft" },
    { key: "posted", label: "Posted / Open" },
    { key: "paid", label: "Paid" },
  ].map((s) => {
    const list = invoices.filter((i) => i.state === s.key);
    return { key: s.key, label: s.label, items: list, totalAmount: list.reduce((sum, i) => sum + i.amount_total, 0) };
  });

  return (
    <AppShell
      title="Invoicing & Accounting"
      subtitle="Customer invoices, 3-way matched vendor bills, partial payments, credit notes, journals & taxes"
    >
      <SkeletonProvider loading={loading && invoices.length === 0}>
        <div className="space-y-6">
          {notice && <div className="py-2.5 border-b border-[var(--success)]/40 text-xs font-mono text-[var(--success)]">{notice}</div>}
          {error && <div className="py-2.5 border-b border-[var(--accent)]/40 text-xs font-mono text-[var(--accent)]">[ERROR: {error}]</div>}

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="nd-card p-5 space-y-1.5">
              <div className="label-tech">Customer Receivables</div>
              <div className="font-doto text-3xl text-[var(--text-display)] tabular-nums">${totalReceivable.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</div>
              <div className="text-xs font-mono text-[var(--text-secondary)]">Open customer invoices residual</div>
            </div>
            <div className="nd-card p-5 space-y-1.5">
              <div className="label-tech">Vendor Payables</div>
              <div className="font-doto text-3xl text-[var(--text-display)] tabular-nums">${totalPayable.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</div>
              <div className="text-xs font-mono text-[var(--text-secondary)]">Open vendor bills residual</div>
            </div>
            <div className="nd-card p-5 space-y-1.5">
              <div className="label-tech">Posted Payments</div>
              <div className="font-doto text-3xl text-[var(--text-display)] tabular-nums">{payments.length}</div>
              <div className="text-xs font-mono text-[var(--text-secondary)]">{journals.length} journals · {taxes.length} tax rules</div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border)] pb-2">
            <div className="flex flex-wrap items-center gap-1.5">
              {[
                { id: "entries", label: `Invoices & Bills (${invoices.length})` },
                { id: "payments", label: `Payments (${payments.length})` },
                { id: "config", label: "Journals, Taxes & Terms" },
              ].map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setTab(t.id as typeof tab)}
                  className={`h-10 px-4 rounded-full text-xs font-mono uppercase tracking-[0.06em] ${
                    tab === t.id
                      ? "bg-[var(--surface-invert)] text-[var(--text-on-invert)]"
                      : "border border-[var(--border-visible)] text-[var(--text-secondary)]"
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>
            <button type="button" onClick={() => setBillOpen(true)} className="nd-btn-primary h-10 px-4 text-xs">
              <Plus className="w-4 h-4" /> Record Vendor Bill
            </button>
          </div>

          {tab === "entries" && (
            <div className="space-y-4">
              <ViewToolbar
                search={search}
                onSearchChange={setSearch}
                searchPlaceholder="Search INV/BILL, partner, PO..."
                activeFilter={moveFilter}
                onFilterChange={setMoveFilter}
                filters={[
                  { value: "", label: "All Entries" },
                  { value: "out_invoice", label: "Customer Invoices" },
                  { value: "in_invoice", label: "Vendor Bills" },
                  { value: "out_refund", label: "Credit Notes" },
                ]}
                groupBy={groupBy}
                onGroupByChange={setGroupBy}
                groupByOptions={[
                  { value: "state", label: "Group: Stage" },
                  { value: "partner", label: "Group: Partner" },
                  { value: "move_type", label: "Group: Entry Type" },
                ]}
                modes={["list", "kanban", "card", "calendar", "pivot", "graph"]}
                viewMode={viewMode}
                onViewModeChange={setViewMode}
                onExportCsv={() =>
                  exportRowsToCsv(
                    "invoices-ledger.csv",
                    ["Reference", "Type", "Partner", "Total", "Paid", "Status", "Payment State", "3-Way Match"],
                    invoices.map((i) => [
                      i.name,
                      i.move_type || "out_invoice",
                      i.partner_name,
                      i.amount_total,
                      i.amount_paid,
                      i.state,
                      i.payment_state || "",
                      i.three_way_match || "na",
                    ])
                  )
                }
              />

              <SkeletonBox className="w-full">
                {viewMode === "kanban" && (
                  <KanbanBoard
                    columns={stageColumns}
                    onCardClick={setSelected}
                    renderCard={(inv) => (
                      <>
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono text-xs font-bold text-[var(--text-display)]">{inv.name}</span>
                          <StatusBadge value={inv.move_type || "out_invoice"} />
                        </div>
                        <div className="text-sm font-medium text-[var(--text-display)] truncate">{inv.partner_name}</div>
                        <div className="flex items-center justify-between text-xs font-mono">
                          <span className="text-[var(--text-secondary)]">Due {inv.due_date || "—"}</span>
                          <span className="font-bold text-[var(--text-display)] tabular-nums">${inv.amount_total.toFixed(2)}</span>
                        </div>
                      </>
                    )}
                  />
                )}

                {viewMode === "card" && (
                  <CardGrid
                    items={invoices}
                    keyExtractor={(i) => i.id}
                    renderCard={(inv) => (
                      <div onClick={() => setSelected(inv)} className="nd-card p-4 space-y-3 cursor-pointer">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono text-xs font-bold text-[var(--text-display)]">{inv.name}</span>
                          <StatusBadge value={inv.state} />
                        </div>
                        <div>
                          <div className="text-sm font-medium text-[var(--text-display)]">{inv.partner_name}</div>
                          <div className="text-xs font-mono text-[var(--text-secondary)]">
                            {inv.order_name || inv.purchase_order_ref || inv.move_type}
                          </div>
                        </div>
                        <div className="flex items-center justify-between pt-2 border-t border-[var(--border)]">
                          <StatusBadge value={inv.three_way_match && inv.three_way_match !== "na" ? inv.three_way_match : inv.payment_state || inv.state} />
                          <span className="font-doto text-xl text-[var(--text-display)] tabular-nums">${inv.amount_total.toFixed(2)}</span>
                        </div>
                      </div>
                    )}
                  />
                )}

                {viewMode === "calendar" && (
                  <CalendarView
                    events={invoices.map((i) => ({
                      id: i.id,
                      date: i.due_date || i.created_at || new Date().toISOString(),
                      label: `${i.name} · $${i.amount_total.toFixed(0)}`,
                      tone: i.state === "paid" ? "success" : i.three_way_match === "exception" ? "accent" : "default",
                      raw: i,
                    }))}
                    onSelectEvent={setSelected}
                  />
                )}

                {viewMode === "pivot" && (
                  <PivotTable
                    items={invoices}
                    filename="invoices-pivot.csv"
                    dimensions={[
                      { key: "partner", label: "Partner", getValue: (i) => i.partner_name },
                      { key: "type", label: "Entry Type", getValue: (i) => i.move_type || "out_invoice" },
                      { key: "state", label: "Stage", getValue: (i) => i.state },
                    ]}
                    measures={[
                      { key: "total", label: "Total Amount", getValue: (i) => i.amount_total, format: (v) => `$${v.toFixed(2)}` },
                      { key: "paid", label: "Paid Amount", getValue: (i) => i.amount_paid, format: (v) => `$${v.toFixed(2)}` },
                      { key: "count", label: "Entry Count", getValue: () => 1 },
                    ]}
                  />
                )}

                {viewMode === "graph" && (
                  <GraphView
                    title="Ledger Totals by Partner"
                    items={invoices}
                    metrics={[
                      { key: "total", label: "Total Invoiced ($)", groupBy: (i) => i.partner_name, valueOf: (i) => i.amount_total, format: (v) => `$${v.toFixed(2)}` },
                      { key: "stage", label: "By Entry Stage ($)", groupBy: (i) => i.state.toUpperCase(), valueOf: (i) => i.amount_total, format: (v) => `$${v.toFixed(2)}` },
                    ]}
                  />
                )}

                {viewMode === "list" && (
                  !loading && invoices.length === 0 ? (
                    <EmptyState
                      icon={Receipt}
                      title="No invoices or ledger entries"
                      description="Confirmed sales orders, vendor bills, and credit notes appear here."
                    />
                  ) : (
                    <div className="divide-y divide-[var(--border)]">
                      {invoices.map((inv) => (
                      <div key={inv.id} className="py-3.5 flex flex-wrap items-center justify-between gap-3">
                        <button type="button" onClick={() => setSelected(inv)} className="text-left min-w-0 space-y-0.5">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-mono text-sm font-bold text-[var(--text-display)]">{inv.name}</span>
                            <StatusBadge value={inv.move_type || "out_invoice"} />
                            <StatusBadge value={inv.state} />
                            {inv.three_way_match && inv.three_way_match !== "na" && <StatusBadge value={inv.three_way_match} />}
                          </div>
                          <div className="text-xs font-mono text-[var(--text-secondary)]">
                            {inv.partner_name} · Source: {inv.order_name || inv.purchase_order_ref || "Manual"} · Paid ${inv.amount_paid.toFixed(2)} / ${inv.amount_total.toFixed(2)}
                          </div>
                        </button>

                        <div className="flex items-center gap-2">
                          <span className="font-mono text-sm font-bold text-[var(--text-display)] tabular-nums">
                            ${inv.amount_total.toFixed(2)}
                          </span>
                          {inv.state === "draft" && (
                            <button type="button" disabled={busy} onClick={() => handlePost(inv)} className="nd-btn-secondary h-9 min-h-[36px] px-3 text-[11px]">
                              <Check className="w-3.5 h-3.5" /> Post
                            </button>
                          )}
                          {(inv.state === "posted" || inv.state === "draft") && (
                            <button type="button" disabled={busy} onClick={() => openPaymentDrawer(inv)} className="nd-btn-primary h-9 min-h-[36px] px-3 text-[11px]">
                              <CreditCard className="w-3.5 h-3.5" /> Pay
                            </button>
                          )}
                          <ActionMenu
                            label={`Actions for ${inv.name}`}
                            items={[
                              { label: "Inspect Entry", onSelect: () => setSelected(inv) },
                              ...(inv.state !== "cancel" ? [{ label: "Send Email", onSelect: () => handleSendEmail(inv) }] : []),
                              ...(inv.state !== "cancel" ? [{ label: "Create Credit Note", onSelect: () => setCreditNoteTarget(inv) }] : []),
                            ]}
                          />
                        </div>
                      </div>
                    ))}
                    </div>
                  )
                )}
              </SkeletonBox>
            </div>
          )}

          {tab === "payments" && (
            <div className="divide-y divide-[var(--border)]">
              {payments.length === 0 ? (
                <EmptyState
                  icon={CreditCard}
                  title="No payments registered yet"
                  description="Posted inbound customer receipts and outbound supplier remittances will appear here."
                />
              ) : (
                payments.map((p) => (
                  <div key={p.id} className="py-3.5 flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-sm font-bold text-[var(--text-display)]">{p.name}</span>
                        <StatusBadge value={p.payment_type === "inbound" ? "paid" : "posted"} label={p.payment_type.toUpperCase()} />
                      </div>
                      <div className="text-xs font-mono text-[var(--text-secondary)]">
                        {p.partner?.name || "Partner"} · {p.journal?.name || "Bank"} · {p.payment_date} · {p.memo}
                      </div>
                    </div>
                    <span className="font-doto text-xl text-[var(--text-display)] tabular-nums">${p.amount.toFixed(2)}</span>
                  </div>
                ))
              )}
            </div>
          )}

          {tab === "config" && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <div className="nd-section space-y-3">
                <div className="label-tech flex items-center gap-1.5"><Receipt className="w-3.5 h-3.5 text-[var(--accent)]" /> Tax Rules</div>
                <div className="divide-y divide-[var(--border)]">
                  {taxes.length === 0 ? (
                    <EmptyState compact title="No tax rules defined" />
                  ) : (
                    taxes.map((t) => (
                      <div key={t.id} className="py-2 flex items-center justify-between text-xs font-mono">
                        <span className="text-[var(--text-display)]">{t.name} ({t.type_tax_use})</span>
                        <span>{t.amount}%</span>
                      </div>
                    ))
                  )}
                </div>
                <form onSubmit={submitTax} className="flex gap-2 pt-2">
                  <input value={taxName} onChange={(e) => setTaxName(e.target.value)} placeholder="New tax name..." className="flex-1 h-9 px-3 rounded-[8px] border border-[var(--border-visible)] bg-transparent text-xs" />
                  <input type="number" step="0.1" value={taxRate} onChange={(e) => setTaxRate(e.target.value)} className="w-20 h-9 px-2 rounded-[8px] border border-[var(--border-visible)] bg-transparent text-xs font-mono" />
                  <button type="submit" disabled={busy} className="nd-btn-secondary h-9 min-h-[36px] px-3 text-[11px]">Add</button>
                </form>
              </div>

              <div className="nd-section space-y-3">
                <div className="label-tech">Journals & Currencies</div>
                <div className="divide-y divide-[var(--border)]">
                  {journals.length === 0 ? (
                    <EmptyState compact title="No journals configured" />
                  ) : (
                    journals.map((j) => (
                      <div key={j.id} className="py-2 flex items-center justify-between text-xs font-mono">
                        <span className="text-[var(--text-display)]">{j.code} · {j.name}</span>
                        <StatusBadge value={j.type} />
                      </div>
                    ))
                  )}
                </div>
                <div className="flex flex-wrap gap-2 pt-2">
                  {currencies.map((c) => (
                    <span key={c.id} className="px-2.5 py-1 rounded-[6px] border border-[var(--border-visible)] text-xs font-mono">
                      {c.code} ({c.symbol}) @ {c.rate}
                    </span>
                  ))}
                </div>
              </div>

              <div className="nd-section space-y-2">
                <div className="label-tech">Payment Terms</div>
                {terms.length === 0 ? (
                  <EmptyState compact title="No payment terms configured" />
                ) : (
                  terms.map((pt) => (
                    <div key={pt.id} className="py-2 border-b border-[var(--border)] flex justify-between text-xs font-mono">
                      <span>{pt.name}</span>
                      <span>{pt.days} days</span>
                    </div>
                  ))
                )}
              </div>

              <div className="nd-section space-y-2">
                <div className="label-tech">Fiscal Positions</div>
                {fiscalPositions.length === 0 ? (
                  <EmptyState compact title="No fiscal positions defined" />
                ) : (
                  fiscalPositions.map((fp) => (
                    <div key={fp.id} className="py-2 border-b border-[var(--border)] flex justify-between text-xs font-mono">
                      <span>{fp.name} ({fp.country_code || "ALL"})</span>
                      <span>{fp.tax_rate_override !== null && fp.tax_rate_override !== undefined ? `${fp.tax_rate_override}% override` : "Default"}</span>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}
        </div>
      </SkeletonProvider>

      {/* Register Payment Drawer */}
      <SlideDrawer open={Boolean(payTarget)} onClose={() => setPayTarget(null)} title={`Register Payment · ${payTarget?.name || ""}`}>
        <form onSubmit={submitPayment} className="space-y-4">
          <label className="block space-y-1.5">
            <span className="label-tech">Payment Amount ($)</span>
            <input type="number" step="0.01" required value={payAmount} onChange={(e) => setPayAmount(e.target.value)} className="w-full h-11 px-3 rounded-[10px] border border-[var(--border-visible)] bg-transparent text-sm font-mono" />
          </label>
          <label className="block space-y-1.5">
            <span className="label-tech">Bank / Cash Journal</span>
            <PopoverSelect
              value={payJournalId}
              onChange={setPayJournalId}
              options={journals.filter((j) => j.type === "bank" || j.type === "cash").map((j) => ({ value: String(j.id), label: `${j.code} · ${j.name}` }))}
            />
          </label>
          <label className="block space-y-1.5">
            <span className="label-tech">Method</span>
            <PopoverSelect
              value={payMethod}
              onChange={setPayMethod}
              options={[
                { value: "bank_transfer", label: "Bank Transfer / ACH" },
                { value: "card", label: "Corporate Card" },
                { value: "cash", label: "Cash" },
              ]}
            />
          </label>
          <label className="block space-y-1.5">
            <span className="label-tech">Memo / Reference</span>
            <input value={payMemo} onChange={(e) => setPayMemo(e.target.value)} className="w-full h-11 px-3 rounded-[10px] border border-[var(--border-visible)] bg-transparent text-sm" />
          </label>
          <button type="submit" disabled={busy} className="nd-btn-primary w-full h-11 justify-center">
            {busy ? "Recording..." : "Validate Payment"}
          </button>
        </form>
      </SlideDrawer>

      {/* Vendor Bill Drawer */}
      <SlideDrawer open={billOpen} onClose={() => setBillOpen(false)} title="Record Vendor Bill" subtitle="3-way match against Purchase Order receipt quantities">
        <form onSubmit={submitBill} className="space-y-4">
          <label className="block space-y-1.5">
            <span className="label-tech">Link Purchase Order (optional)</span>
            <PopoverSelect
              value={billPOId}
              onChange={(val) => {
                setBillPOId(val);
                const po = purchaseOrders.find((p) => String(p.id) === val);
                if (po) {
                  setBillSupplierName(po.supplier_name);
                  setBillUntaxed(String(po.amount_total));
                  const ord = po.lines.reduce((s, l) => s + l.quantity, 0);
                  const rec = po.lines.reduce((s, l) => s + l.received_qty, 0);
                  setBillOrderedQty(String(ord));
                  setBillReceivedQty(String(rec));
                  setBillBilledQty(String(rec || ord));
                }
              }}
              options={[{ value: "", label: "Manual Vendor Bill" }, ...purchaseOrders.map((p) => ({ value: String(p.id), label: `${p.name} · ${p.supplier_name} ($${p.amount_total})` }))]}
            />
          </label>
          {!billPOId && (
            <label className="block space-y-1.5">
              <span className="label-tech">Vendor Name</span>
              <input value={billSupplierName} onChange={(e) => setBillSupplierName(e.target.value)} placeholder="London Industrial Assembly" className="w-full h-11 px-3 rounded-[10px] border border-[var(--border-visible)] bg-transparent text-sm" />
            </label>
          )}
          <div className="grid grid-cols-2 gap-3">
            <label className="block space-y-1.5">
              <span className="label-tech">Subtotal ($)</span>
              <input type="number" step="0.01" required value={billUntaxed} onChange={(e) => setBillUntaxed(e.target.value)} className="w-full h-11 px-3 rounded-[10px] border border-[var(--border-visible)] bg-transparent text-sm font-mono" />
            </label>
            <label className="block space-y-1.5">
              <span className="label-tech">Tax ($)</span>
              <input type="number" step="0.01" value={billTax} onChange={(e) => setBillTax(e.target.value)} className="w-full h-11 px-3 rounded-[10px] border border-[var(--border-visible)] bg-transparent text-sm font-mono" />
            </label>
          </div>
          <div className="grid grid-cols-3 gap-2">
            <label className="block space-y-1">
              <span className="label-tech">Ordered</span>
              <input type="number" value={billOrderedQty} onChange={(e) => setBillOrderedQty(e.target.value)} className="w-full h-10 px-2 rounded-[8px] border border-[var(--border-visible)] bg-transparent text-xs font-mono" />
            </label>
            <label className="block space-y-1">
              <span className="label-tech">Received</span>
              <input type="number" value={billReceivedQty} onChange={(e) => setBillReceivedQty(e.target.value)} className="w-full h-10 px-2 rounded-[8px] border border-[var(--border-visible)] bg-transparent text-xs font-mono" />
            </label>
            <label className="block space-y-1">
              <span className="label-tech">Billed</span>
              <input type="number" value={billBilledQty} onChange={(e) => setBillBilledQty(e.target.value)} className="w-full h-10 px-2 rounded-[8px] border border-[var(--border-visible)] bg-transparent text-xs font-mono" />
            </label>
          </div>
          <button type="submit" disabled={busy} className="nd-btn-primary w-full h-11 justify-center">
            {busy ? "Creating Bill..." : "Create Draft Vendor Bill"}
          </button>
        </form>
      </SlideDrawer>

      {/* Entry Detail Drawer */}
      <SlideDrawer open={Boolean(selected)} onClose={() => setSelected(null)} title={selected?.name || ""} subtitle={selected?.partner_name}>
        {selected && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-2">
              <StatusBadge value={selected.move_type || "out_invoice"} />
              <StatusBadge value={selected.state} />
              {selected.three_way_match && selected.three_way_match !== "na" && <StatusBadge value={selected.three_way_match} />}
              {selected.order_name && (
                <Link
                  href={`/orders?search=${encodeURIComponent(selected.order_name)}`}
                  className="inline-flex items-center px-2 py-0.5 rounded-[4px] border border-[var(--border-visible)] text-[10px] font-mono uppercase tracking-[0.06em] text-[var(--text-display)] hover:border-[var(--accent)]"
                >
                  Order: {selected.order_name} →
                </Link>
              )}
              {selected.purchase_order_ref && (
                <Link
                  href={`/purchasing`}
                  className="inline-flex items-center px-2 py-0.5 rounded-[4px] border border-[var(--border-visible)] text-[10px] font-mono uppercase tracking-[0.06em] text-[var(--text-display)] hover:border-[var(--accent)]"
                >
                  PO: {selected.purchase_order_ref} →
                </Link>
              )}
              <Link
                href={`/contacts?search=${encodeURIComponent(selected.partner_name)}`}
                className="inline-flex items-center px-2 py-0.5 rounded-[4px] border border-[var(--border-visible)] text-[10px] font-mono uppercase tracking-[0.06em] text-[var(--text-secondary)] hover:text-[var(--text-display)]"
              >
                Contact →
              </Link>
            </div>
            <div className="grid grid-cols-3 gap-3 py-3 border-y border-[var(--border)] font-mono text-xs">
              <div><div className="label-tech">Total</div><div className="text-base font-bold text-[var(--text-display)]">${selected.amount_total.toFixed(2)}</div></div>
              <div><div className="label-tech">Paid</div><div className="text-base font-bold text-[var(--success)]">${selected.amount_paid.toFixed(2)}</div></div>
              <div><div className="label-tech">Due</div><div className="text-base font-bold text-[var(--accent)]">${(selected.amount_residual ?? Math.max(0, selected.amount_total - selected.amount_paid)).toFixed(2)}</div></div>
            </div>
            <div className="flex flex-wrap gap-2">
              {selected.state === "draft" && (
                <button type="button" onClick={() => { void handlePost(selected); setSelected(null); }} className="nd-btn-secondary h-10 px-4 text-xs">Post Entry</button>
              )}
              {(selected.state === "draft" || selected.state === "posted") && (
                <button type="button" onClick={() => { setSelected(null); openPaymentDrawer(selected); }} className="nd-btn-primary h-10 px-4 text-xs">Register Payment</button>
              )}
              {selected.state !== "cancel" && (
                <button type="button" onClick={() => setCreditNoteTarget(selected)} className="nd-btn-secondary h-10 px-4 text-xs">
                  <RotateCcw className="w-3.5 h-3.5" /> Credit Note / Refund
                </button>
              )}
            </div>
          </div>
        )}
      </SlideDrawer>

      <ConfirmDialog
        open={Boolean(creditNoteTarget)}
        title={`Issue credit note for ${creditNoteTarget?.name || ""}?`}
        description={`Creates a reversing credit note entry against ${creditNoteTarget?.name || "this invoice"} (${creditNoteTarget?.partner_name || "partner"}) for $${creditNoteTarget?.amount_total.toFixed(2) || "0.00"}.`}
        confirmLabel="Create Credit Note"
        variant="destructive"
        busy={busy}
        onConfirm={async () => {
          if (!creditNoteTarget) return;
          const target = creditNoteTarget;
          await handleCreditNote(target);
          if (selected?.id === target.id) setSelected(null);
          setCreditNoteTarget(null);
        }}
        onCancel={() => setCreditNoteTarget(null)}
      />
    </AppShell>
  );
}
