"use client";

import React, { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import { Search, ArrowRight, Package, ShoppingCart, Target, X } from "lucide-react";
import { acquireScrollLock, releaseScrollLock } from "@/lib/scrollLock";
import { api, type CrmLead, type Product, type SaleOrder } from "@/lib/api";

export function CommandPalette({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [products, setProducts] = useState<Product[]>([]);
  const [orders, setOrders] = useState<SaleOrder[]>([]);
  const [leads, setLeads] = useState<CrmLead[]>([]);
  const [loading, setLoading] = useState(false);
  const [rendered, setRendered] = useState(false);
  const [visible, setVisible] = useState(false);
  const closeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (closeTimerRef.current) {
      clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }

    if (open) {
      let raf2 = 0;
      const raf1 = requestAnimationFrame(() => {
        setRendered(true);
        raf2 = requestAnimationFrame(() => setVisible(true));
      });
      return () => {
        cancelAnimationFrame(raf1);
        if (raf2) cancelAnimationFrame(raf2);
      };
    }

    const raf = requestAnimationFrame(() => {
      setVisible(false);
    });
    closeTimerRef.current = setTimeout(() => {
      setRendered(false);
    }, 220);

    return () => {
      cancelAnimationFrame(raf);
      if (closeTimerRef.current) {
        clearTimeout(closeTimerRef.current);
        closeTimerRef.current = null;
      }
    };
  }, [open]);

  useEffect(() => {
    if (!open) {
      setQuery("");
      return;
    }
    acquireScrollLock();
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    document.addEventListener("keydown", onKey);
    return () => {
      releaseScrollLock();
      document.removeEventListener("keydown", onKey);
    };
  }, [open, onClose]);

  useEffect(() => {
    if (!open) return;
    let active = true;
    const timer = setTimeout(async () => {
      setLoading(true);
      try {
        const [prodRes, ordRes, leadRes] = await Promise.all([
          api.listProducts({ search: query.trim() || undefined, per_page: 5 }),
          api.listOrders({ search: query.trim() || undefined, per_page: 5 }),
          api.listCrmLeads({ search: query.trim() || undefined, per_page: 5 }).catch(() => ({ data: [] as CrmLead[] })),
        ]);
        if (!active) return;
        setProducts(prodRes.data);
        setOrders(ordRes.data);
        setLeads(leadRes.data || []);
      } catch {
        // Silent in quick command search
      } finally {
        if (active) setLoading(false);
      }
    }, 150);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [open, query]);

  if (!rendered || typeof document === "undefined") return null;

  const navItems = [
    { label: "Overview Dashboard", href: "/dashboard" },
    { label: "Product Catalog & Variants", href: "/catalog" },
    { label: "Warehouse Inventory & Transfers", href: "/inventory" },
    { label: "Purchasing, RFQs & Agreements", href: "/purchasing" },
    { label: "CRM Pipeline, Leads & Forecast", href: "/crm" },
    { label: "Sales, Quotes & Templates", href: "/orders" },
    { label: "Invoicing, Bills & Payments", href: "/invoicing" },
    { label: "Contacts Directory", href: "/contacts" },
    { label: "Analytics & Reports", href: "/reports" },
    { label: "Bot & Alerts Simulator", href: "/bot" },
    { label: "Staff Directory", href: "/staff" },
    { label: "Customer Portal Accounts", href: "/customers" },
    { label: "Roles & Permissions (RBAC)", href: "/rbac" },
    { label: "Enterprise Audit Log", href: "/audit" },
    { label: "Integrations & Secrets Vault", href: "/integrations" },
    { label: "Platform Settings & Jobs", href: "/settings" },
    { label: "Customer Storefront", href: "/" },
  ].filter((item) =>
    query.trim()
      ? item.label.toLowerCase().includes(query.trim().toLowerCase())
      : true
  );

  function go(href: string) {
    onClose();
    router.push(href);
  }

  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-start justify-center pt-12 md:pt-20 px-4"
      role="dialog"
      aria-modal="true"
      aria-label="Global Search"
    >
      <div
        className={`fixed inset-0 bg-black/55 touch-none transition-opacity duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] ${
          visible ? "opacity-100" : "opacity-0"
        }`}
        onClick={onClose}
      />

      <div
        className={`relative z-10 w-full max-w-xl rounded-[16px] border border-[var(--border-visible)] bg-[var(--surface)] overflow-hidden transition-all duration-220 ease-[cubic-bezier(0.16,1,0.3,1)] ${
          visible
            ? "opacity-100 translate-y-0 scale-100"
            : "opacity-0 -translate-y-3 scale-[0.97]"
        }`}
      >
        <div className="px-4 py-3 border-b border-[var(--border)] flex items-center gap-3">
          <Search className="w-4 h-4 text-[var(--text-secondary)] shrink-0" />
          <input
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search SKU, product, order reference, or page..."
            className="w-full bg-transparent text-sm text-[var(--text-display)] placeholder:text-[var(--text-secondary)] focus:outline-none"
          />
          <button
            type="button"
            onClick={onClose}
            aria-label="Close search"
            className="h-8 w-8 rounded-full border border-[var(--border)] flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-display)]"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>

        <div
          data-scroll-lock-allow="true"
          className="max-h-[65vh] overflow-y-auto overscroll-contain p-3 space-y-4"
        >
          {products.length > 0 && (
            <div>
              <div className="px-2 pb-1.5 text-[10px] font-mono uppercase tracking-[0.08em] text-[var(--text-secondary)]">
                Products ({products.length})
              </div>
              <div className="space-y-1">
                {products.map((p) => (
                  <button
                    key={p.sku}
                    type="button"
                    onClick={() => go(`/catalog?search=${encodeURIComponent(p.sku)}`)}
                    className="w-full px-3 py-2.5 rounded-[10px] flex items-center justify-between gap-3 text-left hover:bg-[var(--surface-raised)] transition-colors"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <Package className="w-4 h-4 text-[var(--text-secondary)] shrink-0" />
                      <div className="min-w-0">
                        <div className="text-sm text-[var(--text-display)] truncate">{p.name}</div>
                        <div className="text-[11px] font-mono text-[var(--text-secondary)]">
                          {p.sku} · {p.category_name} · {Math.round(p.free_qty)} free
                        </div>
                      </div>
                    </div>
                    <span className="text-xs font-mono tabular-nums text-[var(--text-display)] shrink-0">
                      ${p.price.toFixed(2)}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {orders.length > 0 && (
            <div>
              <div className="px-2 pb-1.5 text-[10px] font-mono uppercase tracking-[0.08em] text-[var(--text-secondary)]">
                Orders ({orders.length})
              </div>
              <div className="space-y-1">
                {orders.map((o) => (
                  <button
                    key={o.name}
                    type="button"
                    onClick={() => go(`/orders?search=${encodeURIComponent(o.name)}`)}
                    className="w-full px-3 py-2.5 rounded-[10px] flex items-center justify-between gap-3 text-left hover:bg-[var(--surface-raised)] transition-colors"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <ShoppingCart className="w-4 h-4 text-[var(--text-secondary)] shrink-0" />
                      <div className="min-w-0">
                        <div className="text-sm font-mono text-[var(--text-display)] truncate">
                          {o.name} · {o.partner_name}
                        </div>
                        <div className="text-[11px] font-mono uppercase text-[var(--text-secondary)]">
                          {o.state} · {o.delivery_status}
                        </div>
                      </div>
                    </div>
                    <span className="text-xs font-mono tabular-nums text-[var(--text-display)] shrink-0">
                      ${o.amount_total.toFixed(2)}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {leads.length > 0 && (
            <div>
              <div className="px-2 pb-1.5 text-[10px] font-mono uppercase tracking-[0.08em] text-[var(--text-secondary)]">
                CRM Pipeline ({leads.length})
              </div>
              <div className="space-y-1">
                {leads.map((l) => (
                  <button
                    key={l.id}
                    type="button"
                    onClick={() => go(`/crm?lead=${l.id}`)}
                    className="w-full px-3 py-2.5 rounded-[10px] flex items-center justify-between gap-3 text-left hover:bg-[var(--surface-raised)] transition-colors"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <Target className="w-4 h-4 text-[var(--text-secondary)] shrink-0" />
                      <div className="min-w-0">
                        <div className="text-sm font-mono text-[var(--text-display)] truncate">
                          {l.reference} · {l.name}
                        </div>
                        <div className="text-[11px] font-mono uppercase text-[var(--text-secondary)]">
                          {l.stage_name} · {l.partner_name_resolved || "Prospect"}
                        </div>
                      </div>
                    </div>
                    <span className="text-xs font-mono tabular-nums text-[var(--text-display)] shrink-0">
                      ${l.expected_revenue.toLocaleString()}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}

          <div>
            <div className="px-2 pb-1.5 text-[10px] font-mono uppercase tracking-[0.08em] text-[var(--text-secondary)]">
              Workspaces
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-1">
              {navItems.map((item) => (
                <button
                  key={item.href}
                  type="button"
                  onClick={() => go(item.href)}
                  className="px-3 py-2 rounded-[10px] flex items-center justify-between text-sm text-[var(--text-primary)] hover:bg-[var(--surface-raised)] transition-colors"
                >
                  <span>{item.label}</span>
                  <ArrowRight className="w-3.5 h-3.5 text-[var(--text-secondary)]" />
                </button>
              ))}
            </div>
          </div>

          {loading && (
            <div className="px-2 text-[11px] font-mono uppercase tracking-[0.08em] text-[var(--text-secondary)]">
              Searching catalog & orders...
            </div>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
}
