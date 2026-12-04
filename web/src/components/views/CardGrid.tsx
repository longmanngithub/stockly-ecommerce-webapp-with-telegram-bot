"use client";

import React from "react";

export function CardGrid<T>({
  items,
  keyExtractor,
  renderCard,
  columns = 3,
  emptyText = "No matching records",
}: {
  items: T[];
  keyExtractor: (item: T, index: number) => string | number;
  renderCard: (item: T) => React.ReactNode;
  columns?: 2 | 3 | 4;
  emptyText?: string;
}) {
  if (items.length === 0) {
    return (
      <div className="py-14 text-center text-xs font-mono uppercase tracking-[0.08em] text-[var(--text-secondary)]">
        [{emptyText}]
      </div>
    );
  }

  const gridClass =
    columns === 4
      ? "grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4"
      : columns === 2
      ? "grid-cols-1 md:grid-cols-2"
      : "grid-cols-1 sm:grid-cols-2 xl:grid-cols-3";

  return (
    <div className={`grid ${gridClass} gap-3.5 anim-page-enter`}>
      {items.map((item, idx) => (
        <React.Fragment key={keyExtractor(item, idx)}>
          {renderCard(item)}
        </React.Fragment>
      ))}
    </div>
  );
}
