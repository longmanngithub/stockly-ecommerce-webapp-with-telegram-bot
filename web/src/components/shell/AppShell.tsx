"use client";

import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import Link from "next/link";
import dynamic from "next/dynamic";
import { usePathname, useRouter } from "next/navigation";
import {
  Activity,
  Bot,
  Box,
  ChevronRight,
  Compass,
  Contact,
  KeyRound,
  LayoutDashboard,
  LogOut,
  Menu,
  Monitor,
  Moon,
  Package,
  Plug,
  Receipt,
  RefreshCw,
  Search,
  Settings,
  ShieldCheck,
  ShoppingBag,
  Store,
  Sun,
  Target,
  Truck,
  User,
  UserCheck,
  Users,
} from "lucide-react";
import { api, isStaffUser, type AuthUser, type SystemStatusResponse } from "@/lib/api";
import {
  canUserAccessPermission,
  defaultLandingPathForUser,
  requiredPermissionForPath,
} from "@/lib/routePermissions";
import { acquireScrollLock, releaseScrollLock } from "@/lib/scrollLock";
import { BrandLogo } from "@/components/ui/BrandLogo";
import { SlideDrawer } from "@/components/ui/SlideDrawer";
import { StatusBadge } from "@/components/ui/StatusBadge";

const CommandPalette = dynamic(
  () => import("@/components/ui/CommandPalette").then((m) => m.CommandPalette),
  { ssr: false }
);

let savedSidebarScrollTop = 0;

type ThemePref = "system" | "light" | "dark";

interface NavItem {
  href: string;
  label: string;
  short: string;
  group: "CORE" | "PROCUREMENT" | "REVENUE" | "SYSTEM";
  icon: React.ComponentType<{ className?: string }>;
  permission?: string;
}

const NAV_ITEMS: NavItem[] = [
  { href: "/dashboard", label: "Overview", short: "Home", group: "CORE", icon: LayoutDashboard },
  { href: "/catalog", label: "Catalog", short: "Catalog", group: "CORE", icon: Package, permission: "catalog.read" },
  { href: "/inventory", label: "Inventory", short: "Stock", group: "CORE", icon: Box, permission: "inventory.read" },
  { href: "/purchasing", label: "Purchasing", short: "Supply", group: "PROCUREMENT", icon: Truck, permission: "suppliers.read" },
  { href: "/crm", label: "CRM", short: "CRM", group: "REVENUE", icon: Target, permission: "crm.read" },
  { href: "/orders", label: "Sales & Quotes", short: "Orders", group: "REVENUE", icon: ShoppingBag, permission: "orders.read" },
  { href: "/invoicing", label: "Invoicing", short: "Invoices", group: "REVENUE", icon: Receipt, permission: "invoices.read" },
  { href: "/contacts", label: "Contacts", short: "Contacts", group: "REVENUE", icon: Contact, permission: "contacts.read" },
  { href: "/reports", label: "Analytics", short: "Reports", group: "REVENUE", icon: Activity, permission: "reports.read" },
  { href: "/bot", label: "Bot & Alerts", short: "Bot", group: "SYSTEM", icon: Bot, permission: "bot.manage" },
  { href: "/staff", label: "Staff", short: "Staff", group: "SYSTEM", icon: UserCheck, permission: "users.read" },
  { href: "/customers", label: "Customers", short: "Customers", group: "SYSTEM", icon: Users, permission: "users.read" },
  { href: "/rbac", label: "Roles & Permissions", short: "RBAC", group: "SYSTEM", icon: KeyRound, permission: "roles.manage" },
  { href: "/audit", label: "Audit Log", short: "Audit", group: "SYSTEM", icon: ShieldCheck, permission: "audit.read" },
  { href: "/integrations", label: "Integrations", short: "Vault", group: "SYSTEM", icon: Plug, permission: "integrations.manage" },
  { href: "/settings", label: "Store Settings", short: "Store", group: "SYSTEM", icon: Settings, permission: "settings.manage" },
];

