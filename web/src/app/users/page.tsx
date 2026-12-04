"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Plus, Search, Shield } from "lucide-react";
import { AppShell } from "@/components/shell/AppShell";
import { ActionMenu } from "@/components/ui/ActionMenu";
import {
  PasswordStrengthField,
  isStrongPassword,
} from "@/components/ui/PasswordStrengthField";
import { PhotoUploader } from "@/components/ui/PhotoUploader";
import { PopoverSelect } from "@/components/ui/PopoverSelect";
import { SkeletonBox, SkeletonProvider } from "@/components/ui/Skeleton";
import { SlideDrawer } from "@/components/ui/SlideDrawer";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { useInfiniteScroll } from "@/hooks/useInfiniteScroll";
import {
  api,
  parseApiError,
  type ManagedUser,
  type PermissionDef,
  type RoleDef,
  type UserRoleName,
} from "@/lib/api";

const COARSE_ROLES: Array<{ value: UserRoleName; label: string }> = [
  { value: "super_admin", label: "Super Admin" },
  { value: "admin", label: "Operations Admin" },
  { value: "sales_manager", label: "Sales Manager" },
  { value: "salesman", label: "Sales Rep" },
  { value: "inventory_manager", label: "Inventory Manager" },
  { value: "inventory_user", label: "Warehouse Clerk" },
  { value: "purchasing_manager", label: "Procurement Manager" },
  { value: "viewer", label: "Read-Only Auditor" },
  { value: "customer", label: "Customer" },
];

