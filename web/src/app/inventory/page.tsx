"use client";

import React, { Suspense, useCallback, useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { useSearchParams } from "next/navigation";
import {
  ArrowRightLeft,
  Boxes,
  CheckCircle2,
  Layers,
  MapPin,
  Plus,
  RotateCcw,
  Trash2,
  Warehouse as WarehouseIcon,
} from "lucide-react";
import { AppShell } from "@/components/shell/AppShell";
import { ActionMenu } from "@/components/ui/ActionMenu";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { EmptyState } from "@/components/ui/EmptyState";
import { PopoverSelect } from "@/components/ui/PopoverSelect";
import { SkeletonBox, SkeletonProvider } from "@/components/ui/Skeleton";
import { SlideDrawer } from "@/components/ui/SlideDrawer";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { SegmentedMeter } from "@/components/charts/Charts";
import type { CalendarView as CalendarViewType } from "@/components/views/CalendarView";
import type { CardGrid as CardGridType } from "@/components/views/CardGrid";
import type { GraphView as GraphViewType } from "@/components/views/GraphView";
import type { KanbanBoard as KanbanBoardType } from "@/components/views/KanbanBoard";
import type { PivotTable as PivotTableType } from "@/components/views/PivotTable";
import { ViewToolbar, exportRowsToCsv, type ViewMode } from "@/components/views/ViewToolbar";

const CalendarView = dynamic(() => import("@/components/views/CalendarView").then((m) => m.CalendarView), { ssr: false }) as typeof CalendarViewType;
const CardGrid = dynamic(() => import("@/components/views/CardGrid").then((m) => m.CardGrid), { ssr: false }) as typeof CardGridType;
const GraphView = dynamic(() => import("@/components/views/GraphView").then((m) => m.GraphView), { ssr: false }) as typeof GraphViewType;
const KanbanBoard = dynamic(() => import("@/components/views/KanbanBoard").then((m) => m.KanbanBoard), { ssr: false }) as typeof KanbanBoardType;
const PivotTable = dynamic(() => import("@/components/views/PivotTable").then((m) => m.PivotTable), { ssr: false }) as typeof PivotTableType;
import {
  api,
  parseApiError,
  type LandedCost,
  type Orderpoint,
  type Picking,
  type PickingBatch,
  type Product,
  type PutawayRule,
  type Quant,
  type StockForecast,
  type StockLocation,
  type StockLot,
  type StockMoveRow,
  type StockPackage,
  type StockPackageType,
  type StockRoute,
  type StockScrap,
  type ValuationLayer,
  type Warehouse,
} from "@/lib/api";

type InvTab = "transfers" | "quants" | "moves" | "batches" | "warehouses" | "lots" | "valuation";

function InventoryPageInner() {
  const params = useSearchParams();
  const [search, setSearch] = useState(params.get("search") || "");
  const [tab, setTab] = useState<InvTab>("transfers");
  const [viewMode, setViewMode] = useState<ViewMode>("list");
  const [typeFilter, setTypeFilter] = useState("");
  const [whFilter, setWhFilter] = useState("");
  const [loading, setLoading] = useState(true);
  const [confirmInvAction, setConfirmInvAction] = useState<{
    title: string;
    description: string;
    confirmLabel: string;
    run: () => Promise<void>;
  } | null>(null);

  const [products, setProducts] = useState<Product[]>([]);
  const [quants, setQuants] = useState<Quant[]>([]);
  const [pickings, setPickings] = useState<Picking[]>([]);
  const [moves, setMoves] = useState<StockMoveRow[]>([]);
  const [rules, setRules] = useState<Orderpoint[]>([]);
  const [lots, setLots] = useState<StockLot[]>([]);
  const [scraps, setScraps] = useState<StockScrap[]>([]);
  const [warehouses, setWarehouses] = useState<Warehouse[]>([]);
  const [locations, setLocations] = useState<StockLocation[]>([]);
  const [putawayRules, setPutawayRules] = useState<PutawayRule[]>([]);
  const [routes, setRoutes] = useState<StockRoute[]>([]);
  const [pkgTypes, setPkgTypes] = useState<StockPackageType[]>([]);
  const [packages, setPackages] = useState<StockPackage[]>([]);
  const [batches, setBatches] = useState<PickingBatch[]>([]);
  const [valuations, setValuations] = useState<ValuationLayer[]>([]);
  const [landedCosts, setLandedCosts] = useState<LandedCost[]>([]);
  const [forecast, setForecast] = useState<StockForecast | null>(null);
  const [forecastSku, setForecastSku] = useState("SKU-1");

  // Move Stock / Create Transfer Drawer
  const [moveOpen, setMoveOpen] = useState(false);
  const [mvType, setMvType] = useState<"internal" | "incoming" | "outgoing">("internal");
  const [mvSrcId, setMvSrcId] = useState("1");
  const [mvDstId, setMvDstId] = useState("5");
  const [mvOrigin, setMvOrigin] = useState("");
  const [mvPriority, setMvPriority] = useState<"normal" | "urgent">("normal");
  const [mvNote, setMvNote] = useState("");
  const [mvLines, setMvLines] = useState<Array<{ sku: string; qty: number }>>([{ sku: "SKU-1", qty: 5 }]);

  // Partial Validate & Backorder Drawer
  const [validateTarget, setValidateTarget] = useState<Picking | null>(null);
  const [doneQtys, setDoneQtys] = useState<Record<number, string>>({});
  const [createBackorder, setCreateBackorder] = useState(true);

  // Cycle count adjust drawer
  const [adjustTarget, setAdjustTarget] = useState<Quant | null>(null);
  const [newQty, setNewQty] = useState("0");
  const [adjustReason, setAdjustReason] = useState("Cycle count");

  // Reorder Rule drawer
  const [ruleTarget, setRuleTarget] = useState<Orderpoint | null>(null);
  const [minQty, setMinQty] = useState("10");
  const [maxQty, setMaxQty] = useState("50");

  // Warehouse / Location / Putaway drawers
  const [whOpen, setWhOpen] = useState(false);
  const [whCode, setWhCode] = useState("");
  const [whName, setWhName] = useState("");
  const [whSteps, setWhSteps] = useState("1_step");
  const [locOpen, setLocOpen] = useState(false);
  const [locName, setLocName] = useState("");
  const [locWhId, setLocWhId] = useState("1");
  const [locStrategy, setLocStrategy] = useState("fifo");
  const [putOpen, setPutOpen] = useState(false);
  const [putInId, setPutInId] = useState("7");
  const [putOutId, setPutOutId] = useState("9");
  const [putSku, setPutSku] = useState("");

  // Package & Batch & Lot & Scrap & Landed Cost forms
  const [pkgOpen, setPkgOpen] = useState(false);
  const [pkgSku, setPkgSku] = useState("SKU-1");
  const [pkgQty, setPkgQty] = useState("10");
  const [pkgLocId, setPkgLocId] = useState("1");
  const [pkgTypeId, setPkgTypeId] = useState("1");

  const [lotOpen, setLotOpen] = useState(false);
  const [lotSku, setLotSku] = useState("SKU-1");
  const [lotName, setLotName] = useState("");
  const [lotQty, setLotQty] = useState("25");
  const [lotNote, setLotNote] = useState("");

  const [scrapOpen, setScrapOpen] = useState(false);
  const [scrapSku, setScrapSku] = useState("SKU-1");
  const [scrapQty, setScrapQty] = useState("1");
  const [scrapReason, setScrapReason] = useState("Damaged in transit");

  const [lcOpen, setLcOpen] = useState(false);
  const [lcPickingId, setLcPickingId] = useState("");
  const [lcMethod, setLcMethod] = useState("equal");
  const [lcDesc, setLcDesc] = useState("Freight & Customs");
  const [lcAmt, setLcAmt] = useState("120");

  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");

  const loadTabExtras = useCallback(async (targetTab: InvTab) => {
    try {
      if (targetTab === "moves") {
        const mRes = await api.listMoves().catch(() => ({ data: [] as StockMoveRow[] }));
        setMoves(mRes.data || []);
      } else if (targetTab === "batches") {
        const bRes = await api.listBatches().catch(() => ({ data: [] as PickingBatch[] }));
        setBatches(bRes.data || []);
      } else if (targetTab === "warehouses") {
        const [putRes, rtRes, ptRes, pkgRes] = await Promise.all([
          api.listPutawayRules().catch(() => ({ data: [] as PutawayRule[] })),
          api.listRoutes().catch(() => ({ data: [] as StockRoute[] })),
          api.listPackageTypes().catch(() => ({ data: [] as StockPackageType[] })),
          api.listPackages().catch(() => ({ data: [] as StockPackage[] })),
        ]);
        setPutawayRules(putRes.data || []);
        setRoutes(rtRes.data || []);
        setPkgTypes(ptRes.data || []);
        setPackages(pkgRes.data || []);
      } else if (targetTab === "lots") {
        const [lotRes, scrapRes] = await Promise.all([
          api.listLots().catch(() => ({ data: [] as StockLot[] })),
          api.listScraps().catch(() => ({ data: [] as StockScrap[] })),
        ]);
        setLots(lotRes.data || []);
        setScraps(scrapRes.data || []);
      } else if (targetTab === "valuation") {
        const [valRes, lcRes] = await Promise.all([
          api.listValuationLayers().catch(() => ({ data: [] as ValuationLayer[] })),
          api.listLandedCosts().catch(() => ({ data: [] as LandedCost[] })),
        ]);
        setValuations(valRes.data || []);
        setLandedCosts(lcRes.data || []);
      }
    } catch {
      // keep existing state cleanly
    }
  }, []);

  const tabRef = useRef<InvTab>("transfers");
  tabRef.current = tab;
  const lcPickingIdRef = useRef(lcPickingId);
  lcPickingIdRef.current = lcPickingId;

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [prodRes, qRes, pRes, rRes, whRes, locRes] = await Promise.all([
        api.listProducts({ per_page: 100 }),
        api.listQuants(),
        api.listPickings(),
        api.listOrderpoints(),
        api.listWarehouses(),
        api.listLocations(),
      ]);
      setProducts(prodRes.data || []);
      setQuants(qRes.data || []);
      setPickings(pRes.data || []);
      setRules(rRes.data || []);
      setWarehouses(whRes.data || []);
      setLocations(locRes.data || []);
      const firstIn = (pRes.data || []).find((pk) => pk.picking_type === "incoming");
      if (firstIn && !lcPickingIdRef.current) setLcPickingId(String(firstIn.id));
      await loadTabExtras(tabRef.current);
    } catch (err) {
      setError(parseApiError(err, "Unable to fetch warehouse inventory"));
    } finally {
      setLoading(false);
    }
  }, [loadTabExtras]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  useEffect(() => {
    void loadTabExtras(tab);
  }, [tab, loadTabExtras]);

  useEffect(() => {
    if (tab !== "valuation" || !forecastSku) return;
    api.getStockForecast(forecastSku).then(setForecast).catch(() => setForecast(null));
  }, [tab, forecastSku]);

  const ruleMap = new Map(rules.map((r) => [r.sku, r]));
  const qLower = search.trim().toLowerCase();

  const internalLocs = locations.filter((l) => l.usage === "internal");
  const allLocOptions = locations.map((l) => ({ value: String(l.id), label: `${l.complete_name} (${l.usage})` }));
  const internalLocOptions = internalLocs.map((l) => ({ value: String(l.id), label: l.complete_name }));

  const filteredPickings = pickings.filter((pk) => {
    if (typeFilter && pk.picking_type !== typeFilter) return false;
    if (!qLower) return true;
    return (
      pk.name.toLowerCase().includes(qLower) ||
      pk.origin.toLowerCase().includes(qLower) ||
      (pk.location_name || "").toLowerCase().includes(qLower) ||
      (pk.location_dest_name || "").toLowerCase().includes(qLower)
    );
  });

  const filteredQuants = quants.filter((q) => {
    if (whFilter && !q.location_name.toLowerCase().startsWith(whFilter.toLowerCase() + "/")) return false;
    if (!qLower) return true;
    return (
      q.sku.toLowerCase().includes(qLower) ||
      q.product_name.toLowerCase().includes(qLower) ||
      q.location_name.toLowerCase().includes(qLower)
    );
  });

  const filteredMoves = moves.filter((m) => {
    if (!qLower) return true;
    return (
      m.sku.toLowerCase().includes(qLower) ||
      (m.origin || "").toLowerCase().includes(qLower) ||
      (m.location_name || "").toLowerCase().includes(qLower) ||
      (m.location_dest_name || "").toLowerCase().includes(qLower)
    );
  });

  function openMoveFromQuant(q: Quant) {
    setMvType("internal");
    setMvSrcId(String(q.location_id || 1));
    const other = internalLocs.find((l) => l.id !== q.location_id);
    setMvDstId(String(other?.id || 5));
    setMvLines([{ sku: q.sku, qty: Math.min(5, Math.max(1, Math.floor(q.available_quantity))) }]);
    setMvOrigin(`MOVE-${q.sku}`);
    setMoveOpen(true);
  }

  async function submitTransfer(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const pk = await api.createPicking({
        origin: mvOrigin.trim() || `TRANSFER-${Date.now().toString().slice(-4)}`,
        picking_type: mvType,
        location_id: Number(mvSrcId),
        location_dest_id: Number(mvDstId),
        priority: mvPriority,
        note: mvNote.trim(),
        lines: mvLines.map((l) => ({ sku: l.sku, qty: Math.max(0.01, Number(l.qty) || 1) })),
      });
      setNotice(`[CREATED] Transfer ${pk.name} (${pk.location_name || mvSrcId} → ${pk.location_dest_name || mvDstId})`);
      setMoveOpen(false);
      await loadAll();
    } catch (err) {
      setError(parseApiError(err, "Unable to create warehouse transfer"));
    } finally {
      setBusy(false);
    }
  }

  function openValidateDrawer(pk: Picking) {
    const map: Record<number, string> = {};
    pk.moves.forEach((m) => {
      map[m.id] = String(m.product_uom_qty);
    });
    setDoneQtys(map);
    setCreateBackorder(true);
    setValidateTarget(pk);
  }

  async function submitValidate(e: React.FormEvent) {
    e.preventDefault();
    if (!validateTarget) return;
    setBusy(true);
    setError("");
    try {
      const payload: Record<number, number> = {};
      Object.entries(doneQtys).forEach(([k, v]) => {
        payload[Number(k)] = Math.max(0, Number(v) || 0);
      });
      const done = await api.validatePickingWithInput(validateTarget.id, {
        line_done_qty: payload,
        create_backorder: createBackorder,
      });
      setNotice(`[VALIDATED] ${done.name} completed across warehouse locations`);
      setValidateTarget(null);
      await loadAll();
    } catch (err) {
      setError(parseApiError(err, "Transfer validation failed (check available source stock)"));
    } finally {
      setBusy(false);
    }
  }

  async function quickAction(fn: () => Promise<unknown>, okMsg: string) {
    setBusy(true);
    setError("");
    try {
      await fn();
      setNotice(okMsg);
      await loadAll();
    } catch (err) {
      setError(parseApiError(err, "Operation failed"));
    } finally {
      setBusy(false);
    }
  }

  const stageCols = [
    { key: "draft", label: "Draft" },
    { key: "waiting", label: "Waiting" },
    { key: "partially_available", label: "Partial" },
    { key: "assigned", label: "Ready" },
    { key: "done", label: "Done" },
  ].map((s) => ({
    key: s.key,
    label: s.label,
    items: filteredPickings.filter((pk) => pk.state === s.key),
  }));

  return (
    <AppShell
      title="Warehouse Inventory"
      subtitle="Multi-warehouse moves, putaway rules, batches, packages, lots, scrap & valuation"
      lowStockCount={rules.filter((r) => r.is_low_stock).length}
    >
      <SkeletonProvider loading={loading && quants.length === 0}>
        <div className="space-y-6">
          {notice && <div className="py-2.5 border-b border-[var(--success)]/40 text-xs font-mono text-[var(--success)]">{notice}</div>}
          {error && <div className="py-2.5 border-b border-[var(--accent)]/40 text-xs font-mono text-[var(--accent)]">[ERROR: {error}]</div>}

          {/* Top Navigation Tabs + Smart View Popup + Primary Warehouse Move CTA */}
          <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[var(--border)]">
            <div className="flex flex-wrap items-center gap-1.5">
              {[
                { id: "transfers", label: `Transfers (${pickings.length})` },
                { id: "quants", label: `Stock On Hand (${quants.length})` },
                { id: "warehouses", label: `Global Settings (${warehouses.length})` },
              ].map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setTab(t.id as InvTab)}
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
                value={["moves", "batches", "lots", "valuation"].includes(tab) ? tab : ""}
                onChange={(v) => {
                  if (v) setTab(v as InvTab);
                }}
                placeholder="More Operations..."
                ariaLabel="More inventory views"
                className="w-52"
                options={[
                  { value: "moves", label: `Move History (${moves.length})` },
                  { value: "batches", label: `Batches & Packs (${batches.length + packages.length})` },
                  { value: "lots", label: `Lots & Scrap (${lots.length + scraps.length})` },
                  { value: "valuation", label: "Valuation & Forecast" },
                ]}
              />
            </div>

            <button
              type="button"
              onClick={() => {
                setMvType("internal");
                setMvSrcId("1");
                setMvDstId(String(internalLocs.find((l) => l.id !== 1)?.id || 5));
                setMoveOpen(true);
              }}
              className="nd-btn-primary h-10 px-4 text-xs"
            >
              <ArrowRightLeft className="w-4 h-4" /> Move Stock / New Transfer
            </button>
          </div>

          {/* 1. TRANSFERS (Receipts, Deliveries & Internal Warehouse Moves) */}
          {tab === "transfers" && (
            <div className="space-y-4">
              <ViewToolbar
                search={search}
                onSearchChange={setSearch}
                searchPlaceholder="Search WH/INT, origin, location..."
                activeFilter={typeFilter}
                onFilterChange={setTypeFilter}
                filters={[
                  { value: "", label: "All Transfers" },
                  { value: "internal", label: "Internal Moves" },
                  { value: "incoming", label: "Receipts" },
                  { value: "outgoing", label: "Deliveries" },
                ]}
                modes={["list", "kanban", "calendar", "graph"]}
                viewMode={viewMode}
                onViewModeChange={setViewMode}
                onExportCsv={() =>
                  exportRowsToCsv(
                    "stock-transfers.csv",
                    ["Reference", "Type", "From", "To", "Origin", "State", "Scheduled"],
                    filteredPickings.map((p) => [
                      p.name,
                      p.picking_type,
                      p.location_name || p.location_id,
                      p.location_dest_name || p.location_dest_id,
                      p.origin,
                      p.state,
                      p.scheduled_date,
                    ])
                  )
                }
                actions={
                  pickings.filter((p) => p.state === "assigned").length >= 1 ? (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => {
                        const readyIds = pickings.filter((p) => p.state === "assigned").slice(0, 3).map((p) => p.id);
                        void quickAction(() => api.createBatch({ picking_ids: readyIds, user_name: "Dispatcher" }), `[BATCH] Created batch transfer for ${readyIds.length} picking(s)`);
                      }}
                      className="nd-btn-secondary h-9 min-h-[36px] px-3 text-[11px]"
                    >
                      <Layers className="w-3.5 h-3.5" /> Group Ready into Batch
                    </button>
                  ) : null
                }
              />

              <SkeletonBox className="w-full">
                {viewMode === "kanban" && (
                  <KanbanBoard
                    columns={stageCols}
                    renderCard={(pk) => (
                      <>
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono text-xs font-bold text-[var(--text-display)]">{pk.name}</span>
                          <StatusBadge value={pk.picking_type} />
                        </div>
                        <div className="text-xs font-mono text-[var(--text-secondary)] truncate">
                          {pk.location_name || `LOC ${pk.location_id}`} → {pk.location_dest_name || `LOC ${pk.location_dest_id}`}
                        </div>
                        <div className="text-[11px] font-mono text-[var(--text-secondary)]">
                          Origin: {pk.origin || "Manual"} · {pk.moves.length} move(s)
                        </div>
                        {pk.state !== "done" && pk.state !== "cancel" && (
                          <button type="button" onClick={() => openValidateDrawer(pk)} className="nd-btn-primary w-full h-8 min-h-[32px] text-[10px] justify-center">
                            Validate Transfer
                          </button>
                        )}
                      </>
                    )}
                  />
                )}

                {viewMode === "calendar" && (
                  <CalendarView
                    events={filteredPickings.map((p) => ({
                      id: p.id,
                      date: p.scheduled_date,
                      label: `${p.name} (${p.picking_type})`,
                      tone: p.state === "done" ? "success" : p.priority === "urgent" ? "accent" : "default",
                      raw: p,
                    }))}
                    onSelectEvent={(pk) => {
                      if (pk.state !== "done" && pk.state !== "cancel") openValidateDrawer(pk);
                    }}
                  />
                )}

                {viewMode === "graph" && (
                  <GraphView
                    title="Transfers by Type"
                    items={filteredPickings}
                    metrics={[
                      { key: "count", label: "Transfer Count", groupBy: (p) => `${p.picking_type.toUpperCase()} (${p.state})`, valueOf: () => 1 },
                      { key: "qty", label: "Total Units Moved", groupBy: (p) => p.picking_type.toUpperCase(), valueOf: (p) => p.moves.reduce((s, m) => s + m.product_uom_qty, 0) },
                    ]}
                  />
                )}

                {viewMode === "list" && (
                  !loading && filteredPickings.length === 0 ? (
                    <EmptyState
                      icon={ArrowRightLeft}
                      title={
                        search || typeFilter
                          ? "No matching warehouse transfers"
                          : "No transfers queued"
                      }
                      description={
                        search || typeFilter
                          ? "No internal moves, receipts, or deliveries match your active filters."
                          : "Receipts, deliveries, and inter-warehouse transfers will appear here once scheduled."
                      }
                      action={
                        <div className="flex flex-wrap items-center justify-center gap-2">
                          {(search || typeFilter) && (
                            <button
                              type="button"
                              onClick={() => {
                                setSearch("");
                                setTypeFilter("");
                              }}
                              className="nd-btn-secondary h-9 px-4 text-xs"
                            >
                              Clear Filters
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => setMoveOpen(true)}
                            className="nd-btn-primary h-9 px-4 text-xs"
                          >
                            <ArrowRightLeft className="w-3.5 h-3.5" /> Move Stock / New Transfer
                          </button>
                        </div>
                      }
                    />
                  ) : (
                    <div className="divide-y divide-[var(--border)]">
                      {filteredPickings.map((pk) => (
                      <div key={pk.id} className="py-4 flex flex-wrap items-center justify-between gap-3">
                        <div className="space-y-1 min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-mono text-sm font-bold text-[var(--text-display)]">{pk.name}</span>
                            <StatusBadge value={pk.picking_type} />
                            <StatusBadge value={pk.state} />
                            {pk.priority === "urgent" && <StatusBadge value="low" label="URGENT" />}
                            {pk.backorder_id && <span className="text-[10px] font-mono text-[var(--warning)]">[BACKORDER]</span>}
                          </div>
                          <div className="text-xs font-mono text-[var(--text-secondary)]">
                            {pk.location_name || `LOC ${pk.location_id}`} → {pk.location_dest_name || `LOC ${pk.location_dest_id}`} · Origin: {pk.origin || "—"}
                          </div>
                          <div className="text-[11px] font-mono text-[var(--text-secondary)]">
                            {pk.moves.map((m) => `${m.sku} × ${m.done_qty > 0 ? `${m.done_qty}/${m.product_uom_qty}` : m.product_uom_qty}`).join(" · ")}
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                          {pk.state !== "done" && pk.state !== "cancel" && (
                            <>
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => void quickAction(() => api.checkPickingAvailability(pk.id), `[CHECKED] Availability refreshed for ${pk.name}`)}
                                className="nd-btn-secondary h-9 min-h-[36px] px-3 text-[11px]"
                              >
                                Check Avail.
                              </button>
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => openValidateDrawer(pk)}
                                className="nd-btn-primary h-9 min-h-[36px] px-3 text-[11px]"
                              >
                                <CheckCircle2 className="w-3.5 h-3.5" /> Validate
                              </button>
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() =>
                                  setConfirmInvAction({
                                    title: `Cancel transfer ${pk.name}?`,
                                    description: `Cancelling picking ${pk.name} aborts pending warehouse moves and releases linked reservations.`,
                                    confirmLabel: "Cancel Transfer",
                                    run: () => quickAction(() => api.cancelPicking(pk.id), `[CANCELLED] ${pk.name} cancelled`),
                                  })
                                }
                                className="nd-btn-secondary h-9 min-h-[36px] px-3 text-[11px]"
                              >
                                Cancel
                              </button>
                            </>
                          )}
                          {pk.state === "done" && (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void quickAction(() => api.returnPicking(pk.id), `[RETURN] Reverse picking generated for ${pk.name}`)}
                              className="nd-btn-secondary h-9 min-h-[36px] px-3 text-[11px]"
                            >
                              <RotateCcw className="w-3.5 h-3.5" /> Return
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                    </div>
                  )
                )}
              </SkeletonBox>
            </div>
          )}

          {/* 2. STOCK ON HAND (Multi-Warehouse Quants + 1-click Move) */}
          {tab === "quants" && (
            <div className="space-y-4">
              <ViewToolbar
                search={search}
                onSearchChange={setSearch}
                searchPlaceholder="Search SKU, product, warehouse location..."
                activeFilter={whFilter}
                onFilterChange={setWhFilter}
                filters={[
                  { value: "", label: "All Warehouses" },
                  ...warehouses.map((w) => ({ value: w.code, label: `${w.code} · ${w.name}` })),
                ]}
                modes={["list", "card", "pivot"]}
                viewMode={viewMode === "kanban" || viewMode === "calendar" || viewMode === "graph" ? "list" : viewMode}
                onViewModeChange={setViewMode}
                onExportCsv={() =>
                  exportRowsToCsv(
                    "stock-on-hand.csv",
                    ["SKU", "Product", "Location", "On Hand", "Reserved", "Available"],
                    filteredQuants.map((q) => [q.sku, q.product_name, q.location_name, q.quantity, q.reserved_quantity, q.available_quantity])
                  )
                }
              />

              {viewMode === "pivot" ? (
                <PivotTable
                  items={filteredQuants}
                  filename="quants-pivot.csv"
                  dimensions={[
                    { key: "sku", label: "Product SKU", getValue: (q) => `${q.sku} · ${q.product_name}` },
                    { key: "loc", label: "Location", getValue: (q) => q.location_name },
                  ]}
                  measures={[
                    { key: "qty", label: "On Hand", getValue: (q) => q.quantity },
                    { key: "avail", label: "Free Qty", getValue: (q) => q.available_quantity },
                    { key: "res", label: "Reserved", getValue: (q) => q.reserved_quantity },
                  ]}
                />
              ) : viewMode === "card" ? (
                <CardGrid
                  items={filteredQuants}
                  keyExtractor={(q) => `${q.id}-${q.location_id}`}
                  renderCard={(q) => (
                    <div className="nd-card p-4 space-y-3">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="text-[11px] font-mono text-[var(--accent)]">{q.location_name}</div>
                          <div className="font-medium text-[var(--text-display)]">{q.product_name}</div>
                          <div className="text-xs font-mono text-[var(--text-secondary)]">{q.sku}</div>
                        </div>
                        <button type="button" onClick={() => openMoveFromQuant(q)} className="nd-btn-secondary h-8 min-h-[32px] px-2.5 text-[10px]">
                          <ArrowRightLeft className="w-3 h-3" /> Move
                        </button>
                      </div>
                      <div className="grid grid-cols-3 gap-2 pt-2 border-t border-[var(--border)] text-xs font-mono">
                        <div><div className="label-tech">On Hand</div><div className="font-bold text-[var(--text-display)]">{q.quantity}</div></div>
                        <div><div className="label-tech">Reserved</div><div>{q.reserved_quantity}</div></div>
                        <div><div className="label-tech">Free</div><div className="font-bold">{q.available_quantity}</div></div>
                      </div>
                    </div>
                  )}
                />
              ) : !loading && filteredQuants.length === 0 ? (
                <EmptyState
                  icon={Boxes}
                  title={search || whFilter ? "No matching stock on hand" : "No inventory quants recorded"}
                  description="Adjust your warehouse or SKU search filter, or record an inbound receipt transfer."
                  action={
                    search || whFilter ? (
                      <button
                        type="button"
                        onClick={() => {
                          setSearch("");
                          setWhFilter("");
                        }}
                        className="nd-btn-secondary h-9 px-4 text-xs"
                      >
                        Clear Filters
                      </button>
                    ) : undefined
                  }
                />
              ) : (
                <div className="divide-y divide-[var(--border)]">
                  {filteredQuants.map((q) => {
                    const rule = ruleMap.get(q.sku);
                    return (
                      <div key={`${q.id}-${q.location_id}`} className="py-3.5 flex flex-wrap items-center justify-between gap-3">
                        <div className="min-w-0 space-y-1 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-medium text-sm text-[var(--text-display)]">{q.product_name}</span>
                            <span className="text-xs font-mono text-[var(--text-secondary)]">{q.sku}</span>
                            <StatusBadge value="assigned" label={q.location_name} />
                            {rule?.is_low_stock && <StatusBadge value="low" label="LOW STOCK" />}
                          </div>
                          <div className="flex items-center gap-4 text-xs font-mono text-[var(--text-secondary)]">
                            <span>On Hand: <strong className="text-[var(--text-display)]">{q.quantity}</strong></span>
                            <span>Reserved: {q.reserved_quantity}</span>
                            <span>Available: <strong className="text-[var(--text-display)]">{q.available_quantity}</strong></span>
                          </div>
                          <div className="max-w-xs">
                            <SegmentedMeter value={q.available_quantity} max={Math.max(100, q.quantity)} segments={18} tone={rule?.is_low_stock ? "danger" : "neutral"} heightClass="h-1.5" />
                          </div>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          <button type="button" onClick={() => openMoveFromQuant(q)} className="nd-btn-primary h-9 min-h-[36px] px-3 text-[11px]">
                            <ArrowRightLeft className="w-3.5 h-3.5" /> Move Stock
                          </button>
                          <ActionMenu
                            label={`Actions for ${q.sku} at ${q.location_name}`}
                            items={[
                              {
                                label: "Cycle Count Adjust",
                                onSelect: () => {
                                  setAdjustTarget(q);
                                  setNewQty(String(q.quantity));
                                },
                              },
                              ...(rule
                                ? [{
                                    label: "Edit Reorder Rule",
                                    onSelect: () => {
                                      setRuleTarget(rule);
                                      setMinQty(String(rule.product_min_qty));
                                      setMaxQty(String(rule.product_max_qty));
                                    },
                                  }]
                                : []),
                            ]}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* 3. MOVE HISTORY */}
          {tab === "moves" && (
            <div className="space-y-4">
              <ViewToolbar
                search={search}
                onSearchChange={setSearch}
                searchPlaceholder="Filter SKU or origin..."
                modes={["list", "pivot", "graph"]}
                viewMode={viewMode === "kanban" || viewMode === "card" || viewMode === "calendar" ? "list" : viewMode}
                onViewModeChange={setViewMode}
              />
              {viewMode === "pivot" ? (
                <PivotTable
                  items={filteredMoves}
                  filename="moves-pivot.csv"
                  dimensions={[
                    { key: "sku", label: "SKU", getValue: (m) => m.sku },
                    { key: "dest", label: "Destination", getValue: (m) => m.location_dest_name || String(m.location_dest_id) },
                    { key: "state", label: "State", getValue: (m) => m.state },
                  ]}
                  measures={[
                    { key: "demand", label: "Demand Qty", getValue: (m) => m.product_uom_qty },
                    { key: "done", label: "Done Qty", getValue: (m) => m.done_qty },
                  ]}
                />
              ) : viewMode === "graph" ? (
                <GraphView
                  title="Units Moved by SKU"
                  items={filteredMoves}
                  metrics={[{ key: "qty", label: "Demand Units", groupBy: (m) => m.sku, valueOf: (m) => m.product_uom_qty }]}
                />
              ) : !loading && filteredMoves.length === 0 ? (
                <EmptyState
                  icon={ArrowRightLeft}
                  title={search ? "No matching stock moves" : "No stock moves recorded"}
                  description="Validated receipts, internal transfers, and delivery lines populate the ledger here."
                  action={
                    search ? (
                      <button
                        type="button"
                        onClick={() => setSearch("")}
                        className="nd-btn-secondary h-9 px-4 text-xs"
                      >
                        Clear Search
                      </button>
                    ) : undefined
                  }
                />
              ) : (
                <div className="divide-y divide-[var(--border)]">
                  {filteredMoves.map((m) => (
                    <div key={m.id} className="py-3 flex flex-wrap items-center justify-between gap-2 text-xs font-mono">
                      <div>
                        <span className="font-bold text-[var(--text-display)]">{m.sku}</span> · {m.location_name || m.location_id} → {m.location_dest_name || m.location_dest_id} · Origin: {m.origin}
                      </div>
                      <div className="flex items-center gap-2">
                        <span>{m.done_qty}/{m.product_uom_qty} {m.uom_name || "Units"}</span>
                        <StatusBadge value={m.state} />
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* 4. BATCHES & PACKAGES */}
          {tab === "batches" && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <div className="nd-section space-y-3">
                <div className="flex items-center justify-between">
                  <div className="label-tech flex items-center gap-1.5"><Layers className="w-3.5 h-3.5 text-[var(--accent)]" /> Wave / Batch Transfers</div>
                </div>
                <div className="divide-y divide-[var(--border)]">
                  {batches.length === 0 ? (
                    <EmptyState
                      compact
                      icon={Layers}
                      title="No wave batches"
                      description="Group ready transfers on the Transfers tab to dispatch together."
                    />
                  ) : (
                    batches.map((b) => (
                      <div key={b.id} className="py-3 flex items-center justify-between gap-2">
                        <div>
                          <div className="font-mono text-sm font-bold text-[var(--text-display)]">{b.name}</div>
                          <div className="text-xs font-mono text-[var(--text-secondary)]">{b.picking_ids.length} picking(s) · {b.user_name || "Team"}</div>
                        </div>
                        <div className="flex items-center gap-2">
                          <StatusBadge value={b.state} />
                          {b.state !== "done" && (
                            <button type="button" disabled={busy} onClick={() => void quickAction(() => api.validateBatch(b.id), `[BATCH] Validated ${b.name}`)} className="nd-btn-primary h-8 min-h-[32px] px-3 text-[10px]">
                              Validate All
                            </button>
                          )}
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>

              <div className="nd-section space-y-3">
                <div className="flex items-center justify-between">
                  <div className="label-tech flex items-center gap-1.5"><Boxes className="w-3.5 h-3.5 text-[var(--accent)]" /> Packages & Pallets</div>
                  <button type="button" onClick={() => setPkgOpen(true)} className="nd-btn-secondary h-8 min-h-[32px] px-3 text-[10px]"><Plus className="w-3 h-3" /> Put in Pack</button>
                </div>
                <div className="divide-y divide-[var(--border)]">
                  {packages.length === 0 ? (
                    <EmptyState
                      compact
                      icon={Boxes}
                      title="No active packages"
                      description="Create a package or pallet with Put in Pack to group stock."
                    />
                  ) : (
                    packages.map((pkg) => (
                      <div key={pkg.id} className="py-3 flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <div className="font-mono text-sm font-bold text-[var(--text-display)]">{pkg.name} ({pkg.type_name || "Box"})</div>
                          <div className="text-xs font-mono text-[var(--text-secondary)]">
                            @ {pkg.location_name} · {pkg.contents.map((c) => `${c.sku}×${c.quantity}`).join(", ") || "Empty"}
                          </div>
                        </div>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => {
                            const nextLoc = internalLocs.find((l) => l.id !== pkg.location_id);
                            if (nextLoc) void quickAction(() => api.movePackage(pkg.id, nextLoc.id), `[PACK MOVED] ${pkg.name} → ${nextLoc.complete_name}`);
                          }}
                          className="nd-btn-secondary h-8 min-h-[32px] px-3 text-[10px]"
                        >
                          <ArrowRightLeft className="w-3 h-3" /> Move Pack
                        </button>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>
          )}

          {/* 5. WAREHOUSES, LOCATIONS, PUTAWAY & ROUTES */}
          {tab === "warehouses" && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <div className="nd-section space-y-3">
                <div className="flex items-center justify-between">
                  <div className="label-tech flex items-center gap-1.5"><WarehouseIcon className="w-3.5 h-3.5 text-[var(--accent)]" /> Warehouses ({warehouses.length})</div>
                  <button type="button" onClick={() => setWhOpen(true)} className="nd-btn-secondary h-8 min-h-[32px] px-3 text-[10px]"><Plus className="w-3 h-3" /> New Warehouse</button>
                </div>
                <div className="divide-y divide-[var(--border)]">
                  {warehouses.length === 0 ? (
                    <EmptyState compact icon={WarehouseIcon} title="No warehouses configured" />
                  ) : (
                    warehouses.map((w) => (
                      <div key={w.id} className="py-2.5 flex items-center justify-between text-xs">
                        <div>
                          <div className="font-medium text-[var(--text-display)]">{w.code} · {w.name}</div>
                          <div className="font-mono text-[var(--text-secondary)]">{w.address || "Main Hub"} · Rec: {w.reception_steps || "1_step"} / Del: {w.delivery_steps || "1_step"}</div>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>

              <div className="nd-section space-y-3">
                <div className="flex items-center justify-between">
                  <div className="label-tech flex items-center gap-1.5"><MapPin className="w-3.5 h-3.5 text-[var(--accent)]" /> Storage Locations ({locations.length})</div>
                  <button type="button" onClick={() => setLocOpen(true)} className="nd-btn-secondary h-8 min-h-[32px] px-3 text-[10px]"><Plus className="w-3 h-3" /> New Location</button>
                </div>
                <div className="divide-y divide-[var(--border)] max-h-64 overflow-y-auto">
                  {locations.length === 0 ? (
                    <EmptyState compact icon={MapPin} title="No storage locations" />
                  ) : (
                    locations.map((l) => (
                      <div key={l.id} className="py-2 flex items-center justify-between text-xs font-mono">
                        <span className="text-[var(--text-display)]">{l.complete_name}</span>
                        <span className="text-[var(--text-secondary)]">{l.usage} · {(l.removal_strategy || "fifo").toUpperCase()}</span>
                      </div>
                    ))
                  )}
                </div>
              </div>

              <div className="nd-section space-y-3">
                <div className="flex items-center justify-between">
                  <div className="label-tech">Putaway Rules ({putawayRules.length})</div>
                  <button type="button" onClick={() => setPutOpen(true)} className="nd-btn-secondary h-8 min-h-[32px] px-3 text-[10px]"><Plus className="w-3 h-3" /> Add Putaway</button>
                </div>
                <div className="divide-y divide-[var(--border)]">
                  {putawayRules.length === 0 ? (
                    <EmptyState
                      compact
                      title="No putaway rules"
                      description="Define rules to route incoming receipts into specific bins automatically."
                    />
                  ) : (
                    putawayRules.map((pr) => (
                      <div key={pr.id} className="py-2.5 flex items-center justify-between gap-2 text-xs font-mono">
                        <span>{pr.location_in_name} → <strong className="text-[var(--text-display)]">{pr.location_out_name}</strong> ({pr.sku || pr.category_name || "All"})</span>
                        <button
                          type="button"
                          onClick={() =>
                            setConfirmInvAction({
                              title: "Remove putaway rule?",
                              description: `Delete putaway routing from ${pr.location_in_name} to ${pr.location_out_name}?`,
                              confirmLabel: "Delete Rule",
                              run: () => quickAction(() => api.deletePutawayRule(pr.id), "[DELETED] Putaway rule removed"),
                            })
                          }
                          aria-label="Delete putaway rule"
                          className="h-8 w-8 rounded-full border border-[var(--border)] flex items-center justify-center text-[var(--accent)]"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))
                  )}
                </div>
              </div>

              <div className="nd-section space-y-3">
                <div className="label-tech">Push & Pull Logistics Routes ({routes.length})</div>
                <div className="divide-y divide-[var(--border)]">
                  {routes.length === 0 ? (
                    <EmptyState compact title="No logistics routes configured" />
                  ) : (
                    routes.map((rt) => (
                      <div key={rt.id} className="py-2.5 space-y-1 text-xs">
                        <div className="font-medium text-[var(--text-display)]">{rt.name}</div>
                        {rt.rules.map((r) => (
                          <div key={r.id} className="font-mono text-[var(--text-secondary)]">
                            [{r.action.toUpperCase()}] {r.location_src_name} → {r.location_dest_name}
                          </div>
                        ))}
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>
          )}

          {/* 6. LOTS & SCRAP */}
          {tab === "lots" && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <div className="nd-section space-y-3">
                <div className="flex items-center justify-between">
                  <div className="label-tech">Lots & Serial Numbers ({lots.length})</div>
                  <button type="button" onClick={() => setLotOpen(true)} className="nd-btn-secondary h-8 min-h-[32px] px-3 text-[10px]"><Plus className="w-3 h-3" /> New Lot</button>
                </div>
                <div className="divide-y divide-[var(--border)]">
                  {lots.length === 0 ? (
                    <EmptyState compact title="No lots or serial numbers" />
                  ) : (
                    lots.map((lt) => (
                      <div key={lt.id} className="py-2.5 flex items-center justify-between text-xs font-mono">
                        <div>
                          <div className="font-bold text-[var(--text-display)]">{lt.name} · {lt.sku}</div>
                          <div className="text-[var(--text-secondary)]">{lt.product_name} {lt.note ? `· ${lt.note}` : ""}</div>
                        </div>
                        <span className="font-bold text-[var(--text-display)]">{lt.quantity} units</span>
                      </div>
                    ))
                  )}
                </div>
              </div>

              <div className="nd-section space-y-3">
                <div className="flex items-center justify-between">
                  <div className="label-tech">Scrap Orders ({scraps.length})</div>
                  <button type="button" onClick={() => setScrapOpen(true)} className="nd-btn-secondary h-8 min-h-[32px] px-3 text-[10px]"><Plus className="w-3 h-3" /> Scrap Stock</button>
                </div>
                <div className="divide-y divide-[var(--border)]">
                  {scraps.length === 0 ? (
                    <EmptyState compact title="No scrap orders recorded" />
                  ) : (
                    scraps.map((sc) => (
                      <div key={sc.id} className="py-2.5 flex items-center justify-between text-xs font-mono">
                        <div>
                          <div className="font-bold text-[var(--text-display)]">{sc.name} · {sc.sku}</div>
                          <div className="text-[var(--text-secondary)]">{sc.reason}</div>
                        </div>
                        <StatusBadge value="cancel" label={`-${sc.quantity}`} />
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>
          )}

          {/* 7. VALUATION, LANDED COSTS & FORECAST */}
          {tab === "valuation" && (
            <div className="space-y-6">
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                <div className="nd-section space-y-3">
                  <div className="flex items-center justify-between">
                    <div className="label-tech">Inventory Valuation Layers ({valuations.length})</div>
                    <button type="button" onClick={() => setLcOpen(true)} className="nd-btn-secondary h-8 min-h-[32px] px-3 text-[10px]">
                      <Plus className="w-3 h-3" /> Add Landed Cost
                    </button>
                  </div>
                  <div className="divide-y divide-[var(--border)] max-h-72 overflow-y-auto">
                    {valuations.length === 0 ? (
                      <EmptyState compact title="No valuation layers" description="Stock receipts and manual revaluations generate FIFO/AVCO layers here." />
                    ) : (
                      valuations.map((v) => (
                        <div key={v.id} className="py-2 flex items-center justify-between text-xs font-mono">
                          <div>
                            <div className="font-bold text-[var(--text-display)]">{v.sku} · {v.reference}</div>
                            <div className="text-[var(--text-secondary)]">{v.method.toUpperCase()} · {v.quantity} @ ${v.unit_cost.toFixed(2)}</div>
                          </div>
                          <span className="font-bold text-[var(--text-display)]">${v.value.toFixed(2)}</span>
                        </div>
                      ))
                    )}
                  </div>
                </div>

                <div className="nd-section space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="label-tech">SKU Replenishment Forecast</div>
                    <PopoverSelect
                      value={forecastSku}
                      onChange={setForecastSku}
                      className="w-44"
                      options={products.map((p) => ({ value: p.sku, label: `${p.sku} · ${p.name}` }))}
                    />
                  </div>
                  {!forecast ? (
                    <EmptyState compact title="Select a SKU to forecast" />
                  ) : (
                    <div className="space-y-3">
                      <div className="grid grid-cols-4 gap-2 text-xs font-mono pt-1">
                        <div><div className="label-tech">On Hand</div><div className="font-doto text-xl text-[var(--text-display)]">{forecast.on_hand}</div></div>
                        <div><div className="label-tech">In</div><div className="font-doto text-xl text-[var(--success)]">+{forecast.incoming}</div></div>
                        <div><div className="label-tech">Out</div><div className="font-doto text-xl text-[var(--accent)]">-{forecast.outgoing}</div></div>
                        <div><div className="label-tech">Forecast</div><div className="font-doto text-xl text-[var(--text-display)]">{forecast.forecasted}</div></div>
                      </div>
                      <div className="divide-y divide-[var(--border)]">
                        {(forecast.entries || []).length === 0 ? (
                          <EmptyState compact title="No upcoming move projections" />
                        ) : (
                          (forecast.entries || []).map((en, idx) => (
                            <div key={idx} className="py-1.5 flex items-center justify-between text-xs font-mono">
                              <span>{en.reference} ({en.direction.toUpperCase()})</span>
                              <span>{en.direction === "in" ? "+" : "-"}{en.quantity} → <strong>{en.running_qty}</strong></span>
                            </div>
                          ))
                        )}
                      </div>
                    </div>
                  )}
                </div>
              </div>

              {landedCosts.length > 0 && (
                <div className="nd-section space-y-2">
                  <div className="label-tech">Posted Landed Costs ({landedCosts.length})</div>
                  <div className="divide-y divide-[var(--border)]">
                    {landedCosts.map((lc) => (
                      <div key={lc.id} className="py-2 flex items-center justify-between text-xs font-mono">
                        <span>{lc.name} · Receipt {lc.picking_ref} ({lc.split_method})</span>
                        <span className="font-bold">${lc.total_cost.toFixed(2)}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </SkeletonProvider>

      {/* MOVE STOCK / CREATE TRANSFER DRAWER */}
      <SlideDrawer
        open={moveOpen}
        onClose={() => setMoveOpen(false)}
        title="Move Stock / Warehouse Transfer"
        subtitle="Execute internal warehouse moves, receipts, or deliveries"
      >
        <form onSubmit={submitTransfer} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <label className="block space-y-1.5">
              <span className="label-tech">Operation Type</span>
              <PopoverSelect
                value={mvType}
                onChange={(v) => {
                  const t = v as "internal" | "incoming" | "outgoing";
                  setMvType(t);
                  if (t === "internal") { setMvSrcId("1"); setMvDstId("5"); }
                  if (t === "incoming") { setMvSrcId("3"); setMvDstId("1"); }
                  if (t === "outgoing") { setMvSrcId("1"); setMvDstId("2"); }
                }}
                options={[
                  { value: "internal", label: "Internal Warehouse Move" },
                  { value: "incoming", label: "Incoming Receipt" },
                  { value: "outgoing", label: "Delivery Order" },
                ]}
              />
            </label>
            <label className="block space-y-1.5">
              <span className="label-tech">Priority</span>
              <PopoverSelect
                value={mvPriority}
                onChange={(v) => setMvPriority(v as "normal" | "urgent")}
                options={[
                  { value: "normal", label: "Normal" },
                  { value: "urgent", label: "Urgent" },
                ]}
              />
            </label>
          </div>
          <label className="block space-y-1.5">
            <span className="label-tech">Source Location</span>
            <PopoverSelect value={mvSrcId} onChange={setMvSrcId} options={mvType === "internal" ? internalLocOptions : allLocOptions} />
          </label>
          <label className="block space-y-1.5">
            <span className="label-tech">Destination Location</span>
            <PopoverSelect value={mvDstId} onChange={setMvDstId} options={mvType === "internal" ? internalLocOptions : allLocOptions} />
          </label>
          <label className="block space-y-1.5">
            <span className="label-tech">Reference / Origin</span>
            <input value={mvOrigin} onChange={(e) => setMvOrigin(e.target.value)} placeholder="WH-MOVE-001" className="w-full h-11 px-3 rounded-[10px] border border-[var(--border-visible)] bg-transparent text-sm font-mono" />
          </label>
          <label className="block space-y-1.5">
            <span className="label-tech">Transfer Note (Optional)</span>
            <input value={mvNote} onChange={(e) => setMvNote(e.target.value)} placeholder="Rebalancing WH -> WH2" className="w-full h-11 px-3 rounded-[10px] border border-[var(--border-visible)] bg-transparent text-sm" />
          </label>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="label-tech">Products to Move</span>
              <button type="button" onClick={() => setMvLines([...mvLines, { sku: products[0]?.sku || "SKU-1", qty: 1 }])} className="text-xs font-mono text-[var(--accent)]">+ Add SKU</button>
            </div>
            {mvLines.map((ln, idx) => (
              <div key={idx} className="grid grid-cols-12 gap-2">
                <div className="col-span-8">
                  <PopoverSelect
                    value={ln.sku}
                    onChange={(v) => setMvLines(mvLines.map((row, i) => (i === idx ? { ...row, sku: v } : row)))}
                    options={products.map((p) => ({ value: p.sku, label: `${p.sku} · ${p.name}` }))}
                  />
                </div>
                <input
                  type="number"
                  min={1}
                  value={ln.qty}
                  onChange={(e) => setMvLines(mvLines.map((row, i) => (i === idx ? { ...row, qty: Number(e.target.value) } : row)))}
                  className="col-span-4 h-10 px-2 rounded-[8px] border border-[var(--border-visible)] bg-transparent text-xs font-mono"
                />
              </div>
            ))}
          </div>

          <button type="submit" disabled={busy} className="nd-btn-primary w-full h-11 justify-center">
            {busy ? "Creating Transfer..." : "Create Stock Transfer"}
          </button>
        </form>
      </SlideDrawer>

      {/* PARTIAL VALIDATE & BACKORDER DRAWER */}
      <SlideDrawer open={Boolean(validateTarget)} onClose={() => setValidateTarget(null)} title={`Validate · ${validateTarget?.name || ""}`} subtitle="Confirm done quantities or split partial backorder">
        <form onSubmit={submitValidate} className="space-y-4">
          {validateTarget?.moves.map((m) => (
            <div key={m.id} className="flex items-center justify-between gap-3 py-2 border-b border-[var(--border)]">
              <div className="text-xs">
                <div className="font-mono font-bold text-[var(--text-display)]">{m.sku}</div>
                <div className="text-[var(--text-secondary)]">Demand: {m.product_uom_qty}</div>
              </div>
              <input
                type="number"
                min={0}
                max={m.product_uom_qty}
                step="0.01"
                value={doneQtys[m.id] ?? String(m.product_uom_qty)}
                onChange={(e) => setDoneQtys({ ...doneQtys, [m.id]: e.target.value })}
                className="w-24 h-10 px-2 rounded-[8px] border border-[var(--border-visible)] bg-transparent text-xs font-mono text-right"
              />
            </div>
          ))}
          <label className="flex items-center gap-2 text-xs font-mono">
            <input type="checkbox" checked={createBackorder} onChange={(e) => setCreateBackorder(e.target.checked)} />
            Create Backorder for remaining demand quantities
          </label>
          <button type="submit" disabled={busy} className="nd-btn-primary w-full h-11 justify-center">
            {busy ? "Validating..." : "Confirm & Post Stock Moves"}
          </button>
        </form>
      </SlideDrawer>

      {/* CYCLE COUNT DRAWER */}
      <SlideDrawer open={Boolean(adjustTarget)} onClose={() => setAdjustTarget(null)} title={`Cycle Count · ${adjustTarget?.sku || ""}`} subtitle={adjustTarget?.location_name}>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!adjustTarget) return;
            void quickAction(
              () => api.adjustStock({ sku: adjustTarget.sku, location_id: adjustTarget.location_id, new_quantity: Number(newQty) || 0, reason: adjustReason }),
              `[ADJUSTED] ${adjustTarget.sku} @ ${adjustTarget.location_name} set to ${newQty}`
            ).then(() => setAdjustTarget(null));
          }}
          className="space-y-4"
        >
          <label className="block space-y-1.5">
            <span className="label-tech">New On-Hand Quantity</span>
            <input type="number" min={0} required value={newQty} onChange={(e) => setNewQty(e.target.value)} className="w-full h-11 px-3 rounded-[10px] border border-[var(--border-visible)] bg-transparent text-sm font-mono" />
          </label>
          <label className="block space-y-1.5">
            <span className="label-tech">Reason</span>
            <input value={adjustReason} onChange={(e) => setAdjustReason(e.target.value)} className="w-full h-11 px-3 rounded-[10px] border border-[var(--border-visible)] bg-transparent text-sm" />
          </label>
          <button type="submit" disabled={busy} className="nd-btn-primary w-full h-11 justify-center">Apply Inventory Adjustment</button>
        </form>
      </SlideDrawer>

      {/* REORDER RULE DRAWER */}
      <SlideDrawer open={Boolean(ruleTarget)} onClose={() => setRuleTarget(null)} title={`Orderpoint · ${ruleTarget?.sku || ""}`}>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!ruleTarget) return;
            void quickAction(
              () => api.updateOrderpoint(ruleTarget.sku, { product_min_qty: Number(minQty) || 0, product_max_qty: Number(maxQty) || 0 }),
              `[UPDATED] Reorder thresholds for ${ruleTarget.sku}`
            ).then(() => setRuleTarget(null));
          }}
          className="space-y-4"
        >
          <label className="block space-y-1.5"><span className="label-tech">Min Qty</span><input type="number" value={minQty} onChange={(e) => setMinQty(e.target.value)} className="w-full h-11 px-3 rounded-[10px] border border-[var(--border-visible)] bg-transparent text-sm font-mono" /></label>
          <label className="block space-y-1.5"><span className="label-tech">Max Qty</span><input type="number" value={maxQty} onChange={(e) => setMaxQty(e.target.value)} className="w-full h-11 px-3 rounded-[10px] border border-[var(--border-visible)] bg-transparent text-sm font-mono" /></label>
          <button type="submit" disabled={busy} className="nd-btn-primary w-full h-11 justify-center">Save Rule</button>
        </form>
      </SlideDrawer>

      {/* WAREHOUSE CREATE DRAWER */}
      <SlideDrawer open={whOpen} onClose={() => setWhOpen(false)} title="Create Warehouse">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void quickAction(
              () => api.createWarehouse({ code: whCode, name: whName, reception_steps: whSteps, delivery_steps: whSteps }),
              `[WAREHOUSE] Created ${whCode.toUpperCase()}`
            ).then(() => { setWhOpen(false); setWhCode(""); setWhName(""); });
          }}
          className="space-y-4"
        >
          <label className="block space-y-1.5"><span className="label-tech">Short Code</span><input required value={whCode} onChange={(e) => setWhCode(e.target.value.toUpperCase())} placeholder="WH3" className="w-full h-11 px-3 rounded-[10px] border border-[var(--border-visible)] bg-transparent text-sm font-mono" /></label>
          <label className="block space-y-1.5"><span className="label-tech">Warehouse Name</span><input required value={whName} onChange={(e) => setWhName(e.target.value)} placeholder="EU Fulfilment Center" className="w-full h-11 px-3 rounded-[10px] border border-[var(--border-visible)] bg-transparent text-sm" /></label>
          <label className="block space-y-1.5"><span className="label-tech">Incoming / Outgoing Steps</span><PopoverSelect value={whSteps} onChange={setWhSteps} options={[{ value: "1_step", label: "1 Step (Direct)" }, { value: "2_step", label: "2 Steps (Input -> Stock)" }, { value: "3_step", label: "3 Steps (Input -> QC -> Stock)" }]} /></label>
          <button type="submit" disabled={busy} className="nd-btn-primary w-full h-11 justify-center">Create Warehouse</button>
        </form>
      </SlideDrawer>

      {/* LOCATION CREATE DRAWER */}
      <SlideDrawer open={locOpen} onClose={() => setLocOpen(false)} title="Create Storage Location">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void quickAction(
              () => api.createLocation({ name: locName, warehouse_id: Number(locWhId), removal_strategy: locStrategy }),
              `[LOCATION] Created ${locName}`
            ).then(() => { setLocOpen(false); setLocName(""); });
          }}
          className="space-y-4"
        >
          <label className="block space-y-1.5"><span className="label-tech">Warehouse</span><PopoverSelect value={locWhId} onChange={setLocWhId} options={warehouses.map((w) => ({ value: String(w.id), label: `${w.code} · ${w.name}` }))} /></label>
          <label className="block space-y-1.5"><span className="label-tech">Location Name</span><input required value={locName} onChange={(e) => setLocName(e.target.value)} placeholder="Shelf-C / Cold Storage" className="w-full h-11 px-3 rounded-[10px] border border-[var(--border-visible)] bg-transparent text-sm" /></label>
          <label className="block space-y-1.5"><span className="label-tech">Removal Strategy</span><PopoverSelect value={locStrategy} onChange={setLocStrategy} options={[{ value: "fifo", label: "FIFO" }, { value: "lifo", label: "LIFO" }, { value: "fefo", label: "FEFO" }]} /></label>
          <button type="submit" disabled={busy} className="nd-btn-primary w-full h-11 justify-center">Create Location</button>
        </form>
      </SlideDrawer>

      {/* PUTAWAY RULE DRAWER */}
      <SlideDrawer open={putOpen} onClose={() => setPutOpen(false)} title="Create Putaway Rule">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void quickAction(
              () => api.createPutawayRule({ location_in_id: Number(putInId), location_out_id: Number(putOutId), sku: putSku.trim() || undefined }),
              "[PUTAWAY] Storage rule created"
            ).then(() => setPutOpen(false));
          }}
          className="space-y-4"
        >
          <label className="block space-y-1.5"><span className="label-tech">When Product Arrives In</span><PopoverSelect value={putInId} onChange={setPutInId} options={internalLocOptions} /></label>
          <label className="block space-y-1.5"><span className="label-tech">Redirect To Sub-Location</span><PopoverSelect value={putOutId} onChange={setPutOutId} options={internalLocOptions} /></label>
          <label className="block space-y-1.5"><span className="label-tech">Optional Specific SKU</span><PopoverSelect value={putSku} onChange={setPutSku} options={[{ value: "", label: "Any SKU" }, ...products.map((p) => ({ value: p.sku, label: `${p.sku} · ${p.name}` }))]} /></label>
          <button type="submit" disabled={busy} className="nd-btn-primary w-full h-11 justify-center">Save Putaway Rule</button>
        </form>
      </SlideDrawer>

      {/* PACKAGE DRAWER */}
      <SlideDrawer open={pkgOpen} onClose={() => setPkgOpen(false)} title="Create Package / Pallet">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void quickAction(
              () => api.createPackage({ package_type_id: Number(pkgTypeId), location_id: Number(pkgLocId), sku: pkgSku, quantity: Number(pkgQty) || 1 }),
              `[PACK] Created package for ${pkgSku}`
            ).then(() => setPkgOpen(false));
          }}
          className="space-y-4"
        >
          <label className="block space-y-1.5"><span className="label-tech">Package Type</span><PopoverSelect value={pkgTypeId} onChange={setPkgTypeId} options={pkgTypes.map((pt) => ({ value: String(pt.id), label: pt.name }))} /></label>
          <label className="block space-y-1.5"><span className="label-tech">Location</span><PopoverSelect value={pkgLocId} onChange={setPkgLocId} options={internalLocOptions} /></label>
          <label className="block space-y-1.5"><span className="label-tech">SKU</span><PopoverSelect value={pkgSku} onChange={setPkgSku} options={products.map((p) => ({ value: p.sku, label: `${p.sku} · ${p.name}` }))} /></label>
          <label className="block space-y-1.5"><span className="label-tech">Quantity</span><input type="number" value={pkgQty} onChange={(e) => setPkgQty(e.target.value)} className="w-full h-11 px-3 rounded-[10px] border border-[var(--border-visible)] bg-transparent text-sm font-mono" /></label>
          <button type="submit" disabled={busy} className="nd-btn-primary w-full h-11 justify-center">Pack Items</button>
        </form>
      </SlideDrawer>

      {/* LOT / SCRAP / LANDED COST DRAWERS */}
      <SlideDrawer open={lotOpen} onClose={() => setLotOpen(false)} title="Create Traceability Lot">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void quickAction(() => api.createLot({ sku: lotSku, name: lotName || undefined, quantity: Number(lotQty) || 1, note: lotNote }), `[LOT] Registered lot for ${lotSku}`).then(() => setLotOpen(false));
          }}
          className="space-y-4"
        >
          <label className="block space-y-1.5"><span className="label-tech">SKU</span><PopoverSelect value={lotSku} onChange={setLotSku} options={products.map((p) => ({ value: p.sku, label: `${p.sku} · ${p.name}` }))} /></label>
          <label className="block space-y-1.5"><span className="label-tech">Lot / Serial Code</span><input value={lotName} onChange={(e) => setLotName(e.target.value)} placeholder="Auto-generated if empty" className="w-full h-11 px-3 rounded-[10px] border border-[var(--border-visible)] bg-transparent text-sm font-mono" /></label>
          <label className="block space-y-1.5"><span className="label-tech">Quantity</span><input type="number" value={lotQty} onChange={(e) => setLotQty(e.target.value)} className="w-full h-11 px-3 rounded-[10px] border border-[var(--border-visible)] bg-transparent text-sm font-mono" /></label>
          <label className="block space-y-1.5"><span className="label-tech">Note</span><input value={lotNote} onChange={(e) => setLotNote(e.target.value)} className="w-full h-11 px-3 rounded-[10px] border border-[var(--border-visible)] bg-transparent text-sm" /></label>
          <button type="submit" disabled={busy} className="nd-btn-primary w-full h-11 justify-center">Register Lot</button>
        </form>
      </SlideDrawer>

      <SlideDrawer open={scrapOpen} onClose={() => setScrapOpen(false)} title="Record Scrap Order">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void quickAction(() => api.createScrap({ sku: scrapSku, quantity: Number(scrapQty) || 1, reason: scrapReason }), `[SCRAP] Removed ${scrapQty} × ${scrapSku}`).then(() => setScrapOpen(false));
          }}
          className="space-y-4"
        >
          <label className="block space-y-1.5"><span className="label-tech">SKU</span><PopoverSelect value={scrapSku} onChange={setScrapSku} options={products.map((p) => ({ value: p.sku, label: `${p.sku} · ${p.name}` }))} /></label>
          <label className="block space-y-1.5"><span className="label-tech">Quantity</span><input type="number" min={1} value={scrapQty} onChange={(e) => setScrapQty(e.target.value)} className="w-full h-11 px-3 rounded-[10px] border border-[var(--border-visible)] bg-transparent text-sm font-mono" /></label>
          <label className="block space-y-1.5"><span className="label-tech">Reason</span><input required value={scrapReason} onChange={(e) => setScrapReason(e.target.value)} className="w-full h-11 px-3 rounded-[10px] border border-[var(--border-visible)] bg-transparent text-sm" /></label>
          <button type="submit" disabled={busy} className="nd-btn-primary w-full h-11 justify-center">Confirm Scrap</button>
        </form>
      </SlideDrawer>

      <SlideDrawer open={lcOpen} onClose={() => setLcOpen(false)} title="Post Landed Cost to Receipt">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!lcPickingId) return;
            void quickAction(
              () => api.createLandedCost({ picking_id: Number(lcPickingId), split_method: lcMethod, lines: [{ name: lcDesc, amount: Number(lcAmt) || 0 }] }),
              "[VALUATION] Landed cost allocated to stock layers"
            ).then(() => setLcOpen(false));
          }}
          className="space-y-4"
        >
          <label className="block space-y-1.5"><span className="label-tech">Receipt Transfer</span><PopoverSelect value={lcPickingId} onChange={setLcPickingId} options={pickings.filter((p) => p.picking_type === "incoming").map((p) => ({ value: String(p.id), label: `${p.name} (${p.origin})` }))} /></label>
          <label className="block space-y-1.5"><span className="label-tech">Split Method</span><PopoverSelect value={lcMethod} onChange={setLcMethod} options={[{ value: "equal", label: "Equal" }, { value: "by_quantity", label: "By Quantity" }]} /></label>
          <label className="block space-y-1.5"><span className="label-tech">Cost Description</span><input required value={lcDesc} onChange={(e) => setLcDesc(e.target.value)} className="w-full h-11 px-3 rounded-[10px] border border-[var(--border-visible)] bg-transparent text-sm" /></label>
          <label className="block space-y-1.5"><span className="label-tech">Amount ($)</span><input type="number" step="0.01" required value={lcAmt} onChange={(e) => setLcAmt(e.target.value)} className="w-full h-11 px-3 rounded-[10px] border border-[var(--border-visible)] bg-transparent text-sm font-mono" /></label>
          <button type="submit" disabled={busy || !lcPickingId} className="nd-btn-primary w-full h-11 justify-center">Compute & Post Valuation</button>
        </form>
      </SlideDrawer>

      <ConfirmDialog
        open={Boolean(confirmInvAction)}
        title={confirmInvAction?.title || "Confirm Action"}
        description={confirmInvAction?.description || ""}
        confirmLabel={confirmInvAction?.confirmLabel || "Confirm"}
        variant="destructive"
        busy={busy}
        onConfirm={async () => {
          if (!confirmInvAction) return;
          await confirmInvAction.run();
          setConfirmInvAction(null);
        }}
        onCancel={() => setConfirmInvAction(null)}
      />
    </AppShell>
  );
}

export default function InventoryPage() {
  return (
    <Suspense fallback={<div className="p-8 text-xs font-mono">[LOADING INVENTORY...]</div>}>
      <InventoryPageInner />
    </Suspense>
  );
}
