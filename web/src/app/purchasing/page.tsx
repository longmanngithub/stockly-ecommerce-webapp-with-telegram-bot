"use client";

import React, { useCallback, useEffect, useState } from "react";
import dynamic from "next/dynamic";
import { Check, FileSpreadsheet, Plus, Receipt, RefreshCw, Send, Truck, XCircle } from "lucide-react";
import { AppShell } from "@/components/shell/AppShell";
import { ActionMenu } from "@/components/ui/ActionMenu";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { EmptyState } from "@/components/ui/EmptyState";
import { PopoverSelect } from "@/components/ui/PopoverSelect";
import { SkeletonBox, SkeletonProvider } from "@/components/ui/Skeleton";
import { SlideDrawer } from "@/components/ui/SlideDrawer";
import { StatusBadge } from "@/components/ui/StatusBadge";
import type { CalendarView as CalendarViewType } from "@/components/views/CalendarView";
import type { CardGrid as CardGridType } from "@/components/views/CardGrid";
import type { GraphView as GraphViewType } from "@/components/views/GraphView";
import type { KanbanBoard as KanbanBoardType } from "@/components/views/KanbanBoard";
import type { PivotTable as PivotTableType } from "@/components/views/PivotTable";
import { ViewToolbar, exportRowsToCsv, type ViewMode } from "@/components/views/ViewToolbar";

const CalendarView = dynamic(() => import("@/components/views/CalendarView").then((m) => m.CalendarView), { ssr: false }) as typeof CalendarViewType;
const CardGrid = dynamic(() => import("@/components/views/CardGrid").then((m) => m.CardGrid), { ssr: false }) as typeof CardGridType;
const ChatterPanel = dynamic(() => import("@/components/views/ChatterPanel").then((m) => m.ChatterPanel), { ssr: false });
const GraphView = dynamic(() => import("@/components/views/GraphView").then((m) => m.GraphView), { ssr: false }) as typeof GraphViewType;
const KanbanBoard = dynamic(() => import("@/components/views/KanbanBoard").then((m) => m.KanbanBoard), { ssr: false }) as typeof KanbanBoardType;
const PivotTable = dynamic(() => import("@/components/views/PivotTable").then((m) => m.PivotTable), { ssr: false }) as typeof PivotTableType;
import {
  api,
  parseApiError,
  type Orderpoint,
  type Product,
  type ProductSupplierInfo,
  type PurchaseAgreement,
  type PurchaseOrder,
  type Supplier,
  type Warehouse,
} from "@/lib/api";

type PurTab = "pos" | "replenishment" | "agreements" | "vendor_pricelists" | "suppliers";

