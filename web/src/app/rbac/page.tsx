"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Lock, Plus, Search, ShieldCheck, Trash2, UserPlus, X } from "lucide-react";
import { AppShell } from "@/components/shell/AppShell";
import { SkeletonBox, SkeletonProvider } from "@/components/ui/Skeleton";
import { SlideDrawer } from "@/components/ui/SlideDrawer";
import { ToggleSwitch } from "@/components/ui/ToggleSwitch";
import { acquireScrollLock, releaseScrollLock } from "@/lib/scrollLock";
import {
  api,
  parseApiError,
  type ManagedUser,
  type PermissionDef,
  type RoleDef,
} from "@/lib/api";

const ROLE_COLORS = [
  "#F43F5E",
  "#EC4899",
  "#D946EF",
  "#A855F7",
  "#8B5CF6",
  "#6366F1",
  "#2563EB",
  "#0EA5E9",
  "#06B6D4",
  "#14B8A6",
  "#10B981",
  "#22C55E",
  "#65A30D",
  "#CA8A04",
  "#EA580C",
  "#D71921",
];

type RoleTab = "display" | "permissions" | "members";

function getInitials(name: string): string {
  return name
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() || "")
    .join("");
}

export default function RbacPage() {
  const [loading, setLoading] = useState(true);
  const [roles, setRoles] = useState<RoleDef[]>([]);
  const [permissions, setPermissions] = useState<PermissionDef[]>([]);
  const [allUsers, setAllUsers] = useState<ManagedUser[]>([]);

  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [tab, setTab] = useState<RoleTab>("permissions");

  // Draft state for selected role
  const [draftName, setDraftName] = useState("");
  const [draftDesc, setDraftDesc] = useState("");
  const [draftColor, setDraftColor] = useState("#2563EB");
  const [draftPerms, setDraftPerms] = useState<string[]>([]);
  const [memberSearch, setMemberSearch] = useState("");

  // Create Role Modal
  const [createOpen, setCreateOpen] = useState(false);
  const [newName, setNewName] = useState("");
  const [newDesc, setNewDesc] = useState("");
  const [newColor, setNewColor] = useState("#A855F7");

  // Add Member Drawer
  const [addMemberOpen, setAddMemberOpen] = useState(false);
  const [candidateSearch, setCandidateSearch] = useState("");

  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");

  const loadData = useCallback(async (keepRoleId?: number) => {
    setLoading(true);
    setError("");
    try {
      const [rolesRes, permsRes, usersRes] = await Promise.all([
        api.listRoles(),
        api.listPermissions(),
        api.listUsers({ per_page: 100 }),
      ]);
      setRoles(rolesRes.data);
      setPermissions(permsRes.data);
      setAllUsers(usersRes.data);

      const targetId =
        keepRoleId ??
        rolesRes.data[0]?.id ??
        null;
      setSelectedId(targetId);
    } catch (err) {
      setError(parseApiError(err, "Unable to load RBAC matrix"));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  useEffect(() => {
    if (!createOpen) return;
    acquireScrollLock();
    return () => releaseScrollLock();
  }, [createOpen]);

  const selectedRole = useMemo(
    () => roles.find((r) => r.id === selectedId) ?? roles[0] ?? null,
    [roles, selectedId]
  );

  useEffect(() => {
    if (!selectedRole) return;
    setDraftName(selectedRole.name);
    setDraftDesc(selectedRole.description || "");
    setDraftColor(selectedRole.color || "#2563EB");
    setDraftPerms([...selectedRole.permissions]);
  }, [selectedRole]);

  const hasChanges = useMemo(() => {
    if (!selectedRole) return false;
    const origPerms = [...selectedRole.permissions].sort().join(",");
    const curPerms = [...draftPerms].sort().join(",");
    return (
      draftName !== selectedRole.name ||
      draftDesc !== (selectedRole.description || "") ||
      draftColor !== (selectedRole.color || "#2563EB") ||
      (!selectedRole.is_system && origPerms !== curPerms)
    );
  }, [selectedRole, draftName, draftDesc, draftColor, draftPerms]);

  const permsByGroup = useMemo(() => {
    const grouped: Record<string, PermissionDef[]> = {};
    for (const p of permissions) {
      if (!grouped[p.group]) grouped[p.group] = [];
      grouped[p.group].push(p);
    }
    return grouped;
  }, [permissions]);

  const filteredMembers = useMemo(() => {
    const members = selectedRole?.members ?? [];
    const q = memberSearch.trim().toLowerCase();
    if (!q) return members;
    return members.filter(
      (m) => m.name.toLowerCase().includes(q) || m.email.toLowerCase().includes(q)
    );
  }, [selectedRole, memberSearch]);

  const nonMemberCandidates = useMemo(() => {
    const existingIds = new Set((selectedRole?.members ?? []).map((m) => m.id));
    const q = candidateSearch.trim().toLowerCase();
    return allUsers
      .filter((u) => !existingIds.has(u.id))
      .filter(
        (u) => !q || u.name.toLowerCase().includes(q) || u.email.toLowerCase().includes(q)
      );
  }, [allUsers, selectedRole, candidateSearch]);

  async function handleSaveChanges() {
    if (!selectedRole) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const updated = await api.updateRole(selectedRole.id, {
        ...(selectedRole.is_system ? {} : { name: draftName.trim(), permissions: draftPerms }),
        description: draftDesc.trim() || null,
        color: draftColor,
      });
      setRoles((prev) => prev.map((r) => (r.id === updated.id ? updated : r)));
      setNotice(`[SAVED] Updated role "${updated.name}".`);
    } catch (err) {
      setError(parseApiError(err, "Unable to save role changes"));
    } finally {
      setBusy(false);
    }
  }

  async function handleCreateRole(e: React.FormEvent) {
    e.preventDefault();
    if (!newName.trim()) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const created = await api.createRole({
        name: newName.trim(),
        description: newDesc.trim() || undefined,
        color: newColor,
        permissions: [],
      });
      setRoles((prev) => [...prev, created]);
      setSelectedId(created.id);
      setTab("permissions");
      setCreateOpen(false);
      setNewName("");
      setNewDesc("");
      setNotice(`[CREATED] Custom role "${created.name}". Now toggle permissions and save.`);
    } catch (err) {
      setError(parseApiError(err, "Unable to create role"));
    } finally {
      setBusy(false);
    }
  }

  async function handleDeleteRole() {
    if (!selectedRole || selectedRole.is_system) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await api.deleteRole(selectedRole.id);
      const remaining = roles.filter((r) => r.id !== selectedRole.id);
      setRoles(remaining);
      setSelectedId(remaining[0]?.id ?? null);
      setNotice(`[DELETED] Removed custom role "${selectedRole.name}".`);
    } catch (err) {
      setError(parseApiError(err, "Unable to delete role"));
    } finally {
      setBusy(false);
    }
  }

  async function handleAddMember(userId: number) {
    if (!selectedRole) return;
    setBusy(true);
    setError("");
    try {
      const updated = await api.addRoleMember(selectedRole.id, userId);
      setRoles((prev) => prev.map((r) => (r.id === updated.id ? updated : r)));
      setAddMemberOpen(false);
      setNotice(`[UPDATED] Member added to "${selectedRole.name}".`);
    } catch (err) {
      setError(parseApiError(err, "Unable to add member"));
    } finally {
      setBusy(false);
    }
  }

  async function handleRemoveMember(userId: number) {
    if (!selectedRole) return;
    setBusy(true);
    setError("");
    try {
      const updated = await api.removeRoleMember(selectedRole.id, userId);
      setRoles((prev) => prev.map((r) => (r.id === updated.id ? updated : r)));
      setNotice(`[UPDATED] Member removed from "${selectedRole.name}".`);
    } catch (err) {
      setError(parseApiError(err, "Unable to remove member"));
    } finally {
      setBusy(false);
    }
  }

  function togglePerm(key: string) {
    if (!selectedRole || selectedRole.is_system) return;
    setDraftPerms((prev) =>
      prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key]
    );
  }

  return (
    <AppShell title="Roles & Permissions">
      <SkeletonProvider loading={loading && roles.length === 0}>
        <div className="space-y-6">
          {/* Top Save Action & Policy Notice */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="inline-flex items-center gap-2 text-xs font-mono text-[var(--text-secondary)]">
              <ShieldCheck className="w-4 h-4 text-[var(--success)]" />
              <span>Open Policy Agent (OPA) Multi-Role RBAC Matrix</span>
            </div>
            <div className="flex items-center gap-2">
              {selectedRole && !selectedRole.is_system && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleDeleteRole}
                  className="nd-btn-destructive h-10 px-4 text-xs"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Delete Role
                </button>
              )}
              <button
                type="button"
                disabled={busy || !hasChanges}
                onClick={handleSaveChanges}
                className="nd-btn-primary h-10 px-5 text-xs disabled:opacity-45 disabled:cursor-not-allowed"
              >
                {busy ? "Saving..." : "Save changes"}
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

          {/* Split Master-Detail Grid matching reference screenshots */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* Left Sidebar: ROLES List */}
            <SkeletonBox className="lg:col-span-4 xl:col-span-3 nd-card p-4 space-y-3">
              <div className="flex items-center justify-between px-1">
                <span className="label-tech">ROLES</span>
                <span className="text-xs font-mono text-[var(--text-secondary)]">
                  {roles.length}
                </span>
              </div>

              <div className="space-y-1">
                {roles.map((r) => {
                  const active = r.id === selectedRole?.id;
                  return (
                    <button
                      key={r.id}
                      type="button"
                      onClick={() => {
                        setSelectedId(r.id);
                        setNotice("");
                        setError("");
                      }}
                      className={`w-full px-3 py-2.5 rounded-[10px] flex items-center justify-between gap-2 text-left transition-colors ${
                        active
                          ? "bg-[var(--surface-raised)] border border-[var(--border-visible)] text-[var(--text-display)] font-medium"
                          : "border border-transparent text-[var(--text-primary)] hover:bg-[var(--surface-raised)]/60"
                      }`}
                    >
                      <span className="flex items-center gap-2.5 min-w-0">
                        <span
                          className="w-2.5 h-2.5 rounded-full shrink-0"
                          style={{ backgroundColor: r.color || "#2563EB" }}
                        />
                        <span className="text-xs truncate">{r.name}</span>
                      </span>
                      <span className="text-[11px] font-mono text-[var(--text-secondary)] tabular-nums shrink-0">
                        {r.members_count ?? r.members?.length ?? 0}
                      </span>
                    </button>
                  );
                })}
              </div>

              <div className="pt-2 border-t border-[var(--border)]">
                <button
                  type="button"
                  onClick={() => {
                    setError("");
                    setCreateOpen(true);
                  }}
                  className="w-full h-10 rounded-[10px] border border-[var(--border-visible)] text-xs font-mono uppercase tracking-[0.06em] text-[var(--text-display)] hover:border-[var(--text-display)] hover:bg-[var(--surface-raised)] transition-colors inline-flex items-center justify-center gap-1.5"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Create role
                </button>
              </div>
            </SkeletonBox>

            {/* Right Detail Panel: EDIT ROLE */}
            <SkeletonBox className="lg:col-span-8 xl:col-span-9 nd-card p-5 sm:p-6 space-y-5">
              {!selectedRole ? (
                <div className="py-16 text-center text-xs font-mono text-[var(--text-secondary)]">
                  Select a role on the left to inspect or customize it.
                </div>
              ) : (
                <>
                  {/* Role Identity Header */}
                  <div className="flex flex-wrap items-center justify-between gap-4">
                    <div className="flex items-center gap-3.5">
                      <div
                        className="w-11 h-11 rounded-[10px] text-white font-doto font-bold text-lg flex items-center justify-center shrink-0"
                        style={{ backgroundColor: draftColor || "#2563EB" }}
                      >
                        {draftName?.[0]?.toUpperCase() || "R"}
                      </div>
                      <div>
                        <div className="label-tech flex items-center gap-2">
                          <span>EDIT ROLE</span>
                          {selectedRole.is_system && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full border border-[var(--border-visible)] text-[10px] text-[var(--text-secondary)]">
                              <Lock className="w-2.5 h-2.5" />
                              SYSTEM ROLE
                            </span>
                          )}
                        </div>
                        <h2 className="text-xl font-medium text-[var(--text-display)] tracking-[-0.02em]">
                          {selectedRole.name}
                        </h2>
                        <div className="text-xs font-mono text-[var(--text-secondary)]">
                          {selectedRole.members_count ?? selectedRole.members?.length ?? 0} members ·{" "}
                          {draftPerms.length} of {permissions.length} permissions granted
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Underlined Sub-Tabs: Display | Permissions | Members */}
                  <div className="flex gap-6 border-b border-[var(--border)]">
                    {(["display", "permissions", "members"] as RoleTab[]).map((t) => {
                      const active = tab === t;
                      return (
                        <button
                          key={t}
                          type="button"
                          onClick={() => setTab(t)}
                          className={`pb-3 text-xs font-mono uppercase tracking-[0.08em] border-b-2 transition-colors ${
                            active
                              ? "border-[var(--text-display)] text-[var(--text-display)] font-semibold"
                              : "border-transparent text-[var(--text-secondary)] hover:text-[var(--text-display)]"
                          }`}
                        >
                          {t}
                        </button>
                      );
                    })}
                  </div>

                  {/* TAB 1: DISPLAY */}
                  {tab === "display" && (
                    <div className="space-y-5 pt-1">
                      <div>
                        <label className="label-tech block mb-1.5">Role Name</label>
                        <input
                          value={draftName}
                          disabled={selectedRole.is_system}
                          onChange={(e) => setDraftName(e.target.value)}
                          className="h-11 w-full px-3.5 rounded-[10px] border border-[var(--border-visible)] bg-[var(--surface-raised)] text-sm text-[var(--text-display)] disabled:opacity-60"
                        />
                        {selectedRole.is_system && (
                          <p className="mt-1 text-[11px] font-mono text-[var(--text-secondary)]">
                            System role identifiers are fixed and cannot be renamed.
                          </p>
                        )}
                      </div>

                      <div>
                        <label className="label-tech block mb-1.5">Description</label>
                        <input
                          value={draftDesc}
                          onChange={(e) => setDraftDesc(e.target.value)}
                          placeholder="Brief summary of responsibilities..."
                          className="h-11 w-full px-3.5 rounded-[10px] border border-[var(--border-visible)] bg-[var(--surface-raised)] text-sm text-[var(--text-display)]"
                        />
                      </div>

                      <div>
                        <label className="label-tech block mb-2">Role Color</label>
                        <div className="flex flex-wrap gap-2.5 max-w-md">
                          {ROLE_COLORS.map((hex) => {
                            const selected = draftColor.toUpperCase() === hex.toUpperCase();
                            return (
                              <button
                                key={hex}
                                type="button"
                                aria-label={`Select color ${hex}`}
                                onClick={() => setDraftColor(hex)}
                                className={`w-8 h-8 rounded-full transition-transform ${
                                  selected
                                    ? "scale-110 ring-2 ring-[var(--text-display)] ring-offset-2 ring-offset-[var(--surface)]"
                                    : "hover:scale-105"
                                }`}
                                style={{ backgroundColor: hex }}
                              />
                            );
                          })}
                        </div>
                      </div>

                      <div>
                        <label className="label-tech block mb-2">Preview</label>
                        <div className="p-4 rounded-[12px] border border-[var(--border)] bg-[var(--surface-raised)]/60 flex items-center gap-3.5">
                          <div
                            className="w-10 h-10 rounded-[10px] text-white font-doto font-bold text-base flex items-center justify-center shrink-0"
                            style={{ backgroundColor: draftColor }}
                          >
                            {draftName?.[0]?.toUpperCase() || "R"}
                          </div>
                          <div>
                            <div className="text-sm font-medium text-[var(--text-display)]">
                              {draftName || "Role Name"}
                            </div>
                            <div className="text-xs text-[var(--text-secondary)]">
                              {draftDesc || "No description"}
                            </div>
                          </div>
                        </div>
                      </div>
                    </div>
                  )}

                  {/* TAB 2: PERMISSIONS */}
                  {tab === "permissions" && (
                    <div className="space-y-4 pt-1">
                      {selectedRole.is_system && (
                        <div className="px-4 py-3 rounded-[10px] border border-[var(--border-visible)] bg-[var(--surface-raised)] text-xs text-[var(--text-secondary)] flex items-center gap-2">
                          <Lock className="w-3.5 h-3.5 shrink-0 text-[var(--text-display)]" />
                          <span>
                            This is a system role — its permissions are fixed. You can still change its display color and members.
                          </span>
                        </div>
                      )}

                      <div className="px-4 py-2.5 rounded-[10px] border border-[var(--border)] bg-[var(--surface-raised)]/40 flex items-center justify-between text-xs font-mono">
                        <span className="text-[var(--text-primary)]">
                          {draftPerms.length} / {permissions.length} permissions granted
                        </span>
                        <span className="text-[var(--text-secondary)]">
                          Multi-role union via OPA
                        </span>
                      </div>

                      <div className="space-y-5">
                        {Object.entries(permsByGroup).map(([group, groupPerms]) => {
                          const groupGranted = groupPerms.filter((p) =>
                            draftPerms.includes(p.key)
                          ).length;
                          return (
                            <div key={group} className="space-y-2">
                              <div className="flex items-center justify-between px-1">
                                <span className="label-tech uppercase">
                                  {group} ACCESS{" "}
                                  <span className="text-[var(--text-secondary)] ml-1">
                                    {groupGranted}/{groupPerms.length}
                                  </span>
                                </span>
                              </div>
                              <div className="rounded-[12px] border border-[var(--border)] divide-y divide-[var(--border)] overflow-hidden">
                                {groupPerms.map((p) => {
                                  const checked = draftPerms.includes(p.key);
                                  return (
                                    <div
                                      key={p.key}
                                      className="p-4 flex items-center gap-4 bg-[var(--surface)]"
                                    >
                                      <ToggleSwitch
                                        checked={checked}
                                        disabled={selectedRole.is_system}
                                        onChange={() => togglePerm(p.key)}
                                      />
                                      <div className="min-w-0 flex-1">
                                        <div className="text-sm font-medium text-[var(--text-display)]">
                                          {p.label}
                                        </div>
                                        {p.description && (
                                          <div className="text-xs text-[var(--text-secondary)] mt-0.5">
                                            {p.description}
                                          </div>
                                        )}
                                        <div className="text-[11px] font-mono text-[var(--text-disabled)] mt-1">
                                          {p.key}
                                        </div>
                                      </div>
                                    </div>
                                  );
                                })}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* TAB 3: MEMBERS */}
                  {tab === "members" && (
                    <div className="space-y-4 pt-1">
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <span className="text-xs font-mono text-[var(--text-secondary)]">
                          {selectedRole.members?.length ?? 0} member(s) hold this role.
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            setCandidateSearch("");
                            setAddMemberOpen(true);
                          }}
                          className="nd-btn-secondary h-9 px-3.5 text-xs gap-1.5"
                        >
                          <UserPlus className="w-3.5 h-3.5" />
                          Add member
                        </button>
                      </div>

                      <div>
                        <label className="label-tech block mb-1.5">Search Members</label>
                        <div className="relative">
                          <Search className="w-4 h-4 text-[var(--text-secondary)] absolute left-3.5 top-3.5" />
                          <input
                            value={memberSearch}
                            onChange={(e) => setMemberSearch(e.target.value)}
                            placeholder="Search by name or email..."
                            className="h-11 w-full pl-10 pr-3.5 rounded-[10px] border border-[var(--border-visible)] bg-[var(--surface-raised)] text-sm text-[var(--text-display)]"
                          />
                        </div>
                      </div>

                      <div className="rounded-[12px] border border-[var(--border)] divide-y divide-[var(--border)]">
                        {filteredMembers.length === 0 ? (
                          <div className="py-10 text-center text-xs font-mono text-[var(--text-secondary)]">
                            No members match this role filter.
                          </div>
                        ) : (
                          filteredMembers.map((m) => (
                            <div
                              key={m.id}
                              className="px-4 py-3 flex items-center justify-between gap-3"
                            >
                              <div className="flex items-center gap-3 min-w-0">
                                <span
                                  className="w-8 h-8 rounded-full text-white text-[11px] font-mono font-bold flex items-center justify-center shrink-0"
                                  style={{ backgroundColor: selectedRole.color || "#2563EB" }}
                                >
                                  {getInitials(m.name)}
                                </span>
                                <div className="min-w-0">
                                  <div className="text-sm font-medium text-[var(--text-display)] truncate">
                                    {m.name}
                                  </div>
                                  <div className="text-xs font-mono text-[var(--text-secondary)] truncate">
                                    {m.email}
                                  </div>
                                </div>
                              </div>
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => handleRemoveMember(m.id)}
                                className="text-xs font-mono text-[var(--accent)] hover:underline px-2 py-1 shrink-0"
                              >
                                Remove
                              </button>
                            </div>
                          ))
                        )}
                      </div>
                    </div>
                  )}
                </>
              )}
            </SkeletonBox>
          </div>
        </div>
      </SkeletonProvider>

      {/* Create Role Modal (Screenshot 5 layout) */}
      {createOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Create a new role"
        >
          <div
            className="fixed inset-0 bg-black/60 backdrop-blur-xs touch-none"
            onClick={() => setCreateOpen(false)}
          />
          <form
            onSubmit={handleCreateRole}
            className="relative z-10 w-full max-w-md rounded-[16px] border border-[var(--border-visible)] bg-[var(--surface)] p-6 space-y-4 overscroll-contain anim-popover-in"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="label-tech">ROLES &amp; PERMISSIONS</div>
                <h2 className="text-lg font-medium text-[var(--text-display)] mt-0.5">
                  Create a new role
                </h2>
                <p className="text-xs text-[var(--text-secondary)] mt-0.5">
                  Choose the display color first, then customize permissions after creating.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setCreateOpen(false)}
                aria-label="Close modal"
                className="h-8 w-8 rounded-full border border-[var(--border)] flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-display)]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div>
              <label className="label-tech block mb-1.5">Role Name</label>
              <input
                required
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="e.g. Store Compliance Lead"
                className="h-11 w-full px-3.5 rounded-[10px] border border-[var(--border-visible)] bg-[var(--surface-raised)] text-sm text-[var(--text-display)]"
              />
            </div>

            <div>
              <label className="label-tech block mb-1.5">Description</label>
              <input
                value={newDesc}
                onChange={(e) => setNewDesc(e.target.value)}
                placeholder="Optional summary"
                className="h-11 w-full px-3.5 rounded-[10px] border border-[var(--border-visible)] bg-[var(--surface-raised)] text-sm text-[var(--text-display)]"
              />
            </div>

            <div>
              <label className="label-tech block mb-2">Role Color</label>
              <div className="flex flex-wrap gap-2">
                {ROLE_COLORS.map((hex) => {
                  const active = newColor.toUpperCase() === hex.toUpperCase();
                  return (
                    <button
                      key={hex}
                      type="button"
                      onClick={() => setNewColor(hex)}
                      aria-label={`Pick color ${hex}`}
                      className={`w-7 h-7 rounded-full transition-transform ${
                        active
                          ? "scale-110 ring-2 ring-[var(--text-display)] ring-offset-2 ring-offset-[var(--surface)]"
                          : "hover:scale-105"
                      }`}
                      style={{ backgroundColor: hex }}
                    />
                  );
                })}
              </div>
            </div>

            <div className="pt-2 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setCreateOpen(false)}
                className="nd-btn-secondary h-10 px-4 text-xs"
              >
                Cancel
              </button>
              <button type="submit" disabled={busy} className="nd-btn-primary h-10 px-5 text-xs">
                {busy ? "Creating..." : "Create role"}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Add Member Drawer */}
      <SlideDrawer
        open={addMemberOpen}
        onClose={() => setAddMemberOpen(false)}
        title={`Add Member to ${selectedRole?.name || "Role"}`}
      >
        <div className="space-y-4">
          <div className="relative">
            <Search className="w-4 h-4 text-[var(--text-secondary)] absolute left-3.5 top-3.5" />
            <input
              value={candidateSearch}
              onChange={(e) => setCandidateSearch(e.target.value)}
              placeholder="Search users by name or email..."
              className="h-11 w-full pl-10 pr-3.5 rounded-[10px] border border-[var(--border-visible)] bg-[var(--surface-raised)] text-sm text-[var(--text-display)]"
            />
          </div>

          <div className="divide-y divide-[var(--border)] border border-[var(--border)] rounded-[12px]">
            {nonMemberCandidates.length === 0 ? (
              <div className="py-8 text-center text-xs font-mono text-[var(--text-secondary)]">
                All matching users already belong to this role.
              </div>
            ) : (
              nonMemberCandidates.map((u) => (
                <div
                  key={u.id}
                  className="px-4 py-3 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <div className="text-sm font-medium text-[var(--text-display)] truncate">
                      {u.name}
                    </div>
                    <div className="text-xs font-mono text-[var(--text-secondary)] truncate">
                      {u.email} · {u.role}
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => handleAddMember(u.id)}
                    className="nd-btn-primary h-8 px-3 text-[11px] shrink-0"
                  >
                    Assign
                  </button>
                </div>
              ))
            )}
          </div>
        </div>
      </SlideDrawer>
    </AppShell>
  );
}
