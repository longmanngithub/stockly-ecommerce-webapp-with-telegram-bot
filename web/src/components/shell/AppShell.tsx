"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Activity,
  Bot,
  Box,
  LayoutDashboard,
  Package,
  PanelLeftClose,
  PanelLeftOpen,
  Search,
  ShoppingBag,
  Store,
} from "lucide-react";

type ThemePref = "system" | "light" | "dark";

const NAV_ITEMS = [
  { href: "/", label: "Overview", short: "OVR", icon: LayoutDashboard, key: "1" },
  { href: "/catalog", label: "Catalog", short: "CAT", icon: Package, key: "2" },
  { href: "/inventory", label: "Inventory", short: "INV", icon: Box, key: "3" },
  { href: "/orders", label: "Orders", short: "ORD", icon: ShoppingBag, key: "4" },
  { href: "/reports", label: "Reports", short: "REP", icon: Activity, key: "5" },
  { href: "/bot", label: "Bot & Alerts", short: "BOT", icon: Bot, key: "6" },
];

export function AppShell({
  title = "Retail Inventory",
  subtitle,
  lowStockCount = 0,
  searchQuery,
  onSearchChange,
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
  const [localSearch, setLocalSearch] = useState("");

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
    const onKeyDown = (e: KeyboardEvent) => {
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
      // ignore
    }
  };

  const handleSearch = (val: string) => {
    if (onSearchChange) {
      onSearchChange(val);
    } else {
      setLocalSearch(val);
    }
  };

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!onSearchChange && localSearch.trim()) {
      router.push(`/catalog?q=${encodeURIComponent(localSearch.trim())}`);
    }
  };

  return (
    <div className="min-h-screen flex flex-col md:flex-row bg-[var(--black)] text-[var(--text-primary)]">
      {/* Desktop Collapsible Sidebar (Apple HIG: max 2 levels, no bottom-pinned critical actions) */}
      <aside
        aria-label="Primary Navigation"
        className={`hidden md:flex flex-col shrink-0 border-r border-[var(--border)] bg-[var(--surface)] transition-[width] duration-200 ${
          collapsed ? "w-[72px]" : "w-[216px]"
        }`}
      >
        <div className="h-16 px-4 flex items-center justify-between border-b border-[var(--border)]">
          <Link href="/" className="flex items-center gap-3 min-w-0">
            <span
              aria-hidden="true"
              className="w-8 h-8 rounded-lg bg-[var(--accent)] text-white font-doto text-lg font-bold flex items-center justify-center shrink-0"
            >
              S
            </span>
            {!collapsed && (
              <span className="font-mono-tech text-xs font-bold tracking-[0.12em] uppercase text-[var(--text-display)] truncate">
                STOCKLY
              </span>
            )}
          </Link>
          <button
            type="button"
            onClick={() => setCollapsed((c) => !c)}
            aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            className="w-8 h-8 flex items-center justify-center rounded-md text-[var(--text-secondary)] hover:text-[var(--text-display)] hover:bg-[var(--surface-raised)]"
          >
            {collapsed ? (
              <PanelLeftOpen className="w-4 h-4" strokeWidth={1.5} />
            ) : (
              <PanelLeftClose className="w-4 h-4" strokeWidth={1.5} />
            )}
          </button>
        </div>

        <nav className="flex-1 py-4 px-2 space-y-1">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active =
              item.href === "/" ? pathname === "/" : pathname.startsWith(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={active ? "page" : undefined}
                title={collapsed ? item.label : undefined}
                className={`min-h-[44px] px-3 rounded-lg flex items-center gap-3 transition-colors ${
                  active
                    ? "bg-[var(--surface-invert)] text-[var(--text-on-invert)]"
                    : "text-[var(--text-secondary)] hover:text-[var(--text-display)] hover:bg-[var(--surface-raised)]"
                }`}
              >
                <Icon className="w-[18px] h-[18px] shrink-0" strokeWidth={1.5} />
                {!collapsed && (
                  <>
                    <span className="font-mono-tech text-[11px] tracking-[0.08em] uppercase flex-1">
                      {item.label}
                    </span>
                    <span className="font-mono-tech text-[10px] opacity-55">
                      {item.key}
                    </span>
                  </>
                )}
              </Link>
            );
          })}
        </nav>

        <div className="p-3 border-t border-[var(--border)]">
          <Link
            href="/shop"
            className="min-h-[44px] px-3 rounded-lg border border-[var(--border-visible)] flex items-center justify-center gap-2 text-[var(--text-primary)] hover:border-[var(--text-display)] transition-colors"
          >
            <Store className="w-4 h-4 shrink-0" strokeWidth={1.5} />
            {!collapsed && (
              <span className="font-mono-tech text-[11px] tracking-[0.08em] uppercase">
                Customer Shop
              </span>
            )}
          </Link>
        </div>
      </aside>

      {/* Main Content Region */}
      <div className="flex-1 flex flex-col min-w-0 pb-20 md:pb-0">
        {/* Top Utility Toolbar */}
        <header className="h-16 px-4 md:px-6 border-b border-[var(--border)] bg-[var(--surface)] flex items-center justify-between gap-3 sticky top-0 z-20">
          <div className="min-w-0 flex items-center gap-3">
            <Link
              href="/"
              className="md:hidden w-8 h-8 rounded-lg bg-[var(--accent)] text-white font-doto text-base font-bold flex items-center justify-center shrink-0"
              aria-label="Stockly Home"
            >
              S
            </Link>
            <div className="min-w-0">
              <h1 className="text-base md:text-lg font-medium tracking-[-0.01em] text-[var(--text-display)] truncate">
                {title}
              </h1>
              {subtitle && (
                <p className="hidden sm:block label-tech text-[10px] truncate">
                  {subtitle}
                </p>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2 sm:gap-3">
            <form onSubmit={handleSearchSubmit} className="hidden lg:flex items-center relative">
              <Search
                className="w-3.5 h-3.5 text-[var(--text-secondary)] absolute left-3 pointer-events-none"
                strokeWidth={1.5}
              />
              <input
                type="search"
                aria-label="Search SKU or product"
                placeholder="Search SKU or product..."
                value={searchQuery ?? localSearch}
                onChange={(e) => handleSearch(e.target.value)}
                className="h-9 w-52 pl-8 pr-3 rounded-full border border-[var(--border-visible)] bg-[var(--black)] font-mono-tech text-xs text-[var(--text-primary)] placeholder:text-[var(--text-disabled)] focus:border-[var(--text-display)] outline-none"
              />
            </form>

            <span className="hidden sm:inline-flex h-9 px-3 items-center rounded-full border border-[var(--border-visible)] font-mono-tech text-[11px] tracking-[0.06em] text-[var(--text-secondary)]">
              USD
            </span>

            {lowStockCount > 0 && (
              <Link
                href="/inventory"
                className="h-9 px-3 rounded-full border border-[var(--accent)] bg-[var(--accent-subtle)] inline-flex items-center gap-1.5 font-mono-tech text-[11px] tracking-[0.06em] text-[var(--accent)]"
                aria-label={`${lowStockCount} low stock alerts`}
              >
                <span className="w-1.5 h-1.5 rounded-full bg-[var(--accent)]" aria-hidden="true" />
                {lowStockCount} LOW
              </Link>
            )}

            {/* Theme Segmented Switcher: SYS | LIGHT | DARK */}
            <div
              role="group"
              aria-label="Color appearance"
              className="h-9 p-0.5 rounded-full border border-[var(--border-visible)] bg-[var(--black)] inline-flex items-center"
            >
              {(["system", "light", "dark"] as ThemePref[]).map((mode) => {
                const selected = themePref === mode;
                const label = mode === "system" ? "SYS" : mode === "light" ? "LGT" : "DRK";
                return (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => applyTheme(mode)}
                    aria-pressed={selected}
                    className={`h-7 px-2.5 rounded-full font-mono-tech text-[10px] tracking-[0.08em] transition-colors ${
                      selected
                        ? "bg-[var(--text-display)] text-[var(--black)]"
                        : "text-[var(--text-secondary)] hover:text-[var(--text-display)]"
                    }`}
                  >
                    {label}
                  </button>
                );
              })}
            </div>
          </div>
        </header>

        <main className="flex-1 p-4 md:p-6 max-w-[1440px] w-full mx-auto">
          {children}
        </main>
      </div>

      {/* Mobile Bottom Tab Bar (Apple HIG: tabs navigate, min 44px touch targets) */}
      <nav
        aria-label="Mobile Navigation"
        className="md:hidden fixed bottom-0 inset-x-0 z-30 border-t border-[var(--border)] bg-[var(--surface)] px-2 py-1 flex items-center justify-around"
      >
        {NAV_ITEMS.slice(0, 5).map((item) => {
          const Icon = item.icon;
          const active =
            item.href === "/" ? pathname === "/" : pathname.startsWith(item.href);
          return (
            <Link
              key={item.href}
              href={item.href}
              aria-current={active ? "page" : undefined}
              className={`min-h-[44px] min-w-[44px] px-2 py-1 flex flex-col items-center justify-center gap-0.5 rounded-lg ${
                active ? "text-[var(--text-display)]" : "text-[var(--text-disabled)]"
              }`}
            >
              <Icon className="w-[18px] h-[18px]" strokeWidth={1.5} />
              <span className="font-mono-tech text-[9px] tracking-[0.08em]">
                {item.short}
              </span>
            </Link>
          );
        })}
        <Link
          href="/bot"
          aria-current={pathname.startsWith("/bot") ? "page" : undefined}
          className={`min-h-[44px] min-w-[44px] px-2 py-1 flex flex-col items-center justify-center gap-0.5 rounded-lg ${
            pathname.startsWith("/bot")
              ? "text-[var(--text-display)]"
              : "text-[var(--text-disabled)]"
          }`}
        >
          <Bot className="w-[18px] h-[18px]" strokeWidth={1.5} />
          <span className="font-mono-tech text-[9px] tracking-[0.08em]">BOT</span>
        </Link>
      </nav>
    </div>
  );
}
