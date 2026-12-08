"use client";

import React from "react";

const TONE_CLASSES: Record<string, string> = {
  done: "border-[var(--success)]/35 bg-[var(--success)]/10 text-[var(--success)]",
  paid: "border-[var(--success)]/35 bg-[var(--success)]/10 text-[var(--success)]",
  full: "border-[var(--success)]/35 bg-[var(--success)]/10 text-[var(--success)]",
  sale: "border-[var(--success)]/35 bg-[var(--success)]/10 text-[var(--success)]",
  delivered: "border-[var(--success)]/35 bg-[var(--success)]/10 text-[var(--success)]",
  assigned: "border-[var(--border-visible)] bg-[var(--surface-raised)] text-[var(--text-display)]",
  confirmed: "border-[var(--border-visible)] bg-[var(--surface-raised)] text-[var(--text-display)]",
  purchase: "border-[var(--border-visible)] bg-[var(--surface-raised)] text-[var(--text-display)]",
  posted: "border-[var(--border-visible)] bg-[var(--surface-raised)] text-[var(--text-display)]",
  sent: "border-[var(--border-visible)] bg-[var(--surface-raised)] text-[var(--text-display)]",
  partial: "border-[var(--warning)]/40 bg-[var(--warning)]/10 text-[var(--warning)]",
  waiting: "border-[var(--warning)]/40 bg-[var(--warning)]/10 text-[var(--warning)]",
  open: "border-[var(--warning)]/40 bg-[var(--warning)]/10 text-[var(--warning)]",
  to_approve: "border-[var(--warning)]/40 bg-[var(--warning)]/10 text-[var(--warning)]",
  partially_available: "border-[var(--warning)]/40 bg-[var(--warning)]/10 text-[var(--warning)]",
  in_progress: "border-[var(--border-visible)] bg-[var(--surface-raised)] text-[var(--text-display)]",
  ongoing: "border-[var(--border-visible)] bg-[var(--surface-raised)] text-[var(--text-display)]",
  matched: "border-[var(--success)]/35 bg-[var(--success)]/10 text-[var(--success)]",
  exception: "border-[var(--accent)]/35 bg-[var(--accent-subtle)] text-[var(--accent)]",
  reversed: "border-[var(--border)] bg-transparent text-[var(--text-secondary)]",
  draft: "border-[var(--border-visible)] bg-transparent text-[var(--text-secondary)]",
  pending: "border-[var(--border-visible)] bg-transparent text-[var(--text-secondary)]",
  unpaid: "border-[var(--border-visible)] bg-transparent text-[var(--text-secondary)]",
  failed: "border-[var(--accent)]/35 bg-[var(--accent-subtle)] text-[var(--accent)]",
  expired: "border-[var(--accent)]/35 bg-[var(--accent-subtle)] text-[var(--accent)]",
  cancel: "border-[var(--accent)]/35 bg-[var(--accent-subtle)] text-[var(--accent)]",
  low: "border-[var(--accent)]/35 bg-[var(--accent-subtle)] text-[var(--accent)]",
  archived: "border-[var(--border)] bg-transparent text-[var(--text-disabled)]",
  won: "border-[var(--success)]/35 bg-[var(--success)]/10 text-[var(--success)]",
  lost: "border-[var(--accent)]/35 bg-[var(--accent-subtle)] text-[var(--accent)]",
  lead: "border-[var(--border-visible)] bg-[var(--surface-raised)] text-[var(--text-display)]",
  opportunity: "border-[var(--border-visible)] bg-[var(--surface-raised)] text-[var(--text-display)]",
  rotting: "border-[var(--accent)]/35 bg-[var(--accent-subtle)] text-[var(--accent)]",
  overdue: "border-[var(--accent)]/35 bg-[var(--accent-subtle)] text-[var(--accent)]",
  today: "border-[var(--warning)]/40 bg-[var(--warning)]/10 text-[var(--warning)]",
  planned: "border-[var(--success)]/35 bg-[var(--success)]/10 text-[var(--success)]",
  qualified: "border-[var(--border-visible)] bg-[var(--surface-raised)] text-[var(--text-display)]",
  proposition: "border-[var(--warning)]/40 bg-[var(--warning)]/10 text-[var(--warning)]",
  inactive: "border-[var(--accent)]/35 bg-[var(--accent-subtle)] text-[var(--accent)]",
  super_admin: "border-[var(--accent)] bg-[var(--accent)] text-white",
  admin: "border-[var(--border-visible)] bg-[var(--surface-invert)] text-[var(--text-on-invert)]",
  sales_manager: "border-[var(--border-visible)] bg-[var(--surface-raised)] text-[var(--text-display)]",
  inventory_manager: "border-[var(--border-visible)] bg-[var(--surface-raised)] text-[var(--text-display)]",
  purchasing_manager: "border-[var(--border-visible)] bg-[var(--surface-raised)] text-[var(--text-display)]",
  salesman: "border-[var(--border-visible)] bg-[var(--surface-raised)] text-[var(--text-display)]",
  inventory_user: "border-[var(--border-visible)] bg-[var(--surface-raised)] text-[var(--text-display)]",
  viewer: "border-[var(--border)] bg-transparent text-[var(--text-secondary)]",
  customer: "border-[var(--border)] bg-transparent text-[var(--text-secondary)]",
};

const LABELS: Record<string, string> = {
  sale: "Confirmed",
  sent: "Quotation Sent",
  purchase: "Incoming Ready",
  posted: "Posted",
  paid: "Paid",
  unpaid: "Unpaid",
  failed: "Pay Failed",
  expired: "Expired",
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
  to_approve: "To Approve",
  partially_available: "Partial Avail.",
  in_progress: "In Progress",
  out_invoice: "Customer Invoice",
  in_invoice: "Vendor Bill",
  out_refund: "Credit Note",
  in_refund: "Vendor Refund",
  matched: "3-Way Matched",
  exception: "Price/Qty Mismatch",
  won: "Won",
  lost: "Lost",
  lead: "Lead",
  opportunity: "Opportunity",
  rotting: "Rotting",
  overdue: "Overdue",
  today: "Due Today",
  planned: "Planned",
  super_admin: "Super Admin",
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
