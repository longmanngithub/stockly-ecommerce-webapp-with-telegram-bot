"use client";

import React, { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Calculator, Layers, Plus, Ruler, Tag, Truck } from "lucide-react";
import { AppShell } from "@/components/shell/AppShell";
import { ActionMenu } from "@/components/ui/ActionMenu";
import { PhotoUploader } from "@/components/ui/PhotoUploader";
import { PopoverSelect } from "@/components/ui/PopoverSelect";
import { ProductThumb } from "@/components/ui/ProductThumb";
import { SkeletonBox, SkeletonProvider } from "@/components/ui/Skeleton";
import { SlideDrawer } from "@/components/ui/SlideDrawer";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { CardGrid } from "@/components/views/CardGrid";
import { KanbanBoard } from "@/components/views/KanbanBoard";
import { PivotTable } from "@/components/views/PivotTable";
import { exportRowsToCsv, ViewToolbar, type ViewMode } from "@/components/views/ViewToolbar";
import { useInfiniteScroll } from "@/hooks/useInfiniteScroll";
import {
  api,
  parseApiError,
  type Category,
  type PriceEval,
  type Pricelist,
  type Product,
  type ProductAttribute,
  type ProductSupplierInfo,
  type Supplier,
  type UnitOfMeasure,
} from "@/lib/api";

type CatalogTab = "products" | "variants" | "pricelists" | "uoms" | "categories";

