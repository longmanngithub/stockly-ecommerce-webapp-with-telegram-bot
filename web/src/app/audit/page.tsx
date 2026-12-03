"use client";

import React, { useCallback, useEffect, useState } from "react";
import { ShieldCheck } from "lucide-react";
import { AppShell } from "@/components/shell/AppShell";
import { PaginationBar } from "@/components/ui/PaginationBar";
import { PopoverSelect } from "@/components/ui/PopoverSelect";
import { StatusBadge } from "@/components/ui/StatusBadge";
import {
  api,
  parseApiError,
  type AuditLogEntry,
  type PaginationMeta,
  type Product,
} from "@/lib/api";

const ACTION_OPTIONS = [
  { value: "", label: "All Audit Actions" },
  { value: "auth.login", label: "auth.login" },
  { value: "auth.register", label: "auth.register" },
  { value: "auth.telegram_widget_login", label: "auth.telegram_widget_login" },
  { value: "auth.telegram_code_login", label: "auth.telegram_code_login" },
  { value: "order.created_draft", label: "order.created_draft" },
  { value: "order.confirmed", label: "order.confirmed" },
  { value: "order.delivered", label: "order.delivered" },
  { value: "order.cancelled", label: "order.cancelled" },
];

export default function AuditPage() {
  const [logs, setLogs] = useState<AuditLogEntry[]>([]);
  const [meta, setMeta] = useState<PaginationMeta | null>(null);
  const [page, setPage] = useState(1);
  const [actionFilter, setActionFilter] = useState("");
  const [products, setProducts] = useState<Product[]>([]);
  const [error, setError] = useState("");

  const loadLogs = useCallback(async () => {
    setError("");
    try {
      const [logRes, prodRes] = await Promise.all([
        api.listAuditLogs({
          page,
          per_page: 20,
          action: actionFilter || undefined,
        }),
        api.listProducts({ per_page: 50 }),
      ]);
      setLogs(logRes.data);
      setMeta(logRes.meta || null);
      setProducts(prodRes.data);
    } catch (err) {
      setError(parseApiError(err, "Unable to fetch audit trail"));
    }
  }, [page, actionFilter]);

  useEffect(() => {
    loadLogs();
  }, [loadLogs]);

  const lowStockCount = products.filter((p) => p.is_low_stock).length;

  return (
    <AppShell
      title="Audit Log"
      subtitle="Immutable enterprise trail of authentication events, order mutations, and administrative actions"
      lowStockCount={lowStockCount}
    >
      <div className="space-y-4">
        {error && (
          <div className="nd-card p-3.5 border-[var(--accent)] text-xs font-mono text-[var(--accent)]">
            {error}
          </div>
        )}

        <div className="nd-card p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-xs font-mono text-[var(--text-secondary)]">
            <ShieldCheck className="w-4 h-4 text-[var(--success)]" />
            <span>Retention Active · Staff-Only Access</span>
          </div>

          <PopoverSelect
            value={actionFilter}
            onChange={(v) => {
              setActionFilter(v);
              setPage(1);
            }}
            className="w-60"
            ariaLabel="Filter audit action"
            options={ACTION_OPTIONS}
          />
        </div>

        <div className="nd-card p-5">
          {/* Mobile Cards */}
          <div className="md:hidden space-y-2.5">
            {logs.map((entry) => (
              <div
                key={entry.id}
                className="p-3.5 rounded-[12px] border border-[var(--border)] bg-[var(--surface-raised)] space-y-1.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono font-bold text-xs text-[var(--text-display)]">
                    {entry.action}
                  </span>
                  <StatusBadge value={entry.actor_role} />
                </div>
                <div className="text-xs font-mono text-[var(--text-secondary)]">
                  {entry.actor_email || "system"} · {entry.target_type || "—"} #{entry.target_id || "—"}
                </div>
                <div className="text-[11px] font-mono text-[var(--text-disabled)]">
                  {entry.created_at}
                </div>
              </div>
            ))}
          </div>

          {/* Desktop Table */}
          <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[var(--border)] text-[10px] font-mono uppercase tracking-[0.08em] text-[var(--text-secondary)]">
                  <th className="py-2.5 pr-3">Timestamp</th>
                  <th className="py-2.5 px-3">Actor</th>
                  <th className="py-2.5 px-3">Role</th>
                  <th className="py-2.5 px-3">Action</th>
                  <th className="py-2.5 px-3">Target</th>
                  <th className="py-2.5 pl-3">Request ID</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border)] text-sm">
                {logs.map((entry) => (
                  <tr key={entry.id} className="hover:bg-[var(--surface-raised)]">
                    <td className="py-3 pr-3 font-mono text-xs text-[var(--text-secondary)] whitespace-nowrap">
                      {entry.created_at}
                    </td>
                    <td className="py-3 px-3 text-[var(--text-display)]">
                      {entry.actor_email || "internal-service"}
                    </td>
                    <td className="py-3 px-3">
                      <StatusBadge value={entry.actor_role} />
                    </td>
                    <td className="py-3 px-3 font-mono text-xs font-bold text-[var(--text-display)]">
                      {entry.action}
                    </td>
                    <td className="py-3 px-3 font-mono text-xs text-[var(--text-secondary)]">
                      {entry.target_type ? `${entry.target_type}:${entry.target_id}` : "—"}
                    </td>
                    <td className="py-3 pl-3 font-mono text-[11px] text-[var(--text-secondary)]">
                      {entry.request_id ? entry.request_id.slice(0, 12) : "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {logs.length === 0 && (
            <div className="py-10 text-center text-xs font-mono text-[var(--text-secondary)]">
              No audit log entries recorded for this filter.
            </div>
          )}

          <PaginationBar meta={meta} onPageChange={setPage} />
        </div>
      </div>
    </AppShell>
  );
}
