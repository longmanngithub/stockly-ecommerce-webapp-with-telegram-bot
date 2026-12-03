"use client";

import React, { Suspense, useCallback, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Calculator, Plus, Search, Truck } from "lucide-react";
import { AppShell } from "@/components/shell/AppShell";
import { ActionMenu } from "@/components/ui/ActionMenu";
import { PhotoUploader } from "@/components/ui/PhotoUploader";
import { PopoverSelect } from "@/components/ui/PopoverSelect";
import { ProductThumb } from "@/components/ui/ProductThumb";
import { SkeletonBox, SkeletonProvider } from "@/components/ui/Skeleton";
import { SlideDrawer } from "@/components/ui/SlideDrawer";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { useInfiniteScroll } from "@/hooks/useInfiniteScroll";
import {
  api,
  parseApiError,
  type Category,
  type PriceEval,
  type Pricelist,
  type Product,
  type ProductSupplierInfo,
  type Supplier,
} from "@/lib/api";

const TEMPLATE_PRODUCTS: Product[] = Array.from({ length: 6 }).map((_, i) => ({
  id: -(i + 1),
  sku: `SKU-${i + 1}`,
  name: "Loading catalog SKU",
  type: "consu",
  is_storable: true,
  category_id: 2,
  category_name: "T-shirts",
  price: 100,
  list_price: 100,
  old_price: 120,
  standard_price: 50,
  sale_discount_pct: 10,
  stock: 40,
  qty_available: 40,
  reserved_qty: 0,
  free_qty: 40,
  incoming_qty: 0,
  outgoing_qty: 0,
  virtual_available: 40,
  min_qty: 10,
  is_low_stock: false,
}));