const TEMPLATE_PRODUCTS: Product[] = Array.from({ length: 6 }).map((_, i) => ({
  id: -(i + 1),
  sku: `SKU-${i + 1}`,
  name: "Loading catalog SKU",
  type: "consu",
  is_storable: true,
  category_id: 2,
  category_name: "Phones",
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
  const [tab, setTab] = useState<CatalogTab>("products");
  const [viewMode, setViewMode] = useState<ViewMode>("list");
  const [groupBy, setGroupBy] = useState("category");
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
  const [attributes, setAttributes] = useState<ProductAttribute[]>([]);
  const [uoms, setUoms] = useState<UnitOfMeasure[]>([]);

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

  // Attribute & Variant state
  const [attrOpen, setAttrOpen] = useState(false);
  const [attrName, setAttrName] = useState("");
  const [attrValues, setAttrValues] = useState("S, M, L, XL");
  const [attrCreateMode, setAttrCreateMode] = useState("always");

  const [variantOpen, setVariantOpen] = useState(false);
  const [varParentSku, setVarParentSku] = useState("");
  const [varSku, setVarSku] = useState("");
  const [varName, setVarName] = useState("");
  const [varAttrKey, setVarAttrKey] = useState("Size");
  const [varAttrVal, setVarAttrVal] = useState("M");
  const [varColorKey, setVarColorKey] = useState("Color");
  const [varColorVal, setVarColorVal] = useState("");
  const [varPrice, setVarPrice] = useState("");
  const [varStock, setVarStock] = useState("25");

  // Pricelist & Rule state
  const [plOpen, setPlOpen] = useState(false);
  const [plName, setPlName] = useState("");
  const [plCurrency, setPlCurrency] = useState("USD");

  const [plRuleOpen, setPlRuleOpen] = useState(false);
  const [rulePlId, setRulePlId] = useState("1");
  const [ruleAppliedOn, setRuleAppliedOn] = useState("product");
  const [ruleSku, setRuleSku] = useState("");
  const [ruleCatId, setRuleCatId] = useState("2");
  const [ruleMinQty, setRuleMinQty] = useState("10");
  const [ruleCompute, setRuleCompute] = useState("percentage");
  const [ruleFixedPrice, setRuleFixedPrice] = useState("85");
  const [ruleDiscount, setRuleDiscount] = useState("12");

  // UoM state
  const [uomOpen, setUomOpen] = useState(false);
  const [uomName, setUomName] = useState("");
  const [uomCategory, setUomCategory] = useState("Unit");
  const [uomType, setUomType] = useState("bigger");
  const [uomRatio, setUomRatio] = useState("12");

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
          per_page: 50,
          category_id: catFilter || undefined,
          search: search.trim() || undefined,
        });
        setProducts((prev) => (append ? [...prev, ...res.data] : res.data));
        setHasMore(Boolean(res.meta?.has_more));
        setPage(pageNum);
        if (res.data[0]) {
          setEvalSku((prev) => prev || res.data[0].sku);
          setVarParentSku((prev) => prev || res.data[0].sku);
          setRuleSku((prev) => prev || res.data[0].sku);
        }
      } catch (err) {
        setError(parseApiError(err, "Unable to load catalog"));
      } finally {
        setLoading(false);
        setLoadingMore(false);
      }
    },
    [catFilter, search]
  );

  const loadReferenceData = useCallback(async () => {
    try {
      const [cRes, plRes, supRes, attrRes, uomRes] = await Promise.all([
        api.listCategories(),
        api.listPricelists(),
        api.listSuppliers(),
        api.listAttributes(),
        api.listUoMs(),
      ]);
      const filteredCats = (cRes.data || []).filter((c) => c.name.trim().toLowerCase() !== "all");
      setCategories(filteredCats);
      setPricelists(plRes.data || []);
      setSuppliers(supRes.data || []);
      setAttributes(attrRes.data || []);
      setUoms(uomRes.data || []);
      if (filteredCats[0]) {
        setFormCatId((prev) => prev || String(filteredCats[0].id));
        setRuleCatId((prev) => prev || String(filteredCats[0].id));
      }
      if (plRes.data[0]) {
        setEvalPricelistId((prev) => prev || String(plRes.data[0].id));
        setRulePlId((prev) => prev || String(plRes.data[0].id));
      }
      if (supRes.data[0]) setVSupplierId((prev) => prev || String(supRes.data[0].id));
    } catch {
      // Partial reference loads fall back gracefully
    }
  }, []);

  useEffect(() => {
    fetchProducts(1, false);
  }, [fetchProducts]);

  useEffect(() => {
    loadReferenceData();
  }, [loadReferenceData]);

  const sentinelRef = useInfiniteScroll({
    hasMore,
    loading: loading || loadingMore,
    onLoadMore: () => fetchProducts(page + 1, true),
  });

  function openEditDrawer(p: Product) {
    setEditTarget(p);
    setFormName(p.name);
    setFormListPrice(String(p.list_price));
    setFormDiscPct(String(p.sale_discount_pct));
    setFormImageUrl(p.image_url || "");
    setFormWeight(String(p.weight ?? 0));
    setFormTracking(p.tracking || "none");
    setFormTags((p.tags || []).join(", "));
  }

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

  async function handleCreateAttribute(e: React.FormEvent) {
    e.preventDefault();
    const values = attrValues
      .split(",")
      .map((v) => v.trim())
      .filter(Boolean);
    if (!attrName.trim() || values.length === 0) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const created = await api.createAttribute({
        name: attrName.trim(),
        create_mode: attrCreateMode,
        values,
      });
      setAttrOpen(false);
      setAttrName("");
      setNotice(`[ATTRIBUTE CREATED] ${created.name} (${created.values.length} values)`);
      await loadReferenceData();
    } catch (err) {
      setError(parseApiError(err, "Unable to create attribute"));
    } finally {
      setBusy(false);
    }
  }

  async function handleCreateVariant(e: React.FormEvent) {
    e.preventDefault();
    if (!varParentSku || !varSku.trim()) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const attrsMap: Record<string, string> = {};
      if (varAttrKey.trim() && varAttrVal.trim()) attrsMap[varAttrKey.trim()] = varAttrVal.trim();
      if (varColorKey.trim() && varColorVal.trim()) attrsMap[varColorKey.trim()] = varColorVal.trim();
      const created = await api.createProductVariant(varParentSku, {
        sku: varSku.trim().toUpperCase(),
        name: varName.trim() || undefined,
        attributes: attrsMap,
        list_price: varPrice ? Number(varPrice) : undefined,
        initial_stock: Number(varStock) || 0,
      });
      setVariantOpen(false);
      setVarSku("");
      setVarName("");
      setVarPrice("");
      setNotice(`[VARIANT CREATED] ${created.sku} under ${varParentSku}`);
      await fetchProducts(1, false);
    } catch (err) {
      setError(parseApiError(err, "Unable to create variant"));
    } finally {
      setBusy(false);
    }
  }

  async function handleCreatePricelist(e: React.FormEvent) {
    e.preventDefault();
    if (!plName.trim()) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const created = await api.createPricelist({
        name: plName.trim(),
        currency: plCurrency.trim().toUpperCase() || "USD",
      });
      setPlOpen(false);
      setPlName("");
      setNotice(`[PRICELIST CREATED] ${created.name} (${created.currency})`);
      await loadReferenceData();
    } catch (err) {
      setError(parseApiError(err, "Unable to create pricelist"));
    } finally {
      setBusy(false);
    }
  }

  async function handleAddPricelistRule(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await api.addPricelistItem(Number(rulePlId), {
        applied_on: ruleAppliedOn,
        sku: ruleAppliedOn === "product" ? ruleSku : undefined,
        category_id: ruleAppliedOn === "category" ? Number(ruleCatId) : undefined,
        min_quantity: Math.max(1, Number(ruleMinQty) || 1),
        compute_price: ruleCompute,
        fixed_price: ruleCompute === "fixed" ? Number(ruleFixedPrice) || 0 : undefined,
        price_discount: ruleCompute === "percentage" ? Number(ruleDiscount) || 0 : undefined,
      });
      setPlRuleOpen(false);
      setNotice(`[PRICELIST RULE ADDED] Applied on ${ruleAppliedOn}`);
      await loadReferenceData();
    } catch (err) {
      setError(parseApiError(err, "Unable to add pricelist rule"));
    } finally {
      setBusy(false);
    }
  }

  async function handleCreateUoM(e: React.FormEvent) {
    e.preventDefault();
    if (!uomName.trim()) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const created = await api.createUoM({
        name: uomName.trim(),
        category: uomCategory.trim() || "Unit",
        uom_type: uomType,
        ratio: Math.max(0.001, Number(uomRatio) || 1),
      });
      setUomOpen(false);
      setUomName("");
      setNotice(`[UOM CREATED] ${created.name} (${created.category})`);
      await loadReferenceData();
    } catch (err) {
      setError(parseApiError(err, "Unable to create unit of measure"));
    } finally {
      setBusy(false);
    }
  }

  const lowStockCount = products.filter((p) => p.is_low_stock).length;
  const displayProducts = loading && products.length === 0 ? TEMPLATE_PRODUCTS : products;
  const variantProducts = useMemo(() => {
    const childVariants = products.filter((p) => Boolean(p.attributes?.ParentSKU));
    if (childVariants.length > 0) return childVariants;
    return products.filter((p) => p.attributes && Object.keys(p.attributes).length > 0);
  }, [products]);

  const kanbanColumns = useMemo(() => {
    const grouped = new Map<string, Product[]>();
    for (const p of displayProducts) {
      const key =
        groupBy === "health"
          ? p.is_low_stock
            ? "Low Stock"
            : "Healthy"
          : groupBy === "tracking"
          ? (p.tracking || "none").toUpperCase()
          : p.category_name || "General";
      const list = grouped.get(key) || [];
      list.push(p);
      grouped.set(key, list);
    }
    return Array.from(grouped.entries()).map(([key, items]) => ({
      key,
      label: key,
      items,
      totalAmount: items.reduce((sum, item) => sum + item.price * item.free_qty, 0),
    }));
  }, [displayProducts, groupBy]);

  const categoryStats = useMemo(() => {
    return categories.map((cat) => {
      const matching = products.filter((p) => p.category_id === cat.id);
      const totalFree = matching.reduce((s, p) => s + p.free_qty, 0);
      const totalVal = matching.reduce((s, p) => s + p.free_qty * p.price, 0);
      return {
        ...cat,
        skuCount: matching.length,
        totalFree,
        totalVal,
      };
    });
  }, [categories, products]);

  return (
    <AppShell
      title="Product Catalog"
      subtitle="SKUs, variants, attributes, S3 photography, UoM ratios, and tiered vendor/sales pricing"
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

          {/* Top Navigation Tabs */}
          <div className="flex items-center justify-between gap-3 border-b border-[var(--border)] overflow-x-auto pb-1">
            <div className="flex items-center gap-1">
              {(
                [
                  { id: "products", label: `Products (${products.length})` },
                  { id: "variants", label: `Variants & Attributes (${attributes.length})` },
                  { id: "pricelists", label: `Pricelists & Rules (${pricelists.length})` },
                  { id: "uoms", label: `Units of Measure (${uoms.length})` },
                  { id: "categories", label: `Categories (${categories.length})` },
                ] as Array<{ id: CatalogTab; label: string }>
              ).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setTab(item.id)}
                  className={`h-10 px-4 text-xs font-mono uppercase tracking-[0.06em] whitespace-nowrap border-b-2 transition-colors ${
                    tab === item.id
                      ? "border-[var(--accent)] text-[var(--text-display)] font-bold"
                      : "border-transparent text-[var(--text-secondary)] hover:text-[var(--text-display)]"
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>

          {tab === "products" && (
            <>
              <ViewToolbar
                search={search}
                onSearchChange={setSearch}
                searchPlaceholder="Search SKU or name..."
                groupBy={groupBy}
                onGroupByChange={setGroupBy}
                groupByOptions={[
                  { value: "category", label: "Group: Category" },
                  { value: "health", label: "Group: Stock Health" },
                  { value: "tracking", label: "Group: Traceability" },
                ]}
                modes={["list", "card", "kanban", "pivot"]}
                viewMode={viewMode}
                onViewModeChange={setViewMode}
                filters={[
                  { value: "", label: "All Categories" },
                  ...categories.map((c) => ({ value: String(c.id), label: c.name })),
                ]}
                activeFilter={catFilter}
                onFilterChange={setCatFilter}
                onExportCsv={() =>
                  exportRowsToCsv(
                    "stockly-catalog.csv",
                    ["SKU", "Name", "Category", "List Price", "Discount %", "Net Price", "Free Qty", "Tracking"],
                    products.map((p) => [
                      p.sku,
                      p.name,
                      p.category_name,
                      p.list_price,
                      p.sale_discount_pct,
                      p.price,
                      p.free_qty,
                      p.tracking || "none",
                    ])
                  )
                }
                actions={
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setPricingOpen(true)}
                      className="nd-btn-secondary h-9 min-h-[36px] px-3 text-[11px] gap-1.5"
                    >
                      <Calculator className="w-3.5 h-3.5" />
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
                      className="nd-btn-primary h-9 min-h-[36px] px-3.5 text-[11px] gap-1.5"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Add Product</span>
                    </button>
                  </div>
                }
              />

              <SkeletonBox>
                {viewMode === "list" && (
                  <>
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
                                { label: "Edit SKU & Photo", onSelect: () => openEditDrawer(p) },
                                {
                                  label: "Create Variant",
                                  onSelect: () => {
                                    setVarParentSku(p.sku);
                                    setVarSku(`${p.sku}-VAR`);
                                    setVariantOpen(true);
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
                                    { label: "Edit SKU & Photo", onSelect: () => openEditDrawer(p) },
                                    {
                                      label: "Create Variant",
                                      onSelect: () => {
                                        setVarParentSku(p.sku);
                                        setVarSku(`${p.sku}-VAR`);
                                        setVariantOpen(true);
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
                                      onSelect: () => router.push(`/inventory?search=${encodeURIComponent(p.sku)}`),
                                    },
                                  ]}
                                />
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </>
                )}

                {viewMode === "card" && (
                  <CardGrid
                    items={displayProducts}
                    keyExtractor={(p) => p.sku}
                    columns={3}
                    renderCard={(p) => (
                      <div className="nd-card p-4 space-y-3">
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex items-center gap-3 min-w-0">
                            <ProductThumb sku={p.sku} categoryName={p.category_name} imageUrl={p.image_url} size="sm" />
                            <div className="min-w-0">
                              <div className="font-medium text-sm text-[var(--text-display)] truncate">
                                {p.name}
                              </div>
                              <div className="text-[11px] font-mono text-[var(--text-secondary)]">
                                {p.sku} · {p.category_name}
                              </div>
                            </div>
                          </div>
                          <StatusBadge
                            value={p.is_low_stock ? "low" : "sale"}
                            label={p.is_low_stock ? "Low" : "In Stock"}
                          />
                        </div>

                        <div className="grid grid-cols-3 gap-2 pt-2 border-t border-[var(--border)] text-xs font-mono">
                          <div>
                            <div className="text-[10px] text-[var(--text-secondary)]">NET PRICE</div>
                            <div className="font-bold text-[var(--text-display)] tabular-nums">${p.price.toFixed(2)}</div>
                          </div>
                          <div>
                            <div className="text-[10px] text-[var(--text-secondary)]">FREE QTY</div>
                            <div className="font-bold text-[var(--text-display)] tabular-nums">{Math.round(p.free_qty)}</div>
                          </div>
                          <div>
                            <div className="text-[10px] text-[var(--text-secondary)]">VALUE</div>
                            <div className="font-bold text-[var(--text-display)] tabular-nums">
                              ${Math.round(p.free_qty * p.price).toLocaleString()}
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center justify-between pt-1">
                          <button
                            type="button"
                            onClick={() => openEditDrawer(p)}
                            className="text-[11px] font-mono uppercase tracking-[0.06em] text-[var(--accent)] hover:underline"
                          >
                            Edit SKU
                          </button>
                          <button
                            type="button"
                            onClick={() => openVendorsDrawer(p)}
                            className="text-[11px] font-mono uppercase tracking-[0.06em] text-[var(--text-secondary)] hover:text-[var(--text-display)]"
                          >
                            Suppliers
                          </button>
                        </div>
                      </div>
                    )}
                  />
                )}

                {viewMode === "kanban" && (
                  <KanbanBoard
                    columns={kanbanColumns}
                    onCardClick={(p) => openEditDrawer(p)}
                    renderCard={(p) => (
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono text-[11px] font-bold text-[var(--text-display)]">{p.sku}</span>
                          <span className="font-mono text-[11px] font-bold tabular-nums text-[var(--accent)]">
                            ${p.price.toFixed(2)}
                          </span>
                        </div>
                        <div className="text-xs font-medium text-[var(--text-display)] truncate">{p.name}</div>
                        <div className="flex items-center justify-between text-[10px] font-mono text-[var(--text-secondary)]">
                          <span>Free: {Math.round(p.free_qty)}</span>
                          <span>{(p.tracking || "none").toUpperCase()}</span>
                        </div>
                      </div>
                    )}
                  />
                )}

                {viewMode === "pivot" && (
                  <PivotTable
                    items={displayProducts}
                    filename="stockly-catalog-pivot.csv"
                    dimensions={[
                      { key: "category", label: "Category", getValue: (p) => p.category_name || "General" },
                      { key: "health", label: "Stock Health", getValue: (p) => (p.is_low_stock ? "Low Stock" : "Healthy") },
                      { key: "tracking", label: "Traceability", getValue: (p) => (p.tracking || "none").toUpperCase() },
                      { key: "sku", label: "SKU", getValue: (p) => p.sku },
                    ]}
                    measures={[
                      { key: "free", label: "Free Qty", getValue: (p) => p.free_qty },
                      {
                        key: "value",
                        label: "Stock Value ($)",
                        getValue: (p) => p.free_qty * p.price,
                        format: (v) => `$${v.toLocaleString(undefined, { maximumFractionDigits: 0 })}`,
                      },
                      {
                        key: "price",
                        label: "Net Price ($)",
                        getValue: (p) => p.price,
                        format: (v) => `$${v.toFixed(2)}`,
                      },
                      { key: "count", label: "SKU Count", getValue: () => 1 },
                    ]}
                    defaultRowDim="category"
                    defaultColDim="health"
                    defaultMeasure="value"
                  />
                )}
              </SkeletonBox>

              {viewMode === "list" && (
                <div ref={sentinelRef} className="py-4 text-center text-xs font-mono text-[var(--text-secondary)]">
                  {loadingMore ? "[LOADING MORE PRODUCTS...]" : hasMore ? "Scroll for more items" : ""}
                </div>
              )}
            </>
          )}

          {tab === "variants" && (
            <div className="space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[var(--border)]">
                <div>
                  <div className="label-tech">Product Attributes & Matrix Variants</div>
                  <div className="text-xs text-[var(--text-secondary)] mt-0.5">
                    Define reusable hardware attributes (Finish, Capacity, Plug / Region, Band / Fit) and spin up SKU variants from template products.
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setAttrOpen(true)}
                    className="nd-btn-secondary h-10 px-4 gap-2 text-xs"
                  >
                    <Tag className="w-3.5 h-3.5" /> New Attribute
                  </button>
                  <button
                    type="button"
                    onClick={() => setVariantOpen(true)}
                    className="nd-btn-primary h-10 px-4 gap-2 text-xs"
                  >
                    <Layers className="w-3.5 h-3.5" /> Create Variant
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
                {attributes.map((attr) => (
                  <div key={attr.id} className="nd-card p-4 space-y-2.5">
                    <div className="flex items-center justify-between">
                      <span className="font-medium text-sm text-[var(--text-display)]">{attr.name}</span>
                      <span className="text-[10px] font-mono uppercase px-2 py-0.5 rounded-full border border-[var(--border-visible)] text-[var(--text-secondary)]">
                        {attr.create_mode || "always"}
                      </span>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {(attr.values || []).map((val) => (
                        <span
                          key={val.id}
                          className="inline-flex items-center gap-1.5 text-[11px] font-mono px-2.5 py-0.5 rounded-full border border-[var(--border)] text-[var(--text-primary)]"
                        >
                          {val.html_color && (
                            <span
                              className="w-2.5 h-2.5 rounded-full border border-black/20 shrink-0"
                              style={{ backgroundColor: val.html_color }}
                            />
                          )}
                          <span>{val.name}</span>
                        </span>
                      ))}
                    </div>
                  </div>
                ))}
              </div>

              <div className="space-y-2">
                <div className="label-tech">Product Variant SKUs ({variantProducts.length})</div>
                <div className="overflow-x-auto border border-[var(--border)] rounded-[12px]">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-[var(--border)] label-tech">
                        <th className="py-3 px-4">Variant SKU</th>
                        <th className="py-3 px-3">Name</th>
                        <th className="py-3 px-3">Attributes</th>
                        <th className="py-3 px-3">Price</th>
                        <th className="py-3 px-4 text-right">Free Qty</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--border)] text-xs font-mono">
                      {variantProducts.length === 0 ? (
                        <tr>
                          <td colSpan={5} className="py-8 text-center text-[var(--text-secondary)]">
                            No variants generated yet. Click &ldquo;Create Variant&rdquo; above.
                          </td>
                        </tr>
                      ) : (
                        variantProducts.map((vp) => (
                          <tr key={vp.sku} className="hover:bg-[var(--surface)]">
                            <td className="py-3 px-4 font-bold text-[var(--text-display)]">
                              <div>{vp.sku}</div>
                              {vp.attributes?.ParentSKU && (
                                <div className="text-[10px] font-normal text-[var(--text-secondary)]">
                                  BASE: {vp.attributes.ParentSKU}
                                </div>
                              )}
                            </td>
                            <td className="py-3 px-3 font-sans text-sm text-[var(--text-display)]">{vp.name}</td>
                            <td className="py-3 px-3">
                              {Object.entries(vp.attributes || {})
                                .filter(([k]) => k !== "Swatches" && k !== "ColorHex" && k !== "ParentSKU")
                                .map(([k, v]) => (
                                  <span
                                    key={k}
                                    className="inline-flex items-center gap-1 mr-1.5 mb-1 px-2 py-0.5 rounded-full border border-[var(--border)] text-[10px]"
                                  >
                                    {k === "Color" && vp.attributes?.ColorHex && (
                                      <span
                                        className="w-2 h-2 rounded-full border border-black/20 shrink-0"
                                        style={{ backgroundColor: vp.attributes.ColorHex }}
                                      />
                                    )}
                                    <span>
                                      {k}: {v}
                                    </span>
                                  </span>
                                ))}
                            </td>
                            <td className="py-3 px-3 font-bold">${vp.price.toFixed(2)}</td>
                            <td className="py-3 px-4 text-right tabular-nums">{Math.round(vp.free_qty)}</td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {tab === "pricelists" && (
            <div className="space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[var(--border)]">
                <div>
                  <div className="label-tech">Customer Pricelists & Volume Discount Rules</div>
                  <div className="text-xs text-[var(--text-secondary)] mt-0.5">
                    Configure multi-currency pricelists, SKU/category rules, and run simulations.
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setPricingOpen(true)}
                    className="nd-btn-secondary h-10 px-4 gap-2 text-xs"
                  >
                    <Calculator className="w-3.5 h-3.5" /> Tier Calculator
                  </button>
                  <button
                    type="button"
                    onClick={() => setPlRuleOpen(true)}
                    className="nd-btn-secondary h-10 px-4 gap-2 text-xs"
                  >
                    <Plus className="w-3.5 h-3.5" /> Add Rule
                  </button>
                  <button
                    type="button"
                    onClick={() => setPlOpen(true)}
                    className="nd-btn-primary h-10 px-4 gap-2 text-xs"
                  >
                    <Plus className="w-3.5 h-3.5" /> New Pricelist
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                {pricelists.map((pl) => (
                  <div key={pl.id} className="nd-card p-4 space-y-3">
                    <div className="flex items-center justify-between">
                      <div>
                        <div className="font-medium text-sm text-[var(--text-display)]">{pl.name}</div>
                        <div className="text-[11px] font-mono text-[var(--text-secondary)]">
                          Currency: {pl.currency} · #{pl.id}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setRulePlId(String(pl.id));
                          setPlRuleOpen(true);
                        }}
                        className="nd-btn-secondary h-8 min-h-[32px] px-3 text-[11px]"
                      >
                        + Rule
                      </button>
                    </div>
                    <div className="divide-y divide-[var(--border)] border-t border-[var(--border)] text-xs font-mono">
                      {(pl.items || []).length === 0 ? (
                        <div className="py-3 text-[var(--text-secondary)]">Standard list prices apply.</div>
                      ) : (
                        (pl.items || []).map((item) => (
                          <div key={item.id} className="py-2 flex items-center justify-between">
                            <span className="text-[var(--text-secondary)]">
                              {item.applied_on.toUpperCase()} · Min Qty {item.min_quantity}
                            </span>
                            <span className="font-bold text-[var(--text-display)]">
                              {item.compute_price === "fixed"
                                ? `$${item.fixed_price.toFixed(2)}`
                                : `-${item.price_discount}%`}
                            </span>
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {tab === "uoms" && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[var(--border)]">
                <div>
                  <div className="label-tech">Units of Measure & Conversion Ratios</div>
                  <div className="text-xs text-[var(--text-secondary)] mt-0.5">
                    Define purchase vs sales pack sizes relative to each reference unit.
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setUomOpen(true)}
                  className="nd-btn-primary h-10 px-4 gap-2 text-xs"
                >
                  <Ruler className="w-3.5 h-3.5" /> New Unit of Measure
                </button>
              </div>

              <div className="overflow-x-auto border border-[var(--border)] rounded-[12px]">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-[var(--border)] label-tech">
                      <th className="py-3 px-4">Unit Name</th>
                      <th className="py-3 px-3">Category</th>
                      <th className="py-3 px-3">Type</th>
                      <th className="py-3 px-3">Ratio</th>
                      <th className="py-3 px-4 text-right">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border)] text-xs font-mono">
                    {uoms.map((u) => (
                      <tr key={u.id} className="hover:bg-[var(--surface)]">
                        <td className="py-3 px-4 font-sans text-sm font-medium text-[var(--text-display)]">
                          {u.name}
                        </td>
                        <td className="py-3 px-3 text-[var(--text-secondary)]">{u.category}</td>
                        <td className="py-3 px-3 uppercase">{u.uom_type}</td>
                        <td className="py-3 px-3 font-bold tabular-nums">{u.ratio}x</td>
                        <td className="py-3 px-4 text-right">
                          <StatusBadge value={u.active ? "sale" : "cancel"} label={u.active ? "Active" : "Archived"} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {tab === "categories" && (
            <div className="overflow-x-auto border border-[var(--border)] rounded-[12px]">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-[var(--border)] label-tech">
                    <th className="py-3 px-4">ID</th>
                    <th className="py-3 px-3">Category</th>
                    <th className="py-3 px-3">Full Hierarchy</th>
                    <th className="py-3 px-3">Loaded SKUs</th>
                    <th className="py-3 px-3">Free Qty</th>
                    <th className="py-3 px-4 text-right">Stock Valuation</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border)] text-xs font-mono">
                  {categoryStats.map((cat) => (
                    <tr
                      key={cat.id}
                      onClick={() => {
                        setCatFilter(String(cat.id));
                        setTab("products");
                      }}
                      className="hover:bg-[var(--surface)] cursor-pointer"
                    >
                      <td className="py-3 px-4 text-[var(--text-secondary)]">#{cat.id}</td>
                      <td className="py-3 px-3 font-sans text-sm font-medium text-[var(--text-display)]">
                        {cat.name}
                      </td>
                      <td className="py-3 px-3 text-[var(--text-secondary)]">{cat.complete_name}</td>
                      <td className="py-3 px-3 font-bold tabular-nums">{cat.skuCount}</td>
                      <td className="py-3 px-3 tabular-nums">{Math.round(cat.totalFree)}</td>
                      <td className="py-3 px-4 text-right font-bold tabular-nums">
                        ${cat.totalVal.toLocaleString(undefined, { maximumFractionDigits: 2 })}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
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

      {/* New Attribute Drawer */}
      <SlideDrawer
        open={attrOpen}
        onClose={() => setAttrOpen(false)}
        title="New Product Attribute"
        subtitle="Size, Color, Finish or Fit Matrix"
      >
        <form onSubmit={handleCreateAttribute} className="space-y-4">
          <div>
            <label className="label-tech block mb-1.5">Attribute Name</label>
            <input
              required
              value={attrName}
              onChange={(e) => setAttrName(e.target.value)}
              placeholder="Fit"
              className="h-11 w-full px-3.5 rounded-[10px] border border-[var(--border-visible)] bg-[var(--surface-raised)] text-sm text-[var(--text-display)]"
            />
          </div>
          <div>
            <label className="label-tech block mb-1.5">Creation Mode</label>
            <PopoverSelect
              value={attrCreateMode}
              onChange={setAttrCreateMode}
              options={[
                { value: "always", label: "Instantly (Always)" },
                { value: "dynamic", label: "Dynamically on Order" },
                { value: "no_variant", label: "Never Create Variant" },
              ]}
            />
          </div>
          <div>
            <label className="label-tech block mb-1.5">Values (comma-separated)</label>
            <input
              required
              value={attrValues}
              onChange={(e) => setAttrValues(e.target.value)}
              placeholder="Relaxed, Boxy, Tailored"
              className="h-11 w-full px-3.5 rounded-[10px] border border-[var(--border-visible)] bg-[var(--surface-raised)] text-sm text-[var(--text-display)]"
            />
          </div>
          <button type="submit" disabled={busy} className="nd-btn-primary w-full h-11 justify-center">
            {busy ? "Creating..." : "Create Attribute"}
          </button>
        </form>
      </SlideDrawer>

      {/* Create Variant Drawer */}
      <SlideDrawer
        open={variantOpen}
        onClose={() => setVariantOpen(false)}
        title="Create SKU Variant"
        subtitle="Inherit Parent Template with Attribute Combination"
      >
        <form onSubmit={handleCreateVariant} className="space-y-4">
          <div>
            <label className="label-tech block mb-1.5">Parent Product SKU</label>
            <PopoverSelect
              value={varParentSku}
              onChange={setVarParentSku}
              options={products.map((p) => ({ value: p.sku, label: `${p.sku} · ${p.name}` }))}
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="label-tech block mb-1.5">Variant SKU</label>
              <input
                required
                value={varSku}
                onChange={(e) => setVarSku(e.target.value)}
                placeholder="SKU-1-BLK-M"
                className="h-11 w-full px-3.5 rounded-[10px] border border-[var(--border-visible)] bg-[var(--surface-raised)] text-sm font-mono uppercase text-[var(--text-display)]"
              />
            </div>
            <div>
              <label className="label-tech block mb-1.5">Initial Stock</label>
              <input
                type="number"
                min={0}
                value={varStock}
                onChange={(e) => setVarStock(e.target.value)}
                className="h-11 w-full px-3.5 rounded-[10px] border border-[var(--border-visible)] bg-[var(--surface-raised)] text-sm font-mono text-[var(--text-display)]"
              />
            </div>
          </div>
          <div>
            <label className="label-tech block mb-1.5">Variant Name Override (Optional)</label>
            <input
              value={varName}
              onChange={(e) => setVarName(e.target.value)}
              placeholder="Atelier Tee (Black / M)"
              className="h-11 w-full px-3.5 rounded-[10px] border border-[var(--border-visible)] bg-[var(--surface-raised)] text-sm text-[var(--text-display)]"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="label-tech block mb-1.5">Attribute 1</label>
              <input
                value={varAttrKey}
                onChange={(e) => setVarAttrKey(e.target.value)}
                placeholder="Size"
                className="h-11 w-full px-3 rounded-[10px] border border-[var(--border-visible)] bg-[var(--surface-raised)] text-sm text-[var(--text-display)]"
              />
            </div>
            <div>
              <label className="label-tech block mb-1.5">Value 1</label>
              <input
                value={varAttrVal}
                onChange={(e) => setVarAttrVal(e.target.value)}
                placeholder="M"
                className="h-11 w-full px-3 rounded-[10px] border border-[var(--border-visible)] bg-[var(--surface-raised)] text-sm text-[var(--text-display)]"
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="label-tech block mb-1.5">Attribute 2</label>
              <input
                value={varColorKey}
                onChange={(e) => setVarColorKey(e.target.value)}
                placeholder="Color"
                className="h-11 w-full px-3 rounded-[10px] border border-[var(--border-visible)] bg-[var(--surface-raised)] text-sm text-[var(--text-display)]"
              />
            </div>
            <div>
              <label className="label-tech block mb-1.5">Value 2</label>
              <input
                value={varColorVal}
                onChange={(e) => setVarColorVal(e.target.value)}
                placeholder="Black"
                className="h-11 w-full px-3 rounded-[10px] border border-[var(--border-visible)] bg-[var(--surface-raised)] text-sm text-[var(--text-display)]"
              />
            </div>
          </div>
          <div>
            <label className="label-tech block mb-1.5">Price Override (Optional)</label>
            <input
              type="number"
              step="0.01"
              value={varPrice}
              onChange={(e) => setVarPrice(e.target.value)}
              placeholder="Leave blank to inherit parent price"
              className="h-11 w-full px-3.5 rounded-[10px] border border-[var(--border-visible)] bg-[var(--surface-raised)] text-sm font-mono text-[var(--text-display)]"
            />
          </div>
          <button type="submit" disabled={busy} className="nd-btn-primary w-full h-11 justify-center">
            {busy ? "Creating Variant..." : "Create Variant SKU"}
          </button>
        </form>
      </SlideDrawer>

      {/* New Pricelist Drawer */}
      <SlideDrawer
        open={plOpen}
        onClose={() => setPlOpen(false)}
        title="New Pricelist"
        subtitle="Multi-Currency Wholesale, VIP or Seasonal List"
      >
        <form onSubmit={handleCreatePricelist} className="space-y-4">
          <div>
            <label className="label-tech block mb-1.5">Pricelist Name</label>
            <input
              required
              value={plName}
              onChange={(e) => setPlName(e.target.value)}
              placeholder="EU Flagship VIP"
              className="h-11 w-full px-3.5 rounded-[10px] border border-[var(--border-visible)] bg-[var(--surface-raised)] text-sm text-[var(--text-display)]"
            />
          </div>
          <div>
            <label className="label-tech block mb-1.5">Currency Code</label>
            <PopoverSelect
              value={plCurrency}
              onChange={setPlCurrency}
              options={[
                { value: "USD", label: "USD · US Dollar" },
                { value: "EUR", label: "EUR · Euro" },
                { value: "GBP", label: "GBP · British Pound" },
                { value: "JPY", label: "JPY · Japanese Yen" },
              ]}
            />
          </div>
          <button type="submit" disabled={busy} className="nd-btn-primary w-full h-11 justify-center">
            {busy ? "Creating..." : "Create Pricelist"}
          </button>
        </form>
      </SlideDrawer>

      {/* Add Pricelist Rule Drawer */}
      <SlideDrawer
        open={plRuleOpen}
        onClose={() => setPlRuleOpen(false)}
        title="Add Pricelist Rule"
        subtitle="Target Product, Category or Global Volume Tier"
      >
        <form onSubmit={handleAddPricelistRule} className="space-y-4">
          <div>
            <label className="label-tech block mb-1.5">Pricelist</label>
            <PopoverSelect
              value={rulePlId}
              onChange={setRulePlId}
              options={pricelists.map((pl) => ({ value: String(pl.id), label: `${pl.name} (${pl.currency})` }))}
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="label-tech block mb-1.5">Apply On</label>
              <PopoverSelect
                value={ruleAppliedOn}
                onChange={setRuleAppliedOn}
                options={[
                  { value: "product", label: "Specific SKU" },
                  { value: "category", label: "Product Category" },
                  { value: "global", label: "All Products" },
                ]}
              />
            </div>
            <div>
              <label className="label-tech block mb-1.5">Min Quantity</label>
              <input
                type="number"
                min={1}
                value={ruleMinQty}
                onChange={(e) => setRuleMinQty(e.target.value)}
                className="h-11 w-full px-3.5 rounded-[10px] border border-[var(--border-visible)] bg-[var(--surface-raised)] text-sm font-mono text-[var(--text-display)]"
              />
            </div>
          </div>

          {ruleAppliedOn === "product" && (
            <div>
              <label className="label-tech block mb-1.5">Target SKU</label>
              <PopoverSelect
                value={ruleSku}
                onChange={setRuleSku}
                options={products.map((p) => ({ value: p.sku, label: `${p.sku} · ${p.name}` }))}
              />
            </div>
          )}

          {ruleAppliedOn === "category" && (
            <div>
              <label className="label-tech block mb-1.5">Target Category</label>
              <PopoverSelect
                value={ruleCatId}
                onChange={setRuleCatId}
                options={categories.map((c) => ({ value: String(c.id), label: c.name }))}
              />
            </div>
          )}

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="label-tech block mb-1.5">Price Computation</label>
              <PopoverSelect
                value={ruleCompute}
                onChange={setRuleCompute}
                options={[
                  { value: "percentage", label: "Percentage Discount" },
                  { value: "fixed", label: "Fixed Price" },
                ]}
              />
            </div>
            {ruleCompute === "percentage" ? (
              <div>
                <label className="label-tech block mb-1.5">Discount %</label>
                <input
                  type="number"
                  step="0.5"
                  value={ruleDiscount}
                  onChange={(e) => setRuleDiscount(e.target.value)}
                  className="h-11 w-full px-3.5 rounded-[10px] border border-[var(--border-visible)] bg-[var(--surface-raised)] text-sm font-mono text-[var(--text-display)]"
                />
              </div>
            ) : (
              <div>
                <label className="label-tech block mb-1.5">Fixed Price ($)</label>
                <input
                  type="number"
                  step="0.01"
                  value={ruleFixedPrice}
                  onChange={(e) => setRuleFixedPrice(e.target.value)}
                  className="h-11 w-full px-3.5 rounded-[10px] border border-[var(--border-visible)] bg-[var(--surface-raised)] text-sm font-mono text-[var(--text-display)]"
                />
              </div>
            )}
          </div>
          <button type="submit" disabled={busy} className="nd-btn-primary w-full h-11 justify-center">
            {busy ? "Saving Rule..." : "Save Pricelist Rule"}
          </button>
        </form>
      </SlideDrawer>

      {/* New UoM Drawer */}
      <SlideDrawer
        open={uomOpen}
        onClose={() => setUomOpen(false)}
        title="New Unit of Measure"
        subtitle="Pack Sizes, Cases, Weight or Volume Conversions"
      >
        <form onSubmit={handleCreateUoM} className="space-y-4">
          <div>
            <label className="label-tech block mb-1.5">Unit Name</label>
            <input
              required
              value={uomName}
              onChange={(e) => setUomName(e.target.value)}
              placeholder="Master Case (24)"
              className="h-11 w-full px-3.5 rounded-[10px] border border-[var(--border-visible)] bg-[var(--surface-raised)] text-sm text-[var(--text-display)]"
            />
          </div>
          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="label-tech block mb-1.5">Category</label>
              <PopoverSelect
                value={uomCategory}
                onChange={setUomCategory}
                options={[
                  { value: "Unit", label: "Unit" },
                  { value: "Weight", label: "Weight" },
                  { value: "Length", label: "Length" },
                  { value: "Volume", label: "Volume" },
                ]}
              />
            </div>
            <div>
              <label className="label-tech block mb-1.5">Relation</label>
              <PopoverSelect
                value={uomType}
                onChange={setUomType}
                options={[
                  { value: "bigger", label: "Bigger" },
                  { value: "reference", label: "Reference" },
                  { value: "smaller", label: "Smaller" },
                ]}
              />
            </div>
            <div>
              <label className="label-tech block mb-1.5">Ratio</label>
              <input
                type="number"
                step="0.01"
                min="0.001"
                value={uomRatio}
                onChange={(e) => setUomRatio(e.target.value)}
                className="h-11 w-full px-3 rounded-[10px] border border-[var(--border-visible)] bg-[var(--surface-raised)] text-sm font-mono text-[var(--text-display)]"
              />
            </div>
          </div>
          <button type="submit" disabled={busy} className="nd-btn-primary w-full h-11 justify-center">
            {busy ? "Creating..." : "Create Unit of Measure"}
          </button>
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
