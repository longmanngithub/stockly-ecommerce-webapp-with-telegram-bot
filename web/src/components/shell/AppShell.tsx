"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Activity,
  Bot,
  Box,
  ChevronRight,
  LayoutDashboard,
  LogOut,
  Menu,
  Monitor,
  Moon,
  Package,
  PanelLeftClose,
  PanelLeftOpen,
  RefreshCw,
  Search,
  ShieldCheck,
  ShoppingBag,
  Store,
  Sun,
  User,
} from "lucide-react";
import { api, type AuthUser, type SystemStatusResponse } from "@/lib/api";
import { CommandPalette } from "@/components/ui/CommandPalette";
import { SlideDrawer } from "@/components/ui/SlideDrawer";
import { StatusBadge } from "@/components/ui/StatusBadge";

type ThemePref = "system" | "light" | "dark";

const NAV_ITEMS = [
  { href: "/", label: "Overview", short: "Home", icon: LayoutDashboard, key: "1" },
  { href: "/catalog", label: "Catalog", short: "Catalog", icon: Package, key: "2" },
  { href: "/inventory", label: "Inventory", short: "Stock", icon: Box, key: "3" },
  { href: "/orders", label: "Orders", short: "Orders", icon: ShoppingBag, key: "4" },
  { href: "/reports", label: "Reports", short: "Reports", icon: Activity, key: "5" },
  { href: "/bot", label: "Bot & Alerts", short: "Bot", icon: Bot, key: "6" },
  { href: "/audit", label: "Audit Log", short: "Audit", icon: ShieldCheck, key: "7" },
];

