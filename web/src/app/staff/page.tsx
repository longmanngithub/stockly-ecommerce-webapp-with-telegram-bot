"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Check, Copy, MailPlus, Plus, Search, Shield, Trash2, UserPlus } from "lucide-react";
import { AppShell } from "@/components/shell/AppShell";
import { ActionMenu } from "@/components/ui/ActionMenu";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import {
  PasswordStrengthField,
  isStrongPassword,
} from "@/components/ui/PasswordStrengthField";
import { PhotoUploader } from "@/components/ui/PhotoUploader";
import { PopoverSelect } from "@/components/ui/PopoverSelect";
import { SkeletonBox, SkeletonProvider, useSkeletonRows } from "@/components/ui/Skeleton";
import { SlideDrawer } from "@/components/ui/SlideDrawer";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { useInfiniteScroll } from "@/hooks/useInfiniteScroll";
import {
  api,
  parseApiError,
  type AuthUser,
  type ManagedUser,
  type PermissionDef,
  type RoleDef,
  type StaffInvitationItem,
} from "@/lib/api";

export default function StaffPage() {
  const [me, setMe] = useState<AuthUser | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [search, setSearch] = useState("");
  const [roleFilter, setRoleFilter] = useState("");
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);

  const [staff, setStaff] = useState<ManagedUser[]>([]);
  const [roles, setRoles] = useState<RoleDef[]>([]);
  const [permissions, setPermissions] = useState<PermissionDef[]>([]);
  const [invitations, setInvitations] = useState<StaffInvitationItem[]>([]);

  // Invite Staff Drawer
  const [inviteOpen, setInviteOpen] = useState(false);
  const [invName, setInvName] = useState("");
  const [invEmail, setInvEmail] = useState("");
  const [invRoleIds, setInvRoleIds] = useState<number[]>([]);
  const [issuedLinks, setIssuedLinks] = useState<{
    invite_url: string;
    telegram_invite_url?: string | null;
  } | null>(null);
  const [copiedKey, setCopiedKey] = useState("");

  // Direct Create Staff Account Drawer
  const [createOpen, setCreateOpen] = useState(false);
  const [newName, setNewName] = useState("");
  const [newEmail, setNewEmail] = useState("");
  const [newPass, setNewPass] = useState("");
  const [newRoleIds, setNewRoleIds] = useState<number[]>([]);
  const [newAvatar, setNewAvatar] = useState("");

  // Edit Multi-Role + Overrides Drawer
  const [editUser, setEditUser] = useState<ManagedUser | null>(null);
  const [editRoleIds, setEditRoleIds] = useState<number[]>([]);
  const [overridesMap, setOverridesMap] = useState<
    Record<string, "inherit" | "grant" | "revoke">
  >({});

  const [busy, setBusy] = useState(false);
  const [revokeInviteTarget, setRevokeInviteTarget] = useState<StaffInvitationItem | null>(null);
  const [toggleUserTarget, setToggleUserTarget] = useState<ManagedUser | null>(null);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");

  const fetchStaffPage = useCallback(
    async (pageNum: number, append: boolean) => {
      if (append) setLoadingMore(true);
      else setLoading(true);
      setError("");
      try {
        const res = await api.listUsers({
          type: "staff",
          page: pageNum,
          per_page: 15,
          search: search.trim() || undefined,
          role: roleFilter || undefined,
        });
        setStaff((prev) => (append ? [...prev, ...res.data] : res.data));
        setHasMore(Boolean(res.meta?.has_more));
        setPage(pageNum);
      } catch (err) {
        setError(parseApiError(err, "Unable to load staff accounts"));
      } finally {
        setLoading(false);
        setLoadingMore(false);
      }
    },
    [search, roleFilter]
  );

  const loadMetadata = useCallback(async () => {
    try {
      const [meRes, rRes, pRes, invRes] = await Promise.all([
        api.me(),
        api.listRoles(),
        api.listPermissions(),
        api.listStaffInvitations().catch(() => ({ data: [] })),
      ]);
      setMe(meRes.user);
      setRoles(rRes.data);
      setPermissions(pRes.data);
      setInvitations(invRes.data);
    } catch {
      // silent
    }
  }, []);

  useEffect(() => {
    loadMetadata();
  }, [loadMetadata]);

  useEffect(() => {
    const t = setTimeout(() => fetchStaffPage(1, false), 150);
    return () => clearTimeout(t);
  }, [fetchStaffPage]);

  const sentinelRef = useInfiniteScroll({
    hasMore,
    loading: loading || loadingMore,
    onLoadMore: () => fetchStaffPage(page + 1, true),
  });

  const staffRoles = roles.filter((r) => r.slug !== "customer");
  const canInviteAdmin = me?.role === "super_admin";

  function toggleRoleId(id: number, list: number[], setList: (next: number[]) => void) {
    setList(list.includes(id) ? list.filter((x) => x !== id) : [...list, id]);
  }

  function copyLink(key: string, value: string) {
    navigator.clipboard?.writeText(value);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(""), 2000);
  }

  async function handleInviteStaff(e: React.FormEvent) {
    e.preventDefault();
    if (invRoleIds.length === 0) {
      setError("Select at least one staff role for this invitation.");
      return;
    }
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const res = await api.createStaffInvitation({
        name: invName.trim(),
        email: invEmail.trim(),
        role_ids: invRoleIds,
      });
      setIssuedLinks({
        invite_url: res.invite_url,
        telegram_invite_url: res.telegram_invite_url,
      });
      setNotice(`[INVITED] Invitation created for ${res.invitation.email}.`);
      setInvName("");
      setInvEmail("");
      setInvRoleIds([]);
      await loadMetadata();
    } catch (err) {
      setError(parseApiError(err, "Unable to send staff invitation"));
    } finally {
      setBusy(false);
    }
  }

  async function handleRevokeInvite(id: number) {
    setBusy(true);
    setError("");
    try {
      await api.revokeStaffInvitation(id);
      setRevokeInviteTarget(null);
      setNotice("[REVOKED] Staff invitation deleted.");
      await loadMetadata();
    } catch (err) {
      setError(parseApiError(err, "Unable to revoke invitation"));
    } finally {
      setBusy(false);
    }
  }

  function openEditUser(u: ManagedUser) {
    setEditUser(u);
    const assigned = (u.roles || []).map((r) => r.id);
    if (assigned.length === 0) {
      const matched = roles.find((r) => r.slug === u.role);
      if (matched) assigned.push(matched.id);
    }
    setEditRoleIds(assigned);
    const map: Record<string, "inherit" | "grant" | "revoke"> = {};
    for (const ov of u.overrides || []) {
      map[ov.key] = ov.effect;
    }
    setOverridesMap(map);
  }

  async function saveEditUser() {
    if (!editUser || editRoleIds.length === 0) return;
    setBusy(true);
    setError("");
    try {
      const permission_overrides = Object.entries(overridesMap)
        .filter(([, eff]) => eff === "grant" || eff === "revoke")
        .map(([key, effect]) => ({ key, effect: effect as "grant" | "revoke" }));

      await api.updateUser(editUser.id, {
        role_ids: editRoleIds,
        permission_overrides,
      });
      setNotice(`[SAVED] Updated roles & OPA overrides for ${editUser.email}.`);
      setEditUser(null);
      await fetchStaffPage(1, false);
    } catch (err) {
      setError(parseApiError(err, "Failed to update staff account"));
    } finally {
      setBusy(false);
    }
  }

  async function handleCreateStaffDirect(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    if (newRoleIds.length === 0) {
      setError("Select at least one role.");
      return;
    }
    if (!isStrongPassword(newPass, { email: newEmail, name: newName })) {
      setError(
        "Password must be 12–128 characters with uppercase, lowercase, number, and symbol."
      );
      return;
    }
    setBusy(true);
    try {
      const created = await api.createUser({
        name: newName.trim(),
        email: newEmail.trim(),
        password: newPass,
        role_ids: newRoleIds,
        avatar_url: newAvatar || undefined,
      });
      setCreateOpen(false);
      setNewName("");
      setNewEmail("");
      setNewPass("");
      setNewRoleIds([]);
      setNewAvatar("");
      setNotice(`[CREATED] Staff account ${created.email}`);
      await fetchStaffPage(1, false);
    } catch (err) {
      setError(parseApiError(err, "Failed to create staff user"));
    } finally {
      setBusy(false);
    }
  }

  async function toggleUserActive(u: ManagedUser) {
    setBusy(true);
    setError("");
    try {
      await api.updateUser(u.id, { is_active: !u.is_active });
      setToggleUserTarget(null);
      setNotice(`[SAVED] ${u.email} ${u.is_active ? "suspended" : "reactivated"}`);
      await fetchStaffPage(1, false);
    } catch (err) {
      setError(parseApiError(err, "Unable to update user status"));
    } finally {
      setBusy(false);
    }
  }

  const staffRows = useSkeletonRows(loading, staff, [
    { id: 1, name: "Platform Super Admin", email: "superadmin@stockly.io", role: "super_admin", is_active: true, permissions: [], overrides: [], created_at: "" },
    { id: 2, name: "Operations Admin", email: "admin@stockly.io", role: "admin", is_active: true, permissions: [], overrides: [], created_at: "" },
    { id: 3, name: "Warehouse Lead", email: "warehouse@stockly.io", role: "inventory_manager", is_active: true, permissions: [], overrides: [], created_at: "" },
  ]);

  const STAFF_MODULE_META: Record<string, { title: string; order: number }> = {
    catalog: { title: "Core · Catalog & Pricing", order: 1 },
    inventory: { title: "Core · Inventory & Warehouse", order: 2 },
    purchasing: { title: "Procurement · Suppliers & POs", order: 3 },
    crm: { title: "Revenue · CRM Pipeline & Leads", order: 4 },
    sales: { title: "Revenue · Sales Orders & Quotes", order: 5 },
    accounting: { title: "Revenue · Invoicing & Accounting", order: 6 },
    contacts: { title: "Revenue · Contacts Directory", order: 7 },
    reports: { title: "Revenue · Analytics & Reports", order: 8 },
    users: { title: "System · Staff, Customers & RBAC", order: 9 },
    system: { title: "System · Bot, Vault & Settings", order: 10 },
  };

  const orderedPermissionGroups = Object.entries(
    permissions.reduce<Record<string, PermissionDef[]>>((acc, p) => {
      if (!acc[p.group]) acc[p.group] = [];
      acc[p.group].push(p);
      return acc;
    }, {})
  ).sort(([a], [b]) => (STAFF_MODULE_META[a]?.order ?? 99) - (STAFF_MODULE_META[b]?.order ?? 99));

  return (
    <AppShell title="Staff">
      <SkeletonProvider loading={loading && staff.length === 0}>
        <div className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2 flex-1 min-w-[260px]">
              <div className="relative flex-1 max-w-sm">
                <Search className="w-4 h-4 text-[var(--text-secondary)] absolute left-3.5 top-3.5" />
                <input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search staff by name or email..."
                  className="h-11 w-full pl-10 pr-3.5 rounded-full border border-[var(--border-visible)] bg-[var(--surface-raised)] text-sm text-[var(--text-display)]"
                />
              </div>
              <PopoverSelect
                value={roleFilter}
                onChange={setRoleFilter}
                className="w-52"
                ariaLabel="Filter by staff role"
                options={[
                  { value: "", label: "All Staff Roles" },
                  ...staffRoles.map((r) => ({ value: r.slug, label: r.name })),
                ]}
              />
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setIssuedLinks(null);
                  setError("");
                  setInviteOpen(true);
                }}
                className="nd-btn-primary h-10 px-4 gap-2 text-xs"
              >
                <MailPlus className="w-4 h-4" /> Invite Staff
              </button>
              <button
                type="button"
                onClick={() => {
                  setError("");
                  setCreateOpen(true);
                }}
                className="nd-btn-secondary h-10 px-4 gap-2 text-xs"
              >
                <UserPlus className="w-4 h-4" /> Direct Account
              </button>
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

          {/* Pending Staff Invitations */}
          {invitations.length > 0 && (
            <div className="nd-card p-4 space-y-3">
              <div className="flex items-center justify-between">
                <span className="label-tech">Staff Invitations ({invitations.length})</span>
              </div>
              <div className="divide-y divide-[var(--border)]">
                {invitations.slice(0, 6).map((inv) => (
                  <div
                    key={inv.id}
                    className="py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs"
                  >
                    <div className="min-w-0">
                      <span className="font-medium text-[var(--text-display)]">
                        {inv.name}
                      </span>{" "}
                      <span className="font-mono text-[var(--text-secondary)]">
                        ({inv.email})
                      </span>
                      <div className="flex flex-wrap gap-1 mt-1">
                        {inv.roles.map((r) => (
                          <span
                            key={r.id}
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full border border-[var(--border)] text-[10px] font-mono"
                          >
                            <span
                              className="w-1.5 h-1.5 rounded-full"
                              style={{ backgroundColor: r.color }}
                            />
                            {r.name}
                          </span>
                        ))}
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      {inv.invited_by && (
                        <span className="text-[11px] font-mono text-[var(--text-secondary)]">
                          by {inv.invited_by}
                        </span>
                      )}
                      <StatusBadge value={inv.status} />
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => setRevokeInviteTarget(inv)}
                        aria-label="Revoke invitation"
                        className="h-9 w-9 rounded-full border border-[var(--border)] flex items-center justify-center text-[var(--accent)] hover:border-[var(--accent)]"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Staff Directory Table */}
          <SkeletonBox className="overflow-x-auto border-t border-[var(--border)]">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[var(--border)] text-[11px] font-mono uppercase tracking-[0.08em] text-[var(--text-secondary)]">
                  <th className="py-3 pr-4">Staff Member</th>
                  <th className="py-3 pr-4">Assigned Roles</th>
                  <th className="py-3 pr-4">Telegram</th>
                  <th className="py-3 pr-4">Status</th>
                  <th className="py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border)] text-sm">
                {staffRows.map((u) => {
                  const assigned = u.roles && u.roles.length > 0 ? u.roles : [];
                  return (
                    <tr key={u.id}>
                      <td className="py-3.5 pr-4">
                        <div className="flex items-center gap-3">
                          {u.avatar_url ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img
                              src={u.avatar_url}
                              alt={u.name}
                              className="w-9 h-9 rounded-full object-cover border border-[var(--border)]"
                            />
                          ) : (
                            <span className="w-9 h-9 rounded-full bg-[var(--surface-raised)] border border-[var(--border)] flex items-center justify-center text-xs font-mono font-bold">
                              {u.name.slice(0, 2).toUpperCase()}
                            </span>
                          )}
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
                      <td className="py-3.5 pr-4">
                        <div className="flex flex-wrap gap-1.5">
                          {assigned.length > 0 ? (
                            assigned.map((r) => (
                              <span
                                key={r.id}
                                className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full border border-[var(--border-visible)] text-[11px] font-mono text-[var(--text-display)]"
                              >
                                <span
                                  className="w-2 h-2 rounded-full"
                                  style={{ backgroundColor: r.color }}
                                />
                                {r.name}
                              </span>
                            ))
                          ) : (
                            <StatusBadge value={u.role} />
                          )}
                          {u.overrides?.length > 0 && (
                            <span className="px-2 py-0.5 rounded-full bg-[var(--surface-raised)] text-[10px] font-mono text-[var(--text-secondary)]">
                              +{u.overrides.length} overrides
                            </span>
                          )}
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
                      <td className="py-3.5 text-right">
                        <ActionMenu
                          items={[
                            {
                              label: "Roles & OPA Overrides",
                              onSelect: () => openEditUser(u),
                            },
                            {
                              label: u.is_active ? "Suspend Account" : "Reactivate",
                              tone: u.is_active ? "danger" : "default",
                              onSelect: () => setToggleUserTarget(u),
                            },
                          ]}
                        />
                      </td>
                    </tr>
                  );
                })}
                {!loading && staff.length === 0 && (
                  <tr>
                    <td
                      colSpan={5}
                      className="py-10 text-center text-xs font-mono text-[var(--text-secondary)]"
                    >
                      [NO MATCHING STAFF ACCOUNTS]
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </SkeletonBox>

          <div ref={sentinelRef} className="h-6 flex items-center justify-center">
            {loadingMore && (
              <span className="text-[11px] font-mono uppercase tracking-[0.08em] text-[var(--text-secondary)]">
                Loading more staff...
              </span>
            )}
          </div>
        </div>
      </SkeletonProvider>

      {/* Invite Staff Drawer */}
      <SlideDrawer
        open={inviteOpen}
        onClose={() => setInviteOpen(false)}
        title="Invite Staff Member"
      >
        <form onSubmit={handleInviteStaff} className="space-y-4">
          <div className="p-3.5 rounded-[10px] border border-[var(--border)] bg-[var(--surface-raised)]/60 text-xs text-[var(--text-secondary)] leading-relaxed">
            {canInviteAdmin
              ? "As Super Administrator, you can invite Operations Administrators and any staff role."
              : "Administrators can invite operational staff roles. Only Super Administrators can invite other Admins."}
          </div>

          <div>
            <label className="label-tech block mb-1.5">Full Name</label>
            <input
              required
              value={invName}
              onChange={(e) => setInvName(e.target.value)}
              placeholder="Sora Sok"
              className="h-11 w-full px-3.5 rounded-[10px] border border-[var(--border-visible)] bg-[var(--surface-raised)] text-sm text-[var(--text-display)]"
            />
          </div>

          <div>
            <label className="label-tech block mb-1.5">Work Email</label>
            <input
              type="email"
              required
              value={invEmail}
              onChange={(e) => setInvEmail(e.target.value)}
              placeholder="sora@stockly.io"
              className="h-11 w-full px-3.5 rounded-[10px] border border-[var(--border-visible)] bg-[var(--surface-raised)] text-sm text-[var(--text-display)]"
            />
          </div>

          <div className="space-y-2">
            <div className="label-tech">Assign Roles ({invRoleIds.length} selected)</div>
            <div className="space-y-1.5 max-h-60 overflow-y-auto overscroll-contain pr-1">
              {staffRoles.map((r) => {
                const locked =
                  !canInviteAdmin && (r.slug === "admin" || r.slug === "super_admin");
                const checked = invRoleIds.includes(r.id);
                return (
                  <button
                    key={r.id}
                    type="button"
                    disabled={locked}
                    onClick={() => toggleRoleId(r.id, invRoleIds, setInvRoleIds)}
                    className={`w-full px-3 py-2.5 rounded-[10px] border flex items-center justify-between text-xs transition-colors ${
                      checked
                        ? "border-[var(--text-display)] bg-[var(--surface-raised)] text-[var(--text-display)] font-medium"
                        : "border-[var(--border)] text-[var(--text-primary)] hover:border-[var(--border-visible)]"
                    } disabled:opacity-40 disabled:cursor-not-allowed`}
                  >
                    <span className="flex items-center gap-2">
                      <span
                        className="w-2.5 h-2.5 rounded-full"
                        style={{ backgroundColor: r.color }}
                      />
                      <span>{r.name}</span>
                    </span>
                    {locked ? (
                      <span className="text-[10px] font-mono text-[var(--text-secondary)]">
                        Super Admin only
                      </span>
                    ) : (
                      checked && <Check className="w-3.5 h-3.5 text-[var(--success)]" />
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          <button type="submit" disabled={busy} className="nd-btn-primary w-full h-11">
            {busy ? "Sending Invitation..." : "Create & Send Invite"}
          </button>

          {issuedLinks && (
            <div className="p-4 rounded-[12px] border border-[var(--success)]/40 bg-[var(--success)]/10 space-y-3 text-xs font-mono">
              <div className="text-[var(--success)] font-semibold">
                INVITATION READY (VALID 7 DAYS)
              </div>
              <div className="space-y-1">
                <div className="text-[10px] text-[var(--text-secondary)]">WEB ACCEPT LINK</div>
                <div className="flex items-center gap-2">
                  <input
                    readOnly
                    value={issuedLinks.invite_url}
                    className="h-9 flex-1 px-2.5 rounded-[8px] border border-[var(--border)] bg-[var(--surface)] text-[11px] text-[var(--text-display)]"
                  />
                  <button
                    type="button"
                    onClick={() => copyLink("web", issuedLinks.invite_url)}
                    className="h-9 px-3 rounded-[8px] border border-[var(--border-visible)] inline-flex items-center gap-1"
                  >
                    <Copy className="w-3 h-3" />
                    {copiedKey === "web" ? "Copied" : "Copy"}
                  </button>
                </div>
              </div>
              {issuedLinks.telegram_invite_url && (
                <div className="space-y-1">
                  <div className="text-[10px] text-[var(--text-secondary)]">
                    TELEGRAM BOT ACCEPT LINK
                  </div>
                  <div className="flex items-center gap-2">
                    <input
                      readOnly
                      value={issuedLinks.telegram_invite_url}
                      className="h-9 flex-1 px-2.5 rounded-[8px] border border-[var(--border)] bg-[var(--surface)] text-[11px] text-[var(--text-display)]"
                    />
                    <button
                      type="button"
                      onClick={() => copyLink("tg", issuedLinks.telegram_invite_url!)}
                      className="h-9 px-3 rounded-[8px] border border-[var(--border-visible)] inline-flex items-center gap-1"
                    >
                      <Copy className="w-3 h-3" />
                      {copiedKey === "tg" ? "Copied" : "Copy"}
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </form>
      </SlideDrawer>

      {/* Edit Multi-Role & Fine-Grained Overrides Drawer */}
      <SlideDrawer
        open={Boolean(editUser)}
        onClose={() => setEditUser(null)}
        title={editUser?.name || "Staff RBAC"}
        footer={
          <button
            type="button"
            disabled={busy || editRoleIds.length === 0}
            onClick={saveEditUser}
            className="nd-btn-primary w-full h-11"
          >
            Save Staff Roles &amp; Overrides
          </button>
        }
      >
        <div className="space-y-5">
          <div className="space-y-2">
            <div className="label-tech flex items-center gap-1.5">
              <Shield className="w-3.5 h-3.5 text-[var(--accent)]" />
              Assigned Roles (Multi-Role Supported)
            </div>
            <div className="space-y-1.5">
              {roles.map((r) => {
                const checked = editRoleIds.includes(r.id);
                return (
                  <button
                    key={r.id}
                    type="button"
                    onClick={() => toggleRoleId(r.id, editRoleIds, setEditRoleIds)}
                    className={`w-full px-3 py-2 rounded-[10px] border flex items-center justify-between text-xs ${
                      checked
                        ? "border-[var(--text-display)] bg-[var(--surface-raised)] font-medium text-[var(--text-display)]"
                        : "border-[var(--border)] text-[var(--text-primary)]"
                    }`}
                  >
                    <span className="flex items-center gap-2">
                      <span
                        className="w-2.5 h-2.5 rounded-full"
                        style={{ backgroundColor: r.color }}
                      />
                      <span>{r.name}</span>
                    </span>
                    {checked && <Check className="w-3.5 h-3.5 text-[var(--success)]" />}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-4">
            <div className="label-tech">Fine-Grained OPA Permission Overrides</div>
            {orderedPermissionGroups.map(([group, groupPerms]) => (
              <div key={group} className="space-y-2">
                <div className="text-[10px] font-mono uppercase tracking-[0.08em] text-[var(--text-secondary)]">
                  {STAFF_MODULE_META[group]?.title || group}
                </div>
                <div className="divide-y divide-[var(--border)] border border-[var(--border)] rounded-[10px]">
                  {groupPerms.map((p) => {
                    const eff = overridesMap[p.key] || "inherit";
                    return (
                      <div key={p.key} className="px-3 py-2 flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <div className="text-xs text-[var(--text-display)] truncate">
                            {p.label}
                          </div>
                          <div className="text-[10px] font-mono text-[var(--text-secondary)]">
                            {p.key}
                          </div>
                        </div>
                        <div className="flex gap-1 shrink-0">
                          {(["inherit", "grant", "revoke"] as const).map((choice) => (
                            <button
                              key={choice}
                              type="button"
                              onClick={() =>
                                setOverridesMap((prev) => ({ ...prev, [p.key]: choice }))
                              }
                              className={`h-7 px-2 rounded-full text-[10px] font-mono uppercase ${
                                eff === choice
                                  ? choice === "revoke"
                                    ? "bg-[var(--accent)] text-white"
                                    : choice === "grant"
                                    ? "bg-[var(--success)] text-white"
                                    : "bg-[var(--surface-invert)] text-[var(--text-on-invert)]"
                                  : "border border-[var(--border)] text-[var(--text-secondary)]"
                              }`}
                            >
                              {choice}
                            </button>
                          ))}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        </div>
      </SlideDrawer>

      {/* Direct Account Provisioning Drawer */}
      <SlideDrawer
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Provision Staff Account"
      >
        <form onSubmit={handleCreateStaffDirect} className="space-y-4">
          <PhotoUploader
            value={newAvatar}
            onChange={setNewAvatar}
            folder="avatars"
            label="Profile Avatar (Optional)"
          />
          <div>
            <label className="label-tech block mb-1.5">Full Name</label>
            <input
              required
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              className="h-11 w-full px-3.5 rounded-[10px] border border-[var(--border-visible)] bg-[var(--surface-raised)] text-sm text-[var(--text-display)]"
            />
          </div>
          <div>
            <label className="label-tech block mb-1.5">Email Address</label>
            <input
              type="email"
              required
              value={newEmail}
              onChange={(e) => setNewEmail(e.target.value)}
              className="h-11 w-full px-3.5 rounded-[10px] border border-[var(--border-visible)] bg-[var(--surface-raised)] text-sm text-[var(--text-display)]"
            />
          </div>
          <PasswordStrengthField
            id="staff-initial-password"
            label="Initial Password"
            value={newPass}
            onChange={setNewPass}
            showConfirm={false}
            allowGenerate={true}
            emailContext={newEmail}
            nameContext={newName}
          />
          <div className="space-y-1.5">
            <div className="label-tech">Assigned Roles ({newRoleIds.length})</div>
            {staffRoles.map((r) => {
              const checked = newRoleIds.includes(r.id);
              return (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => toggleRoleId(r.id, newRoleIds, setNewRoleIds)}
                  className={`w-full px-3 py-2 rounded-[10px] border flex items-center justify-between text-xs ${
                    checked
                      ? "border-[var(--text-display)] bg-[var(--surface-raised)] font-medium text-[var(--text-display)]"
                      : "border-[var(--border)] text-[var(--text-primary)]"
                  }`}
                >
                  <span className="flex items-center gap-2">
                    <span
                      className="w-2.5 h-2.5 rounded-full"
                      style={{ backgroundColor: r.color }}
                    />
                    <span>{r.name}</span>
                  </span>
                  {checked && <Plus className="w-3.5 h-3.5 rotate-45 text-[var(--success)]" />}
                </button>
              );
            })}
          </div>
          <button type="submit" disabled={busy} className="nd-btn-primary w-full h-11">
            {busy ? "Creating..." : "Create Staff Account"}
          </button>
        </form>
      </SlideDrawer>

      <ConfirmDialog
        open={Boolean(revokeInviteTarget)}
        title={`Revoke invite for ${revokeInviteTarget?.name || ""}?`}
        description={`This invalidates the onboarding link sent to ${revokeInviteTarget?.email || "this recipient"} immediately.`}
        confirmLabel="Revoke Invite"
        variant="destructive"
        busy={busy}
        onConfirm={() =>
          revokeInviteTarget ? handleRevokeInvite(revokeInviteTarget.id) : undefined
        }
        onCancel={() => setRevokeInviteTarget(null)}
      />

      <ConfirmDialog
        open={Boolean(toggleUserTarget)}
        title={
          toggleUserTarget?.is_active
            ? `Suspend ${toggleUserTarget.name}?`
            : `Reactivate ${toggleUserTarget?.name || ""}?`
        }
        description={
          toggleUserTarget?.is_active
            ? `${toggleUserTarget.email} will be signed out and blocked from accessing operations until reactivated.`
            : `${toggleUserTarget?.email || "This staff account"} will regain access according to its assigned RBAC roles.`
        }
        confirmLabel={toggleUserTarget?.is_active ? "Suspend Account" : "Reactivate Account"}
        variant={toggleUserTarget?.is_active ? "destructive" : "primary"}
        busy={busy}
        onConfirm={() => (toggleUserTarget ? toggleUserActive(toggleUserTarget) : undefined)}
        onCancel={() => setToggleUserTarget(null)}
      />
    </AppShell>
  );
}
