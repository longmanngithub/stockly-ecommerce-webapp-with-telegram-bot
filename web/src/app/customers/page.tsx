"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Search } from "lucide-react";
import { AppShell } from "@/components/shell/AppShell";
import { ActionMenu } from "@/components/ui/ActionMenu";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { EmptyState } from "@/components/ui/EmptyState";
import { SkeletonBox, SkeletonProvider, useSkeletonRows } from "@/components/ui/Skeleton";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { useInfiniteScroll } from "@/hooks/useInfiniteScroll";
import { api, parseApiError, type ManagedUser } from "@/lib/api";

export default function CustomersPage() {
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [customers, setCustomers] = useState<ManagedUser[]>([]);
  const [toggleTarget, setToggleTarget] = useState<ManagedUser | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");

  const fetchCustomers = useCallback(
    async (pageNum: number, append: boolean) => {
      if (append) setLoadingMore(true);
      else setLoading(true);
      setError("");
      try {
        const res = await api.listUsers({
          type: "customer",
          page: pageNum,
          per_page: 15,
          search: search.trim() || undefined,
        });
        setCustomers((prev) => (append ? [...prev, ...res.data] : res.data));
        setHasMore(Boolean(res.meta?.has_more));
        setPage(pageNum);
      } catch (err) {
        setError(parseApiError(err, "Unable to load customers"));
      } finally {
        setLoading(false);
        setLoadingMore(false);
      }
    },
    [search]
  );

  useEffect(() => {
    const t = setTimeout(() => fetchCustomers(1, false), 150);
    return () => clearTimeout(t);
  }, [fetchCustomers]);

  const sentinelRef = useInfiniteScroll({
    hasMore,
    loading: loading || loadingMore,
    onLoadMore: () => fetchCustomers(page + 1, true),
  });

  async function toggleActive(u: ManagedUser) {
    setBusy(true);
    setError("");
    try {
      await api.updateUser(u.id, { is_active: !u.is_active });
      setToggleTarget(null);
      setNotice(`[SAVED] ${u.email} ${u.is_active ? "suspended" : "reactivated"}.`);
      await fetchCustomers(1, false);
    } catch (err) {
      setError(parseApiError(err, "Unable to update customer status"));
    } finally {
      setBusy(false);
    }
  }

  const customerRows = useSkeletonRows(loading, customers, [
    { id: 1, name: "Elena Vance", email: "elena@atelier.us", role: "customer", is_active: true, permissions: [], overrides: [], created_at: "" },
    { id: 2, name: "Kenji Sato", email: "kenji@tokyo-studio.jp", role: "customer", is_active: true, permissions: [], overrides: [], created_at: "" },
  ]);

  return (
    <AppShell title="Customers">
      <SkeletonProvider loading={loading && customers.length === 0}>
        <div className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="relative flex-1 max-w-md">
              <Search className="w-4 h-4 text-[var(--text-secondary)] absolute left-3.5 top-3.5" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search customers by name or email..."
                className="h-11 w-full pl-10 pr-3.5 rounded-full border border-[var(--border-visible)] bg-[var(--surface-raised)] text-sm text-[var(--text-display)]"
              />
            </div>
            <div className="text-xs font-mono text-[var(--text-secondary)]">
              {customers.length} customer account(s) shown
            </div>
          </div>

          {notice && (
            <div className="px-4 py-2.5 rounded-[10px] border border-[var(--success)]/40 bg-[var(--success)]/10 text-xs font-mono text-[var(--success)]">
              {notice}
            </div>
          )}
          {error && (
            <div className="px-4 py-2.5 rounded-[10px] border border-[var(--accent)]/40 bg-[var(--accent-subtle)] text-xs font-mono text-[var(--accent)]">
              [ERROR: {error}]
            </div>
          )}

          <SkeletonBox className="overflow-x-auto border-t border-[var(--border)]">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[var(--border)] text-[11px] font-mono uppercase tracking-[0.08em] text-[var(--text-secondary)]">
                  <th className="py-3 pr-4">Customer</th>
                  <th className="py-3 pr-4">Telegram</th>
                  <th className="py-3 pr-4">Status</th>
                  <th className="py-3 pr-4">Joined</th>
                  <th className="py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border)] text-sm">
                {customerRows.map((u) => (
                  <tr key={u.id}>
                    <td className="py-3.5 pr-4">
                      <div className="flex items-center gap-3">
                        <span className="w-9 h-9 rounded-full bg-[var(--surface-raised)] border border-[var(--border)] flex items-center justify-center text-xs font-mono font-bold">
                          {u.name.slice(0, 2).toUpperCase()}
                        </span>
                        <div>
                          <div className="font-medium text-[var(--text-display)]">
                            {u.name}
                          </div>
                          <div className="text-xs font-mono text-[var(--text-secondary)]">
                            {u.email}
                          </div>
                        </div>
                      </div>
                    </td>
                    <td className="py-3.5 pr-4 text-xs font-mono text-[var(--text-secondary)]">
                      {u.telegram_chat_id ? (
                        <span className="text-[var(--success)]">
                          @{u.telegram_username || u.telegram_chat_id}
                        </span>
                      ) : (
                        "—"
                      )}
                    </td>
                    <td className="py-3.5 pr-4">
                      <StatusBadge value={u.is_active ? "active" : "suspended"} />
                    </td>
                    <td className="py-3.5 pr-4 text-xs font-mono text-[var(--text-secondary)]">
                      {u.created_at ? new Date(u.created_at).toLocaleDateString() : "—"}
                    </td>
                    <td className="py-3.5 text-right">
                      <ActionMenu
                        items={[
                          {
                            label: u.is_active ? "Suspend Account" : "Reactivate",
                            tone: u.is_active ? "danger" : "default",
                            onSelect: () => !busy && setToggleTarget(u),
                          },
                        ]}
                      />
                    </td>
                  </tr>
                ))}
                {!loading && customers.length === 0 && (
                  <tr>
                    <td colSpan={5} className="py-4">
                      <EmptyState
                        title="No customer accounts found"
                        description="Storefront signups appear here once customers register an account."
                      />
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </SkeletonBox>

          <div ref={sentinelRef} className="h-6 flex items-center justify-center">
            {loadingMore && (
              <span className="text-[11px] font-mono uppercase tracking-[0.08em] text-[var(--text-secondary)]">
                Loading more customers...
              </span>
            )}
          </div>
        </div>
      </SkeletonProvider>

      <ConfirmDialog
        open={Boolean(toggleTarget)}
        title={
          toggleTarget?.is_active
            ? `Suspend ${toggleTarget.name}?`
            : `Reactivate ${toggleTarget?.name || ""}?`
        }
        description={
          toggleTarget?.is_active
            ? `${toggleTarget.email} will be blocked from signing in to the customer storefront.`
            : `${toggleTarget?.email || "This customer"} will regain storefront access.`
        }
        confirmLabel={toggleTarget?.is_active ? "Suspend Customer" : "Reactivate Customer"}
        variant={toggleTarget?.is_active ? "destructive" : "primary"}
        busy={busy}
        onConfirm={() => (toggleTarget ? toggleActive(toggleTarget) : undefined)}
        onCancel={() => setToggleTarget(null)}
      />
    </AppShell>
  );
}
