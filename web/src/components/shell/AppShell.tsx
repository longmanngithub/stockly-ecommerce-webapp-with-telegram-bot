"use client";

import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import Link from "next/link";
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
  PanelLeftClose,
  PanelLeftOpen,
  Plug,
  Receipt,
  RefreshCw,
  Search,
  Settings,
  ShieldCheck,
  ShoppingBag,
  Store,
  Sun,
  Truck,
  User,
  UserCheck,
  Users,
  X,
} from "lucide-react";
import { api, type AuthUser, type SystemStatusResponse } from "@/lib/api";
import { acquireScrollLock, releaseScrollLock } from "@/lib/scrollLock";
import { BrandLogo } from "@/components/ui/BrandLogo";
import { CommandPalette } from "@/components/ui/CommandPalette";
import { SlideDrawer } from "@/components/ui/SlideDrawer";
import { StatusBadge } from "@/components/ui/StatusBadge";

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
  { href: "/", label: "Overview", short: "Home", group: "CORE", icon: LayoutDashboard },
  { href: "/catalog", label: "Catalog", short: "Catalog", group: "CORE", icon: Package, permission: "catalog.read" },
  { href: "/inventory", label: "Inventory", short: "Stock", group: "CORE", icon: Box, permission: "inventory.read" },
  { href: "/purchasing", label: "Purchasing", short: "Supply", group: "PROCUREMENT", icon: Truck, permission: "suppliers.read" },
  { href: "/orders", label: "Sales & Quotes", short: "Orders", group: "REVENUE", icon: ShoppingBag, permission: "orders.read" },
  { href: "/invoicing", label: "Invoicing", short: "Invoices", group: "REVENUE", icon: Receipt, permission: "invoices.read" },
  { href: "/contacts", label: "Contacts", short: "Contacts", group: "REVENUE", icon: Contact, permission: "orders.read" },
  { href: "/reports", label: "Analytics", short: "Reports", group: "REVENUE", icon: Activity, permission: "reports.read" },
  { href: "/bot", label: "Bot & Alerts", short: "Bot", group: "SYSTEM", icon: Bot, permission: "bot.manage" },
  { href: "/staff", label: "Staff", short: "Staff", group: "SYSTEM", icon: UserCheck, permission: "users.read" },
  { href: "/customers", label: "Customers", short: "Customers", group: "SYSTEM", icon: Users, permission: "users.read" },
  { href: "/rbac", label: "Roles & Permissions", short: "RBAC", group: "SYSTEM", icon: KeyRound, permission: "users.read" },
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
  const [collapsed, setCollapsed] = useState(false);
  const [themePref, setThemePref] = useState<ThemePref>("system");
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const [statusOpen, setStatusOpen] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);
  const [statusQuery, setStatusQuery] = useState("");
  const [accountQuery, setAccountQuery] = useState("");
  const [user, setUser] = useState<AuthUser | null>(null);
  const [sysStatus, setSysStatus] = useState<SystemStatusResponse | null>(null);
  const [sysLoading, setSysLoading] = useState(false);

  const statusRef = useRef<HTMLDivElement>(null);
  const accountRef = useRef<HTMLDivElement>(null);
  const sidebarScrollRef = useRef<HTMLDivElement>(null);
  const restoringSidebarScrollRef = useRef(false);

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
      const col = localStorage.getItem("stockly-sidebar-collapsed");
      if (col === "true") setCollapsed(true);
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
        const isStaff =
          u.role !== "customer" ||
          Boolean(u.roles?.some((r) => r.slug !== "customer")) ||
          Boolean(u.permissions?.some((p) => p !== "shop.checkout"));
        if (!isStaff && pathname !== "/account" && !pathname.startsWith("/account/")) {
          router.replace("/shop");
          return;
        }
        setUser(u);
      })
      .catch((err: unknown) => {
        if (!active) return;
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
    api
      .systemStatus()
      .then((res) => {
        if (active) setSysStatus(res);
      })
      .catch(() => {});
    return () => {
      active = false;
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
        setStatusQuery("");
      }
      if (accountRef.current && !accountRef.current.contains(e.target as Node)) {
        setAccountOpen(false);
        setAccountQuery("");
      }
    }
    function onEsc(e: KeyboardEvent) {
      if (e.key === "Escape") {
        setStatusOpen(false);
        setAccountOpen(false);
        setStatusQuery("");
        setAccountQuery("");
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
    setSysLoading(true);
    try {
      const res = await api.systemStatus();
      setSysStatus(res);
    } catch {
      // silent
    } finally {
      setSysLoading(false);
    }
  }

  async function handleLogout() {
    await api.logout().catch(() => {});
    router.push("/login");
    router.refresh();
  }

  const canSee = (perm?: string) => {
    if (!perm || !user?.permissions) return true;
    if (user.role === "super_admin") return true;
    return user.permissions.includes(perm);
  };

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

  return (
    <div className="min-h-screen flex bg-[var(--black)] text-[var(--text-primary)]">
      {/* Desktop Sticky Sidebar — clean non-overlapping header in both expanded and collapsed modes */}
      <aside
        className={`hidden md:flex sticky top-0 h-screen shrink-0 flex-col justify-between border-r border-[var(--border)] bg-[var(--black)] transition-[width] duration-250 ease-[cubic-bezier(0.16,1,0.3,1)] ${
          collapsed ? "w-[74px]" : "w-[232px]"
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
          className="p-3.5 space-y-5 overflow-y-auto"
        >
          <div
            className={
              collapsed
                ? "flex flex-col items-center gap-2.5 pb-3 border-b border-[var(--border)]"
                : "flex flex-row items-center justify-between gap-2 pb-3 border-b border-[var(--border)]"
            }
          >
            <Link href="/" className="flex items-center gap-2.5 min-w-0 shrink-0">
              <BrandLogo className="w-9 h-9 rounded-full object-contain shrink-0" />
              {!collapsed && (
                <div className="min-w-0">
                  <div className="font-doto text-lg leading-none text-[var(--text-display)] tracking-[0.04em]">
                    STOCKLY
                  </div>
                </div>
              )}
            </Link>
            <button
              type="button"
              onClick={() =>
                setCollapsed((c) => {
                  const next = !c;
                  try {
                    localStorage.setItem("stockly-sidebar-collapsed", String(next));
                  } catch {
                    // ignore
                  }
                  return next;
                })
              }
              aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
              className="w-8 h-8 rounded-full border border-[var(--border-visible)] flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-display)] hover:border-[var(--text-display)] shrink-0"
            >
              {collapsed ? (
                <PanelLeftOpen className="w-4 h-4" />
              ) : (
                <PanelLeftClose className="w-4 h-4" />
              )}
            </button>
          </div>

          <nav aria-label="Primary navigation" className="space-y-4">
            {groups.map((grp) => {
              const items = visibleNav.filter((i) => i.group === grp);
              if (items.length === 0) return null;
              return (
                <div key={grp} className="space-y-1">
                  {!collapsed && (
                    <div className="px-3 pb-1 text-[10px] font-mono uppercase tracking-[0.1em] text-[var(--text-disabled)]">
                      {grp}
                    </div>
                  )}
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
                        title={collapsed ? item.label : undefined}
                        className={`flex items-center ${
                          collapsed ? "justify-center px-0" : "gap-3 px-3"
                        } h-10 rounded-full text-sm transition-all duration-150 ease-[cubic-bezier(0.16,1,0.3,1)] active:scale-[0.98] ${
                          active
                            ? "bg-[var(--surface-invert)] text-[var(--text-on-invert)] font-medium"
                            : "text-[var(--text-secondary)] hover:text-[var(--text-display)] hover:bg-[var(--surface)]"
                        }`}
                      >
                        <Icon className="w-4 h-4 shrink-0" />
                        {!collapsed && (
                          <span className="flex-1 truncate">{item.label}</span>
                        )}
                        {!collapsed && item.href === "/inventory" && lowStockCount > 0 && (
                          <span className="px-1.5 py-0.5 rounded-full bg-[var(--accent)] text-white text-[10px] font-mono tabular-nums">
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

        <div className="p-3.5 border-t border-[var(--border)] space-y-1.5 shrink-0">
          {user?.role === "super_admin" && user.onboarding_completed === false && !collapsed && (
            <Link
              href="/onboarding"
              className={`flex items-center gap-2.5 px-3 h-9 rounded-full border text-[11px] font-mono uppercase tracking-[0.06em] ${
                pathname === "/onboarding"
                  ? "border-[var(--accent)] text-[var(--accent)] bg-[var(--accent-subtle)]"
                  : "border-[var(--border-visible)] text-[var(--text-secondary)] hover:text-[var(--text-display)]"
              }`}
            >
              <Compass className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">Setup Wizard</span>
            </Link>
          )}

          <Link
            href="/shop"
            title={collapsed ? "Customer Shop" : undefined}
            className={`flex items-center ${
              collapsed ? "justify-center px-0" : "gap-3 px-3"
            } h-10 rounded-full border border-[var(--border-visible)] text-xs font-mono uppercase tracking-[0.06em] text-[var(--text-primary)] hover:border-[var(--text-display)]`}
          >
            <Store className="w-4 h-4 shrink-0 text-[var(--accent)]" />
            {!collapsed && <span className="truncate">Customer Shop</span>}
          </Link>

          {!collapsed && (
            <button
              type="button"
              onClick={handleLogout}
              className="w-full flex items-center gap-3 px-3 h-9 rounded-full text-xs font-mono uppercase tracking-[0.06em] text-[var(--text-secondary)] hover:text-[var(--accent)] transition-colors"
            >
              <LogOut className="w-3.5 h-3.5 shrink-0" />
              <span>Sign Out</span>
            </button>
          )}
        </div>
      </aside>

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
          className="sticky top-0 z-30 min-h-[72px] border-b border-[var(--border)] bg-[var(--black)] px-4 md:px-8 pb-3 flex items-center justify-between gap-4"
        >
          <div className="flex-1 min-w-0">
            <h1 className="font-doto text-xl sm:text-3xl font-bold text-[var(--text-display)] tracking-[-0.02em] leading-none truncate">
              {title}
            </h1>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setPaletteOpen(true)}
              aria-label="Search catalog and orders"
              className="h-10 px-3 sm:px-3.5 rounded-full border border-[var(--border-visible)] text-[var(--text-secondary)] hover:text-[var(--text-display)] hover:border-[var(--text-display)] flex items-center gap-2 transition-colors"
            >
              <Search className="w-4 h-4 shrink-0" />
              <span className="hidden xl:inline text-xs font-mono whitespace-nowrap">
                Search...
              </span>
              <kbd className="hidden lg:inline px-1.5 py-0.5 rounded bg-[var(--surface)] border border-[var(--border)] text-[10px] font-mono text-[var(--text-secondary)]">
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
                  setStatusOpen((s) => {
                    if (s) setStatusQuery("");
                    return !s;
                  });
                }}
                aria-expanded={statusOpen}
                aria-label="System health status"
                className="h-10 px-3 rounded-full border border-[var(--border-visible)] text-xs font-mono text-[var(--text-primary)] flex items-center gap-2 hover:border-[var(--text-display)] active:scale-95 transition-all duration-150"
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
                      aria-label="Refresh health status"
                      className="h-7 w-7 rounded-full border border-[var(--border)] flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-display)] transition-colors"
                    >
                      <RefreshCw className={`w-3.5 h-3.5 ${sysLoading ? "animate-spin" : ""}`} />
                    </button>
                  </div>
                  <div className="px-2.5 py-1.5 rounded-[8px] border border-[var(--border)] bg-[var(--surface-raised)] flex items-center gap-2">
                    <Search className="w-3.5 h-3.5 text-[var(--text-secondary)] shrink-0" />
                    <input
                      type="text"
                      value={statusQuery}
                      onChange={(e) => setStatusQuery(e.target.value)}
                      placeholder="Filter services..."
                      aria-label="Filter service health"
                      className="w-full min-w-0 bg-transparent text-xs font-mono text-[var(--text-display)] placeholder:text-[var(--text-disabled)] focus:outline-none"
                    />
                    {statusQuery && (
                      <button
                        type="button"
                        aria-label="Clear service filter"
                        onClick={() => setStatusQuery("")}
                        className="text-[var(--text-secondary)] hover:text-[var(--text-display)]"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    )}
                  </div>
                  <div className="space-y-1.5 max-h-60 overflow-y-auto">
                    {(() => {
                      const q = statusQuery.trim().toLowerCase();
                      const filteredServices = (sysStatus?.services || []).filter(
                        (svc) =>
                          !q ||
                          svc.label.toLowerCase().includes(q) ||
                          svc.key.toLowerCase().includes(q)
                      );
                      if (filteredServices.length === 0) {
                        return (
                          <div className="px-3 py-3 text-[11px] font-mono text-[var(--text-secondary)] text-center">
                            No matching services
                          </div>
                        );
                      }
                      return filteredServices.map((svc) => (
                        <div
                          key={svc.key}
                          className="px-3 py-2 rounded-[8px] border border-[var(--border)] flex items-center justify-between gap-2 text-xs transition-colors hover:border-[var(--border-visible)]"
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
                      ));
                    })()}
                  </div>
                </div>
              )}
            </div>

            <div ref={accountRef} className="relative">
              <button
                type="button"
                onClick={() => {
                  setAccountOpen((s) => {
                    if (s) setAccountQuery("");
                    return !s;
                  });
                }}
                aria-expanded={accountOpen}
                aria-label="Account menu"
                className="h-10 px-2.5 sm:px-3 rounded-full border border-[var(--border-visible)] text-[var(--text-display)] flex items-center gap-2 hover:border-[var(--text-display)] active:scale-95 transition-all duration-150"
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
                <span className="hidden md:inline text-xs font-medium max-w-[110px] truncate">
                  {user?.name || "Account"}
                </span>
              </button>

              {accountOpen && (
                <div
                  data-scroll-lock-allow="true"
                  className="absolute right-0 mt-2 w-68 rounded-[14px] border border-[var(--border-visible)] bg-[var(--surface)] p-4 space-y-3 z-50 anim-popover-in overscroll-contain max-h-[82vh] overflow-y-auto"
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

                  <div className="px-2.5 py-1.5 rounded-[8px] border border-[var(--border)] bg-[var(--surface-raised)] flex items-center gap-2">
                    <Search className="w-3.5 h-3.5 text-[var(--text-secondary)] shrink-0" />
                    <input
                      type="text"
                      value={accountQuery}
                      onChange={(e) => setAccountQuery(e.target.value)}
                      placeholder="Search account & theme..."
                      aria-label="Search account options"
                      className="w-full min-w-0 bg-transparent text-xs font-mono text-[var(--text-display)] placeholder:text-[var(--text-disabled)] focus:outline-none"
                    />
                    {accountQuery && (
                      <button
                        type="button"
                        aria-label="Clear account search"
                        onClick={() => setAccountQuery("")}
                        className="text-[var(--text-secondary)] hover:text-[var(--text-display)]"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    )}
                  </div>

                  {(() => {
                    const q = accountQuery.trim().toLowerCase();
                    const themeOptions = (
                      [
                        { id: "system", label: "Auto", icon: Monitor },
                        { id: "light", label: "Light", icon: Sun },
                        { id: "dark", label: "Dark", icon: Moon },
                      ] as const
                    ).filter(
                      (item) =>
                        !q ||
                        item.label.toLowerCase().includes(q) ||
                        "appearance theme".includes(q)
                    );

                    const navLinks = [
                      { href: "/account", label: "Account Settings", show: true },
                      {
                        href: "/settings",
                        label: "Store Settings",
                        show: canSee("settings.manage"),
                      },
                      {
                        href: "/integrations",
                        label: "Integrations Vault",
                        show: canSee("integrations.manage"),
                      },
                      {
                        href: "/onboarding",
                        label: "Setup Wizard",
                        show: user?.role === "super_admin" && user.onboarding_completed === false,
                      },
                      { href: "/shop", label: "Customer Shop", show: true },
                    ].filter(
                      (l) => l.show && (!q || l.label.toLowerCase().includes(q))
                    );

                    const showSignOut = !q || "sign out logout".includes(q);

                    if (themeOptions.length === 0 && navLinks.length === 0 && !showSignOut) {
                      return (
                        <div className="py-3 text-center text-[11px] font-mono text-[var(--text-secondary)]">
                          No matching account actions
                        </div>
                      );
                    }

                    return (
                      <>
                        {themeOptions.length > 0 && (
                          <div className="space-y-1.5">
                            <div className="label-tech">Appearance</div>
                            <div className="grid grid-cols-3 gap-1.5">
                              {themeOptions.map((item) => {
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
                        )}

                        {(navLinks.length > 0 || showSignOut) && (
                          <div className="pt-2 border-t border-[var(--border)] space-y-1">
                            {navLinks.map((lnk) => (
                              <Link
                                key={lnk.href}
                                href={lnk.href}
                                onClick={() => {
                                  setAccountOpen(false);
                                  setAccountQuery("");
                                }}
                                className="flex items-center justify-between px-2.5 h-9 rounded-[8px] text-xs font-mono text-[var(--text-primary)] hover:bg-[var(--surface-raised)] transition-colors"
                              >
                                <span>{lnk.label}</span>
                                <ChevronRight className="w-3.5 h-3.5" />
                              </Link>
                            ))}
                            {showSignOut && (
                              <button
                                type="button"
                                onClick={handleLogout}
                                className="w-full flex items-center justify-between px-2.5 h-9 rounded-[8px] text-xs font-mono text-[var(--accent)] hover:bg-[var(--accent-subtle)] transition-colors"
                              >
                                <span>Sign Out</span>
                                <LogOut className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        )}
                      </>
                    );
                  })()}
                </div>
              )}
            </div>
          </div>
        </header>

        <main className="flex-1 min-w-0 px-4 py-5 md:px-8 md:py-6 pb-24 md:pb-10 overflow-x-clip">
          <div key={pathname} className="anim-page-enter">
            {children}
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
        <div className="space-y-2">
          {visibleNav.slice(4).map((item) => {
            const Icon = item.icon;
            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => setMoreOpen(false)}
                className="flex items-center justify-between px-4 h-12 rounded-[10px] border border-[var(--border-visible)] text-sm text-[var(--text-display)]"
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
              className="flex items-center justify-between px-4 h-12 rounded-[10px] border border-[var(--border-visible)] text-sm text-[var(--text-display)]"
            >
              <span className="flex items-center gap-3">
                <Compass className="w-4 h-4 text-[var(--accent)]" />
                Platform Setup Wizard
              </span>
              <ChevronRight className="w-4 h-4 text-[var(--text-secondary)]" />
            </Link>
          )}
          <Link
            href="/shop"
            onClick={() => setMoreOpen(false)}
            className="flex items-center justify-between px-4 h-12 rounded-[10px] border border-[var(--border-visible)] text-sm text-[var(--text-display)]"
          >
            <span className="flex items-center gap-3">
              <Store className="w-4 h-4 text-[var(--accent)]" />
              Customer Storefront
            </span>
            <ChevronRight className="w-4 h-4 text-[var(--text-secondary)]" />
          </Link>
        </div>

        <div className="pt-4 border-t border-[var(--border)] space-y-2">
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

      <CommandPalette open={paletteOpen} onClose={() => setPaletteOpen(false)} />
    </div>
  );
}
