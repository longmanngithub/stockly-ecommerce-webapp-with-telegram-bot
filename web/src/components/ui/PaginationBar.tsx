"use client";

import React from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import type { PaginationMeta } from "@/lib/api";

export function PaginationBar({
  meta,
  onPageChange,
}: {
  meta: PaginationMeta | null;
  onPageChange: (page: number) => void;
}) {
  if (!meta || meta.total_pages <= 1) return null;

  const start = (meta.page - 1) * meta.per_page + 1;
  const end = Math.min(meta.page * meta.per_page, meta.total);

  return (
    <div className="pt-4 mt-4 border-t border-[var(--border)] flex flex-wrap items-center justify-between gap-3">
      <div className="text-xs font-mono text-[var(--text-secondary)] tabular-nums">
        Showing {start}-{end} of {meta.total} records (Page {meta.page} of {meta.total_pages})
      </div>
      <div className="flex items-center gap-2">
        <button
          type="button"
          disabled={meta.page <= 1}
          onClick={() => onPageChange(meta.page - 1)}
          className="h-9 px-3 rounded-full border border-[var(--border-visible)] text-xs font-mono uppercase tracking-[0.06em] text-[var(--text-primary)] hover:border-[var(--text-display)] disabled:opacity-40 inline-flex items-center gap-1"
        >
          <ChevronLeft className="w-3.5 h-3.5" /> Prev
        </button>
        <button
          type="button"
          disabled={meta.page >= meta.total_pages}
          onClick={() => onPageChange(meta.page + 1)}
          className="h-9 px-3 rounded-full border border-[var(--border-visible)] text-xs font-mono uppercase tracking-[0.06em] text-[var(--text-primary)] hover:border-[var(--text-display)] disabled:opacity-40 inline-flex items-center gap-1"
        >
          Next <ChevronRight className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
}
