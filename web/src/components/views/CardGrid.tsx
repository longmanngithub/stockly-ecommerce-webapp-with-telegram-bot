"use client";

import React from "react";
import { EmptyState } from "@/components/ui/EmptyState";

export function CardGrid<T>({
  items,
  keyExtractor,
  renderCard,
  columns = 3,
  emptyText = "No matching records",
  emptyDescription,
  emptyAction,
}: {
  items: T[];
  keyExtractor: (item: T, index: number) => string | number;
  renderCard: (item: T) => React.ReactNode;
  columns?: 2 | 3 | 4;
  emptyText?: string;
  emptyDescription?: string;
  emptyAction?: React.ReactNode;
}) {
  if (items.length === 0) {
    return (
      <EmptyState
        title={emptyText}
        description={emptyDescription}
        action={emptyAction}
      />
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
