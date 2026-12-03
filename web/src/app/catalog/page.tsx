"use client";

import React, { Suspense, useCallback, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Calculator, Plus, Search } from "lucide-react";
import { AppShell } from "@/components/shell/AppShell";
import { ActionMenu } from "@/components/ui/ActionMenu";
import { PaginationBar } from "@/components/ui/PaginationBar";
import { PopoverSelect } from "@/components/ui/PopoverSelect";
import { ProductThumb } from "@/components/ui/ProductThumb";
import { SlideDrawer } from "@/components/ui/SlideDrawer";
import { StatusBadge } from "@/components/ui/StatusBadge";
import {
  api,
  parseApiError,
  type Category,
  type PaginationMeta,
  type PriceEval,
  type Pricelist,
  type Product,
} from "@/lib/api";

function CatalogPageInner() {
  const router = useRouter();
  const params = useSearchParams();
  const [search, setSearch] = useState(params.get("search") || "");
  const [catFilter, setCatFilter] = useState("");
  const [page, setPage] = useState(1);

  const [products, setProducts] = useState<Product[]>([]);
  const [meta, setMeta] = useState<PaginationMeta | null>(null);
  const [categories, setCategories] = useState<Category[]>([]);
  const [pricelists, setPricelists] = useState<Pricelist[]>([]);

  const [createOpen, setCreateOpen] = useState(false);
  const [editTarget, setEditTarget] = useState<Product | null>(null);
  const [pricingOpen, setPricingOpen] = useState(false);

  const [formSku, setFormSku] = useState("");
  const [formName, setFormName] = useState("");
  const [formCatId, setFormCatId] = useState("1");
  const [formListPrice, setFormListPrice] = useState("100");
  const [formDiscPct, setFormDiscPct] = useState("0");
  const [formInitQty, setFormInitQty] = useState("40");
  const [formImageUrl, setFormImageUrl] = useState("");

  const [evalSku, setEvalSku] = useState("");
  const [evalQty, setEvalQty] = useState("10");
  const [evalPricelistId, setEvalPricelistId] = useState("1");
  const [evalResult, setEvalResult] = useState<PriceEval | null>(null);

  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");

  const loadProducts = useCallback(async () => {
    setError("");
    try {
      const res = await api.listProducts({
        page,
        per_page: 12,
        category_id: catFilter || undefined,
        search: search.trim() || undefined,
      });
      setProducts(res.data);
      setMeta(res.meta || null);
      if (res.data[0] && !evalSku) setEvalSku(res.data[0].sku);
    } catch (err) {
      setError(parseApiError(err, "Unable to load catalog"));
    }
  }, [page, catFilter, search, evalSku]);

  useEffect(() => {
    loadProducts();
  }, [loadProducts]);

  useEffect(() => {
    Promise.all([api.listCategories(), api.listPricelists()])
      .then(([cRes, plRes]) => {
        setCategories(cRes.data);
        setPricelists(plRes.data);
        if (cRes.data[0]) setFormCatId(String(cRes.data[0].id));
        if (plRes.data[0]) setEvalPricelistId(String(plRes.data[0].id));
      })
      .catch(() => {});
  }, []);

  async function handleCreateProduct(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const lp = Number(formListPrice) || 0;
      const disc = Math.min(90, Math.max(0, Number(formDiscPct) || 0));
      const oldPrice = disc > 0 ? Number((lp / (1 - disc / 100)).toFixed(2)) : lp;
      const created = await api.createProduct({
        sku: formSku.trim().toUpperCase(),
        name: formName.trim(),
        category_id: Number(formCatId),
        list_price: lp,
        old_price: oldPrice,
        initial_stock: Number(formInitQty) || 0,
        image_url: formImageUrl.trim() || undefined,
      });
      setCreateOpen(false);
      setFormSku("");
      setFormName("");
      setFormImageUrl("");
      setNotice(`Created SKU ${created.sku}.`);
      setPage(1);
      await loadProducts();
    } catch (err) {
      setError(parseApiError(err, "Unable to create product"));
    } finally {
      setBusy(false);
    }
  }

  async function handleUpdateProduct(e: React.FormEvent) {
    e.preventDefault();
    if (!editTarget) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const lp = Number(formListPrice) || 0;
      const disc = Math.min(90, Math.max(0, Number(formDiscPct) || 0));
      const oldPrice = disc > 0 ? Number((lp / (1 - disc / 100)).toFixed(2)) : lp;
      await api.updateProduct(editTarget.sku, {
        name: formName.trim(),
        list_price: lp,
        old_price: oldPrice,
        image_url: formImageUrl.trim() || undefined,
      });
      setEditTarget(null);
      setNotice(`Updated ${editTarget.sku}.`);
      await loadProducts();
    } catch (err) {
      setError(parseApiError(err, "Unable to update product"));
    } finally {
      setBusy(false);
    }
  }

  async function runPriceEval(e: React.FormEvent) {
    e.preventDefault();
    if (!evalSku) return;
    setBusy(true);
    setError("");
    try {
      const res = await api.evaluatePrice(
        evalSku,
        Math.max(1, Number(evalQty) || 1),
        Number(evalPricelistId) || 1
      );
      setEvalResult(res);
    } catch (err) {
      setError(parseApiError(err, "Pricing simulation failed"));
    } finally {
      setBusy(false);
    }
  }

  const lowStockCount = products.filter((p) => p.is_low_stock).length;

  return (
    <AppShell
      title="Product Catalog"
      subtitle="SKUs, pricing rules, volume tiers, and warehouse availability"
      lowStockCount={lowStockCount}
    >
      <div className="space-y-4">
        {notice && (
          <div className="nd-card p-3.5 border-[var(--success)] text-xs font-mono text-[var(--success)]">
            {notice}
          </div>
        )}
        {error && (
          <div className="nd-card p-3.5 border-[var(--accent)] text-xs font-mono text-[var(--accent)]">
            {error}
          </div>
        )}

        {/* Toolbar */}
        <div className="nd-card p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <div className="relative flex-1 min-w-[200px] sm:max-w-xs">
              <Search className="w-4 h-4 text-[var(--text-secondary)] absolute left-3 top-3.5" />
              <input
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(1);
                }}
                placeholder="Search SKU or name..."
                className="h-11 w-full pl-9 pr-3 rounded-[10px] border border-[var(--border-visible)] bg-[var(--surface-raised)] text-sm text-[var(--text-display)]"
              />
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setPricingOpen(true)}
                className="nd-btn-secondary h-11 px-4 gap-2"
              >
                <Calculator className="w-4 h-4" />
                <span>Tier Calculator</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setFormName("");
                  setFormListPrice("120");
                  setFormDiscPct("0");
                  setFormImageUrl("");
                  setCreateOpen(true);
                }}
                className="nd-btn-primary h-11 px-4 gap-2"
              >
                <Plus className="w-4 h-4" />
                <span>Add Product</span>
              </button>
            </div>
          </div>

          {/* Horizontally Scrollable Category Pills */}
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
            <button
              type="button"
              onClick={() => {
                setCatFilter("");
                setPage(1);
              }}
              className={`h-9 px-3.5 rounded-full text-xs font-mono uppercase tracking-[0.06em] whitespace-nowrap shrink-0 transition-colors ${
                catFilter === ""
                  ? "bg-[var(--surface-invert)] text-[var(--text-on-invert)]"
                  : "border border-[var(--border)] text-[var(--text-secondary)] hover:text-[var(--text-display)]"
              }`}
            >
              All Categories
            </button>
            {categories
              .filter((c) => c.name.trim().toLowerCase() !== "all")
              .map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => {
                  setCatFilter(String(c.id));
                  setPage(1);
                }}
                className={`h-9 px-3.5 rounded-full text-xs font-mono uppercase tracking-[0.06em] whitespace-nowrap shrink-0 transition-colors ${
                  catFilter === String(c.id)
                    ? "bg-[var(--surface-invert)] text-[var(--text-on-invert)]"
                    : "border border-[var(--border)] text-[var(--text-secondary)] hover:text-[var(--text-display)]"
                }`}
              >
                {c.name}
              </button>
            ))}
          </div>
        </div>

        {/* Product List */}
        <div className="nd-card p-5">
          {/* Mobile Product Cards */}
          <div className="md:hidden space-y-2.5">
            {products.map((p) => (
              <div
                key={p.sku}
                className="p-3.5 rounded-[12px] border border-[var(--border)] bg-[var(--surface-raised)] space-y-2.5"
              >
                <div className="flex items-center justify-between gap-2.5">
                  <div className="flex items-center gap-3 min-w-0">
                    <ProductThumb
                      sku={p.sku}
                      categoryName={p.category_name}
                      imageUrl={p.image_url}
                      size="sm"
                    />
                    <div className="min-w-0">
                      <div className="text-sm font-medium text-[var(--text-display)] truncate">
                        {p.name}
                      </div>
                      <div className="text-[11px] font-mono text-[var(--text-secondary)]">
                        {p.sku} · {p.category_name}
                      </div>
                    </div>
                  </div>
                  <ActionMenu
                    label={`Actions for ${p.sku}`}
                    items={[
                      {
                        label: "Edit SKU",
                        onSelect: () => {
                          setEditTarget(p);
                          setFormName(p.name);
                          setFormListPrice(String(p.list_price));
                          setFormDiscPct(String(p.sale_discount_pct));
                          setFormImageUrl(p.image_url || "");
                        },
                      },
                      {
                        label: "Evaluate Tier Price",
                        onSelect: () => {
                          setEvalSku(p.sku);
                          setPricingOpen(true);
                        },
                      },
                      {
                        label: "Inspect Stock Quants",
                        onSelect: () => router.push(`/inventory?search=${encodeURIComponent(p.sku)}`),
                      },
                    ]}
                  />
                </div>
                <div className="flex items-center justify-between text-xs font-mono pt-1 border-t border-[var(--border)]">
                  <span className="font-bold tabular-nums text-[var(--text-display)]">
                    ${p.price.toFixed(2)}
                  </span>
                  <span className="text-[var(--text-secondary)]">
                    Free: {Math.round(p.free_qty)}
                  </span>
                  <StatusBadge
                    value={p.is_low_stock ? "low" : "sale"}
                    label={p.is_low_stock ? "Low" : "In Stock"}
                  />
                </div>
              </div>
            ))}
          </div>

          {/* Desktop Table */}
          <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[var(--border)] text-[10px] font-mono uppercase tracking-[0.08em] text-[var(--text-secondary)]">
                  <th className="py-2.5 pr-3">Product</th>
                  <th className="py-2.5 px-3">Category</th>
                  <th className="py-2.5 px-3">List Price</th>
                  <th className="py-2.5 px-3">Discount</th>
                  <th className="py-2.5 px-3">Net Price</th>
                  <th className="py-2.5 px-3">Free</th>
                  <th className="py-2.5 px-3">Status</th>
                  <th className="py-2.5 pl-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border)] text-sm">
                {products.map((p) => (
                  <tr key={p.sku} className="hover:bg-[var(--surface-raised)]">
                    <td className="py-3 pr-3">
                      <div className="flex items-center gap-3">
                        <ProductThumb
                          sku={p.sku}
                          categoryName={p.category_name}
                          imageUrl={p.image_url}
                          size="sm"
                        />
                        <div>
                          <div className="font-medium text-[var(--text-display)]">{p.name}</div>
                          <div className="text-[11px] font-mono text-[var(--text-secondary)]">
                            {p.sku}
                          </div>
                        </div>
                      </div>
                    </td>
                    <td className="py-3 px-3 text-xs font-mono text-[var(--text-secondary)]">
                      {p.category_name}
                    </td>
                    <td className="py-3 px-3 font-mono tabular-nums text-[var(--text-secondary)]">
                      ${(p.old_price > p.price ? p.old_price : p.list_price).toFixed(2)}
                    </td>
                    <td className="py-3 px-3 font-mono tabular-nums text-[var(--text-secondary)]">
                      {p.sale_discount_pct}%
                    </td>
                    <td className="py-3 px-3 font-mono font-bold tabular-nums text-[var(--text-display)]">
                      ${p.price.toFixed(2)}
                    </td>
                    <td className="py-3 px-3 font-mono tabular-nums text-[var(--text-display)]">
                      {Math.round(p.free_qty)}
                    </td>
                    <td className="py-3 px-3">
                      <StatusBadge
                        value={p.is_low_stock ? "low" : "sale"}
                        label={p.is_low_stock ? "Low Stock" : "Healthy"}
                      />
                    </td>
                    <td className="py-3 pl-3 text-right">
                      <ActionMenu
                        label={`Actions for ${p.sku}`}
                        items={[
                          {
                            label: "Edit SKU",
                            onSelect: () => {
                              setEditTarget(p);
                              setFormName(p.name);
                              setFormListPrice(String(p.list_price));
                              setFormDiscPct(String(p.sale_discount_pct));
                              setFormImageUrl(p.image_url || "");
                            },
                          },
                          {
                            label: "Evaluate Tier Price",
                            onSelect: () => {
                              setEvalSku(p.sku);
                              setPricingOpen(true);
                            },
                          },
                          {
                            label: "Inspect Stock Quants",
                            onSelect: () =>
                              router.push(`/inventory?search=${encodeURIComponent(p.sku)}`),
                          },
                        ]}
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <PaginationBar meta={meta} onPageChange={setPage} />
        </div>
      </div>

      {/* Add Product Drawer */}
      <SlideDrawer
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Add Catalog Product"
        subtitle="Create SKU & Initial Warehouse Stock"
      >
        <form onSubmit={handleCreateProduct} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-mono uppercase tracking-[0.08em] text-[var(--text-secondary)] mb-1.5">
                SKU Code
              </label>
              <input
                required
                value={formSku}
                onChange={(e) => setFormSku(e.target.value)}
                placeholder="SKU-9"
                className="h-11 w-full px-3.5 rounded-[10px] border border-[var(--border-visible)] bg-[var(--surface-raised)] text-sm font-mono uppercase text-[var(--text-display)]"
              />
            </div>
            <div>
              <label className="block text-[11px] font-mono uppercase tracking-[0.08em] text-[var(--text-secondary)] mb-1.5">
                Category
              </label>
              <PopoverSelect
                value={formCatId}
                onChange={setFormCatId}
                options={categories.map((c) => ({ value: String(c.id), label: c.name }))}
              />
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-mono uppercase tracking-[0.08em] text-[var(--text-secondary)] mb-1.5">
              Product Name
            </label>
            <input
              required
              value={formName}
              onChange={(e) => setFormName(e.target.value)}
              placeholder="Atelier Heavyweight Tee"
              className="h-11 w-full px-3.5 rounded-[10px] border border-[var(--border-visible)] bg-[var(--surface-raised)] text-sm text-[var(--text-display)]"
            />
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="block text-[11px] font-mono uppercase tracking-[0.08em] text-[var(--text-secondary)] mb-1.5">
                List Price
              </label>
              <input
                type="number"
                step="0.01"
                min="0"
                required
                value={formListPrice}
                onChange={(e) => setFormListPrice(e.target.value)}
                className="h-11 w-full px-3 rounded-[10px] border border-[var(--border-visible)] bg-[var(--surface-raised)] text-sm font-mono text-[var(--text-display)]"
              />
            </div>
            <div>
              <label className="block text-[11px] font-mono uppercase tracking-[0.08em] text-[var(--text-secondary)] mb-1.5">
                Discount %
              </label>
              <input
                type="number"
                min="0"
                max="90"
                value={formDiscPct}
                onChange={(e) => setFormDiscPct(e.target.value)}
                className="h-11 w-full px-3 rounded-[10px] border border-[var(--border-visible)] bg-[var(--surface-raised)] text-sm font-mono text-[var(--text-display)]"
              />
            </div>
            <div>
              <label className="block text-[11px] font-mono uppercase tracking-[0.08em] text-[var(--text-secondary)] mb-1.5">
                Initial Qty
              </label>
              <input
                type="number"
                min="0"
                value={formInitQty}
                onChange={(e) => setFormInitQty(e.target.value)}
                className="h-11 w-full px-3 rounded-[10px] border border-[var(--border-visible)] bg-[var(--surface-raised)] text-sm font-mono text-[var(--text-display)]"
              />
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-mono uppercase tracking-[0.08em] text-[var(--text-secondary)] mb-1.5">
              Image URL (Optional)
            </label>
            <input
              type="url"
              value={formImageUrl}
              onChange={(e) => setFormImageUrl(e.target.value)}
              placeholder="https://..."
              className="h-11 w-full px-3.5 rounded-[10px] border border-[var(--border-visible)] bg-[var(--surface-raised)] text-sm text-[var(--text-display)]"
            />
          </div>

          <button type="submit" disabled={busy} className="nd-btn-primary w-full h-11 justify-center">
            {busy ? "Creating..." : "Create Product"}
          </button>
        </form>
      </SlideDrawer>

      {/* Edit Product Drawer */}
      <SlideDrawer
        open={Boolean(editTarget)}
        onClose={() => setEditTarget(null)}
        title={`Edit · ${editTarget?.sku || ""}`}
        subtitle="Update Product Title, Price & Thumbnail"
      >
        <form onSubmit={handleUpdateProduct} className="space-y-4">
          <div>
            <label className="block text-[11px] font-mono uppercase tracking-[0.08em] text-[var(--text-secondary)] mb-1.5">
              Product Name
            </label>
            <input
              required
              value={formName}
              onChange={(e) => setFormName(e.target.value)}
              className="h-11 w-full px-3.5 rounded-[10px] border border-[var(--border-visible)] bg-[var(--surface-raised)] text-sm text-[var(--text-display)]"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-mono uppercase tracking-[0.08em] text-[var(--text-secondary)] mb-1.5">
                List Price
              </label>
              <input
                type="number"
                step="0.01"
                min="0"
                required
                value={formListPrice}
                onChange={(e) => setFormListPrice(e.target.value)}
                className="h-11 w-full px-3.5 rounded-[10px] border border-[var(--border-visible)] bg-[var(--surface-raised)] text-sm font-mono text-[var(--text-display)]"
              />
            </div>
            <div>
              <label className="block text-[11px] font-mono uppercase tracking-[0.08em] text-[var(--text-secondary)] mb-1.5">
                Discount %
              </label>
              <input
                type="number"
                min="0"
                max="90"
                value={formDiscPct}
                onChange={(e) => setFormDiscPct(e.target.value)}
                className="h-11 w-full px-3.5 rounded-[10px] border border-[var(--border-visible)] bg-[var(--surface-raised)] text-sm font-mono text-[var(--text-display)]"
              />
            </div>
          </div>
          <div>
            <label className="block text-[11px] font-mono uppercase tracking-[0.08em] text-[var(--text-secondary)] mb-1.5">
              Image URL (Optional)
            </label>
            <input
              type="url"
              value={formImageUrl}
              onChange={(e) => setFormImageUrl(e.target.value)}
              placeholder="https://..."
              className="h-11 w-full px-3.5 rounded-[10px] border border-[var(--border-visible)] bg-[var(--surface-raised)] text-sm text-[var(--text-display)]"
            />
          </div>
          <button type="submit" disabled={busy} className="nd-btn-primary w-full h-11 justify-center">
            {busy ? "Saving..." : "Save Changes"}
          </button>
        </form>
      </SlideDrawer>

      {/* Tier Pricing Calculator Drawer */}
      <SlideDrawer
        open={pricingOpen}
        onClose={() => setPricingOpen(false)}
        title="Pricelist Tier Calculator"
        subtitle="Simulate Volume Breaks & Rules"
      >
        <form onSubmit={runPriceEval} className="space-y-4">
          <div>
            <label className="block text-[11px] font-mono uppercase tracking-[0.08em] text-[var(--text-secondary)] mb-1.5">
              Select Product
            </label>
            <PopoverSelect
              value={evalSku}
              onChange={setEvalSku}
              options={products.map((p) => ({
                value: p.sku,
                label: `${p.sku} · ${p.name}`,
              }))}
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-mono uppercase tracking-[0.08em] text-[var(--text-secondary)] mb-1.5">
                Pricelist
              </label>
              <PopoverSelect
                value={evalPricelistId}
                onChange={setEvalPricelistId}
                options={pricelists.map((pl) => ({
                  value: String(pl.id),
                  label: pl.name,
                }))}
              />
            </div>
            <div>
              <label className="block text-[11px] font-mono uppercase tracking-[0.08em] text-[var(--text-secondary)] mb-1.5">
                Quantity
              </label>
              <input
                type="number"
                min={1}
                value={evalQty}
                onChange={(e) => setEvalQty(e.target.value)}
                className="h-11 w-full px-3.5 rounded-[10px] border border-[var(--border-visible)] bg-[var(--surface-raised)] text-sm font-mono text-[var(--text-display)]"
              />
            </div>
          </div>
          <button type="submit" disabled={busy} className="nd-btn-primary w-full h-11 justify-center">
            Calculate Unit Price
          </button>

          {evalResult && (
            <div className="p-4 rounded-[12px] border border-[var(--border-visible)] bg-[var(--surface-raised)] space-y-2">
              <div className="text-[11px] font-mono uppercase tracking-[0.08em] text-[var(--text-secondary)]">
                {evalResult.pricelist_name}
              </div>
              <div className="text-2xl font-bold font-mono tabular-nums text-[var(--text-display)]">
                ${evalResult.unit_price.toFixed(2)} / unit
              </div>
              <div className="text-xs font-mono text-[var(--text-secondary)]">
                Base ${evalResult.base_price.toFixed(2)} · Discount {evalResult.discount_pct}%
              </div>
            </div>
          )}
        </form>
      </SlideDrawer>
    </AppShell>
  );
}

export default function CatalogPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-[var(--black)]" />}>
      <CatalogPageInner />
    </Suspense>
  );
}