export default function UsersRbacPage() {
  const [tab, setTab] = useState<"users" | "roles">("users");
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [search, setSearch] = useState("");
  const [roleFilter, setRoleFilter] = useState("");
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);

  const [users, setUsers] = useState<ManagedUser[]>([]);
  const [roles, setRoles] = useState<RoleDef[]>([]);
  const [permissions, setPermissions] = useState<PermissionDef[]>([]);

  const [createOpen, setCreateOpen] = useState(false);
  const [newName, setNewName] = useState("");
  const [newEmail, setNewEmail] = useState("");
  const [newPass, setNewPass] = useState("");
  const [newRole, setNewRole] = useState<UserRoleName>("viewer");
  const [newAvatar, setNewAvatar] = useState("");

  const [editUser, setEditUser] = useState<ManagedUser | null>(null);
  const [editRole, setEditRole] = useState<UserRoleName>("viewer");
  const [overridesMap, setOverridesMap] = useState<Record<string, "inherit" | "grant" | "revoke">>({});

  const [createRoleOpen, setCreateRoleOpen] = useState(false);
  const [customRoleName, setCustomRoleName] = useState("");
  const [customRoleDesc, setCustomRoleDesc] = useState("");
  const [customRolePerms, setCustomRolePerms] = useState<string[]>(["catalog.read"]);

  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");

  const fetchUsersPage = useCallback(
    async (pageNum: number, append: boolean) => {
      if (append) setLoadingMore(true);
      else setLoading(true);
      setError("");
      try {
        const res = await api.listUsers({
          page: pageNum,
          per_page: 15,
          search: search.trim() || undefined,
          role: roleFilter || undefined,
        });
        setUsers((prev) => (append ? [...prev, ...res.data] : res.data));
        setHasMore(Boolean(res.meta?.has_more));
        setPage(pageNum);
      } catch (err) {
        setError(parseApiError(err, "Unable to load users"));
      } finally {
        setLoading(false);
        setLoadingMore(false);
      }
    },
    [search, roleFilter]
  );

  useEffect(() => {
    fetchUsersPage(1, false);
  }, [fetchUsersPage]);

  const loadRbacMeta = useCallback(async () => {
    try {
      const [permRes, roleRes] = await Promise.all([api.listPermissions(), api.listRoles()]);
      setPermissions(permRes.data || []);
      setRoles(roleRes.data || []);
    } catch {
      // non-fatal if viewer only has users.read
    }
  }, []);

  useEffect(() => {
    loadRbacMeta();
  }, [loadRbacMeta]);

  const sentinelRef = useInfiniteScroll({
    hasMore: tab === "users" && hasMore,
    loading: loading || loadingMore,
    onLoadMore: () => fetchUsersPage(page + 1, true),
  });

  function openPermissionsDrawer(u: ManagedUser) {
    setEditUser(u);
    setEditRole(u.role);
    const map: Record<string, "inherit" | "grant" | "revoke"> = {};
    for (const p of permissions) map[p.key] = "inherit";
    for (const o of u.overrides || []) map[o.key] = o.effect;
    setOverridesMap(map);
  }

  async function saveUserPermissions() {
    if (!editUser) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const overrides = Object.entries(overridesMap)
        .filter(([, eff]) => eff !== "inherit")
        .map(([key, effect]) => ({ key, effect: effect as "grant" | "revoke" }));
      await api.updateUser(editUser.id, {
        role: editRole,
        permission_overrides: overrides,
      });
      setNotice(`[SAVED] Updated role & fine-grained permissions for ${editUser.email}`);
      setEditUser(null);
      await fetchUsersPage(1, false);
    } catch (err) {
      setError(parseApiError(err, "Failed to save RBAC overrides"));
    } finally {
      setBusy(false);
    }
  }

  async function handleCreateUser(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    if (!isStrongPassword(newPass, { email: newEmail, name: newName })) {
      setError(
        "Password must be 12–128 characters with uppercase, lowercase, number, and symbol, avoiding the user's name/email or common patterns."
      );
      return;
    }
    setBusy(true);
    try {
      const created = await api.createUser({
        name: newName.trim(),
        email: newEmail.trim(),
        password: newPass,
        role: newRole,
        avatar_url: newAvatar || undefined,
      });
      setCreateOpen(false);
      setNewName("");
      setNewEmail("");
      setNewPass("");
      setNewAvatar("");
      setNotice(`[CREATED] Account ${created.email}`);
      await fetchUsersPage(1, false);
    } catch (err) {
      setError(parseApiError(err, "Failed to create user"));
    } finally {
      setBusy(false);
    }
  }

  async function toggleUserActive(u: ManagedUser) {
    setBusy(true);
    setError("");
    try {
      await api.updateUser(u.id, { is_active: !u.is_active });
      setNotice(`[SAVED] ${u.email} ${u.is_active ? "suspended" : "reactivated"}`);
      await fetchUsersPage(1, false);
    } catch (err) {
      setError(parseApiError(err, "Unable to update user status"));
    } finally {
      setBusy(false);
    }
  }

  async function handleCreateRole(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const created = await api.createRole({
        name: customRoleName.trim(),
        description: customRoleDesc.trim(),
        permissions: customRolePerms,
      });
      setCreateRoleOpen(false);
      setCustomRoleName("");
      setCustomRoleDesc("");
      setNotice(`[CREATED] Custom role ${created.name}`);
      await loadRbacMeta();
    } catch (err) {
      setError(parseApiError(err, "Unable to create custom role"));
    } finally {
      setBusy(false);
    }
  }

  const groupedPerms = permissions.reduce<Record<string, PermissionDef[]>>((acc, p) => {
    acc[p.group] = acc[p.group] || [];
    acc[p.group].push(p);
    return acc;
  }, {});

  return (
    <AppShell
      title="Users & RBAC"
      subtitle="Coarse system roles, custom RBAC profiles, and fine-grained per-user grant or revoke overrides"
    >
      <SkeletonProvider loading={loading && users.length === 0}>
        <div className="space-y-6">
          {notice && (
            <div className="py-2.5 border-b border-[var(--success)]/40 text-xs font-mono text-[var(--success)]">
              {notice}
            </div>
          )}
          {error && (
            <div className="py-2.5 border-b border-[var(--accent)]/40 text-xs font-mono text-[var(--accent)]">
              [ERROR: {error}]
            </div>
          )}

          {/* Controls */}
          <div className="flex flex-wrap items-center justify-between gap-3 py-2 border-b border-[var(--border)]">
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setTab("users")}
                className={`h-10 px-4 rounded-full text-xs font-mono uppercase tracking-[0.06em] ${
                  tab === "users"
                    ? "bg-[var(--surface-invert)] text-[var(--text-on-invert)]"
                    : "border border-[var(--border-visible)] text-[var(--text-secondary)]"
                }`}
              >
                Users Directory
              </button>
              <button
                type="button"
                onClick={() => setTab("roles")}
                className={`h-10 px-4 rounded-full text-xs font-mono uppercase tracking-[0.06em] ${
                  tab === "roles"
                    ? "bg-[var(--surface-invert)] text-[var(--text-on-invert)]"
                    : "border border-[var(--border-visible)] text-[var(--text-secondary)]"
                }`}
              >
                Roles & Matrix ({roles.length})
              </button>
            </div>

            {tab === "users" ? (
              <div className="flex flex-wrap items-center gap-2">
                <div className="relative w-48">
                  <Search className="w-4 h-4 text-[var(--text-secondary)] absolute left-3 top-3" />
                  <input
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Search user..."
                    className="h-10 w-full pl-9 pr-3 rounded-full border border-[var(--border-visible)] bg-transparent text-xs text-[var(--text-display)]"
                  />
                </div>
                <PopoverSelect
                  value={roleFilter}
                  onChange={setRoleFilter}
                  className="w-40"
                  options={[{ value: "", label: "All Roles" }, ...COARSE_ROLES]}
                />
                <button
                  type="button"
                  onClick={() => setCreateOpen(true)}
                  className="nd-btn-primary h-10 px-4"
                >
                  <Plus className="w-4 h-4" /> Add User
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setCreateRoleOpen(true)}
                className="nd-btn-primary h-10 px-4"
              >
                <Plus className="w-4 h-4" /> Create Custom Role
              </button>
            )}
          </div>

          {tab === "users" ? (
            <SkeletonBox className="divide-y divide-[var(--border)]">
              {users.map((u) => (
                <div
                  key={u.id}
                  className="py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="flex items-center gap-3.5 min-w-0">
                    {u.avatar_url ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={u.avatar_url}
                        alt={u.name}
                        loading="lazy"
                        className="w-10 h-10 rounded-full object-cover border border-[var(--border-visible)] shrink-0"
                      />
                    ) : (
                      <span className="w-10 h-10 rounded-full border border-[var(--border-visible)] flex items-center justify-center text-xs font-mono font-bold text-[var(--text-display)] shrink-0">
                        {u.name.slice(0, 2).toUpperCase()}
                      </span>
                    )}
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-medium text-[var(--text-display)] truncate">
                          {u.name}
                        </span>
                        <StatusBadge value={u.role} />
                        {!u.is_active && <StatusBadge value="inactive" label="Suspended" />}
                      </div>
                      <div className="text-xs font-mono text-[var(--text-secondary)] truncate">
                        {u.email} · {u.permissions.length} permission{u.permissions.length === 1 ? "" : "s"}
                        {(u.overrides?.length ?? 0) > 0 && ` · ${u.overrides.length} override${u.overrides.length === 1 ? "" : "s"}`}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => openPermissionsDrawer(u)}
                      className="nd-btn-secondary h-9 min-h-[36px] px-3 text-[11px]"
                    >
                      <Shield className="w-3.5 h-3.5" /> Permissions
                    </button>
                    <ActionMenu
                      label={`Actions for ${u.email}`}
                      items={[
                        { label: "Edit Role & Overrides", onSelect: () => openPermissionsDrawer(u) },
                        {
                          label: u.is_active ? "Suspend Account" : "Reactivate Account",
                          tone: u.is_active ? "danger" : "default",
                          onSelect: () => toggleUserActive(u),
                        },
                      ]}
                    />
                  </div>
                </div>
              ))}
              <div ref={sentinelRef} className="py-4 text-center text-xs font-mono text-[var(--text-secondary)]">
                {loadingMore ? "[LOADING MORE USERS...]" : hasMore ? "Scroll for more" : ""}
              </div>
            </SkeletonBox>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {roles.map((r) => (
                <div key={r.id} className="nd-card p-5 space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="text-base font-medium text-[var(--text-display)]">
                        {r.name}
                      </div>
                      <div className="text-[11px] font-mono text-[var(--text-secondary)]">
                        {r.slug} · {r.is_system ? "System Role" : "Custom Role"}
                      </div>
                    </div>
                    <span className="text-xs font-mono font-bold tabular-nums text-[var(--text-display)]">
                      {r.permissions.length} perms
                    </span>
                  </div>
                  {r.description && (
                    <p className="text-xs text-[var(--text-secondary)]">{r.description}</p>
                  )}
                  <div className="flex flex-wrap gap-1 pt-1">
                    {r.permissions.slice(0, 8).map((p) => (
                      <span
                        key={p}
                        className="px-2 py-0.5 rounded border border-[var(--border)] text-[10px] font-mono text-[var(--text-secondary)]"
                      >
                        {p}
                      </span>
                    ))}
                    {r.permissions.length > 8 && (
                      <span className="px-2 py-0.5 text-[10px] font-mono text-[var(--text-disabled)]">
                        +{r.permissions.length - 8} more
                      </span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </SkeletonProvider>

      {/* Fine-Grained Permission Overrides Drawer */}
      <SlideDrawer
        open={Boolean(editUser)}
        onClose={() => setEditUser(null)}
        title={`Access Control · ${editUser?.name || ""}`}
        subtitle={editUser?.email}
        footer={
          <button
            type="button"
            disabled={busy}
            onClick={saveUserPermissions}
            className="nd-btn-primary w-full h-11"
          >
            {busy ? "Saving..." : "Save Role & Permission Overrides"}
          </button>
        }
      >
        <div className="space-y-5">
          <div>
            <label className="label-tech block mb-1.5">Coarse System Role</label>
            <PopoverSelect
              value={editRole}
              onChange={(v) => setEditRole(v as UserRoleName)}
              options={COARSE_ROLES}
            />
          </div>

          <div className="space-y-4">
            <div className="label-tech">Fine-Grained Permission Overrides</div>
            {Object.entries(groupedPerms).map(([grp, list]) => (
              <div key={grp} className="space-y-2 border-t border-[var(--border)] pt-3">
                <div className="text-[10px] font-mono uppercase tracking-[0.08em] text-[var(--text-display)]">
                  {grp}
                </div>
                <div className="space-y-2">
                  {list.map((perm) => {
                    const state = overridesMap[perm.key] || "inherit";
                    return (
                      <div
                        key={perm.key}
                        className="flex items-center justify-between gap-2 text-xs"
                      >
                        <div className="min-w-0">
                          <div className="text-[var(--text-primary)] truncate">{perm.label}</div>
                          <div className="text-[10px] font-mono text-[var(--text-disabled)]">
                            {perm.key}
                          </div>
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          {(["inherit", "grant", "revoke"] as const).map((eff) => (
                            <button
                              key={eff}
                              type="button"
                              onClick={() =>
                                setOverridesMap((prev) => ({ ...prev, [perm.key]: eff }))
                              }
                              className={`h-7 px-2 rounded text-[10px] font-mono uppercase border ${
                                state === eff
                                  ? eff === "revoke"
                                    ? "border-[var(--accent)] bg-[var(--accent-subtle)] text-[var(--accent)]"
                                    : eff === "grant"
                                    ? "border-[var(--success)] bg-[var(--success)]/15 text-[var(--success)]"
                                    : "border-[var(--surface-invert)] bg-[var(--surface-invert)] text-[var(--text-on-invert)]"
                                  : "border-[var(--border)] text-[var(--text-secondary)]"
                              }`}
                            >
                              {eff}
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

      {/* Add User Drawer */}
      <SlideDrawer
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Provision User Account"
        subtitle="Create Staff or Customer Credentials"
      >
        <form onSubmit={handleCreateUser} className="space-y-4">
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
            id="user-initial-password"
            label="Initial Password"
            value={newPass}
            onChange={setNewPass}
            showConfirm={false}
            allowGenerate={true}
            emailContext={newEmail}
            nameContext={newName}
          />
          <div>
            <label className="label-tech block mb-1.5">Assigned Role</label>
            <PopoverSelect
              value={newRole}
              onChange={(v) => setNewRole(v as UserRoleName)}
              options={COARSE_ROLES}
            />
          </div>
          <button type="submit" disabled={busy} className="nd-btn-primary w-full h-11">
            {busy ? "Creating..." : "Create User Account"}
          </button>
        </form>
      </SlideDrawer>

      {/* Create Custom Role Drawer */}
      <SlideDrawer
        open={createRoleOpen}
        onClose={() => setCreateRoleOpen(false)}
        title="New Custom Role"
        subtitle="Define Reusable Fine-Grained Permission Bundle"
      >
        <form onSubmit={handleCreateRole} className="space-y-4">
          <div>
            <label className="label-tech block mb-1.5">Role Name</label>
            <input
              required
              value={customRoleName}
              onChange={(e) => setCustomRoleName(e.target.value)}
              placeholder="Warehouse Compliance Lead"
              className="h-11 w-full px-3.5 rounded-[10px] border border-[var(--border-visible)] bg-[var(--surface-raised)] text-sm text-[var(--text-display)]"
            />
          </div>
          <div>
            <label className="label-tech block mb-1.5">Description</label>
            <input
              value={customRoleDesc}
              onChange={(e) => setCustomRoleDesc(e.target.value)}
              className="h-11 w-full px-3.5 rounded-[10px] border border-[var(--border-visible)] bg-[var(--surface-raised)] text-sm text-[var(--text-display)]"
            />
          </div>
          <div className="space-y-2">
            <div className="label-tech">Select Permissions ({customRolePerms.length})</div>
            <div className="max-h-60 overflow-y-auto border border-[var(--border)] rounded-[10px] p-3 space-y-1.5">
              {permissions.map((p) => {
                const checked = customRolePerms.includes(p.key);
                return (
                  <button
                    key={p.key}
                    type="button"
                    onClick={() =>
                      setCustomRolePerms((prev) =>
                        prev.includes(p.key) ? prev.filter((k) => k !== p.key) : [...prev, p.key]
                      )
                    }
                    className={`w-full px-2.5 py-1.5 rounded text-left text-xs flex items-center justify-between ${
                      checked
                        ? "bg-[var(--surface-invert)] text-[var(--text-on-invert)]"
                        : "text-[var(--text-primary)] hover:bg-[var(--surface-raised)]"
                    }`}
                  >
                    <span>{p.label}</span>
                    <span className="font-mono text-[10px] opacity-75">{p.key}</span>
                  </button>
                );
              })}
            </div>
          </div>
          <button type="submit" disabled={busy} className="nd-btn-primary w-full h-11">
            {busy ? "Creating..." : "Create Custom Role"}
          </button>
        </form>
      </SlideDrawer>
    </AppShell>
  );
}
