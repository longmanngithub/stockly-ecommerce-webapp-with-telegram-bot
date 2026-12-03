"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Plus } from "lucide-react";
import { AppShell } from "@/components/shell/AppShell";
import { SegmentedMeter } from "@/components/charts/Charts";
import {
  apiFetch,
  type Category,
  type PriceEval,
  type Pricelist,
  type Product,
} from "@/lib/api";

export default function CatalogPage() {
  const [products, setProducts] = useState<Product[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [pricelists, setPricelists] = useState<Pricelist[]>([]);
  const [search, setSearch] = useState("");
  const [selectedCat, setSelectedCat] = useState<number>(0);
  const [status, setStatus] = useState<string | null>(null);

  // Create Product Form
  const [sku, setSku] = useState("");
  const [name, setName] = useState("");
  const [catId, setCatId] = useState<number>(2);
  const [listPrice, setListPrice] = useState("120");
  const [oldPrice, setOldPrice] = useState("140");
  const [initialStock, setInitialStock] = useState("50");
  const [minQty, setMinQty] = useState("15");

  // Pricelist Simulator
  const [simSku, setSimSku] = useState("SKU-1");
  const [simQty, setSimQty] = useState("5");
  const [simList, setSimList] = useState("1");
  const [simResult, setSimResult] = useState<PriceEval | null>(null);

  const load = useCallback(async () => {
    const [pRes, cRes, plRes] = await Promise.allSettled([
      apiFetch<{ data: Product[] }>("/api/proxy/inventory/api/v1/products"),
      apiFetch<{ data: Category[] }>("/api/proxy/inventory/api/v1/categories"),
      apiFetch<{ data: Pricelist[] }>("/api/proxy/inventory/api/v1/pricelists"),
    ]);
    if (pRes.status === "fulfilled") setProducts(pRes.value.data || []);
    if (cRes.status === "fulfilled") setCategories(cRes.value.data || []);
    if (plRes.status === "fulfilled") setPricelists(plRes.value.data || []);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const handleCreateProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    setStatus("[SAVING PRODUCT...]");
    try {
      await apiFetch("/api/proxy/inventory/api/v1/products", {
        method: "POST",
        body: JSON.stringify({
          sku: sku.trim().toUpperCase(),
          name: name.trim(),
          category_id: catId,
          list_price: Number(listPrice),
          old_price: Number(oldPrice),
          standard_price: Math.round(Number(listPrice) * 0.45 * 100) / 100,
          initial_stock: Number(initialStock),
          min_qty: Number(minQty),
          max_qty: Math.max(Number(minQty) * 3, Number(initialStock)),
          type: "consu",
        }),
      });
      setStatus(`[CREATED ${sku.trim().toUpperCase()}]`);
      setSku("");
      setName("");
      await load();
    } catch (err) {
      setStatus(`[ERROR: ${err instanceof Error ? err.message : "failed"}]`);
    }
  };

  const handleSimulatePrice = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await apiFetch<PriceEval>(
        `/api/proxy/inventory/api/v1/products/${encodeURIComponent(simSku)}/price?qty=${simQty}&pricelist_id=${simList}`
      );
      setSimResult(res);
    } catch (err) {
      setStatus(`[ERROR: ${err instanceof Error ? err.message : "price lookup failed"}]`);
    }
  };

  const visibleProducts = products.filter((p) => {
    if (selectedCat > 1 && p.category_id !== selectedCat) return false;
    if (search.trim()) {
      const q = search.trim().toLowerCase();
      return p.sku.toLowerCase().includes(q) || p.name.toLowerCase().includes(q);
    }
    return true;
  });

  return (
    <AppShell
      title="Product Catalog"
      subtitle="ODOO PRODUCT.TEMPLATE × PRODUCT.PRICELIST"
      lowStockCount={products.filter((p) => p.is_low_stock).length}
      searchQuery={search}
      onSearchChange={setSearch}
    >
      <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
        <div className="flex flex-wrap gap-2">
          {categories.map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={() => setSelectedCat(c.id)}
              className={`h-9 px-4 rounded-full border font-mono-tech text-[11px] uppercase tracking-[0.06em] ${
                selectedCat === c.id || (selectedCat === 0 && c.id === 1)
                  ? "border-[var(--text-display)] bg-[var(--text-display)] text-[var(--black)]"
                  : "border-[var(--border-visible)] text-[var(--text-secondary)]"
              }`}
            >
              {c.name}
            </button>
          ))}
        </div>
        {status && <span className="font-mono-tech text-xs">{status}</span>}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Catalog Table */}
        <section className="lg:col-span-8 nd-card p-5">
          <h2 className="text-base font-medium text-[var(--text-display)] mb-4">
            Active SKUs ({visibleProducts.length})
          </h2>
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left">
              <thead>
                <tr className="border-b border-[var(--border-visible)]">
                  <th className="py-2 pr-3 label-tech font-normal">SKU / Product</th>
                  <th className="py-2 px-3 label-tech font-normal">Category</th>
                  <th className="py-2 px-3 label-tech font-normal text-right">List Price</th>
                  <th className="py-2 px-3 label-tech font-normal text-right">Free Qty</th>
                  <th className="py-2 pl-3 label-tech font-normal w-32">Health</th>
                </tr>
              </thead>
              <tbody>
                {visibleProducts.map((p) => (
                  <tr key={p.sku} className="border-b border-[var(--border)] last:border-b-0">
                    <td className="py-3 pr-3">
                      <div className="font-medium text-sm text-[var(--text-display)]">{p.name}</div>
                      <div className="font-mono-tech text-[11px] text-[var(--text-secondary)]">
                        {p.sku} · {p.is_storable ? "Storable" : p.type}
                      </div>
                    </td>
                    <td className="py-3 px-3 font-mono-tech text-xs text-[var(--text-secondary)]">
                      {p.category_name}
                    </td>
                    <td className="py-3 px-3 text-right font-mono-tech text-sm">
                      ${p.list_price.toFixed(2)}
                    </td>
                    <td className="py-3 px-3 text-right font-mono-tech text-sm">
                      <span className={p.is_low_stock ? "text-[var(--accent)] font-bold" : ""}>
                        {p.free_qty}
                      </span>
                    </td>
                    <td className="py-3 pl-3">
                      <SegmentedMeter
                        value={p.free_qty}
                        max={Math.max(p.min_qty * 3, 100)}
                        segments={10}
                        tone={p.is_low_stock ? "danger" : "good"}
                        label={`${p.sku} stock health`}
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        {/* Right Sidebar: Pricelist Simulator + Add Product */}
        <div className="lg:col-span-4 space-y-5">
          <section className="nd-card p-5">
            <h2 className="text-base font-medium text-[var(--text-display)] mb-1">
              Odoo Pricelist Evaluator
            </h2>
            <p className="label-tech mb-4">RULE PRECEDENCE: VARIANT &gt; CATEGORY &gt; GLOBAL</p>
            <form onSubmit={handleSimulatePrice} className="space-y-3">
              <div>
                <label className="label-tech block mb-1" htmlFor="sim-sku">SKU</label>
                <select
                  id="sim-sku"
                  value={simSku}
                  onChange={(e) => setSimSku(e.target.value)}
                  className="w-full h-11 px-3 rounded-lg border border-[var(--border-visible)] bg-[var(--black)] font-mono-tech text-xs"
                >
                  {products.map((p) => (
                    <option key={p.sku} value={p.sku}>
                      {p.sku} — {p.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="label-tech block mb-1" htmlFor="sim-qty">Quantity</label>
                  <input
                    id="sim-qty"
                    type="number"
                    min={1}
                    value={simQty}
                    onChange={(e) => setSimQty(e.target.value)}
                    className="w-full h-11 px-3 rounded-lg border border-[var(--border-visible)] bg-[var(--black)] font-mono-tech text-xs"
                  />
                </div>
                <div>
                  <label className="label-tech block mb-1" htmlFor="sim-pl">Pricelist</label>
                  <select
                    id="sim-pl"
                    value={simList}
                    onChange={(e) => setSimList(e.target.value)}
                    className="w-full h-11 px-3 rounded-lg border border-[var(--border-visible)] bg-[var(--black)] font-mono-tech text-xs"
                  >
                    {pricelists.map((pl) => (
                      <option key={pl.id} value={pl.id}>
                        {pl.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <button type="submit" className="nd-btn-secondary w-full">
                Compute Price
              </button>
            </form>

            {simResult && (
              <div className="mt-4 pt-4 border-t border-[var(--border)] space-y-1.5 font-mono-tech text-xs">
                <div className="flex justify-between">
                  <span className="text-[var(--text-secondary)]">LIST PRICE</span>
                  <span>${simResult.base_price.toFixed(2)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[var(--text-secondary)]">DISCOUNT</span>
                  <span className="text-[var(--success)]">{simResult.discount_pct}%</span>
                </div>
                <div className="flex justify-between text-sm font-bold text-[var(--text-display)]">
                  <span>UNIT PRICE</span>
                  <span>${simResult.unit_price.toFixed(2)}</span>
                </div>
                <div className="text-[10px] text-[var(--text-secondary)]">
                  RULE: {simResult.applied_on || "base_list_price"}
                </div>
              </div>
            )}
          </section>

          <section className="nd-card p-5">
            <h2 className="text-base font-medium text-[var(--text-display)] mb-4">
              Create Product
            </h2>
            <form onSubmit={handleCreateProduct} className="space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="label-tech block mb-1" htmlFor="new-sku">SKU</label>
                  <input
                    id="new-sku"
                    required
                    placeholder="SKU-9"
                    value={sku}
                    onChange={(e) => setSku(e.target.value)}
                    className="w-full h-11 px-3 rounded-lg border border-[var(--border-visible)] bg-[var(--black)] font-mono-tech text-xs"
                  />
                </div>
                <div>
                  <label className="label-tech block mb-1" htmlFor="new-cat">Category</label>
                  <select
                    id="new-cat"
                    value={catId}
                    onChange={(e) => setCatId(Number(e.target.value))}
                    className="w-full h-11 px-3 rounded-lg border border-[var(--border-visible)] bg-[var(--black)] font-mono-tech text-xs"
                  >
                    {categories.filter((c) => c.id > 1).map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div>
                <label className="label-tech block mb-1" htmlFor="new-name">Name</label>
                <input
                  id="new-name"
                  required
                  placeholder="Minimalist Overshirt"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full h-11 px-3 rounded-lg border border-[var(--border-visible)] bg-[var(--black)] font-mono-tech text-xs"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="label-tech block mb-1" htmlFor="new-price">Sale Price ($)</label>
                  <input
                    id="new-price"
                    type="number"
                    step="0.01"
                    value={listPrice}
                    onChange={(e) => setListPrice(e.target.value)}
                    className="w-full h-11 px-3 rounded-lg border border-[var(--border-visible)] bg-[var(--black)] font-mono-tech text-xs"
                  />
                </div>
                <div>
                  <label className="label-tech block mb-1" htmlFor="new-old">MSRP ($)</label>
                  <input
                    id="new-old"
                    type="number"
                    step="0.01"
                    value={oldPrice}
                    onChange={(e) => setOldPrice(e.target.value)}
                    className="w-full h-11 px-3 rounded-lg border border-[var(--border-visible)] bg-[var(--black)] font-mono-tech text-xs"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="label-tech block mb-1" htmlFor="new-qty">Initial Stock</label>
                  <input
                    id="new-qty"
                    type="number"
                    value={initialStock}
                    onChange={(e) => setInitialStock(e.target.value)}
                    className="w-full h-11 px-3 rounded-lg border border-[var(--border-visible)] bg-[var(--black)] font-mono-tech text-xs"
                  />
                </div>
                <div>
                  <label className="label-tech block mb-1" htmlFor="new-min">Min Orderpoint</label>
                  <input
                    id="new-min"
                    type="number"
                    value={minQty}
                    onChange={(e) => setMinQty(e.target.value)}
                    className="w-full h-11 px-3 rounded-lg border border-[var(--border-visible)] bg-[var(--black)] font-mono-tech text-xs"
                  />
                </div>
              </div>
              <button type="submit" className="nd-btn-primary w-full">
                <Plus className="w-4 h-4" strokeWidth={1.5} />
                Add Product
              </button>
            </form>
          </section>
        </div>
      </div>
    </AppShell>
  );
}
