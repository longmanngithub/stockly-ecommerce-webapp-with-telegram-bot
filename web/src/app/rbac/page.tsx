"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import {
  ChevronDown,
  ChevronRight,
  Lock,
  Plus,
  Search,
  Trash2,
  UserPlus,
  X,
} from "lucide-react";
import { AppShell } from "@/components/shell/AppShell";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { EmptyState } from "@/components/ui/EmptyState";
import { SkeletonBox, SkeletonProvider, useSkeletonRows } from "@/components/ui/Skeleton";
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

type DomainSection = "CORE" | "PROCUREMENT" | "REVENUE" | "SYSTEM";

const DOMAIN_TABS: Array<{ key: "ALL" | DomainSection; label: string }> = [
  { key: "ALL", label: "All Domains" },
  { key: "CORE", label: "Core" },
  { key: "PROCUREMENT", label: "Procurement" },
  { key: "REVENUE", label: "Revenue & CRM" },
  { key: "SYSTEM", label: "System" },
];

const MODULE_META: Record<
  string,
  { domain: DomainSection; domainLabel: string; title: string; subtitle: string; order: number }
> = {
  catalog: {
    domain: "CORE",
    domainLabel: "CORE WORKSPACES",
    title: "Catalog & Pricing",
    subtitle: "Products, SKUs, categories, variants, and retail pricelists",
    order: 1,
  },
  inventory: {
    domain: "CORE",
    domainLabel: "CORE WORKSPACES",
    title: "Inventory & Warehouse",
    subtitle: "Stock quants, transfers, cycle adjustments, scrap, and reorder rules",
    order: 2,
  },
  purchasing: {
    domain: "PROCUREMENT",
    domainLabel: "PROCUREMENT",
    title: "Procurement & Suppliers",
    subtitle: "Vendor directory, purchase orders, RFQs, and inbound replenishment",
    order: 3,
  },
  crm: {
    domain: "REVENUE",
    domainLabel: "REVENUE & CRM",
    title: "CRM Pipeline & Leads",
    subtitle: "Leads inbox, opportunities, stages, scoring, and revenue forecast",
    order: 4,
  },
  sales: {
    domain: "REVENUE",
    domainLabel: "REVENUE & CRM",
    title: "Sales Orders & Quotes",
    subtitle: "Quotations, order confirmations, deliveries, locks, and cancellations",
    order: 5,
  },
  accounting: {
    domain: "REVENUE",
    domainLabel: "REVENUE & CRM",
    title: "Invoicing & Accounting",
    subtitle: "Customer invoices, vendor bills, payments, journals, taxes, and refunds",
    order: 6,
  },
  contacts: {
    domain: "REVENUE",
    domainLabel: "REVENUE & CRM",
    title: "Contacts Directory",
    subtitle: "Customer and supplier profiles and linked Telegram identities",
    order: 7,
  },
  reports: {
    domain: "REVENUE",
    domainLabel: "REVENUE & CRM",
    title: "Analytics & Reports",
    subtitle: "Revenue telemetry, daily sales metrics, warehouse sync, and CSV exports",
    order: 8,
  },
  users: {
    domain: "SYSTEM",
    domainLabel: "SYSTEM & GOVERNANCE",
    title: "Staff, Customers & RBAC",
    subtitle: "Staff invitations, role memberships, user accounts, and custom policy rules",
    order: 9,
  },
  system: {
    domain: "SYSTEM",
    domainLabel: "SYSTEM & GOVERNANCE",
    title: "System, Bot & Audit",
    subtitle: "Telegram bot operations, audit logs, integrations vault, settings, and setup",
    order: 10,
  },
};

interface PermissionNode {
  perm: PermissionDef;
  children: PermissionNode[];
}

function buildPermissionTree(allGroupPerms: PermissionDef[], q: string): PermissionNode[] {
  const byKey = new Map(allGroupPerms.map((p) => [p.key, p]));
  const childrenByParent = new Map<string, PermissionDef[]>();

  for (const p of allGroupPerms) {
    const parentKey = p.parent && byKey.has(p.parent) ? p.parent : "__root__";
    const list = childrenByParent.get(parentKey) || [];
    list.push(p);
    childrenByParent.set(parentKey, list);
  }

  function makeNode(perm: PermissionDef): PermissionNode {
    const kids = (childrenByParent.get(perm.key) || []).map(makeNode);
    return { perm, children: kids };
  }

  function filterNode(node: PermissionNode, parentMatched: boolean): PermissionNode | null {
    const p = node.perm;
    const selfMatch =
      !q ||
      p.label.toLowerCase().includes(q) ||
      p.key.toLowerCase().includes(q) ||
      (p.description || "").toLowerCase().includes(q);
    if (parentMatched || selfMatch) {
      return {
        perm: p,
        children: node.children
          .map((c) => filterNode(c, true))
          .filter(Boolean) as PermissionNode[],
      };
    }
    const filteredKids = node.children
      .map((c) => filterNode(c, false))
      .filter(Boolean) as PermissionNode[];
    if (filteredKids.length === 0) return null;
    return { perm: p, children: filteredKids };
  }

  const roots = (childrenByParent.get("__root__") || []).map(makeNode);
  if (!q) return roots;
  return roots
    .map((n) => filterNode(n, false))
    .filter(Boolean) as PermissionNode[];
}