function CatalogPageInner() {
  const router = useRouter();
  const params = useSearchParams();
  const [search, setSearch] = useState(params.get("search") || "");
  const [catFilter, setCatFilter] = useState("");
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);

  const [products, setProducts] = useState<Product[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [pricelists, setPricelists] = useState<Pricelist[]>([]);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);

  const [createOpen, setCreateOpen] = useState(false);
  const [editTarget, setEditTarget] = useState<Product | null>(null);
  const [pricingOpen, setPricingOpen] = useState(false);
  const [vendorTarget, setVendorTarget] = useState<Product | null>(null);
  const [vendorInfos, setVendorInfos] = useState<ProductSupplierInfo[]>([]);
  const [vSupplierId, setVSupplierId] = useState("");
  const [vCode, setVCode] = useState("");
  const [vPrice, setVPrice] = useState("45");
  const [vDelay, setVDelay] = useState("4");

  const [formSku, setFormSku] = useState("");
  const [formName, setFormName] = useState("");
  const [formCatId, setFormCatId] = useState("2");
  const [formListPrice, setFormListPrice] = useState("100");
  const [formDiscPct, setFormDiscPct] = useState("0");
  const [formInitQty, setFormInitQty] = useState("40");
  const [formImageUrl, setFormImageUrl] = useState("");
  const [formWeight, setFormWeight] = useState("0.45");
  const [formTracking, setFormTracking] = useState("none");
  const [formTags, setFormTags] = useState("");

  const [evalSku, setEvalSku] = useState("");
  const [evalQty, setEvalQty] = useState("10");
  const [evalPricelistId, setEvalPricelistId] = useState("1");
  const [evalResult, setEvalResult] = useState<PriceEval | null>(null);

  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");

  const fetchProducts = useCallback(
    async (pageNum: number, append: boolean) => {
      if (append) setLoadingMore(true);
      else setLoading(true);
      setError("");
      try {
        const res = await api.listProducts({
          page: pageNum,
          per_page: 12,
          category_id: catFilter || undefined,
          search: search.trim() || undefined,
        });
        setProducts((prev) => (append ? [...prev, ...res.data] : res.data));
        setHasMore(Boolean(res.meta?.has_more));
        setPage(pageNum);
        if (res.data[0] && !evalSku) setEvalSku(res.data[0].sku);
      } catch (err) {
        setError(parseApiError(err, "Unable to load catalog"));
      } finally {
        setLoading(false);
        setLoadingMore(false);
      }
    },
    [catFilter, search, evalSku]
  );

  useEffect(() => {
    fetchProducts(1, false);
  }, [fetchProducts]);

  useEffect(() => {
    Promise.all([api.listCategories(), api.listPricelists(), api.listSuppliers()])
      .then(([cRes, plRes, supRes]) => {
        const filteredCats = (cRes.data || []).filter((c) => c.name.trim().toLowerCase() !== "all");
        setCategories(filteredCats);
        setPricelists(plRes.data || []);
        setSuppliers(supRes.data || []);
        if (filteredCats[0]) setFormCatId(String(filteredCats[0].id));
        if (plRes.data[0]) setEvalPricelistId(String(plRes.data[0].id));
        if (supRes.data[0]) setVSupplierId(String(supRes.data[0].id));
      })
      .catch(() => {});
  }, []);

  const sentinelRef = useInfiniteScroll({
    hasMore,
    loading: loading || loadingMore,
    onLoadMore: () => fetchProducts(page + 1, true),
  });

  async function openVendorsDrawer(p: Product) {
    setVendorTarget(p);
    try {
      const res = await api.listProductSuppliers(p.sku);
      setVendorInfos(res.data || []);
    } catch {
      setVendorInfos([]);
    }
  }

  async function addVendorPrice(e: React.FormEvent) {
    e.preventDefault();
    if (!vendorTarget) return;
    setBusy(true);
    setError("");
    try {
      await api.upsertProductSupplier(vendorTarget.sku, {
        supplier_id: Number(vSupplierId),
        vendor_code: vCode.trim() || vendorTarget.sku,
        min_qty: 5,
        price: Number(vPrice) || 0,
        delay_days: Math.max(1, Number(vDelay) || 4),
      });
      const res = await api.listProductSuppliers(vendorTarget.sku);
      setVendorInfos(res.data || []);
      setVCode("");
    } catch (err) {
      setError(parseApiError(err, "Failed to assign supplier price"));
    } finally {
      setBusy(false);
    }
  }

  async function handleCreateProduct(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const lp = Number(formListPrice) || 0;
      const disc = Math.min(90, Math.max(0, Number(formDiscPct) || 0));
      const oldPrice = disc > 0 ? Number((lp / (1 - disc / 100)).toFixed(2)) : lp;
      const tags = formTags
        .split(",")
        .map((t) => t.trim())
        .filter(Boolean);
      const created = await api.createProduct({
        sku: formSku.trim().toUpperCase(),
        name: formName.trim(),
        category_id: Number(formCatId),
        list_price: lp,
        old_price: oldPrice,
        initial_stock: Number(formInitQty) || 0,
        image_url: formImageUrl.trim() || undefined,
        tags,
        weight: Number(formWeight) || 0,
        tracking: formTracking,
      });
      setCreateOpen(false);
      setFormSku("");
      setFormName("");
      setFormImageUrl("");
      setFormTags("");
      setNotice(`[CREATED] SKU ${created.sku}`);
      await fetchProducts(1, false);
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
      const tags = formTags
        .split(",")
        .map((t) => t.trim())
        .filter(Boolean);
      await api.updateProduct(editTarget.sku, {
        name: formName.trim(),
        list_price: lp,
        old_price: oldPrice,
        image_url: formImageUrl.trim() || undefined,
        tags,
        weight: Number(formWeight) || 0,
        tracking: formTracking,
      });
      setEditTarget(null);
      setNotice(`[SAVED] Updated ${editTarget.sku}`);
      await fetchProducts(1, false);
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
  const displayProducts = loading && products.length === 0 ? TEMPLATE_PRODUCTS : products;

  return (
    <AppShell
      title="Product Catalog"
      subtitle="SKUs, S3 photography, vendor pricelists, volume discounts, and tracking modes"
      lowStockCount={lowStockCount}
    >
      <SkeletonProvider loading={loading && products.length === 0}>
        <div className="space-y-6">
          {notice && (
            <div className="py-2.5 border-b border-[var(--success)]/40 text-xs font-mono text-[var(--success)]">
              {notice}
            </div>
          )}
          {error && (
            <div className="py-2.5 border-b border-[var(--accent)]/40 text-xs font-mono text-[var(--accent)]">
              [ERROR: {error}]
            </div>
          )}

          {/* Flat Filter & Actions Bar directly on canvas */}
          <div className="space-y-3 pb-3 border-b border-[var(--border)]">
            <div className="flex flex-wrap items-center justify-between gap-2.5">
              <div className="relative flex-1 min-w-[200px] sm:max-w-xs">
                <Search className="w-4 h-4 text-[var(--text-secondary)] absolute left-3 top-3.5" />
                <input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search SKU or name..."
                  className="h-11 w-full pl-9 pr-3 rounded-full border border-[var(--border-visible)] bg-transparent text-sm text-[var(--text-display)]"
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
                    setFormTags("");
                    setCreateOpen(true);
                  }}
                  className="nd-btn-primary h-11 px-4 gap-2"
                >
                  <Plus className="w-4 h-4" />
                  <span>Add Product</span>
                </button>
              </div>
            </div>

            <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
              <button
                type="button"
                onClick={() => setCatFilter("")}
                className={`h-9 px-3.5 rounded-full text-xs font-mono uppercase tracking-[0.06em] whitespace-nowrap shrink-0 transition-colors ${
                  catFilter === ""
                    ? "bg-[var(--surface-invert)] text-[var(--text-on-invert)]"
                    : "border border-[var(--border-visible)] text-[var(--text-secondary)] hover:text-[var(--text-display)]"
                }`}
              >
                All Categories
              </button>
              {categories.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setCatFilter(String(c.id))}
                  className={`h-9 px-3.5 rounded-full text-xs font-mono uppercase tracking-[0.06em] whitespace-nowrap shrink-0 transition-colors ${
                    catFilter === String(c.id)
                      ? "bg-[var(--surface-invert)] text-[var(--text-on-invert)]"
                      : "border border-[var(--border-visible)] text-[var(--text-secondary)] hover:text-[var(--text-display)]"
                  }`}
                >
                  {c.name}
                </button>
              ))}
            </div>
          </div>

          <SkeletonBox>
            {/* Mobile Product Cards */}
            <div className="md:hidden divide-y divide-[var(--border)]">
              {displayProducts.map((p) => (
                <div key={p.sku} className="py-4 space-y-2.5">
                  <div className="flex items-center justify-between gap-2.5">
                    <div className="flex items-center gap-3 min-w-0">
                      <ProductThumb sku={p.sku} categoryName={p.category_name} imageUrl={p.image_url} size="sm" />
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
                          label: "Edit SKU & Photo",
                          onSelect: () => {
                            setEditTarget(p);
                            setFormName(p.name);
                            setFormListPrice(String(p.list_price));
                            setFormDiscPct(String(p.sale_discount_pct));
                            setFormImageUrl(p.image_url || "");
                            setFormWeight(String(p.weight ?? 0));
                            setFormTracking(p.tracking || "none");
                            setFormTags((p.tags || []).join(", "));
                          },
                        },
                        { label: "Suppliers & Costs", onSelect: () => openVendorsDrawer(p) },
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
                  <div className="flex items-center justify-between text-xs font-mono">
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
                  <tr className="border-b border-[var(--border)] label-tech">
                    <th className="py-3 pr-3">Product</th>
                    <th className="py-3 px-3">Category</th>
                    <th className="py-3 px-3">List Price</th>
                    <th className="py-3 px-3">Discount</th>
                    <th className="py-3 px-3">Net Price</th>
                    <th className="py-3 px-3">Free</th>
                    <th className="py-3 px-3">Status</th>
                    <th className="py-3 pl-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border)] text-sm">
                  {displayProducts.map((p) => (
                    <tr key={p.sku} className="hover:bg-[var(--surface)] transition-colors">
                      <td className="py-3.5 pr-3">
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
                              {p.sku} {p.tracking && p.tracking !== "none" ? `· ${p.tracking.toUpperCase()}` : ""}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="py-3.5 px-3 text-xs font-mono text-[var(--text-secondary)]">
                        {p.category_name}
                      </td>
                      <td className="py-3.5 px-3 font-mono tabular-nums text-[var(--text-secondary)]">
                        ${(p.old_price > p.price ? p.old_price : p.list_price).toFixed(2)}
                      </td>
                      <td className="py-3.5 px-3 font-mono tabular-nums text-[var(--text-secondary)]">
                        {p.sale_discount_pct}%
                      </td>
                      <td className="py-3.5 px-3 font-mono font-bold tabular-nums text-[var(--text-display)]">
                        ${p.price.toFixed(2)}
                      </td>
                      <td className="py-3.5 px-3 font-mono tabular-nums text-[var(--text-display)]">
                        {Math.round(p.free_qty)}
                      </td>
                      <td className="py-3.5 px-3">
                        <StatusBadge
                          value={p.is_low_stock ? "low" : "sale"}
                          label={p.is_low_stock ? "Low Stock" : "Healthy"}
                        />
                      </td>
                      <td className="py-3.5 pl-3 text-right">
                        <ActionMenu
                          label={`Actions for ${p.sku}`}
                          items={[
                            {
                              label: "Edit SKU & Photo",
                              onSelect: () => {
                                setEditTarget(p);
                                setFormName(p.name);
                                setFormListPrice(String(p.list_price));
                                setFormDiscPct(String(p.sale_discount_pct));
                                setFormImageUrl(p.image_url || "");
                                setFormWeight(String(p.weight ?? 0));
                                setFormTracking(p.tracking || "none");
                                setFormTags((p.tags || []).join(", "));
                              },
                            },
                            { label: "Suppliers & Vendor Pricing", onSelect: () => openVendorsDrawer(p) },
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
          </SkeletonBox>

          <div ref={sentinelRef} className="py-4 text-center text-xs font-mono text-[var(--text-secondary)]">
            {loadingMore ? "[LOADING MORE PRODUCTS...]" : hasMore ? "Scroll for more items" : ""}
          </div>
        </div>
      </SkeletonProvider>

      {/* Add Product Drawer with S3 PhotoUploader */}
      <SlideDrawer
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Add Catalog Product"
        subtitle="Create SKU, S3 Photo & Initial Stock"
      >
        <form onSubmit={handleCreateProduct} className="space-y-4">
          <PhotoUploader value={formImageUrl} onChange={setFormImageUrl} folder="products" />
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="label-tech block mb-1.5">SKU Code</label>
              <input
                required
                value={formSku}
                onChange={(e) => setFormSku(e.target.value)}
                placeholder="SKU-9"
                className="h-11 w-full px-3.5 rounded-[10px] border border-[var(--border-visible)] bg-[var(--surface-raised)] text-sm font-mono uppercase text-[var(--text-display)]"
              />
            </div>
            <div>
              <label className="label-tech block mb-1.5">Category</label>
              <PopoverSelect
                value={formCatId}
                onChange={setFormCatId}
                options={categories.map((c) => ({ value: String(c.id), label: c.name }))}
              />
            </div>
          </div>

          <div>
            <label className="label-tech block mb-1.5">Product Name</label>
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
              <label className="label-tech block mb-1.5">Sale Price</label>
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
              <label className="label-tech block mb-1.5">Discount %</label>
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
              <label className="label-tech block mb-1.5">Initial Qty</label>
              <input
                type="number"
                min="0"
                value={formInitQty}
                onChange={(e) => setFormInitQty(e.target.value)}
                className="h-11 w-full px-3 rounded-[10px] border border-[var(--border-visible)] bg-[var(--surface-raised)] text-sm font-mono text-[var(--text-display)]"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="label-tech block mb-1.5">Traceability</label>
              <PopoverSelect
                value={formTracking}
                onChange={setFormTracking}
                options={[
                  { value: "none", label: "No Tracking" },
                  { value: "lot", label: "By Lot" },
                  { value: "serial", label: "By Serial #" },
                ]}
              />
            </div>
            <div>
              <label className="label-tech block mb-1.5">Weight (kg)</label>
              <input
                type="number"
                step="0.01"
                value={formWeight}
                onChange={(e) => setFormWeight(e.target.value)}
                className="h-11 w-full px-3 rounded-[10px] border border-[var(--border-visible)] bg-[var(--surface-raised)] text-sm font-mono text-[var(--text-display)]"
              />
            </div>
          </div>

          <div>
            <label className="label-tech block mb-1.5">Tags (comma-separated)</label>
            <input
              value={formTags}
              onChange={(e) => setFormTags(e.target.value)}
              placeholder="capsule, organic-cotton"
              className="h-11 w-full px-3.5 rounded-[10px] border border-[var(--border-visible)] bg-[var(--surface-raised)] text-sm text-[var(--text-display)]"
            />
          </div>

          <button type="submit" disabled={busy} className="nd-btn-primary w-full h-11 justify-center">
            {busy ? "Creating..." : "Create Product"}
          </button>
        </form>
      </SlideDrawer>

      {/* Edit Product Drawer with S3 PhotoUploader */}
      <SlideDrawer
        open={Boolean(editTarget)}
        onClose={() => setEditTarget(null)}
        title={`Edit · ${editTarget?.sku || ""}`}
        subtitle="Update Product Title, Price, Photo & Attributes"
      >
        <form onSubmit={handleUpdateProduct} className="space-y-4">
          <PhotoUploader value={formImageUrl} onChange={setFormImageUrl} folder="products" />
          <div>
            <label className="label-tech block mb-1.5">Product Name</label>
            <input
              required
              value={formName}
              onChange={(e) => setFormName(e.target.value)}
              className="h-11 w-full px-3.5 rounded-[10px] border border-[var(--border-visible)] bg-[var(--surface-raised)] text-sm text-[var(--text-display)]"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="label-tech block mb-1.5">Net Price</label>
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
              <label className="label-tech block mb-1.5">Discount %</label>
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
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="label-tech block mb-1.5">Traceability</label>
              <PopoverSelect
                value={formTracking}
                onChange={setFormTracking}
                options={[
                  { value: "none", label: "No Tracking" },
                  { value: "lot", label: "By Lot" },
                  { value: "serial", label: "By Serial #" },
                ]}
              />
            </div>
            <div>
              <label className="label-tech block mb-1.5">Tags</label>
              <input
                value={formTags}
                onChange={(e) => setFormTags(e.target.value)}
                className="h-11 w-full px-3.5 rounded-[10px] border border-[var(--border-visible)] bg-[var(--surface-raised)] text-sm text-[var(--text-display)]"
              />
            </div>
          </div>
          <button type="submit" disabled={busy} className="nd-btn-primary w-full h-11 justify-center">
            {busy ? "Saving..." : "Save Changes"}
          </button>
        </form>
      </SlideDrawer>

      {/* Product Suppliers & Vendor Pricelist Drawer */}
      <SlideDrawer
        open={Boolean(vendorTarget)}
        onClose={() => setVendorTarget(null)}
        title={`Suppliers · ${vendorTarget?.sku || ""}`}
        subtitle={vendorTarget?.name}
      >
        <div className="space-y-5">
          <div className="divide-y divide-[var(--border)] border-y border-[var(--border)]">
            {vendorInfos.length === 0 ? (
              <div className="py-6 text-xs font-mono text-[var(--text-secondary)]">
                No vendor mappings yet.
              </div>
            ) : (
              vendorInfos.map((vi) => (
                <div key={vi.id} className="py-3 flex items-center justify-between text-xs">
                  <div>
                    <div className="font-medium text-[var(--text-display)]">{vi.supplier_name}</div>
                    <div className="font-mono text-[var(--text-secondary)]">
                      {vi.vendor_code} · Min {vi.min_qty} · {vi.delay_days}d lead
                    </div>
                  </div>
                  <div className="font-mono font-bold tabular-nums text-[var(--text-display)]">
                    ${vi.price.toFixed(2)}
                  </div>
                </div>
              ))
            )}
          </div>

          <form onSubmit={addVendorPrice} className="space-y-3 pt-2">
            <div className="label-tech">Assign / Update Supplier Price</div>
            <PopoverSelect
              value={vSupplierId}
              onChange={setVSupplierId}
              options={suppliers.map((s) => ({ value: String(s.id), label: s.name }))}
            />
            <div className="grid grid-cols-3 gap-2">
              <input
                value={vCode}
                onChange={(e) => setVCode(e.target.value)}
                placeholder="Vendor SKU"
                className="h-11 px-3 rounded-[10px] border border-[var(--border-visible)] bg-[var(--surface-raised)] text-xs font-mono text-[var(--text-display)]"
              />
              <input
                type="number"
                step="0.01"
                value={vPrice}
                onChange={(e) => setVPrice(e.target.value)}
                placeholder="Cost"
                className="h-11 px-3 rounded-[10px] border border-[var(--border-visible)] bg-[var(--surface-raised)] text-xs font-mono text-[var(--text-display)]"
              />
              <input
                type="number"
                value={vDelay}
                onChange={(e) => setVDelay(e.target.value)}
                placeholder="Days"
                className="h-11 px-3 rounded-[10px] border border-[var(--border-visible)] bg-[var(--surface-raised)] text-xs font-mono text-[var(--text-display)]"
              />
            </div>
            <button type="submit" disabled={busy} className="nd-btn-primary w-full h-11">
              <Truck className="w-4 h-4" /> Save Vendor Mapping
            </button>
          </form>
        </div>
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
            <label className="label-tech block mb-1.5">Select Product</label>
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
              <label className="label-tech block mb-1.5">Pricelist</label>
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
              <label className="label-tech block mb-1.5">Quantity</label>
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
            <div className="p-4 rounded-[12px] border border-[var(--border-visible)] space-y-2">
              <div className="label-tech">{evalResult.pricelist_name}</div>
              <div className="font-doto text-3xl font-bold tabular-nums text-[var(--text-display)]">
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
