"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import dynamic from "next/dynamic";
import {
  ArrowLeft,
  ChevronDown,
  ExternalLink,
  Monitor,
  Moon,
  ShieldCheck,
  Sun,
} from "lucide-react";
import { BrandLogo } from "@/components/ui/BrandLogo";

const SwaggerViewer = dynamic(
  () => import("@/components/SwaggerViewer").then((m) => m.SwaggerViewer),
  {
    ssr: false,
    loading: () => (
      <div className="rounded-[14px] border border-[var(--border-visible)] bg-[var(--surface)] p-12 text-center text-xs font-mono uppercase tracking-[0.08em] text-[var(--text-secondary)]">
        Loading OpenAPI Explorer...
      </div>
    ),
  }
);

type ServiceKey = "orders" | "inventory" | "reports" | "integrations";
type ThemePref = "system" | "light" | "dark";

const SERVICES: Array<{ key: ServiceKey; label: string; subtitle: string }> = [
  {
    key: "orders",
    label: "Orders & Customers",
    subtitle: "Laravel · Auth, Partners (Masked PII), Orders, CRM",
  },
  {
    key: "inventory",
    label: "Inventory",
    subtitle: "Go · Products, Quants, Reservations, Pickings",
  },
  {
    key: "reports",
    label: "Reports",
    subtitle: "Django · Order Sync, KPIs, CSV Export",
  },
  {
    key: "integrations",
    label: "Integrations Vault",
    subtitle: "Go · AES-256-GCM Credentials & Audit",
  },
];

function isServiceKey(value: string | null): value is ServiceKey {
  return (
    value === "orders" ||
    value === "inventory" ||
    value === "reports" ||
    value === "integrations"
  );
}

