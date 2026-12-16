"use client";

import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { ChevronRight, GripVertical, Plus } from "lucide-react";
import { StatusBadge } from "@/components/ui/StatusBadge";
import {
  type OrderMap,
  type PendingMoveMap,
  reconcilePendingMoves,
  reorderColumnIds,
  resolveKanbanColumns,
} from "./kanbanState";

export interface KanbanColumn<T> {
  key: string;
  label: string;
  items: T[];
  totalAmount?: number;
  subAmount?: string;
  tooltip?: string;
  folded?: boolean;
  onQuickAdd?: () => void;
  onToggleFold?: () => void;
}

interface PreviewSlot {
  colKey: string;
  index: number;
}

interface ActiveDragState {
  id: string;
  sourceColKey: string;
  width: number;
  height: number;
  offsetX: number;
  offsetY: number;
  initialX: number;
  initialY: number;
}

interface PendingDrag {
  pointerId: number;
  id: string;
  sourceColKey: string;
  startX: number;
  startY: number;
  offsetX: number;
  offsetY: number;
  width: number;
  height: number;
  startIdx: number;
}

const DRAG_THRESHOLD_PX = 5;

function readStoredOrder(storageKey: string): OrderMap {
  try {
    const raw = localStorage.getItem(storageKey);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    const clean: OrderMap = {};
    for (const [k, v] of Object.entries(parsed as Record<string, unknown>)) {
      if (Array.isArray(v)) {
        clean[k] = v.map((id) => String(id));
      }
    }
    return clean;
  } catch {
    return {};
  }
}