export function AppShell({
  title = "Retail Inventory",
  subtitle,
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
  const [user, setUser] = useState<AuthUser | null>(null);
  const [sysStatus, setSysStatus] = useState<SystemStatusResponse | null>(null);
  const [sysLoading, setSysLoading] = useState(false);

  const statusRef = useRef<HTMLDivElement>(null);
  const accountRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    try {
      const saved = localStorage.getItem("stockly-theme") as ThemePref | null;
      if (saved === "light" || saved === "dark" || saved === "system") {
        setThemePref(saved);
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
        if (active) setUser(res.user);
      })
      .catch(() => {
        // handled by middleware / proxy
      });
    api
      .systemStatus()
      .then((res) => {
        if (active) setSysStatus(res);
      })
      .catch(() => {
        // ignore if degraded/unauthenticated
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setPaletteOpen((prev) => !prev);
        return;
      }
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const matched = NAV_ITEMS.find((item) => item.key === e.key);
      if (matched) {
        e.preventDefault();
        router.push(matched.href);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [router]);

  useEffect(() => {
    if (!statusOpen && !accountOpen) return;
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
      document.removeEventListener("mousedown", onDocClick);
      document.removeEventListener("keydown", onEsc);
    };
  }, [statusOpen, accountOpen]);

  const applyTheme = (next: ThemePref) => {
    setThemePref(next);
    try {
      if (next === "system") {
        localStorage.removeItem("stockly-theme");
        document.documentElement.removeAttribute("data-theme");
      } else {
        localStorage.setItem("stockly-theme", next);
        document.documentElement.setAttribute("data-theme", next);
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

  const initials = (user?.name || "ST")
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() || "")
    .join("");

  const mobilePrimary = NAV_ITEMS.slice(0, 4);

  return (
    <div className="min-h-screen flex bg-[var(--black)] text-[var(--text-primary)]">
      {/* Desktop Sticky Sidebar */}
      <aside
        className={`hidden md:flex sticky top-0 h-screen shrink-0 flex-col justify-between border-r border-[var(--border)] bg-[var(--surface)] transition-[width] duration-200 ${
          collapsed ? "w-[74px]" : "w-[228px]"
        }`}
      >
        <div className="p-3.5 space-y-5 overflow-y-auto">
          <div className="flex items-center justify-between gap-2">
            <Link href="/" className="flex items-center gap-2.5 min-w-0">
              <span className="w-9 h-9 rounded-full bg-[var(--accent)] text-white flex items-center justify-center font-mono-tech font-bold text-sm shrink-0">
                R
              </span>
              {!collapsed && (
                <div className="min-w-0">
                  <div className="text-sm font-medium text-[var(--text-display)] tracking-[-0.02em] truncate">
                    Stockly
                  </div>
                  <div className="text-[10px] font-mono uppercase tracking-[0.08em] text-[var(--text-secondary)]">
                    Enterprise v2
                  </div>
                </div>
              )}
            </Link>
            <button
              type="button"
              onClick={() => setCollapsed((c) => !c)}
              aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
              className="w-8 h-8 rounded-full border border-[var(--border)] flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-display)] hover:border-[var(--border-visible)] shrink-0"
            >
              {collapsed ? (
                <PanelLeftOpen className="w-4 h-4" />
              ) : (
                <PanelLeftClose className="w-4 h-4" />
              )}
            </button>
          </div>

          <nav aria-label="Primary navigation" className="space-y-1">
            {NAV_ITEMS.map((item) => {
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
                  className={`flex items-center gap-3 px-3 h-10 rounded-[10px] text-sm transition-colors ${
                    active
                      ? "bg-[var(--surface-invert)] text-[var(--text-on-invert)] font-medium"
                      : "text-[var(--text-secondary)] hover:text-[var(--text-display)] hover:bg-[var(--surface-raised)]"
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
          </nav>
        </div>

        <div className="p-3.5 border-t border-[var(--border)] space-y-2 shrink-0">
          <Link
            href="/shop"
            className="flex items-center gap-3 px-3 h-10 rounded-[10px] border border-[var(--border-visible)] text-xs font-mono uppercase tracking-[0.06em] text-[var(--text-primary)] hover:border-[var(--text-display)] hover:bg-[var(--surface-raised)]"
          >
            <Store className="w-4 h-4 shrink-0 text-[var(--accent)]" />
            {!collapsed && <span className="truncate">Customer Shop</span>}
          </Link>

          {!collapsed && (
            <button
              type="button"
              onClick={handleLogout}
              className="w-full flex items-center gap-3 px-3 h-9 rounded-[10px] text-xs font-mono uppercase tracking-[0.06em] text-[var(--text-secondary)] hover:text-[var(--accent)] hover:bg-[var(--accent-subtle)] transition-colors"
            >
              <LogOut className="w-3.5 h-3.5 shrink-0" />
              <span>Sign Out</span>
            </button>
          )}
        </div>
      </aside>

      {/* Main Column */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="sticky top-0 z-30 min-h-[64px] border-b border-[var(--border)] bg-[var(--surface)]/95 backdrop-blur px-4 md:px-6 py-2.5 flex items-center justify-between gap-3">
          <div className="flex-1 min-w-0">
            <h1 className="text-lg sm:text-xl md:text-2xl font-medium text-[var(--text-display)] tracking-[-0.02em] leading-tight">
              {title}
            </h1>
            {subtitle && (
              <p className="hidden lg:block text-[11px] font-mono text-[var(--text-secondary)] leading-snug">
                {subtitle}
              </p>
            )}
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {/* Global Search Trigger */}
            <button
              type="button"
              onClick={() => setPaletteOpen(true)}
              aria-label="Search catalog and orders"
              className="h-10 px-2.5 sm:px-3.5 rounded-full border border-[var(--border-visible)] bg-[var(--surface-raised)] text-[var(--text-secondary)] hover:text-[var(--text-display)] hover:border-[var(--text-primary)] flex items-center gap-2 transition-colors"
            >
              <Search className="w-4 h-4 shrink-0" />
              <span className="hidden lg:inline text-xs font-mono whitespace-nowrap">
                Search SKU, order, page...
              </span>
              <kbd className="hidden lg:inline px-1.5 py-0.5 rounded bg-[var(--surface)] border border-[var(--border)] text-[10px] font-mono text-[var(--text-secondary)]">
                ⌘K
              </kbd>
            </button>

            {/* Low-Stock Alert Pill */}
            {lowStockCount > 0 && (
              <Link
                href="/inventory"
                className="h-10 px-3 rounded-full border border-[var(--accent)]/40 bg-[var(--accent-subtle)] text-[var(--accent)] text-xs font-mono uppercase tracking-[0.06em] whitespace-nowrap inline-flex items-center gap-1.5 shrink-0"
              >
                <span className="w-1.5 h-1.5 rounded-full bg-[var(--accent)]" />
                <span>{lowStockCount} Low</span>
              </Link>
            )}

            {/* Live Service Health Popover */}
            <div ref={statusRef} className="relative hidden sm:block">
              <button
                type="button"
                onClick={() => setStatusOpen((s) => !s)}
                aria-expanded={statusOpen}
                aria-label="System health status"
                className="h-10 px-3 rounded-full border border-[var(--border-visible)] bg-[var(--surface-raised)] text-xs font-mono text-[var(--text-primary)] flex items-center gap-2 hover:border-[var(--text-display)]"
              >
                <span
                  className={`w-2 h-2 rounded-full ${
                    sysStatus?.overall === "degraded"
                      ? "bg-[var(--warning)]"
                      : "bg-[var(--success)]"
                  }`}
                />
                <span className="hidden xl:inline">
                  {sysStatus?.overall === "degraded" ? "Degraded" : "Healthy"}
                </span>
              </button>

              {statusOpen && (
                <div className="absolute right-0 mt-2 w-72 rounded-[14px] border border-[var(--border-visible)] bg-[var(--surface)] shadow-2xl p-4 space-y-3 z-50">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-mono uppercase tracking-[0.08em] text-[var(--text-secondary)]">
                      Microservice Readiness
                    </span>
                    <button
                      type="button"
                      onClick={refreshStatus}
                      aria-label="Refresh health status"
                      className="h-7 w-7 rounded-full border border-[var(--border)] flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-display)]"
                    >
                      <RefreshCw className={`w-3.5 h-3.5 ${sysLoading ? "animate-spin" : ""}`} />
                    </button>
                  </div>
                  <div className="space-y-2">
                    {(sysStatus?.services || []).map((svc) => (
                      <div
                        key={svc.key}
                        className="px-3 py-2 rounded-[8px] border border-[var(--border)] bg-[var(--surface-raised)] flex items-center justify-between gap-2 text-xs"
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
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Account & Theme Popup Menu */}
            <div ref={accountRef} className="relative">
              <button
                type="button"
                onClick={() => setAccountOpen((s) => !s)}
                aria-expanded={accountOpen}
                aria-label="Account menu"
                className="h-10 px-2.5 sm:px-3 rounded-full border border-[var(--border-visible)] bg-[var(--surface-raised)] text-[var(--text-display)] flex items-center gap-2 hover:border-[var(--text-display)]"
              >
                <span className="w-6 h-6 rounded-full bg-[var(--surface-invert)] text-[var(--text-on-invert)] text-[10px] font-mono font-bold flex items-center justify-center">
                  {initials || <User className="w-3.5 h-3.5" />}
                </span>
                <span className="hidden md:inline text-xs font-medium max-w-[110px] truncate">
                  {user?.name || "Account"}
                </span>
              </button>

              {accountOpen && (
                <div className="absolute right-0 mt-2 w-64 rounded-[14px] border border-[var(--border-visible)] bg-[var(--surface)] shadow-2xl p-4 space-y-3 z-50">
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
                    <div className="text-[10px] font-mono uppercase tracking-[0.08em] text-[var(--text-secondary)]">
                      Appearance
                    </div>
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
                            className={`h-9 rounded-[8px] border text-[11px] font-mono flex items-center justify-center gap-1 transition-colors ${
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
                    <Link
                      href="/audit"
                      onClick={() => setAccountOpen(false)}
                      className="flex items-center justify-between px-2.5 h-9 rounded-[8px] text-xs font-mono text-[var(--text-primary)] hover:bg-[var(--surface-raised)]"
                    >
                      <span>Audit Log</span>
                      <ChevronRight className="w-3.5 h-3.5" />
                    </Link>
                    <Link
                      href="/shop"
                      onClick={() => setAccountOpen(false)}
                      className="flex items-center justify-between px-2.5 h-9 rounded-[8px] text-xs font-mono text-[var(--text-primary)] hover:bg-[var(--surface-raised)]"
                    >
                      <span>Customer Shop</span>
                      <ChevronRight className="w-3.5 h-3.5" />
                    </Link>
                    <button
                      type="button"
                      onClick={handleLogout}
                      className="w-full flex items-center justify-between px-2.5 h-9 rounded-[8px] text-xs font-mono text-[var(--accent)] hover:bg-[var(--accent-subtle)]"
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

        <main className="flex-1 min-w-0 p-4 md:p-6 pb-24 md:pb-8 overflow-x-clip">
          {children}
        </main>
      </div>

      {/* Mobile Bottom Navigation */}
      <nav
        aria-label="Mobile navigation"
        className="md:hidden fixed bottom-0 inset-x-0 z-40 h-16 border-t border-[var(--border)] bg-[var(--surface)]/95 backdrop-blur px-2 grid grid-cols-5 items-center"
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
              <Icon
                className={`w-4 h-4 ${active ? "text-[var(--accent)]" : ""}`}
              />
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
        title="More Workspaces"
        subtitle="Stockly Navigation & Preferences"
      >
        <div className="space-y-2">
          {NAV_ITEMS.slice(4).map((item) => {
            const Icon = item.icon;
            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => setMoreOpen(false)}
                className="flex items-center justify-between px-4 h-12 rounded-[12px] border border-[var(--border)] bg-[var(--surface-raised)] text-sm text-[var(--text-display)]"
              >
                <span className="flex items-center gap-3">
                  <Icon className="w-4 h-4 text-[var(--accent)]" />
                  {item.label}
                </span>
                <ChevronRight className="w-4 h-4 text-[var(--text-secondary)]" />
              </Link>
            );
          })}
          <Link
            href="/shop"
            onClick={() => setMoreOpen(false)}
            className="flex items-center justify-between px-4 h-12 rounded-[12px] border border-[var(--border-visible)] bg-[var(--surface-raised)] text-sm text-[var(--text-display)]"
          >
            <span className="flex items-center gap-3">
              <Store className="w-4 h-4 text-[var(--accent)]" />
              Customer Storefront
            </span>
            <ChevronRight className="w-4 h-4 text-[var(--text-secondary)]" />
          </Link>
        </div>

        <div className="pt-4 border-t border-[var(--border)] space-y-2">
          <div className="text-[11px] font-mono uppercase tracking-[0.08em] text-[var(--text-secondary)]">
            Theme Preference
          </div>
          <div className="grid grid-cols-3 gap-2">
            {(["system", "light", "dark"] as const).map((mode) => (
              <button
                key={mode}
                type="button"
                onClick={() => applyTheme(mode)}
                className={`h-11 rounded-[10px] border text-xs font-mono uppercase ${
                  themePref === mode
                    ? "bg-[var(--surface-invert)] text-[var(--text-on-invert)] border-[var(--surface-invert)]"
                    : "border-[var(--border)] text-[var(--text-primary)]"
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
