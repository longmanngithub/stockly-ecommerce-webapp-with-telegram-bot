"use client";

import React, { useState } from "react";
import { StatusBadge } from "@/components/ui/StatusBadge";

export interface KanbanColumn<T> {
  key: string;
  label: string;
  items: T[];
  totalAmount?: number;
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
    <div className="flex gap-3 overflow-x-auto pb-3 snap-x anim-page-enter">
      {columns.map((col) => {
        const isOver = dragOverCol === col.key;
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
            className={`min-w-[260px] w-[280px] shrink-0 snap-start border rounded-[12px] p-3 flex flex-col gap-2.5 transition-colors duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] ${
              isOver ? "border-[var(--accent)]" : "border-[var(--border)]"
            }`}
          >
            <div className="flex items-center justify-between gap-2 pb-2 border-b border-[var(--border)]">
              <div className="flex items-center gap-2 min-w-0">
                <StatusBadge value={col.key} label={col.label} />
                <span className="text-[11px] font-mono text-[var(--text-secondary)] tabular-nums">
                  {col.items.length}
                </span>
              </div>
              {typeof col.totalAmount === "number" && (
                <span className="text-[11px] font-mono text-[var(--text-display)] tabular-nums">
                  ${col.totalAmount.toLocaleString(undefined, { maximumFractionDigits: 0 })}
                </span>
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
