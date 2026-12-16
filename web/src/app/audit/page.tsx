"use client";

import React, { useCallback, useEffect, useState } from "react";
import { AppShell } from "@/components/shell/AppShell";
import { EmptyState } from "@/components/ui/EmptyState";
import { PopoverSelect } from "@/components/ui/PopoverSelect";
import { SkeletonBox, SkeletonProvider } from "@/components/ui/Skeleton";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { useInfiniteScroll } from "@/hooks/useInfiniteScroll";
import {
  api,
  parseApiError,
  type AuditLogEntry,
  type Product,
} from "@/lib/api";

const ACTION_OPTIONS = [
  { value: "", label: "All Audit Actions" },
  { value: "auth.login", label: "auth.login" },
  { value: "auth.register", label: "auth.register" },
  { value: "auth.telegram_widget_login", label: "auth.telegram_widget_login" },
  { value: "auth.telegram_code_login", label: "auth.telegram_code_login" },
  { value: "platform.onboarding_completed", label: "platform.onboarding_completed" },
  { value: "user.created", label: "user.created" },
  { value: "user.updated", label: "user.updated" },
  { value: "order.created_draft", label: "order.created_draft" },
  { value: "order.quotation_sent", label: "order.quotation_sent" },
  { value: "order.confirmed", label: "order.confirmed" },
  { value: "order.delivered", label: "order.delivered" },
  { value: "order.cancelled", label: "order.cancelled" },
  { value: "invoice.created", label: "invoice.created" },
  { value: "invoice.paid", label: "invoice.paid" },
];

export default function AuditPage() {
  const [logs, setLogs] = useState<AuditLogEntry[]>([]);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [actionFilter, setActionFilter] = useState("");
  const [products, setProducts] = useState<Product[]>([]);
  const [error, setError] = useState("");

  const fetchLogs = useCallback(
    async (pageNum: number, append: boolean) => {
      if (append) setLoadingMore(true);
      else setLoading(true);
      setError("");
      try {
        const res = await api.listAuditLogs({
          page: pageNum,
          per_page: 20,
          action: actionFilter || undefined,
        });
        setLogs((prev) => (append ? [...prev, ...res.data] : res.data));
        setHasMore(Boolean(res.meta && res.meta.page < res.meta.total_pages));
        setPage(pageNum);
      } catch (err) {
        setError(parseApiError(err, "Unable to fetch audit trail"));
      } finally {
        setLoading(false);
        setLoadingMore(false);
      }
    },
    [actionFilter]
  );

  useEffect(() => {
    fetchLogs(1, false);
  }, [fetchLogs]);

  useEffect(() => {
    api
      .listProducts({ per_page: 50 })
      .then((res) => setProducts(res.data || []))
      .catch(() => {});
  }, []);

  const sentinelRef = useInfiniteScroll({
    hasMore,
    loading: loading || loadingMore,
    onLoadMore: () => fetchLogs(page + 1, true),
  });

  const lowStockCount = products.filter((p) => p.is_low_stock).length;

  return (
    <AppShell
      title="Audit Log"
      subtitle="Immutable enterprise trail of authentication events, RBAC changes, and order mutations"
      lowStockCount={lowStockCount}
    >
      <SkeletonProvider loading={loading && logs.length === 0}>
        <div className="space-y-5">
          {error && (
            <div className="py-2.5 border-b border-[var(--accent)]/40 text-xs font-mono text-[var(--accent)]">
              [ERROR: {error}]
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[var(--border)]">
            <div className="text-xs font-mono text-[var(--text-secondary)] tabular-nums">
              {loading ? "Loading events..." : `${logs.length} event${logs.length === 1 ? "" : "s"} shown`}
            </div>

            <PopoverSelect
              value={actionFilter}
              onChange={setActionFilter}
              className="w-full sm:w-64"
              ariaLabel="Filter audit action"
              options={ACTION_OPTIONS}
            />
          </div>

          <SkeletonBox>
            {!loading && logs.length === 0 ? (
              <EmptyState
                title="No audit events found"
                description="No security or authentication events match the selected filter."
              />
            ) : (
            <>
            <div className="md:hidden divide-y divide-[var(--border)]">
              {logs.map((entry) => (
                <div key={entry.id} className="py-3.5 space-y-1.5">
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

            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-[var(--border)] label-tech">
                    <th className="py-3 pr-3">Timestamp</th>
                    <th className="py-3 px-3">Actor</th>
                    <th className="py-3 px-3">Role</th>
                    <th className="py-3 px-3">Action</th>
                    <th className="py-3 px-3">Target</th>
                    <th className="py-3 pl-3">Request ID</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border)] text-sm">
                  {logs.map((entry) => (
                    <tr key={entry.id} className="hover:bg-[var(--surface)]">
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
            </>
            )}
          </SkeletonBox>

          <div ref={sentinelRef} className="py-4 text-center text-xs font-mono text-[var(--text-secondary)]">
            {loadingMore ? "[LOADING MORE LOGS...]" : hasMore ? "Scroll for older events" : ""}
          </div>
        </div>
      </SkeletonProvider>
    </AppShell>
  );
}