export function SwaggerConsoleClient({ operatorEmail }: { operatorEmail: string }) {
  const [service, setService] = useState<ServiceKey>("orders");
  const [themePref, setThemePref] = useState<ThemePref>("system");
  const [systemDark, setSystemDark] = useState(false);

  useEffect(() => {
    const param = new URLSearchParams(window.location.search).get("service");
    if (isServiceKey(param)) {
      setService(param);
    }
    try {
      const saved = localStorage.getItem("stockly-theme") as ThemePref | null;
      if (saved === "light" || saved === "dark" || saved === "system") {
        setThemePref(saved);
      }
    } catch {
      // ignore storage errors
    }
    if (typeof window !== "undefined" && window.matchMedia) {
      const mq = window.matchMedia("(prefers-color-scheme: dark)");
      const sync = () => setSystemDark(mq.matches);
      sync();
      mq.addEventListener("change", sync);
      return () => mq.removeEventListener("change", sync);
    }
  }, []);

  const resolvedDark = themePref === "dark" || (themePref === "system" && systemDark);

  useEffect(() => {
    document.documentElement.classList.toggle("dark-mode", resolvedDark);
    return () => {
      document.documentElement.classList.remove("dark-mode");
    };
  }, [resolvedDark]);

  function applyTheme(next: ThemePref) {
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
  }

  function selectService(next: ServiceKey) {
    setService(next);
    const url = new URL(window.location.href);
    url.searchParams.set("service", next);
    window.history.replaceState({}, "", url.toString());
  }

  const activeMeta = SERVICES.find((s) => s.key === service) ?? SERVICES[0];
  const specUrl = `/api/openapi/${service}`;

  return (
    <div className="min-h-screen bg-[var(--black)] text-[var(--text-primary)]">
      <header className="sticky top-0 z-20 border-b border-[var(--border)] bg-[var(--black)]/90 backdrop-blur pt-[var(--app-safe-top)]">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3.5 sm:px-6">
          <div className="flex items-center gap-3 min-w-0">
            <BrandLogo className="w-9 h-9 rounded-full object-contain shrink-0" />
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="font-doto text-lg sm:text-xl font-bold tracking-[-0.02em] text-[var(--text-display)]">
                  API Explorer
                </span>
                <span className="hidden sm:inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full border border-[var(--border-visible)] text-[10px] font-mono uppercase tracking-[0.08em] text-[var(--text-secondary)]">
                  <span className="w-1.5 h-1.5 rounded-full bg-[var(--success)]" />
                  Super Admin
                </span>
              </div>
              <div className="text-[11px] font-mono text-[var(--text-secondary)] truncate">
                {operatorEmail} · Protected OpenAPI 3.0
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div
              role="group"
              aria-label="Theme appearance"
              className="inline-flex items-center rounded-full border border-[var(--border-visible)] bg-[var(--surface)] p-0.5"
            >
              {(
                [
                  { id: "light", label: "Light theme", Icon: Sun },
                  { id: "system", label: "System theme", Icon: Monitor },
                  { id: "dark", label: "Dark theme", Icon: Moon },
                ] as const
              ).map(({ id, label, Icon }) => {
                const active = themePref === id;
                return (
                  <button
                    key={id}
                    type="button"
                    aria-label={label}
                    aria-pressed={active}
                    onClick={() => applyTheme(id)}
                    style={
                      active
                        ? {
                            backgroundColor: "var(--surface-invert)",
                            color: "var(--text-on-invert)",
                          }
                        : undefined
                    }
                    className={`h-9 w-9 rounded-full flex items-center justify-center transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--text-display)] ${
                      active
                        ? "font-medium"
                        : "text-[var(--text-secondary)] hover:text-[var(--text-display)]"
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                  </button>
                );
              })}
            </div>

            <a
              href={specUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="nd-btn-secondary h-10 px-3.5 text-xs gap-1.5"
            >
              <span>OpenAPI Spec</span>
              <ExternalLink className="h-3.5 w-3.5" />
            </a>
            <Link href="/dashboard" className="nd-btn-primary h-10 px-4 text-xs gap-1.5">
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>Workspace</span>
            </Link>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6 pb-[calc(2.5rem+var(--app-safe-bottom))] space-y-6">
        <section className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 pb-5 border-b border-[var(--border)]">
          <div className="space-y-1">
            <div className="label-tech">Service Reference · /api/proxy/{service}</div>
            <h1 className="font-doto text-2xl sm:text-3xl font-bold tracking-[-0.02em] text-[var(--text-display)]">
              {activeMeta.label}
            </h1>
            <p className="text-xs font-mono text-[var(--text-secondary)]">{activeMeta.subtitle}</p>
          </div>

          <div
            role="tablist"
            aria-label="Stockly backend services"
            className="flex flex-wrap items-center gap-2"
          >
            {SERVICES.map((item) => {
              const selected = item.key === service;
              return (
                <button
                  key={item.key}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  data-active={selected ? "true" : "false"}
                  onClick={() => selectService(item.key)}
                  style={
                    selected
                      ? {
                          backgroundColor: "var(--surface-invert)",
                          color: "var(--text-on-invert)",
                          borderColor: "var(--surface-invert)",
                        }
                      : {
                          backgroundColor: "var(--surface)",
                          color: "var(--text-secondary)",
                          borderColor: "var(--border-visible)",
                        }
                  }
                  className="nd-pill-tab h-9 px-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--text-display)]"
                >
                  {item.label}
                </button>
              );
            })}
          </div>
        </section>

        <details className="group border-b border-[var(--border)] pb-4">
          <summary className="cursor-pointer list-none flex items-center justify-between gap-3 py-1 text-xs font-mono uppercase tracking-[0.08em] text-[var(--text-display)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--text-display)] rounded-[6px]">
            <span className="inline-flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-[var(--accent)]" />
              Super-Admin Security Testing Notes
            </span>
            <ChevronDown className="h-4 w-4 text-[var(--text-secondary)] transition-transform duration-200 group-open:rotate-180" />
          </summary>
          <div className="pt-3 grid grid-cols-1 md:grid-cols-2 gap-4 text-xs text-[var(--text-secondary)] leading-relaxed">
            <p>
              Requests execute through <code className="font-mono text-[var(--text-display)]">/api/proxy/{service}</code> using your Super Admin HTTP-only session cookie or an explicit <code className="font-mono text-[var(--text-display)]">Authorization: Bearer ...</code> header. Backend direct docs URLs remain disabled.
            </p>
            <p>
              To test lower-privilege roles or rejected tokens (<code className="font-mono text-[var(--text-display)]">401</code> / <code className="font-mono text-[var(--text-display)]">403</code> / <code className="font-mono text-[var(--text-display)]">422</code> / <code className="font-mono text-[var(--text-display)]">429</code>), click <strong className="text-[var(--text-display)]">Authorize</strong> below and paste a token from <code className="font-mono text-[var(--text-display)]">POST /api/auth/login</code>.
            </p>
          </div>
        </details>

        <SwaggerViewer url={specUrl} isDark={resolvedDark} />
      </main>
    </div>
  );
}