export function AppShell({
  title = "Retail Inventory",
  lowStockCount = 0,
  children,
}: {
  title?: string;
  subtitle?: string;
  lowStockCount?: number;
  searchQuery?: string;
  onSearchChange?: (q: string) => void;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const [sidebarHovered, setSidebarHovered] = useState(false);
  const [themePref, setThemePref] = useState<ThemePref>("system");
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const [statusOpen, setStatusOpen] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);
  const [user, setUser] = useState<AuthUser | null>(() => api.peekMe()?.user ?? null);
  const [authLoading, setAuthLoading] = useState<boolean>(() => !api.peekMe()?.user);
  const [sysStatus, setSysStatus] = useState<SystemStatusResponse | null>(() =>
    api.peekSystemStatus()
  );
  const [sysLoading, setSysLoading] = useState(false);

  const statusRef = useRef<HTMLDivElement>(null);
  const accountRef = useRef<HTMLDivElement>(null);
  const sidebarScrollRef = useRef<HTMLDivElement>(null);
  const restoringSidebarScrollRef = useRef(false);
  const statusReqIdRef = useRef(0);

  useLayoutEffect(() => {
    const el = sidebarScrollRef.current;
    if (!el) return;
    let target = savedSidebarScrollTop;
    try {
      const stored = sessionStorage.getItem("stockly-sidebar-scroll");
      if (stored !== null && Number.isFinite(Number(stored))) {
        target = Number(stored);
      }
    } catch {
      // ignore storage access issues
    }
    if (target > 0) {
      restoringSidebarScrollRef.current = true;
      el.scrollTop = target;
      const timer = setTimeout(() => {
        restoringSidebarScrollRef.current = false;
      }, 120);
      return () => clearTimeout(timer);
    }
  }, [pathname, user?.id]);

  useEffect(() => {
    try {
      const saved = localStorage.getItem("stockly-theme") as ThemePref | null;
      if (saved === "light" || saved === "dark" || saved === "system") {
        setThemePref(saved);
        if (saved === "system") {
          document.documentElement.removeAttribute("data-theme");
          document.documentElement.style.colorScheme = "light dark";
        } else {
          document.documentElement.setAttribute("data-theme", saved);
          document.documentElement.style.colorScheme = saved;
        }
      }
    } catch {
      // ignore storage access issues
    }
  }, []);

  useEffect(() => {
    let active = true;
    api
      .me()
      .then((res) => {
        if (!active) return;
        const u = res.user;
        const isStaff = isStaffUser(u);
        if (!isStaff && pathname !== "/account" && !pathname.startsWith("/account/")) {
          router.replace("/");
          return;
        }
        setUser(u);
        setAuthLoading(false);
      })
      .catch((err: unknown) => {
        if (!active) return;
        setAuthLoading(false);
        // Inside Telegram Mini App, let TelegramWebAppBootstrap finish auto-signing in before redirecting
        const tgWin = window as unknown as { Telegram?: { WebApp?: { initData?: string } } };
        if (tgWin.Telegram?.WebApp?.initData) {
          return;
        }
        const msg = err instanceof Error ? err.message : "";
        // Only redirect to /login on actual unauthenticated/401 responses, never on transient 5xx
        if (msg.includes("401") || msg.toLowerCase().includes("unauth") || msg.includes("Please sign in")) {
          router.replace(`/login?next=${encodeURIComponent(pathname || "/")}`);
        }
      });
    const statusTimer = window.setTimeout(() => {
      const reqId = ++statusReqIdRef.current;
      api
        .systemStatus()
        .then((res) => {
          if (active && reqId === statusReqIdRef.current) setSysStatus(res);
        })
        .catch(() => {});
    }, 350);
    return () => {
      active = false;
      window.clearTimeout(statusTimer);
    };
  }, [pathname, router]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setPaletteOpen((prev) => !prev);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  useEffect(() => {
    if (!statusOpen && !accountOpen) return;
    acquireScrollLock();
    function onDocClick(e: MouseEvent) {
      if (statusRef.current && !statusRef.current.contains(e.target as Node)) {
        setStatusOpen(false);
      }
      if (accountRef.current && !accountRef.current.contains(e.target as Node)) {
        setAccountOpen(false);
      }
    }
    function onEsc(e: KeyboardEvent) {
      if (e.key === "Escape") {
        setStatusOpen(false);
        setAccountOpen(false);
      }
    }
    document.addEventListener("mousedown", onDocClick);
    document.addEventListener("keydown", onEsc);
    return () => {
      releaseScrollLock();
      document.removeEventListener("mousedown", onDocClick);
      document.removeEventListener("keydown", onEsc);
    };
  }, [statusOpen, accountOpen]);

  const applyTheme = (next: ThemePref) => {
    setThemePref(next);
    try {
      localStorage.setItem("stockly-theme", next);
      if (next === "system") {
        document.documentElement.removeAttribute("data-theme");
        document.documentElement.style.colorScheme = "light dark";
      } else {
        document.documentElement.setAttribute("data-theme", next);
        document.documentElement.style.colorScheme = next;
      }
    } catch {
      // ignore storage errors
    }
  };

  async function refreshStatus() {
    if (sysLoading) return;
    const reqId = ++statusReqIdRef.current;
    setSysLoading(true);
    try {
      const res = await api.systemStatus({ force: true });
      if (reqId === statusReqIdRef.current) {
        setSysStatus(res);
      }
    } catch {
      // silent
    } finally {
      if (reqId === statusReqIdRef.current) {
        setSysLoading(false);
      }
    }
  }

  async function handleLogout() {
    await api.logout().catch(() => {});
    router.push("/login");
    router.refresh();
  }

  const canSee = (perm?: string) => canUserAccessPermission(user, perm);

  const requiredPerm = requiredPermissionForPath(pathname);
  const routeAllowed = !requiredPerm || canSee(requiredPerm);
  const fallbackHref = defaultLandingPathForUser(user);

  const visibleNav = NAV_ITEMS.filter((item) => canSee(item.permission));
  const groups: Array<"CORE" | "PROCUREMENT" | "REVENUE" | "SYSTEM"> = [
    "CORE",
    "PROCUREMENT",
    "REVENUE",
    "SYSTEM",
  ];

  const initials = (user?.name || "ST")
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() || "")
    .join("");

  const mobilePrimary = visibleNav.slice(0, 4);
  const showOnboardingPrompt =
    user?.role === "super_admin" &&
    user.onboarding_completed === false &&
    pathname !== "/onboarding";

  const expanded = sidebarHovered;

  return (
    <div className="min-h-screen flex bg-[var(--black)] text-[var(--text-primary)]">
      {/* Desktop Hover-to-Expand Sidebar Rail — fixed 72px placeholder avoids main layout shift */}
      <div
        className="hidden md:block w-[72px] shrink-0 relative"
        onMouseLeave={() => setSidebarHovered(false)}
      >
        <aside
          onMouseEnter={() => setSidebarHovered(true)}
          onFocusCapture={() => setSidebarHovered(true)}
          onBlurCapture={(e) => {
            if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
              setSidebarHovered(false);
            }
          }}
          aria-label="Workspace sidebar"
          className={`fixed left-0 top-0 bottom-0 z-40 flex flex-col justify-between border-r border-[var(--border)] bg-[var(--black)]/95 backdrop-blur-md transition-[width,box-shadow] duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] overflow-hidden ${
            expanded ? "w-[236px] shadow-[12px_0_36px_rgba(0,0,0,0.32)]" : "w-[72px]"
          }`}
        >
          <div
            ref={sidebarScrollRef}
            onScroll={(e) => {
              if (restoringSidebarScrollRef.current) return;
              const top = e.currentTarget.scrollTop;
              savedSidebarScrollTop = top;
              try {
                sessionStorage.setItem("stockly-sidebar-scroll", String(top));
              } catch {
                // ignore storage errors
              }
            }}
            className="flex-1 min-h-0 px-3 py-3.5 space-y-4 overflow-y-auto overscroll-contain"
          >
            <div className="pb-3 border-b border-[var(--border)]">
              <Link
                href="/"
                onClick={() => setSidebarHovered(false)}
                className="h-9 flex items-center px-1.5 gap-2.5 min-w-0"
              >
                <BrandLogo className="w-9 h-9 rounded-full object-contain shrink-0" />
                <span
                  className={`font-doto text-lg leading-none text-[var(--text-display)] tracking-[0.04em] whitespace-nowrap transition-opacity duration-150 ${
                    expanded ? "opacity-100" : "opacity-0 pointer-events-none"
                  }`}
                >
                  STOCKLY
                </span>
              </Link>
            </div>

            <nav aria-label="Primary navigation" className="space-y-3">
              {groups.map((grp, grpIdx) => {
                const items = visibleNav.filter((i) => i.group === grp);
                if (items.length === 0) return null;
                return (
                  <div key={grp} className="space-y-1">
                    <div className="h-6 px-3 flex items-center overflow-hidden">
                      <span
                        className={`text-[10px] font-mono leading-none uppercase tracking-[0.1em] text-[var(--text-disabled)] whitespace-nowrap transition-opacity duration-150 ${
                          expanded ? "opacity-100" : "opacity-0 w-0 overflow-hidden"
                        }`}
                      >
                        {grp}
                      </span>
                      {!expanded && grpIdx > 0 && (
                        <span className="block w-full h-px bg-[var(--border)]" />
                      )}
                    </div>
                    {items.map((item) => {
                      const Icon = item.icon;
                      const active =
                        item.href === "/"
                          ? pathname === "/"
                          : pathname.startsWith(item.href);
                      return (
                        <Link
                          key={item.href}
                          href={item.href}
                          onClick={() => setSidebarHovered(false)}
                          title={!expanded ? item.label : undefined}
                          className={`relative flex items-center px-4 gap-3 h-10 rounded-full text-sm transition-colors duration-150 ease-[cubic-bezier(0.16,1,0.3,1)] active:scale-[0.98] ${
                            active
                              ? "bg-[var(--surface-invert)] text-[var(--text-on-invert)] font-medium"
                              : "text-[var(--text-secondary)] hover:text-[var(--text-display)] hover:bg-[var(--surface)]"
                          }`}
                        >
                          <Icon className="w-4 h-4 shrink-0" />
                          <span
                            className={`flex-1 truncate whitespace-nowrap transition-opacity duration-150 ${
                              expanded ? "opacity-100" : "opacity-0 pointer-events-none"
                            }`}
                          >
                            {item.label}
                          </span>
                          {!expanded && item.href === "/inventory" && lowStockCount > 0 && (
                            <span className="absolute right-2.5 top-2.5 w-1.5 h-1.5 rounded-full bg-[var(--accent)]" />
                          )}
                          {expanded && item.href === "/inventory" && lowStockCount > 0 && (
                            <span className="px-1.5 py-0.5 rounded-full bg-[var(--accent)] text-white text-[10px] leading-none font-mono tabular-nums">
                              {lowStockCount}
                            </span>
                          )}
                        </Link>
                      );
                    })}
                  </div>
                );
              })}
            </nav>
          </div>

          <div className="p-3 border-t border-[var(--border)] space-y-1.5 shrink-0">
            {user?.role === "super_admin" && user.onboarding_completed === false && (
              <Link
                href="/onboarding"
                onClick={() => setSidebarHovered(false)}
                title={!expanded ? "Setup Wizard" : undefined}
                className={`flex items-center px-4 gap-3 h-9 rounded-full border text-[11px] font-mono uppercase tracking-[0.06em] whitespace-nowrap overflow-hidden ${
                  pathname === "/onboarding"
                    ? "border-[var(--accent)] text-[var(--accent)] bg-[var(--accent-subtle)]"
                    : "border-[var(--border-visible)] text-[var(--text-secondary)] hover:text-[var(--text-display)]"
                }`}
              >
                <Compass className="w-4 h-4 shrink-0" />
                <span
                  className={`truncate transition-opacity duration-150 ${
                    expanded ? "opacity-100" : "opacity-0 pointer-events-none"
                  }`}
                >
                  Setup Wizard
                </span>
              </Link>
            )}

            <Link
              href="/"
              onClick={() => setSidebarHovered(false)}
              title={!expanded ? "Customer Shop" : undefined}
              className="flex items-center px-4 gap-3 h-10 rounded-full border border-[var(--border-visible)] text-xs font-mono uppercase tracking-[0.06em] text-[var(--text-primary)] hover:border-[var(--text-display)] overflow-hidden"
            >
              <Store className="w-4 h-4 shrink-0 text-[var(--accent)]" />
              <span
                className={`truncate whitespace-nowrap transition-opacity duration-150 ${
                  expanded ? "opacity-100" : "opacity-0 pointer-events-none"
                }`}
              >
                Customer Shop
              </span>
            </Link>

            <button
              type="button"
              onClick={handleLogout}
              title={!expanded ? "Sign Out" : undefined}
              className="w-full flex items-center px-4 gap-3 h-9 rounded-full text-xs font-mono uppercase tracking-[0.06em] text-[var(--text-secondary)] hover:text-[var(--accent)] transition-colors whitespace-nowrap overflow-hidden"
            >
              <LogOut className="w-4 h-4 shrink-0" />
              <span
                className={`transition-opacity duration-150 ${
                  expanded ? "opacity-100" : "opacity-0 pointer-events-none"
                }`}
              >
                Sign Out
              </span>
            </button>
          </div>
        </aside>
      </div>

      {/* Main Column */}
      <div className="flex-1 min-w-0 flex flex-col">
        {showOnboardingPrompt && (
          <div className="border-b border-[var(--border)] bg-[var(--surface)] px-4 md:px-6 py-2 flex flex-wrap items-center justify-between gap-2 text-xs font-mono">
            <span className="text-[var(--text-primary)]">
              [PLATFORM SETUP] Complete company profile, warehouse, and replenishment defaults.
            </span>
            <Link href="/onboarding" className="text-[var(--accent)] uppercase tracking-[0.08em] hover:underline">
              Launch Setup Wizard →
            </Link>
          </div>
        )}

        <header
          style={{ paddingTop: "calc(0.75rem + var(--app-safe-top, 0px))" }}
          className="sticky top-0 z-30 min-h-[72px] border-b border-[var(--border)] bg-[var(--black)] px-4 md:px-8 pb-3 flex items-center justify-between gap-3 sm:gap-4"
        >
          <div className="flex-1 min-w-0">
            <h1 className="font-doto text-xl sm:text-2xl lg:text-3xl font-bold text-[var(--text-display)] tracking-[-0.02em] leading-none truncate">
              {title}
            </h1>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setPaletteOpen(true)}
              aria-label="Search catalog and orders"
              className="h-10 w-10 sm:w-44 md:w-52 lg:w-60 xl:w-64 px-0 sm:px-3.5 rounded-full border border-[var(--border-visible)] text-[var(--text-secondary)] hover:text-[var(--text-display)] hover:border-[var(--text-display)] flex items-center justify-center sm:justify-between gap-2 transition-colors shrink-0"
            >
              <span className="flex items-center gap-2 min-w-0">
                <Search className="w-4 h-4 shrink-0" />
                <span className="hidden sm:inline text-xs font-mono whitespace-nowrap truncate">
                  Search...
                </span>
              </span>
              <kbd className="hidden md:inline-flex items-center px-1.5 py-0.5 rounded bg-[var(--surface)] border border-[var(--border)] text-[10px] font-mono text-[var(--text-secondary)] shrink-0">
                ⌘K
              </kbd>
            </button>

            {lowStockCount > 0 && (
              <Link
                href="/purchasing"
                className="h-10 px-3 rounded-full border border-[var(--accent)] bg-[var(--accent-subtle)] text-[var(--accent)] text-xs font-mono uppercase tracking-[0.06em] whitespace-nowrap inline-flex items-center gap-1.5 shrink-0"
              >
                <span className="w-1.5 h-1.5 rounded-full bg-[var(--accent)]" />
                <span>{lowStockCount} Low</span>
              </Link>
            )}

            <div ref={statusRef} className="relative hidden sm:block">
              <button
                type="button"
                onClick={() => {
                  const next = !statusOpen;
                  setAccountOpen(false);
                  setStatusOpen(next);
                  if (next && !sysStatus && !sysLoading) {
                    void refreshStatus();
                  }
                }}
                aria-expanded={statusOpen}
                aria-label="System health status"
                className="h-10 w-10 xl:w-auto xl:px-3 rounded-full border border-[var(--border-visible)] text-xs font-mono text-[var(--text-primary)] flex items-center justify-center gap-2 hover:border-[var(--text-display)] active:scale-95 transition-all duration-150"
              >
                <span
                  className={`w-2 h-2 rounded-full ${
                    sysStatus?.overall === "degraded"
                      ? "bg-[var(--warning)]"
                      : "bg-[var(--success)]"
                  }`}
                />
                <span className="hidden xl:inline uppercase tracking-[0.06em]">
                  {sysStatus?.overall === "degraded" ? "Degraded" : "Nominal"}
                </span>
              </button>

              {statusOpen && (
                <div
                  data-scroll-lock-allow="true"
                  className="absolute right-0 mt-2 w-72 rounded-[14px] border border-[var(--border-visible)] bg-[var(--surface)] p-4 space-y-3 z-50 anim-popover-in overscroll-contain"
                >
                  <div className="flex items-center justify-between">
                    <span className="label-tech">Service Readiness</span>
                    <button
                      type="button"
                      onClick={refreshStatus}
                      disabled={sysLoading}
                      aria-label="Refresh health status"
                      title="Refresh service readiness"
                      className="h-7 w-7 rounded-full border border-[var(--border)] flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-display)] hover:border-[var(--border-visible)] disabled:opacity-60 disabled:cursor-wait transition-colors"
                    >
                      <RefreshCw className={`w-3.5 h-3.5 ${sysLoading ? "animate-spin" : ""}`} />
                    </button>
                  </div>
                  <div className="divide-y divide-[var(--border)] border-t border-[var(--border)] max-h-64 overflow-y-auto">
                    {(sysStatus?.services || []).length === 0 ? (
                      <div className="px-3 py-3 text-[11px] font-mono text-[var(--text-secondary)] text-center">
                        Checking services...
                      </div>
                    ) : (
                      (sysStatus?.services || []).map((svc) => (
                        <div
                          key={svc.key}
                          className="py-2.5 flex items-center justify-between gap-2 text-xs"
                        >
                          <div className="flex items-center gap-2">
                            <span
                              className={`w-2 h-2 rounded-full ${
                                svc.healthy ? "bg-[var(--success)]" : "bg-[var(--accent)]"
                              }`}
                            />
                            <span className="text-[var(--text-display)]">{svc.label}</span>
                          </div>
                          <span className="font-mono text-[11px] text-[var(--text-secondary)] tabular-nums">
                            {svc.healthy ? `${svc.latency_ms}ms` : `ERR ${svc.status}`}
                          </span>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>

            <div ref={accountRef} className="relative">
              <button
                type="button"
                onClick={() => {
                  setStatusOpen(false);
                  setAccountOpen((s) => !s);
                }}
                aria-expanded={accountOpen}
                aria-label="Account menu"
                className="h-10 w-10 lg:w-auto lg:px-3 rounded-full border border-[var(--border-visible)] text-[var(--text-display)] flex items-center justify-center gap-2 hover:border-[var(--text-display)] active:scale-95 transition-all duration-150"
              >
                {user?.avatar_url ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={user.avatar_url}
                    alt={user.name}
                    className="w-6 h-6 rounded-full object-cover border border-[var(--border-visible)]"
                  />
                ) : (
                  <span className="w-6 h-6 rounded-full bg-[var(--surface-invert)] text-[var(--text-on-invert)] text-[10px] font-mono font-bold flex items-center justify-center">
                    {initials || <User className="w-3.5 h-3.5" />}
                  </span>
                )}
                <span className="hidden lg:inline text-xs font-medium max-w-[110px] xl:max-w-[130px] truncate">
                  {user?.name || "Account"}
                </span>
              </button>

              {accountOpen && (
                <div
                  data-scroll-lock-allow="true"
                  className="absolute right-0 mt-2 w-64 rounded-[14px] border border-[var(--border-visible)] bg-[var(--surface)] p-4 space-y-3 z-50 anim-popover-in overscroll-contain max-h-[82vh] overflow-y-auto"
                >
                  <div className="pb-3 border-b border-[var(--border)] space-y-1">
                    <div className="text-sm font-medium text-[var(--text-display)] truncate">
                      {user?.name || "Operator"}
                    </div>
                    <div className="text-[11px] font-mono text-[var(--text-secondary)] truncate">
                      {user?.email || ""}
                    </div>
                    {user?.role && (
                      <div className="pt-1">
                        <StatusBadge value={user.role} />
                      </div>
                    )}
                  </div>

                  <div className="space-y-1.5">
                    <div className="label-tech">Appearance</div>
                    <div className="grid grid-cols-3 gap-1.5">
                      {(
                        [
                          { id: "system", label: "Auto", icon: Monitor },
                          { id: "light", label: "Light", icon: Sun },
                          { id: "dark", label: "Dark", icon: Moon },
                        ] as const
                      ).map((item) => {
                        const Icon = item.icon;
                        const active = themePref === item.id;
                        return (
                          <button
                            key={item.id}
                            type="button"
                            onClick={() => applyTheme(item.id)}
                            className={`h-9 rounded-[8px] border text-[11px] font-mono flex items-center justify-center gap-1 transition-all duration-150 ${
                              active
                                ? "bg-[var(--surface-invert)] text-[var(--text-on-invert)] border-[var(--surface-invert)]"
                                : "border-[var(--border)] text-[var(--text-secondary)] hover:text-[var(--text-display)]"
                            }`}
                          >
                            <Icon className="w-3 h-3" />
                            <span>{item.label}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="pt-2 border-t border-[var(--border)] space-y-1">
                    {[
                      { href: "/account", label: "Account Settings", show: true },
                      { href: "/settings", label: "Store Settings", show: canSee("settings.manage") },
                      { href: "/integrations", label: "Integrations Vault", show: canSee("integrations.manage") },
                      {
                        href: "/onboarding",
                        label: "Setup Wizard",
                        show: user?.role === "super_admin" && user.onboarding_completed === false,
                      },
                      { href: "/", label: "Customer Shop", show: true },
                    ]
                      .filter((l) => l.show)
                      .map((lnk) => (
                        <Link
                          key={lnk.href}
                          href={lnk.href}
                          onClick={() => setAccountOpen(false)}
                          className="flex items-center justify-between px-2.5 h-9 rounded-[8px] text-xs font-mono text-[var(--text-primary)] hover:bg-[var(--surface-raised)] transition-colors"
                        >
                          <span>{lnk.label}</span>
                          <ChevronRight className="w-3.5 h-3.5" />
                        </Link>
                      ))}
                    <button
                      type="button"
                      onClick={handleLogout}
                      className="w-full flex items-center justify-between px-2.5 h-9 rounded-[8px] text-xs font-mono text-[var(--accent)] hover:bg-[var(--accent-subtle)] transition-colors"
                    >
                      <span>Sign Out</span>
                      <LogOut className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </header>

        <main className="flex-1 min-w-0 px-4 py-5 md:px-8 md:py-6 pb-24 md:pb-10 overflow-x-clip">
          <div key={pathname} className="anim-page-enter">
            {requiredPerm && authLoading ? (
              <div className="nd-card p-6 space-y-3 animate-pulse">
                <div className="h-4 w-48 rounded bg-[var(--border)]" />
                <div className="h-3 w-80 rounded bg-[var(--border)]" />
              </div>
            ) : !routeAllowed ? (
              <div className="max-w-lg mx-auto my-12 nd-card p-6 space-y-4 text-center">
                <div className="label-tech text-[var(--accent)]">403 · Access Restricted</div>
                <h2 className="text-lg font-semibold text-[var(--text-display)]">
                  Insufficient Permissions
                </h2>
                <p className="text-xs font-mono text-[var(--text-secondary)]">
                  Your current role (<span className="text-[var(--text-primary)]">{user?.role || "unknown"}</span>) does not hold the{" "}
                  <span className="text-[var(--text-primary)]">{requiredPerm}</span> permission required for this workspace.
                </p>
                <div className="pt-1">
                  <Link href={fallbackHref} className="nd-btn-primary inline-flex h-10 px-5 items-center justify-center text-xs">
                    Go to Allowed Workspace
                  </Link>
                </div>
              </div>
            ) : (
              children
            )}
          </div>
        </main>
      </div>

      {/* Mobile Bottom Navigation */}
      <nav
        aria-label="Mobile navigation"
        style={{ paddingBottom: "var(--app-safe-bottom, 0px)" }}
        className="md:hidden fixed bottom-0 inset-x-0 z-40 min-h-16 border-t border-[var(--border)] bg-[var(--black)] px-2 pt-1 grid grid-cols-5 items-center"
      >
        {mobilePrimary.map((item) => {
          const Icon = item.icon;
          const active =
            item.href === "/" ? pathname === "/" : pathname.startsWith(item.href);
          return (
            <Link
              key={item.href}
              href={item.href}
              className={`flex flex-col items-center justify-center gap-1 py-1.5 rounded-[10px] text-[10px] font-mono ${
                active
                  ? "text-[var(--text-display)] font-bold"
                  : "text-[var(--text-secondary)]"
              }`}
            >
              <Icon className={`w-4 h-4 ${active ? "text-[var(--accent)]" : ""}`} />
              <span>{item.short}</span>
            </Link>
          );
        })}
        <button
          type="button"
          onClick={() => setMoreOpen(true)}
          className="flex flex-col items-center justify-center gap-1 py-1.5 rounded-[10px] text-[10px] font-mono text-[var(--text-secondary)]"
        >
          <Menu className="w-4 h-4" />
          <span>More</span>
        </button>
      </nav>

      {/* Mobile More Sheet */}
      <SlideDrawer
        open={moreOpen}
        onClose={() => setMoreOpen(false)}
        title="Workspaces"
        subtitle="Stockly Navigation & Preferences"
      >
        <div className="divide-y divide-[var(--border)] border-y border-[var(--border)]">
          {visibleNav.slice(4).map((item) => {
            const Icon = item.icon;
            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => setMoreOpen(false)}
                className="flex items-center justify-between px-1 h-12 text-sm text-[var(--text-display)] hover:text-[var(--accent)] transition-colors"
              >
                <span className="flex items-center gap-3">
                  <Icon className="w-4 h-4 text-[var(--accent)]" />
                  {item.label}
                </span>
                <ChevronRight className="w-4 h-4 text-[var(--text-secondary)]" />
              </Link>
            );
          })}
          {user?.role === "super_admin" && user.onboarding_completed === false && (
            <Link
              href="/onboarding"
              onClick={() => setMoreOpen(false)}
              className="flex items-center justify-between px-1 h-12 text-sm text-[var(--text-display)] hover:text-[var(--accent)] transition-colors"
            >
              <span className="flex items-center gap-3">
                <Compass className="w-4 h-4 text-[var(--accent)]" />
                Platform Setup Wizard
              </span>
              <ChevronRight className="w-4 h-4 text-[var(--text-secondary)]" />
            </Link>
          )}
          <Link
            href="/"
            onClick={() => setMoreOpen(false)}
            className="flex items-center justify-between px-1 h-12 text-sm text-[var(--text-display)] hover:text-[var(--accent)] transition-colors"
          >
            <span className="flex items-center gap-3">
              <Store className="w-4 h-4 text-[var(--accent)]" />
              Customer Storefront
            </span>
            <ChevronRight className="w-4 h-4 text-[var(--text-secondary)]" />
          </Link>
        </div>

        <div className="pt-4 space-y-2">
          <div className="label-tech">Theme Preference</div>
          <div className="grid grid-cols-3 gap-2">
            {(["system", "light", "dark"] as const).map((mode) => (
              <button
                key={mode}
                type="button"
                onClick={() => applyTheme(mode)}
                className={`h-11 rounded-[10px] border text-xs font-mono uppercase ${
                  themePref === mode
                    ? "bg-[var(--surface-invert)] text-[var(--text-on-invert)] border-[var(--surface-invert)]"
                    : "border-[var(--border-visible)] text-[var(--text-primary)]"
                }`}
              >
                {mode}
              </button>
            ))}
          </div>
        </div>

        <button
          type="button"
          onClick={handleLogout}
          className="nd-btn-destructive w-full h-11 justify-center gap-2"
        >
          <LogOut className="w-4 h-4" /> Sign Out
        </button>
      </SlideDrawer>

      {paletteOpen && (
        <CommandPalette open={paletteOpen} onClose={() => setPaletteOpen(false)} canSee={canSee} />
      )}
    </div>
  );
}
