"use client";

import React from "react";

const TONE_CLASSES: Record<string, string> = {
  done: "border-[var(--success)]/35 bg-[var(--success)]/10 text-[var(--success)]",
  full: "border-[var(--success)]/35 bg-[var(--success)]/10 text-[var(--success)]",
  sale: "border-[var(--success)]/35 bg-[var(--success)]/10 text-[var(--success)]",
  delivered: "border-[var(--success)]/35 bg-[var(--success)]/10 text-[var(--success)]",
  assigned: "border-[var(--border-visible)] bg-[var(--surface-raised)] text-[var(--text-display)]",
  confirmed: "border-[var(--border-visible)] bg-[var(--surface-raised)] text-[var(--text-display)]",
  partial: "border-[var(--warning)]/40 bg-[var(--warning)]/10 text-[var(--warning)]",
  waiting: "border-[var(--warning)]/40 bg-[var(--warning)]/10 text-[var(--warning)]",
  draft: "border-[var(--border-visible)] bg-transparent text-[var(--text-secondary)]",
  pending: "border-[var(--border-visible)] bg-transparent text-[var(--text-secondary)]",
  cancel: "border-[var(--accent)]/35 bg-[var(--accent-subtle)] text-[var(--accent)]",
  low: "border-[var(--accent)]/35 bg-[var(--accent-subtle)] text-[var(--accent)]",
  admin: "border-[var(--border-visible)] bg-[var(--surface-invert)] text-[var(--text-on-invert)]",
  salesman: "border-[var(--border-visible)] bg-[var(--surface-raised)] text-[var(--text-display)]",
  inventory_user: "border-[var(--border-visible)] bg-[var(--surface-raised)] text-[var(--text-display)]",
  customer: "border-[var(--border)] bg-transparent text-[var(--text-secondary)]",
};

const LABELS: Record<string, string> = {
  sale: "Confirmed",
  draft: "Draft",
  cancel: "Cancelled",
  done: "Done",
  full: "Delivered",
  partial: "Partial",
  assigned: "Reserved",
  confirmed: "Waiting",
  waiting: "Waiting",
  delivered: "Delivered",
  pending: "Pending",
};

export function StatusBadge({
  value,
  label,
}: {
  value: string;
  label?: string;
}) {
  const key = value.toLowerCase();
  const tone =
    TONE_CLASSES[key] ||
    "border-[var(--border-visible)] bg-[var(--surface-raised)] text-[var(--text-primary)]";
  const display = label || LABELS[key] || value.replace(/_/g, " ");

  return (
    <span
      className={`inline-flex items-center px-2 py-0.5 rounded-[4px] border text-[10px] font-mono uppercase tracking-[0.08em] whitespace-nowrap select-none ${tone}`}
    >
      {display}
    </span>
  );
}
