"use client";

import React, { useState } from "react";
import { ChevronRight, Plus } from "lucide-react";
import { StatusBadge } from "@/components/ui/StatusBadge";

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

export function KanbanBoard<T extends { id: number | string }>({
  columns,
  renderCard,
  onMoveItem,
  onCardClick,
  emptyLabel = "No items",
}: {
  columns: KanbanColumn<T>[];
  renderCard: (item: T) => React.ReactNode;
  onMoveItem?: (item: T, targetKey: string) => void | Promise<void>;
  onCardClick?: (item: T) => void;
  emptyLabel?: string;
}) {
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [dragOverCol, setDragOverCol] = useState<string | null>(null);

  return (
    <div className="flex gap-3 overflow-x-auto no-scrollbar pb-3 snap-x snap-mandatory anim-page-enter">
      {columns.map((col) => {
        const isOver = dragOverCol === col.key;
        if (col.folded) {
          return (
            <div
              key={col.key}
              onDragOver={(e) => {
                if (!onMoveItem) return;
                e.preventDefault();
                setDragOverCol(col.key);
              }}
              onDragLeave={() => setDragOverCol(null)}
              onDrop={(e) => {
                e.preventDefault();
                setDragOverCol(null);
                if (!onMoveItem || !draggingId) return;
                for (const c of columns) {
                  const match = c.items.find((it) => String(it.id) === draggingId);
                  if (match && c.key !== col.key) {
                    void onMoveItem(match, col.key);
                    break;
                  }
                }
                setDraggingId(null);
              }}
              className={`w-14 shrink-0 snap-start border rounded-[12px] p-2 flex flex-col items-center justify-between transition-colors ${
                isOver ? "border-[var(--accent)] bg-[var(--accent-subtle)]" : "border-[var(--border)] bg-[var(--surface)]"
              }`}
            >
              <button
                type="button"
                onClick={col.onToggleFold}
                aria-label={`Expand ${col.label}`}
                className="w-9 h-9 rounded-full border border-[var(--border-visible)] flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-display)]"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
              <div className="writing-mode-vertical rotate-180 text-[11px] font-mono uppercase tracking-[0.08em] text-[var(--text-secondary)] py-3 select-none [writing-mode:vertical-rl]">
                {col.label} ({col.items.length})
              </div>
              <span className="text-[10px] font-mono text-[var(--text-disabled)] tabular-nums">
                {col.items.length}
              </span>
            </div>
          );
        }

        return (
          <div
            key={col.key}
            onDragOver={(e) => {
              if (!onMoveItem) return;
              e.preventDefault();
              setDragOverCol(col.key);
            }}
            onDragLeave={() => setDragOverCol(null)}
            onDrop={(e) => {
              e.preventDefault();
              setDragOverCol(null);
              if (!onMoveItem || !draggingId) return;
              for (const c of columns) {
                const match = c.items.find((it) => String(it.id) === draggingId);
                if (match && c.key !== col.key) {
                  void onMoveItem(match, col.key);
                  break;
                }
              }
              setDraggingId(null);
            }}
            className={`min-w-[260px] w-[82vw] sm:w-[288px] shrink-0 snap-start border rounded-[12px] p-3.5 flex flex-col gap-2.5 transition-colors duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] ${
              isOver ? "border-[var(--accent)]" : "border-[var(--border)]"
            }`}
          >
            <div className="space-y-1 pb-2 border-b border-[var(--border)]" title={col.tooltip}>
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <StatusBadge value={col.key} label={col.label} />
                  <span className="text-[11px] font-mono text-[var(--text-secondary)] tabular-nums">
                    {col.items.length}
                  </span>
                </div>
                <div className="flex items-center gap-1.5">
                  {typeof col.totalAmount === "number" && (
                    <span className="text-[11px] font-mono text-[var(--text-display)] tabular-nums">
                      ${col.totalAmount.toLocaleString(undefined, { maximumFractionDigits: 0 })}
                    </span>
                  )}
                  {col.onQuickAdd && (
                    <button
                      type="button"
                      onClick={col.onQuickAdd}
                      aria-label={`Quick add to ${col.label}`}
                      title={`Quick add to ${col.label}`}
                      className="w-8 h-8 rounded-full border border-[var(--border-visible)] flex items-center justify-center text-[var(--text-primary)] hover:border-[var(--text-display)] hover:text-[var(--text-display)]"
                    >
                      <Plus className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
              {col.subAmount && (
                <div className="text-[11px] font-mono uppercase tracking-[0.04em] text-[var(--text-secondary)] tabular-nums">
                  {col.subAmount}
                </div>
              )}
            </div>

            <div className="space-y-2 min-h-[120px]">
              {col.items.length === 0 ? (
                <div className="py-8 text-center text-[11px] font-mono uppercase tracking-[0.06em] text-[var(--text-secondary)]">
                  {emptyLabel}
                </div>
              ) : (
                col.items.map((item) => (
                  <div
                    key={item.id}
                    draggable={Boolean(onMoveItem)}
                    onDragStart={() => setDraggingId(String(item.id))}
                    onDragEnd={() => {
                      setDraggingId(null);
                      setDragOverCol(null);
                    }}
                    onClick={() => onCardClick?.(item)}
                    className={`nd-card p-3 space-y-2 transition-all duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] ${
                      onCardClick ? "cursor-pointer hover:border-[var(--border-visible)] hover:-translate-y-0.5 active:translate-y-0" : ""
                    }`}
                  >
                    {renderCard(item)}
                  </div>
                ))
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}