export function KanbanBoard<T extends { id: number | string }>({
  columns,
  renderCard,
  onMoveItem,
  onReorderItem,
  onCardClick,
  emptyLabel = "No items",
  persistKey,
}: {
  columns: KanbanColumn<T>[];
  renderCard: (item: T) => React.ReactNode;
  onMoveItem?: (item: T, targetKey: string) => void | Promise<void>;
  onReorderItem?: (
    columnKey: string,
    orderedIds: Array<string | number>,
    movedItem: T
  ) => void | Promise<void>;
  onCardClick?: (item: T) => void;
  emptyLabel?: string;
  persistKey?: string;
}) {
  const [activeDrag, setActiveDrag] = useState<ActiveDragState | null>(null);
  const [previewSlot, setPreviewSlot] = useState<PreviewSlot | null>(null);
  const [pulsedColKey, setPulsedColKey] = useState<string | null>(null);
  const [orderMap, setOrderMap] = useState<OrderMap>({});
  const [pendingMoves, setPendingMoves] = useState<PendingMoveMap>({});
  const [resolvedKey, setResolvedKey] = useState<string>("");

  const pendingDragRef = useRef<PendingDrag | null>(null);
  const activeDragRef = useRef<ActiveDragState | null>(null);
  const previewSlotRef = useRef<PreviewSlot | null>(null);
  const latestPointerRef = useRef<{ x: number; y: number } | null>(null);
  const moveRafRef = useRef<number | null>(null);
  const suppressClickRef = useRef(false);
  const suppressClickTimerRef = useRef<number | null>(null);
  const lastDroppedIdRef = useRef<string | null>(null);

  const pulseTimerRef = useRef<number | null>(null);
  const boardRef = useRef<HTMLDivElement | null>(null);
  const floatingElRef = useRef<HTMLDivElement | null>(null);
  const previewElRef = useRef<HTMLDivElement | null>(null);
  const colOuterRefs = useRef<Map<string, HTMLDivElement>>(new Map());
  const colListRefs = useRef<Map<string, HTMLDivElement>>(new Map());
  const cardElsRef = useRef<Map<string, HTMLElement>>(new Map());
  const prevRectsRef = useRef<Map<string, DOMRect>>(new Map());
  const hasMeasuredRef = useRef(false);

  const colSignature = useMemo(() => columns.map((c) => c.key).join("|"), [columns]);
  const anyHasSubAmount = useMemo(() => columns.some((c) => Boolean(c.subAmount)), [columns]);

  useEffect(() => {
    const path = typeof window !== "undefined" ? window.location.pathname : "";
    const key = `stockly:kanban-order:${persistKey || `${path}:${colSignature}`}`;
    setResolvedKey(key);
    setOrderMap(readStoredOrder(key));
  }, [persistKey, colSignature]);

  // Clear optimistic pending moves once server-authoritative `columns` reflect them
  useEffect(() => {
    setPendingMoves((prev) => reconcilePendingMoves(columns, prev));
  }, [columns]);

  useEffect(() => {
    return () => {
      if (pulseTimerRef.current !== null) window.clearTimeout(pulseTimerRef.current);
      if (suppressClickTimerRef.current !== null) window.clearTimeout(suppressClickTimerRef.current);
      if (moveRafRef.current !== null) window.cancelAnimationFrame(moveRafRef.current);
      if (typeof document !== "undefined") {
        document.body.style.userSelect = "";
        document.body.style.cursor = "";
      }
    };
  }, []);

  const orderedColumns = useMemo(
    () => resolveKanbanColumns(columns, orderMap, pendingMoves),
    [columns, orderMap, pendingMoves]
  );

  const orderedColumnsRef = useRef(orderedColumns);
  orderedColumnsRef.current = orderedColumns;
  const orderMapRef = useRef(orderMap);
  orderMapRef.current = orderMap;
  const onMoveItemRef = useRef(onMoveItem);
  onMoveItemRef.current = onMoveItem;
  const onReorderItemRef = useRef(onReorderItem);
  onReorderItemRef.current = onReorderItem;

  const draggingId = activeDrag?.id ?? null;

  const draggingItem = useMemo(() => {
    if (!draggingId) return null;
    for (const col of orderedColumns) {
      const found = col.items.find((it) => String(it.id) === draggingId);
      if (found) return found;
    }
    return null;
  }, [orderedColumns, draggingId]);

  const layoutKey = useMemo(() => {
    const colsPart = orderedColumns
      .map((c) => `${c.key}:${c.items.map((i) => String(i.id)).join(",")}`)
      .join("|");
    const previewPart = previewSlot ? `${previewSlot.colKey}@${previewSlot.index}` : "none";
    return `${colsPart}#${previewPart}#${draggingId ?? ""}`;
  }, [orderedColumns, previewSlot, draggingId]);

  // GPU-composited FLIP animation using ease-in-out for reordering/stage glide
  // and ease-out for the dropped card settling smoothly from the pointer into its slot.
  useLayoutEffect(() => {
    if (typeof window === "undefined") return;
    const reducedMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;

    const entries: Array<[string, HTMLElement]> = [];
    cardElsRef.current.forEach((el, id) => {
      entries.push([id, el]);
    });

    for (const [, el] of entries) {
      if (typeof el.getAnimations === "function") {
        el.getAnimations().forEach((anim) => anim.cancel());
      }
    }

    const nextRects = new Map<string, DOMRect>();
    for (const [id, el] of entries) {
      const rect = el.getBoundingClientRect();
      if (rect.width > 0 || rect.height > 0) {
        nextRects.set(id, rect);
      }
    }

    const justDroppedId = lastDroppedIdRef.current;
    lastDroppedIdRef.current = null;

    if (hasMeasuredRef.current && !reducedMotion) {
      for (const [id, el] of entries) {
        if (typeof el.animate !== "function") continue;
        const prev = prevRectsRef.current.get(id);
        const curr = nextRects.get(id);
        if (!prev || !curr) continue;

        const dx = prev.left - curr.left;
        const dy = prev.top - curr.top;
        if (Math.abs(dx) < 1 && Math.abs(dy) < 1) continue;

        if (id === justDroppedId) {
          // Dropped card settles smoothly from floating pointer position into its slot
          el.animate(
            [
              { transform: `translate3d(${dx}px, ${dy}px, 0) scale(1.02)` },
              { transform: "translate3d(0, 0, 0) scale(1)" },
            ],
            {
              duration: 180,
              easing: "ease-out",
            }
          );
        } else {
          // Sibling cards glide smoothly up/down or across stages
          el.animate(
            [
              { transform: `translate3d(${dx}px, ${dy}px, 0)` },
              { transform: "translate3d(0, 0, 0)" },
            ],
            {
              duration: 210,
              easing: "ease-in-out",
            }
          );
        }
      }
    }

    if (draggingId && previewElRef.current) {
      const previewRect = previewElRef.current.getBoundingClientRect();
      if (previewRect.width > 0 && previewRect.height > 0) {
        nextRects.set(draggingId, previewRect);
      }
    }

    prevRectsRef.current = nextRects;
    hasMeasuredRef.current = true;
  }, [layoutKey, draggingId]);

  const commitOrderMap = useCallback(
    (next: OrderMap) => {
      setOrderMap(next);
      if (resolvedKey) {
        try {
          localStorage.setItem(resolvedKey, JSON.stringify(next));
        } catch {
          // ignore storage quota errors
        }
      }
    },
    [resolvedKey]
  );

  const pulseStage = useCallback((stageChangedColKey?: string) => {
    if (!stageChangedColKey) return;
    setPulsedColKey(stageChangedColKey);
    if (pulseTimerRef.current !== null) window.clearTimeout(pulseTimerRef.current);
    pulseTimerRef.current = window.setTimeout(() => setPulsedColKey(null), 380);
  }, []);

  const updatePreviewSlot = useCallback((next: PreviewSlot | null) => {
    const prev = previewSlotRef.current;
    if (prev?.colKey === next?.colKey && prev?.index === next?.index) return;
    previewSlotRef.current = next;
    setPreviewSlot(next);
  }, []);

  const endDrag = useCallback(() => {
    if (moveRafRef.current !== null) {
      window.cancelAnimationFrame(moveRafRef.current);
      moveRafRef.current = null;
    }
    latestPointerRef.current = null;
    pendingDragRef.current = null;
    activeDragRef.current = null;
    previewSlotRef.current = null;
    setActiveDrag(null);
    setPreviewSlot(null);
    if (typeof document !== "undefined") {
      document.body.style.userSelect = "";
      document.body.style.cursor = "";
    }
  }, []);

  const computeHitTarget = useCallback((clientX: number, clientY: number): PreviewSlot | null => {
    const drag = activeDragRef.current;
    if (!drag) return null;

    let matchedColKey: string | null = null;
    colOuterRefs.current.forEach((el, colKey) => {
      const rect = el.getBoundingClientRect();
      if (
        clientX >= rect.left - 8 &&
        clientX <= rect.right + 8 &&
        clientY >= rect.top - 40 &&
        clientY <= rect.bottom + 80
      ) {
        matchedColKey = colKey;
      }
    });

    if (!matchedColKey) return previewSlotRef.current;

    const canMoveCrossStage = Boolean(onMoveItemRef.current);
    if (!canMoveCrossStage && matchedColKey !== drag.sourceColKey) {
      return previewSlotRef.current;
    }

    const listEl = colListRefs.current.get(matchedColKey);
    if (!listEl) {
      const colObj = orderedColumnsRef.current.find((c) => c.key === matchedColKey);
      return { colKey: matchedColKey, index: colObj?.items.length ?? 0 };
    }

    const listRect = listEl.getBoundingClientRect();
    const localY = clientY - listRect.top + listEl.scrollTop;

    const cardNodes = Array.from(
      listEl.querySelectorAll<HTMLElement>('[data-kanban-card="true"]')
    ).filter((node) => node.dataset.kanbanCardId !== drag.id);

    for (let i = 0; i < cardNodes.length; i++) {
      const node = cardNodes[i];
      const midpoint = node.offsetTop + node.offsetHeight / 2;
      if (localY < midpoint) {
        return { colKey: matchedColKey, index: i };
      }
    }
    return { colKey: matchedColKey, index: cardNodes.length };
  }, []);

  const commitDrop = useCallback(
    (drag: ActiveDragState, slot: PreviewSlot | null) => {
      if (!slot) return;
      const cols = orderedColumnsRef.current;
      const srcCol = cols.find((c) => c.items.some((it) => String(it.id) === drag.id));
      const dstCol = cols.find((c) => c.key === slot.colKey);
      const match = srcCol?.items.find((it) => String(it.id) === drag.id);
      if (!srcCol || !dstCol || !match) return;

      const isSameCol = srcCol.key === dstCol.key;
      if (!isSameCol && !onMoveItemRef.current) return;

      // Capture the floating card's exact visual position so FLIP settles from cursor -> slot
      if (floatingElRef.current) {
        prevRectsRef.current.set(drag.id, floatingElRef.current.getBoundingClientRect());
      }
      lastDroppedIdRef.current = drag.id;

      const prevOrderMap = orderMapRef.current;
      const nextIds = reorderColumnIds(dstCol.items, drag.id, slot.index);
      const nextMap: OrderMap = { ...prevOrderMap, [dstCol.key]: nextIds };
      if (!isSameCol) {
        nextMap[srcCol.key] = srcCol.items
          .map((it) => String(it.id))
          .filter((id) => id !== drag.id);
      }

      // 0ms optimistic update: move card & reorder immediately before awaiting network
      commitOrderMap(nextMap);
      if (!isSameCol) {
        setPendingMoves((prev) => ({
          ...prev,
          [drag.id]: { fromColKey: srcCol.key, targetColKey: dstCol.key },
        }));
        pulseStage(dstCol.key);
      }

      const orderedTypedIds = nextIds.map((id) => {
        const num = Number(id);
        return Number.isFinite(num) && String(num) === id ? num : id;
      });

      if (isSameCol) {
        void onReorderItemRef.current?.(dstCol.key, orderedTypedIds, match);
      } else {
        void onReorderItemRef.current?.(dstCol.key, orderedTypedIds, match);
        Promise.resolve(onMoveItemRef.current?.(match, dstCol.key)).catch(() => {
          // Automatic rollback if backend stage transition fails
          setPendingMoves((prev) => {
            if (!prev[drag.id]) return prev;
            const copy = { ...prev };
            delete copy[drag.id];
            return copy;
          });
          commitOrderMap(prevOrderMap);
        });
      }
    },
    [commitOrderMap, pulseStage]
  );

  useEffect(() => {
    function flushPointerFrame() {
      moveRafRef.current = null;
      const drag = activeDragRef.current;
      const pt = latestPointerRef.current;
      if (!drag || !pt) return;

      if (floatingElRef.current) {
        const x = pt.x - drag.offsetX;
        const y = pt.y - drag.offsetY;
        floatingElRef.current.style.transform = `translate3d(${x}px, ${y}px, 0) rotate(-1deg) scale(1.02)`;
      }

      if (boardRef.current) {
        const bRect = boardRef.current.getBoundingClientRect();
        const edgeZone = 56;
        if (pt.x < bRect.left + edgeZone) {
          boardRef.current.scrollLeft -= 10;
        } else if (pt.x > bRect.right - edgeZone) {
          boardRef.current.scrollLeft += 10;
        }
      }

      const nextSlot = computeHitTarget(pt.x, pt.y);
      if (nextSlot) {
        updatePreviewSlot(nextSlot);
      }
    }

    function handlePointerMove(e: PointerEvent) {
      const pending = pendingDragRef.current;
      let drag = activeDragRef.current;

      if (!drag && pending && e.pointerId === pending.pointerId) {
        const dist = Math.hypot(e.clientX - pending.startX, e.clientY - pending.startY);
        if (dist < DRAG_THRESHOLD_PX) return;

        drag = {
          id: pending.id,
          sourceColKey: pending.sourceColKey,
          width: pending.width,
          height: pending.height,
          offsetX: pending.offsetX,
          offsetY: pending.offsetY,
          initialX: e.clientX - pending.offsetX,
          initialY: e.clientY - pending.offsetY,
        };
        activeDragRef.current = drag;
        pendingDragRef.current = null;
        suppressClickRef.current = true;
        document.body.style.userSelect = "none";
        document.body.style.cursor = "grabbing";

        const initialSlot = { colKey: drag.sourceColKey, index: pending.startIdx };
        previewSlotRef.current = initialSlot;
        setActiveDrag(drag);
        setPreviewSlot(initialSlot);
      }

      if (!drag) return;

      e.preventDefault();
      latestPointerRef.current = { x: e.clientX, y: e.clientY };

      if (moveRafRef.current === null) {
        moveRafRef.current = window.requestAnimationFrame(flushPointerFrame);
      }
    }

    function handlePointerUp() {
      const drag = activeDragRef.current;
      const slot = previewSlotRef.current;

      if (drag) {
        commitDrop(drag, slot);
        if (suppressClickTimerRef.current !== null) {
          window.clearTimeout(suppressClickTimerRef.current);
        }
        suppressClickTimerRef.current = window.setTimeout(() => {
          suppressClickRef.current = false;
        }, 120);
      }
      endDrag();
    }

    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape" && activeDragRef.current) {
        endDrag();
      }
    }

    window.addEventListener("pointermove", handlePointerMove, { passive: false });
    window.addEventListener("pointerup", handlePointerUp);
    window.addEventListener("pointercancel", handlePointerUp);
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("pointermove", handlePointerMove);
      window.removeEventListener("pointerup", handlePointerUp);
      window.removeEventListener("pointercancel", handlePointerUp);
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [commitDrop, computeHitTarget, endDrag, updatePreviewSlot]);

  function nudgeCardWithinColumn(col: KanbanColumn<T>, item: T, delta: -1 | 1) {
    const ids = col.items.map((it) => String(it.id));
    const idStr = String(item.id);
    const cur = ids.indexOf(idStr);
    if (cur === -1) return;
    const nextIdx = cur + delta;
    if (nextIdx < 0 || nextIdx >= ids.length) return;
    const nextIds = reorderColumnIds(col.items, idStr, nextIdx);
    commitOrderMap({ ...orderMap, [col.key]: nextIds });
    const typed = nextIds.map((id) => {
      const num = Number(id);
      return Number.isFinite(num) && String(num) === id ? num : id;
    });
    void onReorderItem?.(col.key, typed, item);
  }

  return (
    <>
      <div
        ref={boardRef}
        className="flex items-stretch gap-5 overflow-x-auto no-scrollbar pb-4 anim-page-enter"
      >
        {orderedColumns.map((col) => {
          const isStageHovered =
            Boolean(activeDrag) &&
            previewSlot?.colKey === col.key &&
            activeDrag?.sourceColKey !== col.key &&
            Boolean(onMoveItem);
          const isPulsed = pulsedColKey === col.key;

          if (col.folded) {
            return (
              <div
                key={col.key}
                ref={(el) => {
                  if (el) colOuterRefs.current.set(col.key, el);
                  else colOuterRefs.current.delete(col.key);
                }}
                data-drag-over={isStageHovered ? "true" : "false"}
                data-stage-pulsed={isPulsed ? "true" : "false"}
                className="nd-kanban-col-folded flex flex-col items-center justify-between w-[48px] shrink-0 py-1 px-1"
              >
                <button
                  type="button"
                  onClick={col.onToggleFold}
                  aria-label={`Expand ${col.label}`}
                  className="w-9 h-9 rounded-full border border-[var(--border-visible)] bg-[var(--surface)] flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-display)] hover:border-[var(--text-display)] transition-colors"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
                <div className="rotate-180 text-[11px] font-mono uppercase tracking-[0.08em] text-[var(--text-secondary)] py-3 select-none [writing-mode:vertical-rl]">
                  {col.label} ({col.items.length})
                </div>
                <span className="text-[10px] font-mono text-[var(--text-disabled)] tabular-nums">
                  {col.items.length}
                </span>
              </div>
            );
          }

          const visibleItems = col.items.filter((it) => String(it.id) !== draggingId);
          const isPreviewInThisCol =
            Boolean(activeDrag) && Boolean(draggingItem) && previewSlot?.colKey === col.key;
          const previewIdx = isPreviewInThisCol
            ? Math.max(0, Math.min(previewSlot!.index, visibleItems.length))
            : -1;
          const isStageChangePreview =
            isPreviewInThisCol && activeDrag?.sourceColKey !== col.key;

          const renderPreviewCard = () => {
            if (!draggingItem || !activeDrag) return null;
            return (
              <div
                key="__kanban-preview__"
                ref={previewElRef}
                style={{ minHeight: `${activeDrag.height}px` }}
                className="nd-kanban-preview-card pointer-events-none select-none"
              >
                <div className="flex items-center justify-between gap-2 mb-2 pb-1.5 border-b border-dashed border-[var(--accent)]/40">
                  <span className="inline-flex items-center gap-1.5 text-[10px] font-mono uppercase tracking-[0.08em] text-[var(--accent)]">
                    <span className="w-1.5 h-1.5 rounded-full bg-[var(--accent)]" />
                    {isStageChangePreview
                      ? `Move to ${col.label}`
                      : `Position #${previewIdx + 1}`}
                  </span>
                  <span className="text-[10px] font-mono uppercase tracking-[0.06em] text-[var(--text-secondary)]">
                    Preview
                  </span>
                </div>
                <div className="opacity-55">{renderCard(draggingItem)}</div>
              </div>
            );
          };

          return (
            <div
              key={col.key}
              ref={(el) => {
                if (el) colOuterRefs.current.set(col.key, el);
                else colOuterRefs.current.delete(col.key);
              }}
              data-drag-over={isStageHovered ? "true" : "false"}
              data-stage-pulsed={isPulsed ? "true" : "false"}
              className="nd-kanban-col flex flex-1 basis-0 min-w-[288px] flex-col"
            >
              {/* Uniform stage header */}
              <div
                className="space-y-1.5 pb-3 border-b border-[var(--border)] shrink-0"
                title={col.tooltip}
              >
                <div className="flex items-center justify-between gap-2 min-h-[32px]">
                  <div className="flex items-center gap-2 min-w-0">
                    <StatusBadge value={col.key} label={col.label} />
                    <span className="px-1.5 py-0.5 rounded-full bg-[var(--surface)] border border-[var(--border)] text-[10px] font-mono text-[var(--text-secondary)] tabular-nums shrink-0">
                      {col.items.length}
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    {typeof col.totalAmount === "number" && (
                      <span className="text-[11px] font-mono font-medium text-[var(--text-display)] tabular-nums">
                        ${col.totalAmount.toLocaleString(undefined, { maximumFractionDigits: 0 })}
                      </span>
                    )}
                    {col.onQuickAdd && (
                      <button
                        type="button"
                        onClick={col.onQuickAdd}
                        aria-label={`Quick add to ${col.label}`}
                        title={`Quick add to ${col.label}`}
                        className="w-7 h-7 rounded-full border border-[var(--border-visible)] bg-[var(--surface)] flex items-center justify-center text-[var(--text-primary)] hover:border-[var(--text-display)] hover:text-[var(--text-display)] transition-colors"
                      >
                        <Plus className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
                {anyHasSubAmount && (
                  <div className="min-h-[16px] text-[11px] font-mono uppercase tracking-[0.04em] text-[var(--text-secondary)] tabular-nums truncate">
                    {col.subAmount || "\u00A0"}
                  </div>
                )}
              </div>

              {/* Uniform full-height stage body — relative so offsetTop is local to the list */}
              <div
                ref={(el) => {
                  if (el) colListRefs.current.set(col.key, el);
                  else colListRefs.current.delete(col.key);
                }}
                className="relative flex-1 flex flex-col gap-2.5 pt-3 min-h-[220px]"
              >
                {visibleItems.map((item, idx) => {
                  const idStr = String(item.id);

                  return (
                    <React.Fragment key={item.id}>
                      {isPreviewInThisCol && previewIdx === idx && renderPreviewCard()}
                      <div
                        ref={(el) => {
                          if (el) cardElsRef.current.set(idStr, el);
                          else cardElsRef.current.delete(idStr);
                        }}
                        data-kanban-card="true"
                        data-kanban-card-id={idStr}
                        tabIndex={0}
                        aria-roledescription="Draggable Kanban card"
                        style={activeDrag ? { willChange: "transform" } : undefined}
                        onPointerDown={(e) => {
                          if (e.button !== 0) return;
                          const target = e.target as HTMLElement | null;
                          if (target?.closest("button, a, input, select, textarea")) return;
                          const rect = e.currentTarget.getBoundingClientRect();
                          const startIdx = col.items.findIndex((it) => String(it.id) === idStr);
                          pendingDragRef.current = {
                            pointerId: e.pointerId,
                            id: idStr,
                            sourceColKey: col.key,
                            startX: e.clientX,
                            startY: e.clientY,
                            offsetX: e.clientX - rect.left,
                            offsetY: e.clientY - rect.top,
                            width: rect.width,
                            height: rect.height,
                            startIdx: Math.max(0, startIdx),
                          };
                        }}
                        onKeyDown={(e) => {
                          if (e.altKey && e.key === "ArrowUp") {
                            e.preventDefault();
                            nudgeCardWithinColumn(col, item, -1);
                          } else if (e.altKey && e.key === "ArrowDown") {
                            e.preventDefault();
                            nudgeCardWithinColumn(col, item, 1);
                          } else if (e.key === "Enter" && onCardClick) {
                            onCardClick(item);
                          }
                        }}
                        onClick={() => {
                          if (suppressClickRef.current) return;
                          onCardClick?.(item);
                        }}
                        className={`group/kcard relative nd-card nd-kanban-card p-3.5 space-y-2 cursor-grab active:cursor-grabbing select-none touch-none ${
                          activeDrag
                            ? ""
                            : "transition-[border-color,box-shadow,transform] duration-200 ease-out"
                        } ${
                          onCardClick && !activeDrag
                            ? "hover:border-[var(--border-visible)] hover:-translate-y-0.5 hover:shadow-[0_8px_22px_rgba(0,0,0,0.12)] active:translate-y-0"
                            : "hover:border-[var(--border-visible)]"
                        }`}
                      >
                        <div className="flex items-start gap-2">
                          <span
                            title="Drag to reorder or move · Alt+↑/↓"
                            aria-hidden="true"
                            className="mt-0.5 -ml-1 text-[var(--text-disabled)] opacity-45 group-hover/kcard:opacity-100 group-hover/kcard:text-[var(--text-secondary)] transition-opacity ease-in-out shrink-0"
                          >
                            <GripVertical className="w-3.5 h-3.5" />
                          </span>
                          <div className="min-w-0 flex-1 space-y-2">{renderCard(item)}</div>
                        </div>
                      </div>
                    </React.Fragment>
                  );
                })}

                {isPreviewInThisCol && previewIdx >= visibleItems.length && renderPreviewCard()}

                {visibleItems.length === 0 && !isPreviewInThisCol && (
                  <div
                    className={`flex-1 flex flex-col items-center justify-center rounded-[12px] border border-dashed px-4 py-10 text-center text-[11px] font-mono uppercase tracking-[0.08em] transition-colors ease-in-out ${
                      isStageHovered
                        ? "border-[var(--accent)]/70 bg-[var(--accent-subtle)]/25 text-[var(--accent)]"
                        : "border-[var(--border-visible)]/70 text-[var(--text-secondary)]"
                    }`}
                  >
                    {isStageHovered ? `Drop into ${col.label}` : emptyLabel}
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Floating elevated card preview tracking pointer at 60/120fps */}
      {activeDrag && draggingItem && (
        <div
          ref={floatingElRef}
          aria-hidden="true"
          style={{
            position: "fixed",
            top: 0,
            left: 0,
            width: `${activeDrag.width}px`,
            transform: `translate3d(${activeDrag.initialX}px, ${activeDrag.initialY}px, 0) rotate(-1deg) scale(1.02)`,
            zIndex: 9999,
            pointerEvents: "none",
            willChange: "transform",
          }}
          className="nd-card p-3.5 space-y-2 border-[var(--accent)]/80 shadow-[0_22px_48px_rgba(0,0,0,0.34)] ring-1 ring-[var(--accent)]/30"
        >
          <div className="flex items-start gap-2">
            <span className="mt-0.5 -ml-1 text-[var(--accent)] shrink-0">
              <GripVertical className="w-3.5 h-3.5" />
            </span>
            <div className="min-w-0 flex-1 space-y-2">{renderCard(draggingItem)}</div>
          </div>
        </div>
      )}
    </>
  );
}