type RoleTab = "permissions" | "display" | "members";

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
  const [permQuery, setPermQuery] = useState("");
  const [domainFilter, setDomainFilter] = useState<"ALL" | DomainSection>("ALL");
  const [collapsedModules, setCollapsedModules] = useState<Record<string, boolean>>({});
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
  const [confirmDeleteRole, setConfirmDeleteRole] = useState(false);
  const [removeMemberTarget, setRemoveMemberTarget] = useState<{ id: number; name: string } | null>(null);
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

      const targetId = keepRoleId ?? rolesRes.data[0]?.id ?? null;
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

  // Build hierarchical domain -> module -> recursive permission tree
  const moduleGroups = useMemo(() => {
    const q = permQuery.trim().toLowerCase();
    const byGroup: Record<string, PermissionDef[]> = {};
    for (const p of permissions) {
      if (!byGroup[p.group]) byGroup[p.group] = [];
      byGroup[p.group].push(p);
    }

    return Object.entries(byGroup)
      .map(([group, allGroupPerms]) => {
        const meta = MODULE_META[group] ?? {
          domain: "SYSTEM" as DomainSection,
          domainLabel: "SYSTEM & GOVERNANCE",
          title: `${group.toUpperCase()} ACCESS`,
          subtitle: "",
          order: 99,
        };
        const titleMatches =
          !q ||
          meta.title.toLowerCase().includes(q) ||
          meta.subtitle.toLowerCase().includes(q) ||
          meta.domainLabel.toLowerCase().includes(q);
        const tree = buildPermissionTree(allGroupPerms, titleMatches ? "" : q);
        return { group, meta, allPerms: allGroupPerms, tree };
      })
      .filter((m) => (domainFilter === "ALL" || m.meta.domain === domainFilter) && m.tree.length > 0)
      .sort((a, b) => a.meta.order - b.meta.order);
  }, [permissions, permQuery, domainFilter]);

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

  function togglePermWithHierarchy(perm: PermissionDef, allInGroup: PermissionDef[]) {
    if (!selectedRole || selectedRole.is_system) return;
    setDraftPerms((prev) => {
      const next = new Set(prev);
      const byKey = new Map(allInGroup.map((p) => [p.key, p]));
      if (next.has(perm.key)) {
        // Recursively turn off this permission and all descendant fine-grain rules
        const queue = [perm.key];
        while (queue.length > 0) {
          const cur = queue.shift()!;
          next.delete(cur);
          for (const candidate of allInGroup) {
            if (candidate.parent === cur) {
              queue.push(candidate.key);
            }
          }
        }
      } else {
        // Recursively turn on this permission and any required ancestor rules
        let cur: PermissionDef | undefined = perm;
        while (cur) {
          next.add(cur.key);
          cur = cur.parent ? byKey.get(cur.parent) : undefined;
        }
      }
      return Array.from(next);
    });
  }

  function applyReadOnlyPreset() {
    if (!selectedRole || selectedRole.is_system) return;
    setDraftPerms(
      permissions.filter((p) => p.key.endsWith(".read")).map((p) => p.key)
    );
  }

  function toggleWholeModule(allInGroup: PermissionDef[], enable: boolean) {
    if (!selectedRole || selectedRole.is_system) return;
    setDraftPerms((prev) => {
      const next = new Set(prev);
      for (const p of allInGroup) {
        if (enable) next.add(p.key);
        else next.delete(p.key);
      }
      return Array.from(next);
    });
  }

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
      setNotice(`[SAVED] Policy updated for "${updated.name}".`);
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
      setNotice(`[CREATED] Custom role "${created.name}". Toggle coarse modules or fine-grain rules, then save.`);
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
      setConfirmDeleteRole(false);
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
      setNotice(`[UPDATED] Member assigned to "${selectedRole.name}".`);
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
      setRemoveMemberTarget(null);
      setNotice(`[UPDATED] Member removed from "${selectedRole.name}".`);
    } catch (err) {
      setError(parseApiError(err, "Unable to remove member"));
    } finally {
      setBusy(false);
    }
  }

  function discardChanges() {
    if (!selectedRole) return;
    setDraftName(selectedRole.name);
    setDraftDesc(selectedRole.description || "");
    setDraftColor(selectedRole.color || "#2563EB");
    setDraftPerms([...selectedRole.permissions]);
  }

  const displayRoles = useSkeletonRows(loading, roles, [
    { id: 1, slug: "super_admin", name: "Super Administrator", color: "#EA580C", is_system: true, permissions: [], members_count: 1 },
    { id: 2, slug: "admin", name: "Operations Administrator", color: "#D71921", is_system: true, permissions: [], members_count: 1 },
    { id: 3, slug: "sales_manager", name: "Sales Manager", color: "#2563EB", is_system: true, permissions: [], members_count: 0 },
    { id: 4, slug: "inventory_manager", name: "Warehouse Manager", color: "#10B981", is_system: true, permissions: [], members_count: 0 },
  ]);

  const allCollapsed =
    moduleGroups.length > 0 && moduleGroups.every((m) => collapsedModules[m.group]);

  function toggleExpandAll() {
    const next: Record<string, boolean> = {};
    for (const m of moduleGroups) {
      next[m.group] = !allCollapsed;
    }
    setCollapsedModules(next);
  }

  const grantRatio =
    permissions.length > 0 ? Math.round((draftPerms.length / permissions.length) * 10) : 0;

  return (
    <AppShell title="Roles & Permissions">
      <SkeletonProvider loading={loading && roles.length === 0}>
        <div className="space-y-6">
          {/* Top Action Bar (only rendered when custom role can be deleted) */}
          {selectedRole && !selectedRole.is_system && (
            <div className="flex flex-wrap items-center justify-end gap-3 pb-4 border-b border-[var(--border)]">
              <button
                type="button"
                disabled={busy}
                onClick={() => setConfirmDeleteRole(true)}
                className="nd-btn-destructive h-10 min-h-[40px] px-4 text-xs"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Delete Role
              </button>
            </div>
          )}

          {notice && (
            <div
              role="status"
              className="px-4 py-2.5 rounded-[8px] border border-[var(--success)]/40 bg-[var(--success)]/10 text-xs font-mono text-[var(--success)]"
            >
              {notice}
            </div>
          )}
          {error && (
            <div
              role="alert"
              className="px-4 py-2.5 rounded-[8px] border border-[var(--accent)]/40 bg-[var(--accent-subtle)] text-xs font-mono text-[var(--accent)]"
            >
              [ERROR: {error}]
            </div>
          )}

          {/* Asymmetric Master-Detail Layout */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* Master Sidebar: Roles List */}
            <SkeletonBox className="lg:col-span-4 xl:col-span-3 rounded-[12px] border border-[var(--border)] bg-[var(--surface)] p-4 space-y-3">
              <div className="flex items-center justify-between px-1">
                <span className="label-tech">ROLES</span>
                <span className="text-[11px] font-mono text-[var(--text-secondary)] tabular-nums">
                  {roles.length} TOTAL
                </span>
              </div>

              <div className="space-y-1">
                {displayRoles.map((r) => {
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
                      className={`w-full min-h-[44px] px-3 py-2 rounded-[8px] flex items-center justify-between gap-2 text-left transition-colors duration-150 ${
                        active
                          ? "bg-[var(--surface-raised)] border border-[var(--text-display)] text-[var(--text-display)] font-medium"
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
                  className="nd-btn-secondary w-full h-11 text-xs"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Create Role
                </button>
              </div>
            </SkeletonBox>

            {/* Detail Workspace */}
            <SkeletonBox className="lg:col-span-8 xl:col-span-9 rounded-[12px] border border-[var(--border)] bg-[var(--surface)] p-5 sm:p-7 space-y-6">
              {!selectedRole ? (
                <EmptyState
                  icon={Lock}
                  title="Select a role"
                  description="Choose a system or custom role from the directory to configure permissions or members."
                />
              ) : (
                <>
                  {/* Nothing Three-Layer Header */}
                  <div className="flex flex-wrap items-start justify-between gap-4">
                    <div className="flex items-start gap-4 min-w-0">
                      <div
                        className="w-12 h-12 rounded-[10px] text-white font-doto font-bold text-xl flex items-center justify-center shrink-0"
                        style={{ backgroundColor: draftColor || "#2563EB" }}
                      >
                        {draftName?.[0]?.toUpperCase() || "R"}
                      </div>
                      <div className="min-w-0 space-y-1">
                        <div className="label-tech flex flex-wrap items-center gap-2">
                          <span>ROLE DEFINITION</span>
                          {selectedRole.is_system ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-[4px] border border-[var(--border-visible)] text-[10px] text-[var(--text-secondary)]">
                              <Lock className="w-2.5 h-2.5" />
                              SYSTEM ROLE · FIXED POLICY
                            </span>
                          ) : (
                            <span className="px-2 py-0.5 rounded-[4px] border border-[var(--border-visible)] text-[10px] text-[var(--success)]">
                              CUSTOM ROLE · EDITABLE
                            </span>
                          )}
                        </div>
                        <h2 className="font-doto text-2xl sm:text-3xl font-bold text-[var(--text-display)] tracking-[-0.02em] truncate">
                          {selectedRole.name}
                        </h2>
                        <p className="text-xs text-[var(--text-secondary)]">
                          {selectedRole.description || "Custom organizational role"}
                        </p>
                      </div>
                    </div>

                    {/* Mechanical Segmented Gauge */}
                    <div className="space-y-1.5 text-right shrink-0">
                      <div className="font-mono text-xs text-[var(--text-display)] tabular-nums">
                        [{draftPerms.length} / {permissions.length} GRANTED]
                      </div>
                      <div
                        aria-hidden="true"
                        className="flex items-center gap-1 justify-end"
                      >
                        {Array.from({ length: 10 }).map((_, idx) => (
                          <span
                            key={idx}
                            className={`h-2 w-3 rounded-[2px] ${
                              idx < grantRatio
                                ? "bg-[var(--text-display)]"
                                : "bg-[var(--bar-empty)]"
                            }`}
                          />
                        ))}
                      </div>
                      <div className="text-[11px] font-mono text-[var(--text-secondary)] tabular-nums">
                        {selectedRole.members_count ?? selectedRole.members?.length ?? 0} MEMBER(S)
                      </div>
                    </div>
                  </div>

                  {/* Segmented Tab Strip */}
                  <div className="flex gap-6 border-b border-[var(--border)]">
                    {(["permissions", "display", "members"] as RoleTab[]).map((t) => {
                      const active = tab === t;
                      return (
                        <button
                          key={t}
                          type="button"
                          onClick={() => setTab(t)}
                          className={`pb-3 min-h-[44px] text-xs font-mono uppercase tracking-[0.08em] border-b-2 transition-colors ${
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

                  {/* TAB 1: COARSE & FINE-GRAIN PERMISSIONS */}
                  {tab === "permissions" && (
                    <div className="space-y-4">
                      {selectedRole.is_system && (
                        <div className="px-4 py-3 rounded-[8px] border border-[var(--border-visible)] bg-[var(--surface-raised)] text-xs font-mono text-[var(--text-secondary)] flex items-center gap-2.5">
                          <Lock className="w-4 h-4 shrink-0 text-[var(--text-display)]" />
                          <span>
                            [SYSTEM POLICY LOCKED] System role permissions are immutable. Display color and assigned members remain editable.
                          </span>
                        </div>
                      )}

                      {/* Search, Domain Filter Pills & Quick Presets */}
                      <div className="space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-2.5">
                          <div className="relative flex-1 min-w-[220px]">
                            <Search className="w-4 h-4 text-[var(--text-secondary)] absolute left-3.5 top-3.5" />
                            <input
                              value={permQuery}
                              onChange={(e) => setPermQuery(e.target.value)}
                              placeholder="Search modules, actions, or keys..."
                              aria-label="Search permissions"
                              className="h-11 w-full pl-10 pr-8 rounded-[8px] border border-[var(--border-visible)] bg-[var(--surface-raised)] text-xs font-mono text-[var(--text-display)]"
                            />
                            {permQuery && (
                              <button
                                type="button"
                                aria-label="Clear permission filter"
                                onClick={() => setPermQuery("")}
                                className="absolute right-3 top-3.5 text-[var(--text-secondary)] hover:text-[var(--text-display)]"
                              >
                                <X className="w-4 h-4" />
                              </button>
                            )}
                          </div>
                          <div className="flex flex-wrap items-center gap-2">
                            {!selectedRole.is_system && (
                              <>
                                <button
                                  type="button"
                                  onClick={applyReadOnlyPreset}
                                  className="nd-btn-secondary h-11 px-3.5 text-[11px]"
                                >
                                  Read-Only Preset
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setDraftPerms([])}
                                  className="nd-btn-secondary h-11 px-3.5 text-[11px]"
                                >
                                  Clear All
                                </button>
                              </>
                            )}
                            <button
                              type="button"
                              onClick={toggleExpandAll}
                              className="nd-btn-secondary h-11 px-4 text-[11px]"
                            >
                              {allCollapsed ? "Expand All" : "Collapse All"}
                            </button>
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
                          {DOMAIN_TABS.map((d) => {
                            const active = domainFilter === d.key;
                            return (
                              <button
                                key={d.key}
                                type="button"
                                onClick={() => setDomainFilter(d.key)}
                                className={`h-8 px-3 rounded-full text-[11px] font-mono uppercase tracking-[0.06em] whitespace-nowrap shrink-0 transition-colors ${
                                  active
                                    ? "bg-[var(--surface-invert)] text-[var(--text-on-invert)]"
                                    : "border border-[var(--border-visible)] text-[var(--text-secondary)] hover:text-[var(--text-display)]"
                                }`}
                              >
                                {d.label}
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      {/* Hierarchical Domain -> Coarse Module -> Recursive Fine-Grain Permission Tree */}
                      {moduleGroups.length === 0 ? (
                        <div className="py-10 text-center font-mono text-xs text-[var(--text-secondary)]">
                          [NO MATCHING PERMISSIONS]
                        </div>
                      ) : (
                        <div className="space-y-4">
                          {moduleGroups.map(({ group, meta, allPerms, tree }, idx) => {
                            const showDomainHeading =
                              idx === 0 || moduleGroups[idx - 1].meta.domain !== meta.domain;
                            const grantedCount = allPerms.filter((p) =>
                              draftPerms.includes(p.key)
                            ).length;
                            const allEnabled = grantedCount === allPerms.length && allPerms.length > 0;
                            const partiallyEnabled = grantedCount > 0 && !allEnabled;
                            const isCollapsed = Boolean(collapsedModules[group]) && !permQuery.trim();
                            const statusWord = selectedRole.is_system
                              ? allEnabled
                                ? "FULL"
                                : partiallyEnabled
                                ? "PARTIAL"
                                : "NONE"
                              : allEnabled
                              ? "ALL ON"
                              : partiallyEnabled
                              ? "MIXED"
                              : "OFF";

                            const renderChildNodes = (nodes: PermissionNode[], depth: number): React.ReactNode => (
                              <div
                                className={`${
                                  depth === 1 ? "ml-4 sm:ml-6" : "ml-6 sm:ml-8"
                                } pl-4 border-l border-[var(--border-visible)] space-y-1.5 pt-1`}
                              >
                                {nodes.map((node) => {
                                  const child = node.perm;
                                  const childChecked = draftPerms.includes(child.key);
                                  return (
                                    <div key={child.key} className="space-y-1.5">
                                      <div className="min-h-[40px] py-1.5 flex items-center justify-between gap-4">
                                        <div className="flex items-start gap-2.5 min-w-0 flex-1">
                                          <span
                                            aria-hidden="true"
                                            className="mt-2.5 w-3 h-px bg-[var(--border-visible)] shrink-0"
                                          />
                                          <div className="min-w-0">
                                            <div className="flex flex-wrap items-center gap-2">
                                              <span className="text-[13px] text-[var(--text-primary)]">
                                                {child.label}
                                              </span>
                                              <code className="text-[10px] font-mono text-[var(--text-disabled)]">
                                                {child.key}
                                              </code>
                                            </div>
                                            {child.description && (
                                              <div className="text-[11px] text-[var(--text-secondary)]">
                                                {child.description}
                                              </div>
                                            )}
                                          </div>
                                        </div>

                                        <div className="flex items-center gap-2.5 shrink-0">
                                          <span className="text-[10px] font-mono uppercase text-[var(--text-disabled)] w-7 text-right">
                                            {childChecked ? "ON" : "OFF"}
                                          </span>
                                          <ToggleSwitch
                                            size="sm"
                                            checked={childChecked}
                                            disabled={selectedRole.is_system}
                                            ariaLabel={child.label}
                                            onChange={() => togglePermWithHierarchy(child, allPerms)}
                                          />
                                        </div>
                                      </div>
                                      {node.children.length > 0 && renderChildNodes(node.children, depth + 1)}
                                    </div>
                                  );
                                })}
                              </div>
                            );

                            return (
                              <React.Fragment key={group}>
                                {showDomainHeading && (
                                  <div className="pt-2 first:pt-0 text-[10px] font-mono uppercase tracking-[0.12em] text-[var(--text-disabled)]">
                                    {meta.domainLabel}
                                  </div>
                                )}
                                <div className="border-y border-[var(--border)]">
                                  {/* Coarse Module Header */}
                                  <div className="py-3.5 flex items-center justify-between gap-4 border-b border-[var(--border)]">
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setCollapsedModules((prev) => ({
                                          ...prev,
                                          [group]: !prev[group],
                                        }))
                                      }
                                      aria-expanded={!isCollapsed}
                                      className="flex items-start gap-2.5 text-left min-w-0 flex-1"
                                    >
                                      {isCollapsed ? (
                                        <ChevronRight className="w-4 h-4 mt-0.5 text-[var(--text-secondary)] shrink-0" />
                                      ) : (
                                        <ChevronDown className="w-4 h-4 mt-0.5 text-[var(--text-display)] shrink-0" />
                                      )}
                                      <div className="min-w-0">
                                        <div className="flex flex-wrap items-center gap-2">
                                          <span className="font-mono text-xs uppercase tracking-[0.08em] text-[var(--text-display)] font-semibold">
                                            {meta.title}
                                          </span>
                                          <span className="font-mono text-[11px] text-[var(--text-secondary)] tabular-nums">
                                            [{grantedCount}/{allPerms.length}]
                                          </span>
                                        </div>
                                        {meta.subtitle && (
                                          <div className="text-xs text-[var(--text-secondary)] mt-0.5 truncate">
                                            {meta.subtitle}
                                          </div>
                                        )}
                                      </div>
                                    </button>

                                    <div className="flex items-center gap-3 shrink-0">
                                      <span className="hidden sm:inline font-mono text-[10px] uppercase tracking-[0.08em] text-[var(--text-secondary)]">
                                        {statusWord}
                                      </span>
                                      <ToggleSwitch
                                        size="md"
                                        checked={allEnabled}
                                        indeterminate={partiallyEnabled}
                                        disabled={selectedRole.is_system}
                                        ariaLabel={`Toggle all ${meta.title} permissions`}
                                        onChange={(nextVal) => toggleWholeModule(allPerms, nextVal)}
                                      />
                                    </div>
                                  </div>

                                  {/* Expanded Recursive Fine-Grain Permissions Tree */}
                                  {!isCollapsed && (
                                    <div className="divide-y divide-[var(--border)]">
                                      {tree.map(({ perm: parent, children }) => {
                                        const parentChecked = draftPerms.includes(parent.key);
                                        return (
                                          <div key={parent.key} className="px-4 py-3 space-y-2">
                                            {/* Level 1: Coarse / Base Capability Row */}
                                            <div className="min-h-[44px] flex items-center justify-between gap-4">
                                              <div className="min-w-0 flex-1">
                                                <div className="flex flex-wrap items-center gap-2">
                                                  <span className="text-sm font-medium text-[var(--text-display)]">
                                                    {parent.label}
                                                  </span>
                                                  <code className="text-[11px] font-mono text-[var(--text-secondary)]">
                                                    {parent.key}
                                                  </code>
                                                </div>
                                                {parent.description && (
                                                  <div className="text-xs text-[var(--text-secondary)] mt-0.5">
                                                    {parent.description}
                                                  </div>
                                                )}
                                              </div>

                                              <div className="flex items-center gap-2.5 shrink-0">
                                                <span className="text-[10px] font-mono uppercase text-[var(--text-disabled)] w-7 text-right">
                                                  {parentChecked ? "ON" : "OFF"}
                                                </span>
                                                <ToggleSwitch
                                                  size="md"
                                                  checked={parentChecked}
                                                  disabled={selectedRole.is_system}
                                                  ariaLabel={parent.label}
                                                  onChange={() => togglePermWithHierarchy(parent, allPerms)}
                                                />
                                              </div>
                                            </div>

                                            {/* Level 2+: Recursive Fine-Grain Action Rules */}
                                            {children.length > 0 && renderChildNodes(children, 1)}
                                          </div>
                                        );
                                      })}
                                    </div>
                                  )}
                                </div>
                              </React.Fragment>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  )}

                  {/* TAB 2: DISPLAY */}
                  {tab === "display" && (
                    <div className="space-y-5 pt-1 max-w-xl">
                      <div>
                        <label className="label-tech block mb-1.5">Role Name</label>
                        <input
                          value={draftName}
                          disabled={selectedRole.is_system}
                          onChange={(e) => setDraftName(e.target.value)}
                          className="h-11 w-full px-3.5 rounded-[8px] border border-[var(--border-visible)] bg-[var(--surface-raised)] text-sm text-[var(--text-display)] disabled:opacity-60"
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
                          className="h-11 w-full px-3.5 rounded-[8px] border border-[var(--border-visible)] bg-[var(--surface-raised)] text-sm text-[var(--text-display)]"
                        />
                      </div>

                      <div>
                        <label className="label-tech block mb-2">Role Color Marker</label>
                        <div className="flex flex-wrap gap-2.5">
                          {ROLE_COLORS.map((hex) => {
                            const selected = draftColor.toUpperCase() === hex.toUpperCase();
                            return (
                              <button
                                key={hex}
                                type="button"
                                aria-label={`Select color ${hex}`}
                                onClick={() => setDraftColor(hex)}
                                className={`w-8 h-8 rounded-full transition-colors ${
                                  selected
                                    ? "ring-2 ring-[var(--text-display)] ring-offset-2 ring-offset-[var(--surface)]"
                                    : ""
                                }`}
                                style={{ backgroundColor: hex }}
                              />
                            );
                          })}
                        </div>
                      </div>

                      <div>
                        <label className="label-tech block mb-2">Live Preview</label>
                        <div className="py-3 border-y border-[var(--border)] flex items-center gap-3.5">
                          <div
                            className="w-10 h-10 rounded-[8px] text-white font-doto font-bold text-base flex items-center justify-center shrink-0"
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

                  {/* TAB 3: MEMBERS */}
                  {tab === "members" && (
                    <div className="space-y-4 pt-1">
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <span className="text-xs font-mono text-[var(--text-secondary)]">
                          {selectedRole.members?.length ?? 0} MEMBER(S) ASSIGNED TO THIS ROLE
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            setCandidateSearch("");
                            setAddMemberOpen(true);
                          }}
                          className="nd-btn-secondary h-10 min-h-[40px] px-4 text-xs gap-1.5"
                        >
                          <UserPlus className="w-3.5 h-3.5" />
                          Assign Member
                        </button>
                      </div>

                      <div className="relative">
                        <Search className="w-4 h-4 text-[var(--text-secondary)] absolute left-3.5 top-3.5" />
                        <input
                          value={memberSearch}
                          onChange={(e) => setMemberSearch(e.target.value)}
                          placeholder="Search assigned members by name or email..."
                          className="h-11 w-full pl-10 pr-3.5 rounded-[8px] border border-[var(--border-visible)] bg-[var(--surface-raised)] text-sm text-[var(--text-display)]"
                        />
                      </div>

                      <div className="border-y border-[var(--border)] divide-y divide-[var(--border)]">
                        {filteredMembers.length === 0 ? (
                          <EmptyState
                            compact
                            icon={UserPlus}
                            title="No members assigned"
                            description="Use Assign Member above to grant this role to staff accounts."
                          />
                        ) : (
                          filteredMembers.map((m) => (
                            <div
                              key={m.id}
                              className="px-4 py-3 min-h-[56px] flex items-center justify-between gap-3"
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
                                onClick={() => setRemoveMemberTarget({ id: m.id, name: m.name })}
                                className="min-h-[40px] px-3 rounded-full border border-[var(--border-visible)] text-xs font-mono text-[var(--accent)] hover:border-[var(--accent)] shrink-0"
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

      {/* Flat Nothing Create Role Modal */}
      {createOpen &&
        typeof document !== "undefined" &&
        createPortal(
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Create a new role"
        >
          <div
            className="fixed inset-0 bg-black/65 touch-none anim-fade-in"
            onClick={() => setCreateOpen(false)}
          />
          <form
            onSubmit={handleCreateRole}
            data-scroll-lock-allow="true"
            className="relative z-10 w-full max-w-md max-h-[90vh] overflow-y-auto rounded-[12px] border border-[var(--border-visible)] bg-[var(--surface)] p-6 space-y-4 overscroll-contain anim-modal-in"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="label-tech">RBAC // NEW POLICY</div>
                <h2 className="font-doto text-xl text-[var(--text-display)] mt-1">
                  Create a new role
                </h2>
                <p className="text-xs text-[var(--text-secondary)] mt-0.5">
                  Pick a marker color first, then configure coarse modules and fine-grain rules.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setCreateOpen(false)}
                aria-label="Close modal"
                className="h-9 w-9 rounded-full border border-[var(--border)] flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-display)]"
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
                className="h-11 w-full px-3.5 rounded-[8px] border border-[var(--border-visible)] bg-[var(--surface-raised)] text-sm text-[var(--text-display)]"
              />
            </div>

            <div>
              <label className="label-tech block mb-1.5">Description</label>
              <input
                value={newDesc}
                onChange={(e) => setNewDesc(e.target.value)}
                placeholder="Optional summary"
                className="h-11 w-full px-3.5 rounded-[8px] border border-[var(--border-visible)] bg-[var(--surface-raised)] text-sm text-[var(--text-display)]"
              />
            </div>

            <div>
              <label className="label-tech block mb-2">Role Color Marker</label>
              <div className="flex flex-wrap gap-2">
                {ROLE_COLORS.map((hex) => {
                  const active = newColor.toUpperCase() === hex.toUpperCase();
                  return (
                    <button
                      key={hex}
                      type="button"
                      onClick={() => setNewColor(hex)}
                      aria-label={`Pick color ${hex}`}
                      className={`w-7 h-7 rounded-full transition-colors ${
                        active
                          ? "ring-2 ring-[var(--text-display)] ring-offset-2 ring-offset-[var(--surface)]"
                          : ""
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
                className="nd-btn-secondary h-10 min-h-[40px] px-4 text-xs"
              >
                Cancel
              </button>
              <button type="submit" disabled={busy} className="nd-btn-primary h-10 min-h-[40px] px-5 text-xs">
                {busy ? "[CREATING...]" : "Create Role"}
              </button>
            </div>
          </form>
        </div>,
        document.body
      )}

      {/* Assign Member Drawer */}
      <SlideDrawer
        open={addMemberOpen}
        onClose={() => setAddMemberOpen(false)}
        title={`Assign Member to ${selectedRole?.name || "Role"}`}
      >
        <div className="space-y-4">
          <div className="relative">
            <Search className="w-4 h-4 text-[var(--text-secondary)] absolute left-3.5 top-3.5" />
            <input
              value={candidateSearch}
              onChange={(e) => setCandidateSearch(e.target.value)}
              placeholder="Search users by name or email..."
              className="h-11 w-full pl-10 pr-3.5 rounded-[8px] border border-[var(--border-visible)] bg-[var(--surface-raised)] text-sm text-[var(--text-display)]"
            />
          </div>

          <div className="divide-y divide-[var(--border)] border border-[var(--border)] rounded-[10px]">
            {nonMemberCandidates.length === 0 ? (
              <div className="py-8 text-center text-xs font-mono text-[var(--text-secondary)]">
                [ALL USERS ALREADY ASSIGNED]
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
                    className="nd-btn-primary h-9 min-h-[36px] px-3.5 text-[11px] shrink-0"
                  >
                    Assign
                  </button>
                </div>
              ))
            )}
          </div>
        </div>
      </SlideDrawer>

      {/* Floating Unsaved Policy Action Pill */}
      {hasChanges &&
        selectedRole &&
        typeof document !== "undefined" &&
        createPortal(
        <div
          style={{ bottom: "calc(1.25rem + var(--app-safe-bottom, 0px))" }}
          className="fixed left-1/2 -translate-x-1/2 z-40 w-[calc(100%-2rem)] max-w-lg rounded-full border border-[var(--border-visible)] bg-[var(--surface)] px-4 py-2.5 flex items-center justify-between gap-3 anim-toast-in mb-14 md:mb-0"
        >
          <div className="flex items-center gap-2 min-w-0">
            <span className="w-2 h-2 rounded-full bg-[var(--accent)] shrink-0 animate-pulse" />
            <span className="text-xs font-mono text-[var(--text-display)] truncate">
              Unsaved changes · {selectedRole.name}
            </span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={busy}
              onClick={discardChanges}
              className="nd-btn-secondary h-9 min-h-[36px] px-3.5 text-[11px]"
            >
              Discard
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={handleSaveChanges}
              className="nd-btn-primary h-9 min-h-[36px] px-4 text-[11px]"
            >
              {busy ? "Saving..." : "Save Changes"}
            </button>
          </div>
        </div>,
        document.body
      )}

      <ConfirmDialog
        open={confirmDeleteRole}
        title={`Delete ${selectedRole?.name || "role"}?`}
        description="Deleting this custom role immediately detaches all assigned users and triggers a live OPA policy refresh."
        confirmLabel="Delete Role"
        variant="destructive"
        busy={busy}
        onConfirm={handleDeleteRole}
        onCancel={() => setConfirmDeleteRole(false)}
      />

      <ConfirmDialog
        open={Boolean(removeMemberTarget)}
        title={`Remove ${removeMemberTarget?.name || "member"}?`}
        description={`${removeMemberTarget?.name || "This user"} will immediately lose permissions inherited from ${selectedRole?.name || "this role"}.`}
        confirmLabel="Remove Member"
        variant="destructive"
        busy={busy}
        onConfirm={() =>
          removeMemberTarget ? handleRemoveMember(removeMemberTarget.id) : undefined
        }
        onCancel={() => setRemoveMemberTarget(null)}
      />
    </AppShell>
  );
}
