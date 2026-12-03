"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft, ShoppingBag } from "lucide-react";
import { apiFetch, type Product, type SaleOrder } from "@/lib/api";

export default function CustomerShopPage() {
  const [products, setProducts] = useState<Product[]>([]);
  const [orders, setOrders] = useState<SaleOrder[]>([]);
  const [customerName, setCustomerName] = useState("Elena Vance");
  const [customerEmail, setCustomerEmail] = useState("elena@atelier.us");
  const [qtyBySku, setQtyBySku] = useState<Record<string, number>>({});
  const [banner, setBanner] = useState<string | null>(null);

  const load = useCallback(async () => {
    const [pRes, oRes] = await Promise.allSettled([
      apiFetch<{ data: Product[] }>("/api/proxy/inventory/api/v1/products"),
      apiFetch<{ data: SaleOrder[] }>("/api/proxy/orders/api/orders"),
    ]);
    if (pRes.status === "fulfilled") setProducts(pRes.value.data || []);
    if (oRes.status === "fulfilled") setOrders((oRes.value.data || []).slice(0, 8));
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const placeOrder = async (sku: string) => {
    const qty = qtyBySku[sku] || 1;
    setBanner(`[RESERVING ${qty} × ${sku}...]`);
    try {
      const order = await apiFetch<SaleOrder>("/api/proxy/orders/api/orders", {
        method: "POST",
        headers: { "Idempotency-Key": `shop-${sku}-${Date.now()}` },
        body: JSON.stringify({
          sku,
          quantity: qty,
          customer_name: customerName,
          customer_email: customerEmail,
          source: "web",
        }),
      });
      setBanner(`[ORDER ${order.name} CONFIRMED · $${order.amount_total.toFixed(2)} USD]`);
      await load();
    } catch (err) {
      setBanner(`[ERROR: ${err instanceof Error ? err.message : "out of stock"}]`);
    }
  };

  const cancelOrder = async (ref: string) => {
    setBanner(`[CANCELLING ${ref}...]`);
    try {
      await apiFetch(`/api/proxy/orders/api/orders/${encodeURIComponent(ref)}/cancel`, {
        method: "POST",
        body: JSON.stringify({ reason: "Customer storefront cancellation" }),
      });
      setBanner(`[CANCELLED ${ref} · STOCK RELEASED]`);
      await load();
    } catch (err) {
      setBanner(`[ERROR: ${err instanceof Error ? err.message : "cancel failed"}]`);
    }
  };

  return (
    <div className="min-h-screen bg-[var(--black)] text-[var(--text-primary)] p-4 md:p-8 max-w-6xl mx-auto space-y-6">
      <header className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-[var(--border)]">
        <div className="flex items-center gap-3">
          <Link
            href="/"
            className="w-10 h-10 rounded-full border border-[var(--border-visible)] flex items-center justify-center hover:border-[var(--text-display)]"
            aria-label="Back to Admin Console"
          >
            <ArrowLeft className="w-4 h-4" strokeWidth={1.5} />
          </Link>
          <div>
            <span className="label-tech">CUSTOMER STOREFRONT</span>
            <h1 className="font-doto text-3xl text-[var(--text-display)]">STOCKLY ATELIER</h1>
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          <input
            aria-label="Customer name"
            value={customerName}
            onChange={(e) => setCustomerName(e.target.value)}
            className="h-10 px-3 rounded-full border border-[var(--border-visible)] bg-[var(--surface)] font-mono-tech text-xs"
          />
          <input
            aria-label="Customer email"
            value={customerEmail}
            onChange={(e) => setCustomerEmail(e.target.value)}
            className="h-10 px-3 rounded-full border border-[var(--border-visible)] bg-[var(--surface)] font-mono-tech text-xs"
          />
        </div>
      </header>

      {banner && (
        <div className="px-4 py-2.5 rounded-lg border border-[var(--border-visible)] bg-[var(--surface)] font-mono-tech text-xs text-[var(--text-display)]">
          {banner}
        </div>
      )}

      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {products.map((p) => (
          <article key={p.sku} className="nd-card p-5 flex flex-col justify-between gap-4">
            <div>
              <div className="flex items-center justify-between">
                <span className="label-tech">{p.category_name}</span>
                <span className="font-mono-tech text-[11px] text-[var(--text-secondary)]">{p.sku}</span>
              </div>
              <h2 className="text-base font-medium text-[var(--text-display)] mt-2">{p.name}</h2>
              <p className="text-xs text-[var(--text-secondary)] mt-1">{p.description}</p>
            </div>

            <div className="space-y-3 pt-3 border-t border-[var(--border)]">
              <div className="flex items-baseline justify-between">
                <div>
                  <span className="font-mono-tech text-lg font-bold text-[var(--text-display)]">
                    ${p.list_price.toFixed(2)}
                  </span>
                  {p.old_price > p.list_price && (
                    <span className="ml-2 font-mono-tech text-xs line-through text-[var(--text-disabled)]">
                      ${p.old_price.toFixed(2)}
                    </span>
                  )}
                </div>
                <span className={`font-mono-tech text-[11px] ${p.free_qty <= 0 ? "text-[var(--accent)]" : "text-[var(--success)]"}`}>
                  {p.free_qty > 0 ? `${p.free_qty} IN STOCK` : "OUT OF STOCK"}
                </span>
              </div>

              <div className="flex gap-2">
                <input
                  type="number"
                  min={1}
                  max={Math.max(1, p.free_qty)}
                  aria-label={`Quantity for ${p.name}`}
                  value={qtyBySku[p.sku] || 1}
                  onChange={(e) =>
                    setQtyBySku((cur) => ({ ...cur, [p.sku]: Math.max(1, Number(e.target.value)) }))
                  }
                  className="w-16 h-11 px-2.5 rounded-full border border-[var(--border-visible)] bg-[var(--black)] font-mono-tech text-xs text-center"
                />
                <button
                  type="button"
                  disabled={p.free_qty <= 0}
                  onClick={() => void placeOrder(p.sku)}
                  className="nd-btn-primary flex-1 disabled:opacity-40"
                >
                  <ShoppingBag className="w-3.5 h-3.5" strokeWidth={1.5} />
                  Order
                </button>
              </div>
            </div>
          </article>
        ))}
      </section>

      <section className="nd-card p-5">
        <h2 className="text-base font-medium text-[var(--text-display)] mb-3">
          Recent Orders & Self-Service Tracking
        </h2>
        <div className="space-y-2">
          {orders.map((o) => (
            <div
              key={o.name}
              className="py-2.5 px-3 rounded-xl border border-[var(--border)] flex flex-wrap items-center justify-between gap-2"
            >
              <div className="font-mono-tech text-xs">
                <strong className="text-[var(--text-display)]">{o.name}</strong> · {o.partner_name} ·{" "}
                <span className="uppercase">{o.state}</span> · ${o.amount_total.toFixed(2)}
              </div>
              {o.state === "sale" && !o.locked && (
                <button
                  type="button"
                  onClick={() => void cancelOrder(o.name)}
                  className="nd-btn-destructive !min-h-[34px] !px-3.5 !text-[10px]"
                >
                  Cancel Order
                </button>
              )}
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