export default function PurchasingPage() {
  const [tab, setTab] = useState<PurTab>("pos");
  const [viewMode, setViewMode] = useState<ViewMode>("list");
  const [statusFilter, setStatusFilter] = useState("");
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);

  const [pos, setPos] = useState<PurchaseOrder[]>([]);
  const [orderpoints, setOrderpoints] = useState<Orderpoint[]>([]);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [vendorPrices, setVendorPrices] = useState<ProductSupplierInfo[]>([]);
  const [agreements, setAgreements] = useState<PurchaseAgreement[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [warehouses, setWarehouses] = useState<Warehouse[]>([]);

  const [selectedPO, setSelectedPO] = useState<PurchaseOrder | null>(null);
  const [recvTarget, setRecvTarget] = useState<PurchaseOrder | null>(null);
  const [recvQtys, setRecvQtys] = useState<Record<number, string>>({});

  // Create PO Drawer
  const [poOpen, setPoOpen] = useState(false);
  const [poSupId, setPoSupId] = useState("1");
  const [poWhId, setPoWhId] = useState("1");
  const [poTerms, setPoTerms] = useState("Net 30");
  const [poIncoterm, setPoIncoterm] = useState("CIF");
  const [poApproval, setPoApproval] = useState(false);
  const [poSku, setPoSku] = useState("SKU-1");
  const [poQty, setPoQty] = useState("10");
  const [poPrice, setPoPrice] = useState("");

  // Supplier Drawer
  const [supOpen, setSupOpen] = useState(false);
  const [supName, setSupName] = useState("");
  const [supEmail, setSupEmail] = useState("");
  const [supCity, setSupCity] = useState("");
  const [supCountry, setSupCountry] = useState("US");
  const [supLead, setSupLead] = useState("5");

  // Agreement Drawer
  const [agOpen, setAgOpen] = useState(false);
  const [agType, setAgType] = useState<"blanket" | "tender">("blanket");
  const [agSupId, setAgSupId] = useState("1");
  const [agSku, setAgSku] = useState("SKU-1");
  const [agQty, setAgQty] = useState("50");
  const [agPrice, setAgPrice] = useState("45");

  const [busy, setBusy] = useState(false);
  const [cancelPOTarget, setCancelPOTarget] = useState<PurchaseOrder | null>(null);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [poRes, opRes, supRes, vpRes, agRes, prodRes, whRes] = await Promise.all([
        api.listPurchaseOrders(),
        api.listOrderpoints(),
        api.listSuppliers(),
        api.listVendorPricelists().catch(() => ({ data: [] as ProductSupplierInfo[] })),
        api.listPurchaseAgreements().catch(() => ({ data: [] as PurchaseAgreement[] })),
        api.listProducts({ per_page: 100 }),
        api.listWarehouses(),
      ]);
      setPos(poRes.data || []);
      setOrderpoints(opRes.data || []);
      setSuppliers(supRes.data || []);
      setVendorPrices(vpRes.data || []);
      setAgreements(agRes.data || []);
      setProducts(prodRes.data || []);
      setWarehouses(whRes.data || []);
    } catch (err) {
      setError(parseApiError(err, "Failed to load procurement workspace"));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const qLower = search.trim().toLowerCase();
  const filteredPOs = pos.filter((p) => {
    if (statusFilter && p.state !== statusFilter) return false;
    if (!qLower) return true;
    return p.name.toLowerCase().includes(qLower) || p.supplier_name.toLowerCase().includes(qLower) || (p.origin || "").toLowerCase().includes(qLower);
  });

  const lowCount = orderpoints.filter((o) => o.is_low_stock).length;
  const openCount = pos.filter((p) => p.state !== "done" && p.state !== "cancel").length;

  async function runAction(fn: () => Promise<unknown>, okMsg: string) {
    setBusy(true);
    setError("");
    try {
      await fn();
      setNotice(okMsg);
      await loadAll();
    } catch (err) {
      setError(parseApiError(err, "Procurement action failed"));
    } finally {
      setBusy(false);
    }
  }

  function openPartialReceive(po: PurchaseOrder) {
    const map: Record<number, string> = {};
    po.lines.forEach((l) => {
      map[l.id] = String(Math.max(0, l.quantity - l.received_qty));
    });
    setRecvQtys(map);
    setRecvTarget(po);
  }

  async function submitReceive(e: React.FormEvent) {
    e.preventDefault();
    if (!recvTarget) return;
    const payload: Record<number, number> = {};
    Object.entries(recvQtys).forEach(([id, v]) => {
      payload[Number(id)] = Math.max(0, Number(v) || 0);
    });
    await runAction(() => api.receivePurchaseOrder(recvTarget.id, payload), `[RECEIVED] Updated stock receipt for ${recvTarget.name}`);
    setRecvTarget(null);
  }

  async function createBillFromPO(po: PurchaseOrder) {
    const ord = po.lines.reduce((s, l) => s + l.quantity, 0);
    const rec = po.lines.reduce((s, l) => s + l.received_qty, 0);
    await runAction(
      () =>
        api.createBill({
          supplier_name: po.supplier_name,
          purchase_order_id: po.id,
          purchase_order_ref: po.name,
          amount_untaxed: po.amount_total,
          ordered_qty: ord,
          received_qty: rec,
          billed_qty: rec || ord,
        }),
      `[BILL CREATED] Vendor bill linked to ${po.name}`
    );
  }

  const poKanbanCols = [
    { key: "draft", label: "RFQ Draft" },
    { key: "sent", label: "RFQ Sent" },
    { key: "to_approve", label: "To Approve" },
    { key: "purchase", label: "Purchase Order" },
    { key: "done", label: "Locked / Done" },
  ].map((c) => {
    const items = filteredPOs.filter((p) => p.state === c.key);
    return { key: c.key, label: c.label, items, totalAmount: items.reduce((s, p) => s + p.amount_total, 0) };
  });

  return (
    <AppShell
      title="Procurement & Supply"
      subtitle="RFQs, approvals, partial receipts, 3-way vendor bills, blanket agreements, and auto-replenishment"
      lowStockCount={lowCount}
    >
      <SkeletonProvider loading={loading && suppliers.length === 0}>
        <div className="space-y-6">
          {notice && <div className="py-2.5 border-b border-[var(--success)]/40 text-xs font-mono text-[var(--success)]">{notice}</div>}
          {error && <div className="py-2.5 border-b border-[var(--accent)]/40 text-xs font-mono text-[var(--accent)]">[ERROR: {error}]</div>}

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="nd-card nd-card-invert p-5 space-y-1.5">
              <div className="text-[11px] font-mono uppercase tracking-[0.08em] opacity-70">Replenishment Needed</div>
              <div className="font-doto text-3xl tabular-nums">{lowCount}</div>
              <div className="text-xs font-mono opacity-80">SKUs below orderpoint min threshold</div>
            </div>
            <div className="nd-card p-5 space-y-1.5">
              <div className="label-tech">Open Purchase Orders</div>
              <div className="font-doto text-3xl text-[var(--text-display)] tabular-nums">{openCount}</div>
              <div className="text-xs font-mono text-[var(--text-secondary)]">Draft RFQs, approvals & pending receipts</div>
            </div>
            <div className="nd-card p-5 space-y-1.5">
              <div className="label-tech">Agreements & Suppliers</div>
              <div className="font-doto text-3xl text-[var(--text-display)] tabular-nums">{suppliers.length}</div>
              <div className="text-xs font-mono text-[var(--text-secondary)]">{agreements.length} agreements · {vendorPrices.length} vendor price rules</div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[var(--border)]">
            <div className="flex flex-wrap items-center gap-1.5">
              {[
                { id: "pos", label: `Purchase Orders (${pos.length})` },
                { id: "replenishment", label: `Replenishment (${orderpoints.length})` },
                { id: "suppliers", label: `Suppliers (${suppliers.length})` },
              ].map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setTab(t.id as PurTab)}
                  className={`h-9 px-3.5 rounded-full text-[11px] font-mono uppercase tracking-[0.05em] whitespace-nowrap transition-all ${
                    tab === t.id
                      ? "bg-[var(--surface-invert)] text-[var(--text-on-invert)]"
                      : "border border-[var(--border-visible)] text-[var(--text-secondary)] hover:text-[var(--text-display)]"
                  }`}
                >
                  {t.label}
                </button>
              ))}

              <PopoverSelect
                value={["agreements", "vendor_pricelists"].includes(tab) ? tab : ""}
                onChange={(v) => {
                  if (v) setTab(v as PurTab);
                }}
                placeholder="Agreements & Pricelists..."
                ariaLabel="More procurement views"
                className="w-56"
                options={[
                  { value: "agreements", label: `Agreements & Tenders (${agreements.length})` },
                  { value: "vendor_pricelists", label: `Vendor Pricelists (${vendorPrices.length})` },
                ]}
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={busy}
                onClick={() =>
                  void runAction(async () => {
                    const res = await api.runAutoReplenishment();
                    return res;
                  }, "[REPLENISH] Auto-replenishment scheduler executed")
                }
                className="nd-btn-secondary h-10 px-3.5 text-xs"
              >
                <RefreshCw className="w-3.5 h-3.5" /> Auto-Replenish
              </button>
              <button type="button" onClick={() => setPoOpen(true)} className="nd-btn-primary h-10 px-4 text-xs">
                <Plus className="w-4 h-4" /> New RFQ / PO
              </button>
            </div>
          </div>

          {/* 1. PURCHASE ORDERS */}
          {tab === "pos" && (
            <div className="space-y-4">
              <ViewToolbar
                search={search}
                onSearchChange={setSearch}
                searchPlaceholder="Search PO00001, vendor, origin..."
                activeFilter={statusFilter}
                onFilterChange={setStatusFilter}
                filters={[
                  { value: "", label: "All States" },
                  { value: "draft", label: "Draft" },
                  { value: "sent", label: "Sent" },
                  { value: "to_approve", label: "To Approve" },
                  { value: "purchase", label: "Confirmed" },
                  { value: "done", label: "Done" },
                ]}
                modes={["list", "kanban", "card", "calendar", "pivot", "graph"]}
                viewMode={viewMode}
                onViewModeChange={setViewMode}
                onExportCsv={() =>
                  exportRowsToCsv(
                    "purchase-orders.csv",
                    ["Reference", "Vendor", "Warehouse", "Total", "State", "Receipt", "Billing", "Expected"],
                    filteredPOs.map((p) => [p.name, p.supplier_name, p.warehouse_code, p.amount_total, p.state, p.receipt_status || "", p.invoice_status || "", p.expected_date])
                  )
                }
              />

              <SkeletonBox className="w-full">
                {viewMode === "kanban" && (
                  <KanbanBoard
                    columns={poKanbanCols}
                    onCardClick={setSelectedPO}
                    renderCard={(po) => (
                      <>
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono text-xs font-bold text-[var(--text-display)]">{po.name}</span>
                          <StatusBadge value={po.state} />
                        </div>
                        <div className="text-sm font-medium text-[var(--text-display)] truncate">{po.supplier_name}</div>
                        <div className="flex items-center justify-between text-xs font-mono text-[var(--text-secondary)]">
                          <span>{po.warehouse_code} · {po.lines.length} line(s)</span>
                          <span className="font-bold text-[var(--text-display)]">${po.amount_total.toFixed(2)}</span>
                        </div>
                      </>
                    )}
                  />
                )}

                {viewMode === "card" && (
                  <CardGrid
                    items={filteredPOs}
                    keyExtractor={(p) => p.id}
                    renderCard={(po) => (
                      <div onClick={() => setSelectedPO(po)} className="nd-card p-4 space-y-2.5 cursor-pointer">
                        <div className="flex items-center justify-between"><span className="font-mono text-xs font-bold">{po.name}</span><StatusBadge value={po.state} /></div>
                        <div className="font-medium text-sm text-[var(--text-display)]">{po.supplier_name}</div>
                        <div className="text-xs font-mono text-[var(--text-secondary)]">
                          {po.warehouse_code} · Receipt: {po.receipt_status || "pending"} · Bill: {po.invoice_status || "no"}
                        </div>
                        <div className="pt-2 border-t border-[var(--border)] font-doto text-xl text-[var(--text-display)]">${po.amount_total.toFixed(2)}</div>
                      </div>
                    )}
                  />
                )}

                {viewMode === "calendar" && (
                  <CalendarView
                    events={filteredPOs.map((p) => ({
                      id: p.id,
                      date: p.expected_date,
                      label: `${p.name} · ${p.supplier_name}`,
                      tone: p.state === "done" ? "success" : p.state === "to_approve" ? "accent" : "default",
                      raw: p,
                    }))}
                    onSelectEvent={setSelectedPO}
                  />
                )}

                {viewMode === "pivot" && (
                  <PivotTable
                    items={filteredPOs}
                    filename="po-pivot.csv"
                    dimensions={[
                      { key: "vendor", label: "Supplier", getValue: (p) => p.supplier_name },
                      { key: "state", label: "Stage", getValue: (p) => p.state },
                      { key: "wh", label: "Warehouse", getValue: (p) => p.warehouse_code },
                    ]}
                    measures={[
                      { key: "total", label: "Spend ($)", getValue: (p) => p.amount_total, format: (v) => `$${v.toFixed(2)}` },
                      { key: "count", label: "PO Count", getValue: () => 1 },
                    ]}
                  />
                )}

                {viewMode === "graph" && (
                  <GraphView
                    title="Procurement Spend by Supplier"
                    items={filteredPOs}
                    metrics={[
                      { key: "spend", label: "Spend ($)", groupBy: (p) => p.supplier_name, valueOf: (p) => p.amount_total, format: (v) => `$${v.toFixed(2)}` },
                      { key: "stage", label: "By PO Stage ($)", groupBy: (p) => p.state.toUpperCase(), valueOf: (p) => p.amount_total, format: (v) => `$${v.toFixed(2)}` },
                    ]}
                  />
                )}

                {viewMode === "list" && (
                  !loading && filteredPOs.length === 0 ? (
                    <EmptyState
                      icon={Truck}
                      title={
                        search || statusFilter
                          ? "No matching purchase orders"
                          : "No purchase orders yet"
                      }
                      description="Draft a Request for Quotation or confirm an order from a replenishment rule."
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
                            onClick={() => setPoOpen(true)}
                            className="nd-btn-primary h-9 px-4 text-xs"
                          >
                            <Plus className="w-3.5 h-3.5" /> New PO / RFQ
                          </button>
                        </div>
                      }
                    />
                  ) : (
                    <div className="divide-y divide-[var(--border)]">
                      {filteredPOs.map((po) => (
                      <div key={po.id} className="py-4 flex flex-wrap items-center justify-between gap-3">
                        <button type="button" onClick={() => setSelectedPO(po)} className="text-left min-w-0 space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-mono text-sm font-bold text-[var(--text-display)]">{po.name}</span>
                            <StatusBadge value={po.state} />
                            {po.receipt_status && <StatusBadge value={po.receipt_status === "full" ? "done" : po.receipt_status} label={`REC:${po.receipt_status.toUpperCase()}`} />}
                            {po.invoice_status && po.invoice_status !== "no" && <StatusBadge value={po.invoice_status === "invoiced" ? "paid" : "waiting"} label={`BILL:${po.invoice_status.toUpperCase()}`} />}
                          </div>
                          <div className="text-xs font-mono text-[var(--text-secondary)]">
                            {po.supplier_name} · WH: {po.warehouse_code} · Expected: {new Date(po.expected_date).toLocaleDateString()} · {po.lines.map((l) => `${l.sku}(${l.received_qty}/${l.quantity})`).join(", ")}
                          </div>
                        </button>

                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono text-sm font-bold text-[var(--text-display)] tabular-nums">${po.amount_total.toFixed(2)}</span>
                          {po.state === "draft" && (
                            <button type="button" disabled={busy} onClick={() => void runAction(() => api.sendPurchaseOrder(po.id), `[SENT] RFQ ${po.name} emailed`)} className="nd-btn-secondary h-9 min-h-[36px] px-3 text-[11px]">
                              <Send className="w-3.5 h-3.5" /> Send RFQ
                            </button>
                          )}
                          {(po.state === "draft" || po.state === "sent") && (
                            <button type="button" disabled={busy} onClick={() => void runAction(() => api.confirmPurchaseOrder(po.id), `[CONFIRMED] ${po.name}`)} className="nd-btn-primary h-9 min-h-[36px] px-3 text-[11px]">
                              <Check className="w-3.5 h-3.5" /> Confirm PO
                            </button>
                          )}
                          {po.state === "to_approve" && (
                            <button type="button" disabled={busy} onClick={() => void runAction(() => api.approvePurchaseOrder(po.id), `[APPROVED] ${po.name}`)} className="nd-btn-primary h-9 min-h-[36px] px-3 text-[11px]">
                              Approve & Confirm
                            </button>
                          )}
                          {po.state === "purchase" && (
                            <button type="button" disabled={busy} onClick={() => openPartialReceive(po)} className="nd-btn-primary h-9 min-h-[36px] px-3 text-[11px]">
                              <Truck className="w-3.5 h-3.5" /> Receive
                            </button>
                          )}
                          {(po.state === "purchase" || po.state === "done") && po.invoice_status !== "invoiced" && (
                            <button type="button" disabled={busy} onClick={() => void createBillFromPO(po)} className="nd-btn-secondary h-9 min-h-[36px] px-3 text-[11px]">
                              <Receipt className="w-3.5 h-3.5" /> Create Bill
                            </button>
                          )}
                          <ActionMenu
                            label={`Actions for ${po.name}`}
                            items={[
                              { label: "Inspect & Chatter", onSelect: () => setSelectedPO(po) },
                              ...(po.state === "purchase" ? [{ label: "Lock PO", onSelect: () => void runAction(() => api.lockPurchaseOrder(po.id, true), `[LOCKED] ${po.name}`) }] : []),
                              ...(po.state === "done" ? [{ label: "Unlock PO", onSelect: () => void runAction(() => api.lockPurchaseOrder(po.id, false), `[UNLOCKED] ${po.name}`) }] : []),
                              ...(po.state !== "done" && po.state !== "cancel" ? [{ label: "Cancel PO", tone: "danger" as const, onSelect: () => setCancelPOTarget(po) }] : []),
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

          {/* 2. REPLENISHMENT */}
          {tab === "replenishment" && (
            orderpoints.length === 0 ? (
              <EmptyState
                icon={RefreshCw}
                title="No replenishment rules"
                description="Reordering rules keep SKUs stocked automatically when on-hand quantity falls below minimum thresholds."
              />
            ) : (
              <div className="divide-y divide-[var(--border)]">
                {orderpoints.map((op) => (
                  <div key={op.id} className="py-3.5 flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-sm font-bold text-[var(--text-display)]">{op.sku}</span>
                        <span className="text-sm text-[var(--text-display)]">{op.product_name}</span>
                        {op.is_low_stock ? <StatusBadge value="low" label="REORDER" /> : <StatusBadge value="done" label="OK" />}
                      </div>
                      <div className="text-xs font-mono text-[var(--text-secondary)]">
                        On Hand {op.qty_on_hand} · Forecast {op.qty_forecast} · Min/Max {op.product_min_qty}/{op.product_max_qty} · To Order {op.qty_to_order}
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void runAction(() => api.replenishProduct(op.sku), `[REPLENISHED] Draft PO generated for ${op.sku}`)}
                      className="nd-btn-secondary h-9 min-h-[36px] px-3 text-[11px]"
                    >
                      Order Once
                    </button>
                  </div>
                ))}
              </div>
            )
          )}

          {/* 3. AGREEMENTS & TENDERS */}
          {tab === "agreements" && (
            <div className="space-y-4">
              <div className="flex justify-end">
                <button type="button" onClick={() => setAgOpen(true)} className="nd-btn-secondary h-9 px-3.5 text-xs">
                  <FileSpreadsheet className="w-3.5 h-3.5" /> New Blanket Agreement / Tender
                </button>
              </div>
              <div className="divide-y divide-[var(--border)]">
                {agreements.length === 0 ? (
                  <EmptyState
                    icon={FileSpreadsheet}
                    title="No purchase agreements yet"
                    description="Create a blanket order or call-for-tenders agreement to lock vendor pricing over a date range."
                    action={
                      <button
                        type="button"
                        onClick={() => setAgOpen(true)}
                        className="nd-btn-primary h-9 px-4 text-xs"
                      >
                        <Plus className="w-3.5 h-3.5" /> New Agreement
                      </button>
                    }
                  />
                ) : (
                  agreements.map((ag) => (
                    <div key={ag.id} className="py-4 flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-sm font-bold text-[var(--text-display)]">{ag.name}</span>
                          <StatusBadge value={ag.state} />
                          <span className="text-[11px] font-mono uppercase text-[var(--accent)]">{ag.agreement_type}</span>
                        </div>
                        <div className="text-xs font-mono text-[var(--text-secondary)]">
                          Vendor: {ag.supplier_name} · {ag.lines.map((l) => `${l.sku}×${l.quantity}@$${l.price_unit}`).join(", ")} · Linked RFQs: {ag.po_ids?.length || 0}
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void runAction(() => api.createRFQFromAgreement(ag.id), `[RFQ] Created PO call-off from ${ag.name}`)}
                        className="nd-btn-primary h-9 min-h-[36px] px-3 text-[11px]"
                      >
                        Create RFQ Call-Off
                      </button>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}

          {/* 4. VENDOR PRICELISTS */}
          {tab === "vendor_pricelists" && (
            vendorPrices.length === 0 ? (
              <EmptyState
                icon={Receipt}
                title="No vendor pricelist rules"
                description="Supplier minimum order quantities, unit prices, and lead times will list here once configured."
              />
            ) : (
              <div className="divide-y divide-[var(--border)]">
                {vendorPrices.map((vp) => (
                  <div key={vp.id} className="py-3 flex flex-wrap items-center justify-between gap-2 text-xs font-mono">
                    <div>
                      <span className="font-bold text-[var(--text-display)]">{vp.sku}</span> · {vp.product_name} → {vp.supplier_name} ({vp.vendor_code || "—"})
                    </div>
                    <div className="text-[var(--text-display)]">
                      Min {vp.min_qty} · <strong>${vp.price.toFixed(2)}</strong> · Lead {vp.delay_days}d
                    </div>
                  </div>
                ))}
              </div>
            )
          )}

          {/* 5. SUPPLIERS */}
          {tab === "suppliers" && (
            <div className="space-y-4">
              <div className="flex justify-end">
                <button type="button" onClick={() => setSupOpen(true)} className="nd-btn-secondary h-9 px-3.5 text-xs">
                  <Plus className="w-3.5 h-3.5" /> Add Supplier
                </button>
              </div>
              <CardGrid
                items={suppliers}
                keyExtractor={(s) => s.id}
                renderCard={(s) => (
                  <div className="nd-card p-4 space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="font-mono text-xs text-[var(--accent)]">{s.code}</span>
                      <span className="text-xs font-mono text-[var(--text-secondary)]">Lead {s.lead_time_days}d</span>
                    </div>
                    <div className="font-medium text-sm text-[var(--text-display)]">{s.name}</div>
                    <div className="text-xs font-mono text-[var(--text-secondary)]">{s.email} · {s.city}, {s.country_code}</div>
                  </div>
                )}
              />
            </div>
          )}
        </div>
      </SkeletonProvider>

      {/* CREATE PO DRAWER */}
      <SlideDrawer open={poOpen} onClose={() => setPoOpen(false)} title="Create Request for Quotation / PO">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void runAction(
              () =>
                api.createPurchaseOrder({
                  supplier_id: Number(poSupId),
                  warehouse_id: Number(poWhId),
                  payment_terms: poTerms,
                  incoterm: poIncoterm,
                  approval_required: poApproval,
                  lines: [{ sku: poSku, quantity: Number(poQty) || 1, price_unit: poPrice ? Number(poPrice) : undefined }],
                }),
              `[PO CREATED] Draft RFQ created for ${poSku}`
            ).then(() => setPoOpen(false));
          }}
          className="space-y-4"
        >
          <label className="block space-y-1.5"><span className="label-tech">Supplier</span><PopoverSelect value={poSupId} onChange={setPoSupId} options={suppliers.map((s) => ({ value: String(s.id), label: `${s.name} (${s.code})` }))} /></label>
          <label className="block space-y-1.5"><span className="label-tech">Destination Warehouse</span><PopoverSelect value={poWhId} onChange={setPoWhId} options={warehouses.map((w) => ({ value: String(w.id), label: `${w.code} · ${w.name}` }))} /></label>
          <div className="grid grid-cols-2 gap-3">
            <label className="block space-y-1.5"><span className="label-tech">SKU</span><PopoverSelect value={poSku} onChange={setPoSku} options={products.map((p) => ({ value: p.sku, label: `${p.sku} · ${p.name}` }))} /></label>
            <label className="block space-y-1.5"><span className="label-tech">Quantity</span><input type="number" min={1} value={poQty} onChange={(e) => setPoQty(e.target.value)} className="w-full h-11 px-3 rounded-[10px] border border-[var(--border-visible)] bg-transparent text-sm font-mono" /></label>
          </div>
          <div className="grid grid-cols-3 gap-2">
            <label className="block space-y-1"><span className="label-tech">Unit Cost</span><input type="number" step="0.01" placeholder="Auto" value={poPrice} onChange={(e) => setPoPrice(e.target.value)} className="w-full h-10 px-2 rounded-[8px] border border-[var(--border-visible)] bg-transparent text-xs font-mono" /></label>
            <label className="block space-y-1"><span className="label-tech">Terms</span><input value={poTerms} onChange={(e) => setPoTerms(e.target.value)} className="w-full h-10 px-2 rounded-[8px] border border-[var(--border-visible)] bg-transparent text-xs" /></label>
            <label className="block space-y-1"><span className="label-tech">Incoterm</span><input value={poIncoterm} onChange={(e) => setPoIncoterm(e.target.value)} className="w-full h-10 px-2 rounded-[8px] border border-[var(--border-visible)] bg-transparent text-xs font-mono" /></label>
          </div>
          <label className="flex items-center gap-2 text-xs font-mono">
            <input type="checkbox" checked={poApproval} onChange={(e) => setPoApproval(e.target.checked)} />
            Require Manager Approval before Confirming
          </label>
          <button type="submit" disabled={busy} className="nd-btn-primary w-full h-11 justify-center">Create Purchase Order</button>
        </form>
      </SlideDrawer>

      {/* PARTIAL RECEIVE DRAWER */}
      <SlideDrawer open={Boolean(recvTarget)} onClose={() => setRecvTarget(null)} title={`Receive Products · ${recvTarget?.name || ""}`} subtitle="Supports partial receipt increments">
        <form onSubmit={submitReceive} className="space-y-4">
          {recvTarget?.lines.map((l) => (
            <div key={l.id} className="flex items-center justify-between gap-2 py-2 border-b border-[var(--border)] text-xs">
              <div>
                <div className="font-mono font-bold text-[var(--text-display)]">{l.sku} · {l.product_name}</div>
                <div className="font-mono text-[var(--text-secondary)]">Already received: {l.received_qty} / {l.quantity}</div>
              </div>
              <input
                type="number"
                min={0}
                max={Math.max(0, l.quantity - l.received_qty)}
                step="0.01"
                value={recvQtys[l.id] ?? "0"}
                onChange={(e) => setRecvQtys({ ...recvQtys, [l.id]: e.target.value })}
                className="w-24 h-10 px-2 rounded-[8px] border border-[var(--border-visible)] bg-transparent text-xs font-mono text-right"
              />
            </div>
          ))}
          <button type="submit" disabled={busy} className="nd-btn-primary w-full h-11 justify-center">Validate Receipt</button>
        </form>
      </SlideDrawer>

      {/* SUPPLIER / AGREEMENT DRAWERS */}
      <SlideDrawer open={supOpen} onClose={() => setSupOpen(false)} title="Add Supplier">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void runAction(
              () => api.createSupplier({ name: supName, email: supEmail, city: supCity, country_code: supCountry, lead_time_days: Number(supLead) || 5 }),
              `[SUPPLIER] Added ${supName}`
            ).then(() => { setSupOpen(false); setSupName(""); });
          }}
          className="space-y-4"
        >
          <label className="block space-y-1.5"><span className="label-tech">Company Name *</span><input required value={supName} onChange={(e) => setSupName(e.target.value)} className="w-full h-11 px-3 rounded-[10px] border border-[var(--border-visible)] bg-transparent text-sm" /></label>
          <label className="block space-y-1.5"><span className="label-tech">Email</span><input type="email" value={supEmail} onChange={(e) => setSupEmail(e.target.value)} className="w-full h-11 px-3 rounded-[10px] border border-[var(--border-visible)] bg-transparent text-sm" /></label>
          <div className="grid grid-cols-3 gap-2">
            <label className="block space-y-1 col-span-2"><span className="label-tech">City</span><input value={supCity} onChange={(e) => setSupCity(e.target.value)} className="w-full h-10 px-2 rounded-[8px] border border-[var(--border-visible)] bg-transparent text-xs" /></label>
            <label className="block space-y-1"><span className="label-tech">Lead (d)</span><input type="number" value={supLead} onChange={(e) => setSupLead(e.target.value)} className="w-full h-10 px-2 rounded-[8px] border border-[var(--border-visible)] bg-transparent text-xs font-mono" /></label>
          </div>
          <label className="block space-y-1.5"><span className="label-tech">Country Code</span><input value={supCountry} onChange={(e) => setSupCountry(e.target.value.toUpperCase())} className="w-full h-10 px-3 rounded-[8px] border border-[var(--border-visible)] bg-transparent text-xs font-mono" /></label>
          <button type="submit" disabled={busy} className="nd-btn-primary w-full h-11 justify-center">Save Supplier</button>
        </form>
      </SlideDrawer>

      <SlideDrawer open={agOpen} onClose={() => setAgOpen(false)} title="Create Purchase Agreement">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void runAction(
              () => api.createPurchaseAgreement({ agreement_type: agType, supplier_id: Number(agSupId), lines: [{ sku: agSku, quantity: Number(agQty) || 10, price_unit: Number(agPrice) || 40 }] }),
              "[AGREEMENT] Blanket/Tender agreement active"
            ).then(() => setAgOpen(false));
          }}
          className="space-y-4"
        >
          <label className="block space-y-1.5"><span className="label-tech">Agreement Type</span><PopoverSelect value={agType} onChange={(v) => setAgType(v as "blanket" | "tender")} options={[{ value: "blanket", label: "Blanket Order" }, { value: "tender", label: "Call for Tender" }]} /></label>
          <label className="block space-y-1.5"><span className="label-tech">Supplier</span><PopoverSelect value={agSupId} onChange={setAgSupId} options={suppliers.map((s) => ({ value: String(s.id), label: s.name }))} /></label>
          <div className="grid grid-cols-3 gap-2">
            <div className="col-span-3"><span className="label-tech">SKU</span><PopoverSelect value={agSku} onChange={setAgSku} options={products.map((p) => ({ value: p.sku, label: `${p.sku} · ${p.name}` }))} /></div>
            <label className="block space-y-1"><span className="label-tech">Qty</span><input type="number" value={agQty} onChange={(e) => setAgQty(e.target.value)} className="w-full h-10 px-2 rounded-[8px] border border-[var(--border-visible)] bg-transparent text-xs font-mono" /></label>
            <label className="block space-y-1 col-span-2"><span className="label-tech">Contract Unit Price ($)</span><input type="number" step="0.01" value={agPrice} onChange={(e) => setAgPrice(e.target.value)} className="w-full h-10 px-2 rounded-[8px] border border-[var(--border-visible)] bg-transparent text-xs font-mono" /></label>
          </div>
          <button type="submit" disabled={busy} className="nd-btn-primary w-full h-11 justify-center">Create Agreement</button>
        </form>
      </SlideDrawer>

      {/* PO DETAIL + CHATTER DRAWER */}
      <SlideDrawer open={Boolean(selectedPO)} onClose={() => setSelectedPO(null)} title={selectedPO?.name || ""} subtitle={selectedPO?.supplier_name}>
        {selectedPO && (
          <div className="space-y-4">
            <div className="flex flex-wrap gap-2">
              <StatusBadge value={selectedPO.state} />
              {selectedPO.payment_terms && <span className="text-xs font-mono text-[var(--text-secondary)]">Terms: {selectedPO.payment_terms}</span>}
              {selectedPO.incoterm && <span className="text-xs font-mono text-[var(--text-secondary)]">· {selectedPO.incoterm}</span>}
            </div>
            <div className="divide-y divide-[var(--border)] border-y border-[var(--border)]">
              {selectedPO.lines.map((l) => (
                <div key={l.id} className="py-2 flex items-center justify-between text-xs font-mono">
                  <span>{l.sku} · {l.product_name} ({l.received_qty}/{l.quantity})</span>
                  <span>${l.subtotal.toFixed(2)}</span>
                </div>
              ))}
            </div>
            <div className="flex flex-wrap gap-2">
              {selectedPO.state === "purchase" && (
                <button type="button" onClick={() => { setSelectedPO(null); openPartialReceive(selectedPO); }} className="nd-btn-primary h-9 px-3 text-xs">Receive</button>
              )}
              {(selectedPO.state === "purchase" || selectedPO.state === "done") && selectedPO.invoice_status !== "invoiced" && (
                <button type="button" onClick={() => { void createBillFromPO(selectedPO); setSelectedPO(null); }} className="nd-btn-secondary h-9 px-3 text-xs">Create Vendor Bill</button>
              )}
              {selectedPO.state !== "done" && selectedPO.state !== "cancel" && (
                <button type="button" onClick={() => setCancelPOTarget(selectedPO)} className="nd-btn-destructive h-9 px-3 text-xs"><XCircle className="w-3.5 h-3.5" /> Cancel</button>
              )}
            </div>
            <ChatterPanel resModel="purchase.order" resId={selectedPO.name} />
          </div>
        )}
      </SlideDrawer>

      <ConfirmDialog
        open={Boolean(cancelPOTarget)}
        title={`Cancel ${cancelPOTarget?.name || ""}?`}
        description={`Cancelling purchase order ${cancelPOTarget?.name || ""} closes the vendor RFQ and cancels pending incoming receipts.`}
        confirmLabel="Cancel PO"
        variant="destructive"
        busy={busy}
        onConfirm={async () => {
          if (!cancelPOTarget) return;
          const target = cancelPOTarget;
          await runAction(() => api.cancelPurchaseOrder(target.id), `[CANCELLED] ${target.name}`);
          if (selectedPO?.id === target.id) setSelectedPO(null);
          setCancelPOTarget(null);
        }}
        onCancel={() => setCancelPOTarget(null)}
      />
    </AppShell>
  );
}
