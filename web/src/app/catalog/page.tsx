"use client";

import React, { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import dynamic from "next/dynamic";
import { useRouter, useSearchParams } from "next/navigation";
import {
  ArrowLeft,
  Calculator,
  FolderPlus,
  Layers,
  Plus,
  Ruler,
  Settings2,
  Tag,
  Truck,
} from "lucide-react";
import { AppShell } from "@/components/shell/AppShell";
import { ActionMenu } from "@/components/ui/ActionMenu";
import { EmptyState } from "@/components/ui/EmptyState";
import { PhotoUploader } from "@/components/ui/PhotoUploader";
import { PopoverSelect } from "@/components/ui/PopoverSelect";
import { ProductThumb } from "@/components/ui/ProductThumb";
import { SkeletonBox, SkeletonProvider } from "@/components/ui/Skeleton";
import { SlideDrawer } from "@/components/ui/SlideDrawer";
import { StatusBadge } from "@/components/ui/StatusBadge";
import type { CardGrid as CardGridType } from "@/components/views/CardGrid";
import type { KanbanBoard as KanbanBoardType } from "@/components/views/KanbanBoard";
import type { PivotTable as PivotTableType } from "@/components/views/PivotTable";
import { exportRowsToCsv, ViewToolbar, type ViewMode } from "@/components/views/ViewToolbar";

const CardGrid = dynamic(() => import("@/components/views/CardGrid").then((m) => m.CardGrid), { ssr: false }) as typeof CardGridType;
const KanbanBoard = dynamic(() => import("@/components/views/KanbanBoard").then((m) => m.KanbanBoard), { ssr: false }) as typeof KanbanBoardType;
const PivotTable = dynamic(() => import("@/components/views/PivotTable").then((m) => m.PivotTable), { ssr: false }) as typeof PivotTableType;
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

type CatalogTab = "products" | "settings";
type StudioSection = "details" | "variants" | "pricing" | "suppliers";
type GlobalSection = "all" | "categories" | "attributes" | "pricelists" | "uoms";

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
  const [globalSection, setGlobalSection] = useState<GlobalSection>("all");
  const [skuScope, setSkuScope] = useState<"templates" | "all">("templates");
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

  // Unified Product Studio SlideDrawer
  const [studioProduct, setStudioProduct] = useState<Product | null>(null);
  const [studioSection, setStudioSection] = useState<StudioSection>("details");
  const [vendorInfos, setVendorInfos] = useState<ProductSupplierInfo[]>([]);
  const [vSupplierId, setVSupplierId] = useState("");
  const [vCode, setVCode] = useState("");
  const [vPrice, setVPrice] = useState("45");
  const [vDelay, setVDelay] = useState("4");

  // Create Product Drawer
  const [createOpen, setCreateOpen] = useState(false);
  const [formSku, setFormSku] = useState("");
  const [formName, setFormName] = useState("");
  const [formCatId, setFormCatId] = useState("2");
  const [formListPrice, setFormListPrice] = useState("100");
  const [formDiscPct, setFormDiscPct] = useState("0");
  const [formInitQty, setFormInitQty] = useState("40");
  const [formImageUrl, setFormImageUrl] = useState("");
  const [formWeight, setFormWeight] = useState("0.20");
  const [formTracking, setFormTracking] = useState("serial");
  const [formTags, setFormTags] = useState("");

  // Inline Quick Category Creator (used in Studio, Create Product, and Global Settings)
  const [newCatOpen, setNewCatOpen] = useState(false);
  const [newCatName, setNewCatName] = useState("");
  const [newCatParentId, setNewCatParentId] = useState("");

  // Inline Variant Creator inside Product Studio
  const [addVarOpen, setAddVarOpen] = useState(false);
  const [varSku, setVarSku] = useState("");
  const [varName, setVarName] = useState("");
  const [varColor, setVarColor] = useState("Black");
  const [varColorHex, setVarColorHex] = useState("#1E232B");
  const [varAttrKey, setVarAttrKey] = useState("Capacity");
  const [varAttrVal, setVarAttrVal] = useState("");
  const [varPrice, setVarPrice] = useState("");
  const [varStock, setVarStock] = useState("25");
  const [varImageUrl, setVarImageUrl] = useState("");

  // Inline Pricing Simulator & Rule Creator inside Product Studio
  const [evalQty, setEvalQty] = useState("10");
  const [evalPricelistId, setEvalPricelistId] = useState("1");
  const [evalResult, setEvalResult] = useState<PriceEval | null>(null);
  const [skuRulePlId, setSkuRulePlId] = useState("1");
  const [skuRuleMinQty, setSkuRuleMinQty] = useState("5");
  const [skuRuleCompute, setSkuRuleCompute] = useState("percentage");
  const [skuRuleFixed, setSkuRuleFixed] = useState("99");
  const [skuRuleDiscount, setSkuRuleDiscount] = useState("10");

  // Global Settings Drawers
  const [attrOpen, setAttrOpen] = useState(false);
  const [attrName, setAttrName] = useState("");
  const [attrValues, setAttrValues] = useState("Matte Black, Silver, Signal Red");
  const [attrCreateMode, setAttrCreateMode] = useState("always");

  const [plOpen, setPlOpen] = useState(false);
  const [plName, setPlName] = useState("");
  const [plCurrency, setPlCurrency] = useState("USD");

  const [plRuleOpen, setPlRuleOpen] = useState(false);
  const [rulePlId, setRulePlId] = useState("1");
  const [ruleAppliedOn, setRuleAppliedOn] = useState("category");
  const [ruleSku, setRuleSku] = useState("");
  const [ruleCatId, setRuleCatId] = useState("2");
  const [ruleMinQty, setRuleMinQty] = useState("10");
  const [ruleCompute, setRuleCompute] = useState("percentage");
  const [ruleFixedPrice, setRuleFixedPrice] = useState("85");
  const [ruleDiscount, setRuleDiscount] = useState("12");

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
          per_page: 100,
          category_id: catFilter || undefined,
          search: search.trim() || undefined,
        });
        setProducts((prev) => (append ? [...prev, ...res.data] : res.data));
        setHasMore(Boolean(res.meta?.has_more));
        setPage(pageNum);
        if (res.data[0]) {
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
        setSkuRulePlId((prev) => prev || String(plRes.data[0].id));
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

  const productBySku = useMemo(() => {
    const m = new Map<string, Product>();
    for (const p of products) m.set(p.sku, p);
    return m;
  }, [products]);

  const templateProducts = useMemo(
    () => products.filter((p) => !p.attributes?.ParentSKU),
    [products]
  );

  const variantsByParent = useMemo(() => {
    const map = new Map<string, Product[]>();
    for (const p of products) {
      const parent = p.attributes?.ParentSKU;
      if (!parent) continue;
      const list = map.get(parent) || [];
      list.push(p);
      map.set(parent, list);
    }
    return map;
  }, [products]);

  async function openProductStudio(p: Product, section: StudioSection = "details") {
    setStudioProduct(p);
    setStudioSection(section);
    setAddVarOpen(false);
    setNewCatOpen(false);
    setEvalResult(null);
    setFormName(p.name);
    setFormCatId(String(p.category_id || categories[0]?.id || 2));
    setFormListPrice(String(p.list_price));
    setFormDiscPct(String(p.sale_discount_pct));
    setFormImageUrl(p.image_url || "");
    setFormWeight(String(p.weight ?? 0));
    setFormTracking(p.tracking || "none");
    setFormTags((p.tags || []).join(", "));
    setVarImageUrl(p.image_url || "");
    setVarPrice(String(p.list_price));
    try {
      const res = await api.listProductSuppliers(p.sku);
      setVendorInfos(res.data || []);
    } catch {
      setVendorInfos([]);
    }
  }

  async function handleCreateCategory(e: React.FormEvent, autoAssignToForm = false) {
    e.preventDefault();
    if (!newCatName.trim()) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const created = await api.createCategory({
        name: newCatName.trim(),
        parent_id: newCatParentId ? Number(newCatParentId) : 1,
      });
      setNewCatName("");
      setNewCatParentId("");
      setNewCatOpen(false);
      await loadReferenceData();
      if (autoAssignToForm) {
        setFormCatId(String(created.id));
      }
      setNotice(`[CATEGORY CREATED] ${created.name}`);
    } catch (err) {
      setError(parseApiError(err, "Unable to create category"));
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
    if (!studioProduct) return;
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
      const updated = await api.updateProduct(studioProduct.sku, {
        name: formName.trim(),
        category_id: Number(formCatId) || studioProduct.category_id,
        list_price: lp,
        old_price: oldPrice,
        image_url: formImageUrl.trim() || undefined,
        tags,
        weight: Number(formWeight) || 0,
        tracking: formTracking,
      });
      setStudioProduct(updated);
      setNotice(`[SAVED] Updated ${updated.sku} (${updated.category_name})`);
      await fetchProducts(1, false);
    } catch (err) {
      setError(parseApiError(err, "Unable to update product"));
    } finally {
      setBusy(false);
    }
  }

  async function handleCreateStudioVariant(e: React.FormEvent) {
    e.preventDefault();
    if (!studioProduct || !varSku.trim()) return;
    const parentSku = studioProduct.attributes?.ParentSKU || studioProduct.sku;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const attrsMap: Record<string, string> = {
        ParentSKU: parentSku,
      };
      if (varColor.trim()) attrsMap.Color = varColor.trim();
      if (varColorHex.trim()) attrsMap.ColorHex = varColorHex.trim();
      if (varAttrKey.trim() && varAttrVal.trim()) {
        attrsMap[varAttrKey.trim()] = varAttrVal.trim();
      }
      const created = await api.createProductVariant(parentSku, {
        sku: varSku.trim().toUpperCase(),
        name: varName.trim() || undefined,
        attributes: attrsMap,
        list_price: varPrice ? Number(varPrice) : undefined,
        initial_stock: Number(varStock) || 0,
        image_url: varImageUrl.trim() || undefined,
      });
      setAddVarOpen(false);
      setVarSku("");
      setVarName("");
      setVarAttrVal("");
      setNotice(`[VARIANT CREATED] ${created.sku} under ${parentSku}`);
      await fetchProducts(1, false);
    } catch (err) {
      setError(parseApiError(err, "Unable to create variant"));
    } finally {
      setBusy(false);
    }
  }

  async function runStudioPriceEval(e: React.FormEvent) {
    e.preventDefault();
    if (!studioProduct) return;
    setBusy(true);
    setError("");
    try {
      const res = await api.evaluatePrice(
        studioProduct.sku,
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

  async function handleAddSkuRule(e: React.FormEvent) {
    e.preventDefault();
    if (!studioProduct) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await api.addPricelistItem(Number(skuRulePlId), {
        applied_on: "product",
        sku: studioProduct.sku,
        min_quantity: Math.max(1, Number(skuRuleMinQty) || 1),
        compute_price: skuRuleCompute,
        fixed_price: skuRuleCompute === "fixed" ? Number(skuRuleFixed) || 0 : undefined,
        price_discount: skuRuleCompute === "percentage" ? Number(skuRuleDiscount) || 0 : undefined,
      });
      setNotice(`[RULE ADDED] Pricing rule attached to ${studioProduct.sku}`);
      await loadReferenceData();
    } catch (err) {
      setError(parseApiError(err, "Unable to add SKU pricing rule"));
    } finally {
      setBusy(false);
    }
  }

  async function addVendorPrice(e: React.FormEvent) {
    e.preventDefault();
    if (!studioProduct) return;
    setBusy(true);
    setError("");
    try {
      await api.upsertProductSupplier(studioProduct.sku, {
        supplier_id: Number(vSupplierId),
        vendor_code: vCode.trim() || studioProduct.sku,
        min_qty: 5,
        price: Number(vPrice) || 0,
        delay_days: Math.max(1, Number(vDelay) || 4),
      });
      const res = await api.listProductSuppliers(studioProduct.sku);
      setVendorInfos(res.data || []);
      setVCode("");
      setNotice(`[SUPPLIER LINKED] Updated vendor price for ${studioProduct.sku}`);
    } catch (err) {
      setError(parseApiError(err, "Failed to assign supplier price"));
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

  async function handleAddGlobalPricelistRule(e: React.FormEvent) {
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
  const scopedProducts = skuScope === "templates" ? templateProducts : products;
  const displayProducts = loading && products.length === 0 ? TEMPLATE_PRODUCTS : scopedProducts;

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

  const studioBaseSku = studioProduct ? studioProduct.attributes?.ParentSKU || studioProduct.sku : "";
  const studioParent = studioBaseSku ? productBySku.get(studioBaseSku) : undefined;
  const studioVariants = studioBaseSku ? variantsByParent.get(studioBaseSku) || [] : [];
  const studioApplicableRules = useMemo(() => {
    if (!studioProduct) return [];
    const out: Array<{ pricelistName: string; currency: string; item: NonNullable<Pricelist["items"]>[number] }> = [];
    for (const pl of pricelists) {
      for (const it of pl.items || []) {
        const isGlobal = it.applied_on === "3_global" || it.applied_on === "global";
        const isCat =
          (it.applied_on === "2_product_category" || it.applied_on === "category") &&
          it.category_id === studioProduct.category_id;
        const isProd =
          (it.applied_on === "1_product" || it.applied_on === "0_product_variant" || it.applied_on === "product") &&
          (it.product_id === studioProduct.id || it.sku === studioProduct.sku);
        if (isGlobal || isCat || isProd) {
          out.push({ pricelistName: pl.name, currency: pl.currency, item: it });
        }
      }
    }
    return out;
  }, [pricelists, studioProduct]);

  return (
    <AppShell
      title="Product Catalog"
      subtitle="Unified product studio with per-SKU variants, photos, categories, tier rules, and global catalog settings"
      lowStockCount={lowStockCount}
    >
      <SkeletonProvider loading={loading && products.length === 0}>
        <div className="space-y-4">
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

          {/* Streamlined 2-Tab Navigation: Products Workspace vs Global Settings */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border)] pb-1">
            <div className="flex items-center gap-1">
              {(
                [
                  { id: "products", label: `Products (${templateProducts.length} / ${products.length} SKUs)` },
                  { id: "settings", label: "Global Settings" },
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

            {tab === "products" && (
              <div className="inline-flex items-center p-0.5 rounded-full border border-[var(--border-visible)] mb-1">
                <button
                  type="button"
                  onClick={() => setSkuScope("templates")}
                  className={`h-7 px-3 rounded-full text-[10px] font-mono uppercase tracking-[0.05em] transition-all ${
                    skuScope === "templates"
                      ? "bg-[var(--surface-invert)] text-[var(--text-on-invert)]"
                      : "text-[var(--text-secondary)] hover:text-[var(--text-display)]"
                  }`}
                >
                  Templates ({templateProducts.length})
                </button>
                <button
                  type="button"
                  onClick={() => setSkuScope("all")}
                  className={`h-7 px-3 rounded-full text-[10px] font-mono uppercase tracking-[0.05em] transition-all ${
                    skuScope === "all"
                      ? "bg-[var(--surface-invert)] text-[var(--text-on-invert)]"
                      : "text-[var(--text-secondary)] hover:text-[var(--text-display)]"
                  }`}
                >
                  All SKUs ({products.length})
                </button>
              </div>
            )}
          </div>

          {tab === "products" && (
            <>
              <ViewToolbar
                search={search}
                onSearchChange={setSearch}
                searchPlaceholder="Search SKU, variant, or name..."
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
                      onClick={() => {
                        setTab("settings");
                        setGlobalSection("categories");
                      }}
                      className="nd-btn-secondary h-9 min-h-[36px] px-3 text-[11px] gap-1.5"
                    >
                      <FolderPlus className="w-3.5 h-3.5" />
                      <span className="hidden sm:inline">Categories</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setFormSku("");
                        setFormName("");
                        setFormCatId(String(categories[0]?.id || 2));
                        setFormListPrice("199");
                        setFormDiscPct("0");
                        setFormInitQty("40");
                        setFormImageUrl("");
                        setFormTags("");
                        setNewCatOpen(false);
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
                  !loading && displayProducts.length === 0 ? (
                    <EmptyState
                      icon={Tag}
                      title="No matching catalog products"
                      description="Clear your category filter or search query, or add a new SKU to the hardware catalog."
                      action={
                        <button
                          type="button"
                          onClick={() => setCreateOpen(true)}
                          className="nd-btn-primary h-9 px-4 text-xs"
                        >
                          <Plus className="w-3.5 h-3.5" /> New Product
                        </button>
                      }
                    />
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-left border-collapse">
                      <thead>
                        <tr className="border-b border-[var(--border)] label-tech">
                          <th className="py-3 pr-4">Product</th>
                          <th className="py-3 px-3">Category</th>
                          <th className="py-3 px-3">Variants</th>
                          <th className="py-3 px-3">List Price</th>
                          <th className="py-3 px-3">Net Price</th>
                          <th className="py-3 px-3">Free</th>
                          <th className="py-3 px-3">Status</th>
                          <th className="py-3 pl-3 text-right">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[var(--border)]">
                        {displayProducts.map((p) => {
                          const childVars = variantsByParent.get(p.sku) || [];
                          const familyHexes = [
                            p.attributes?.ColorHex,
                            ...childVars.map((v) => v.attributes?.ColorHex),
                          ].filter(Boolean) as string[];
                          const uniqueHexes = Array.from(new Set(familyHexes)).slice(0, 5);

                          return (
                            <tr
                              key={p.sku}
                              onClick={() => p.id > 0 && openProductStudio(p, "details")}
                              className="hover:bg-[var(--surface)] cursor-pointer transition-colors"
                            >
                              <td className="py-3.5 pr-4">
                                <div className="flex items-center gap-3 min-w-[220px]">
                                  <ProductThumb sku={p.sku} categoryName={p.category_name} imageUrl={p.image_url} />
                                  <div className="min-w-0">
                                    <div className="text-sm font-medium text-[var(--text-display)] truncate">
                                      {p.name}
                                    </div>
                                    <div className="text-[11px] font-mono text-[var(--text-secondary)]">
                                      {p.sku} · {(p.tracking || "none").toUpperCase()}
                                      {p.attributes?.ParentSKU ? ` · BASE: ${p.attributes.ParentSKU}` : ""}
                                    </div>
                                  </div>
                                </div>
                              </td>
                              <td className="py-3.5 px-3 text-xs font-mono text-[var(--text-secondary)] whitespace-nowrap">
                                {p.category_name}
                              </td>
                              <td className="py-3.5 px-3 whitespace-nowrap">
                                {p.attributes?.ParentSKU ? (
                                  <span className="inline-flex items-center gap-1.5 text-[11px] font-mono text-[var(--text-secondary)]">
                                    {p.attributes?.ColorHex && (
                                      <span
                                        className="w-2.5 h-2.5 rounded-full border border-black/20"
                                        style={{ backgroundColor: p.attributes.ColorHex }}
                                      />
                                    )}
                                    <span>{p.attributes?.Color || "Variant"}</span>
                                  </span>
                                ) : (
                                  <div className="flex items-center gap-2">
                                    <div className="flex items-center -space-x-1">
                                      {uniqueHexes.map((hex) => (
                                        <span
                                          key={hex}
                                          className="w-3 h-3 rounded-full border border-black/20"
                                          style={{ backgroundColor: hex }}
                                        />
                                      ))}
                                    </div>
                                    <span className="text-[11px] font-mono text-[var(--text-secondary)]">
                                      {childVars.length > 0 ? `+${childVars.length} var` : "Base"}
                                    </span>
                                  </div>
                                )}
                              </td>
                              <td className="py-3.5 px-3 text-xs font-mono tabular-nums text-[var(--text-secondary)]">
                                ${p.old_price.toFixed(2)}
                              </td>
                              <td className="py-3.5 px-3 text-sm font-mono font-bold tabular-nums text-[var(--text-display)]">
                                ${p.price.toFixed(2)}
                              </td>
                              <td className="py-3.5 px-3 text-xs font-mono tabular-nums text-[var(--text-display)]">
                                {Math.round(p.free_qty)}
                              </td>
                              <td className="py-3.5 px-3">
                                <StatusBadge
                                  value={p.is_low_stock ? "low" : "healthy"}
                                  label={p.is_low_stock ? "Low Stock" : "Healthy"}
                                />
                              </td>
                              <td className="py-3.5 pl-3 text-right">
                                {p.id > 0 && (
                                  <ActionMenu
                                    label={`Actions for ${p.sku}`}
                                    items={[
                                      {
                                        label: "Details & Category",
                                        onSelect: () => openProductStudio(p, "details"),
                                      },
                                      {
                                        label: `Variants (${childVars.length})`,
                                        onSelect: () => openProductStudio(p, "variants"),
                                      },
                                      {
                                        label: "Pricing & Tier Rules",
                                        onSelect: () => openProductStudio(p, "pricing"),
                                      },
                                      {
                                        label: "Vendor Suppliers",
                                        onSelect: () => openProductStudio(p, "suppliers"),
                                      },
                                      {
                                        label: "Inspect Warehouse Stock",
                                        onSelect: () =>
                                          router.push(`/inventory?search=${encodeURIComponent(p.sku)}`),
                                      },
                                    ]}
                                  />
                                )}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                    </div>
                  )
                )}

                {viewMode === "card" && (
                  <CardGrid
                    items={displayProducts}
                    keyExtractor={(p) => p.sku}
                    emptyText="No matching catalog products"
                    emptyDescription="Try clearing the search query or create a new SKU."
                    emptyAction={
                      <button
                        type="button"
                        onClick={() => setCreateOpen(true)}
                        className="nd-btn-primary h-9 px-4 text-xs"
                      >
                        <Plus className="w-3.5 h-3.5" /> New Product
                      </button>
                    }
                    columns={3}
                    renderCard={(p) => {
                      const childVars = variantsByParent.get(p.sku) || [];
                      return (
                        <div
                          onClick={() => p.id > 0 && openProductStudio(p, "details")}
                          className="nd-card p-4 space-y-3 hover:border-[var(--border-visible)] cursor-pointer transition-all"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="flex items-center gap-3 min-w-0">
                              <ProductThumb sku={p.sku} categoryName={p.category_name} imageUrl={p.image_url} />
                              <div className="min-w-0">
                                <div className="text-sm font-medium text-[var(--text-display)] truncate">
                                  {p.name}
                                </div>
                                <div className="text-[11px] font-mono text-[var(--text-secondary)]">
                                  {p.sku} · {p.category_name}
                                </div>
                              </div>
                            </div>
                            <div onClick={(e) => e.stopPropagation()}>
                              {p.id > 0 && (
                                <ActionMenu
                                  label={`Actions for ${p.sku}`}
                                  items={[
                                    { label: "Details & Category", onSelect: () => openProductStudio(p, "details") },
                                    { label: `Variants (${childVars.length})`, onSelect: () => openProductStudio(p, "variants") },
                                    { label: "Pricing & Rules", onSelect: () => openProductStudio(p, "pricing") },
                                    { label: "Suppliers", onSelect: () => openProductStudio(p, "suppliers") },
                                  ]}
                                />
                              )}
                            </div>
                          </div>

                          <div className="grid grid-cols-3 gap-2 pt-2 border-t border-[var(--border)] text-xs font-mono">
                            <div>
                              <div className="text-[10px] text-[var(--text-secondary)]">NET</div>
                              <div className="font-bold text-[var(--text-display)] tabular-nums">
                                ${p.price.toFixed(2)}
                              </div>
                            </div>
                            <div>
                              <div className="text-[10px] text-[var(--text-secondary)]">FREE</div>
                              <div className="font-bold text-[var(--text-display)] tabular-nums">
                                {Math.round(p.free_qty)}
                              </div>
                            </div>
                            <div>
                              <div className="text-[10px] text-[var(--text-secondary)]">VARIANTS</div>
                              <div className="font-bold text-[var(--text-display)] tabular-nums">
                                {childVars.length}
                              </div>
                            </div>
                          </div>
                        </div>
                      );
                    }}
                  />
                )}

                {viewMode === "kanban" && (
                  <KanbanBoard
                    columns={kanbanColumns}
                    onCardClick={(p) => p.id > 0 && openProductStudio(p, "details")}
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

          {/* Global Settings Tab: Categories, Attributes, Global Pricelists, Units of Measure */}
          {tab === "settings" && (
            <div className="space-y-6 anim-page-enter">
              <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[var(--border)]">
                <div className="flex items-center gap-2">
                  <Settings2 className="w-4 h-4 text-[var(--accent)]" />
                  <span className="label-tech">Global Catalog Configuration</span>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  {(
                    [
                      { id: "all", label: "All Settings" },
                      { id: "categories", label: `Categories (${categories.length})` },
                      { id: "attributes", label: `Attributes (${attributes.length})` },
                      { id: "pricelists", label: `Pricelists (${pricelists.length})` },
                      { id: "uoms", label: `Units of Measure (${uoms.length})` },
                    ] as Array<{ id: GlobalSection; label: string }>
                  ).map((s) => (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => setGlobalSection(s.id)}
                      className={`h-8 px-3 rounded-full text-[11px] font-mono uppercase tracking-[0.05em] transition-all ${
                        globalSection === s.id
                          ? "bg-[var(--surface-invert)] text-[var(--text-on-invert)]"
                          : "border border-[var(--border-visible)] text-[var(--text-secondary)] hover:text-[var(--text-display)]"
                      }`}
                    >
                      {s.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* 1. Categories Section (with + New Category) */}
              {(globalSection === "all" || globalSection === "categories") && (
                <section className="space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="label-tech">Product Categories</div>
                      <div className="text-xs text-[var(--text-secondary)] mt-0.5">
                        Create product categories and assign them to any SKU inside its Product Studio drawer.
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setNewCatOpen((v) => !v)}
                      className="nd-btn-primary h-9 min-h-[36px] px-4 text-[11px] gap-1.5"
                    >
                      <FolderPlus className="w-3.5 h-3.5" />
                      <span>New Category</span>
                    </button>
                  </div>

                  {newCatOpen && (
                    <form
                      onSubmit={(e) => handleCreateCategory(e, false)}
                      className="nd-card p-4 flex flex-wrap items-end gap-3 anim-popover-in"
                    >
                      <div className="flex-1 min-w-[200px] space-y-1">
                        <span className="label-tech">Category Name</span>
                        <input
                          required
                          value={newCatName}
                          onChange={(e) => setNewCatName(e.target.value)}
                          placeholder="e.g. Wearables, Smart Home, Cases"
                          className="h-11 w-full px-3 rounded-[10px] border border-[var(--border-visible)] bg-transparent text-sm text-[var(--text-display)]"
                        />
                      </div>
                      <div className="w-56 space-y-1">
                        <span className="label-tech">Parent Category</span>
                        <PopoverSelect
                          value={newCatParentId}
                          onChange={setNewCatParentId}
                          options={[
                            { value: "", label: "All (Top Level)" },
                            ...categories.map((c) => ({ value: String(c.id), label: c.name })),
                          ]}
                        />
                      </div>
                      <button type="submit" disabled={busy} className="nd-btn-primary h-11 px-5 text-xs">
                        Create
                      </button>
                    </form>
                  )}

                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
                    {categoryStats.length === 0 ? (
                      <div className="col-span-full">
                        <EmptyState compact icon={FolderPlus} title="No categories configured" />
                      </div>
                    ) : (
                      categoryStats.map((cat) => (
                      <div key={cat.id} className="nd-card p-4 space-y-3">
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <div className="text-base font-medium text-[var(--text-display)]">{cat.name}</div>
                            <div className="text-[11px] font-mono text-[var(--text-secondary)]">
                              {cat.complete_name || `All / ${cat.name}`}
                            </div>
                          </div>
                          <span className="px-2 py-0.5 rounded-full border border-[var(--border-visible)] text-[10px] font-mono text-[var(--text-secondary)]">
                            {cat.skuCount} SKUs
                          </span>
                        </div>
                        <div className="grid grid-cols-2 gap-2 pt-2 border-t border-[var(--border)] text-xs font-mono">
                          <div>
                            <div className="text-[10px] text-[var(--text-secondary)]">FREE UNITS</div>
                            <div className="font-bold text-[var(--text-display)] tabular-nums">
                              {Math.round(cat.totalFree)}
                            </div>
                          </div>
                          <div>
                            <div className="text-[10px] text-[var(--text-secondary)]">STOCK VALUE</div>
                            <div className="font-bold text-[var(--text-display)] tabular-nums">
                              ${Math.round(cat.totalVal).toLocaleString()}
                            </div>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            setCatFilter(String(cat.id));
                            setTab("products");
                          }}
                          className="text-[11px] font-mono uppercase tracking-[0.06em] text-[var(--accent)] hover:underline"
                        >
                          Filter Products →
                        </button>
                      </div>
                    ))
                    )}
                  </div>
                </section>
              )}

              {/* 2. Global Hardware Attributes Section */}
              {(globalSection === "all" || globalSection === "attributes") && (
                <section className="space-y-4 pt-4 border-t border-[var(--border)]">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="label-tech">Global Variant Attributes</div>
                      <div className="text-xs text-[var(--text-secondary)] mt-0.5">
                        Reusable hardware attributes shared across all products (Finish, Capacity, Plug / Region, Band / Fit).
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setAttrOpen(true)}
                      className="nd-btn-secondary h-9 min-h-[36px] px-4 text-[11px] gap-1.5"
                    >
                      <Tag className="w-3.5 h-3.5" /> New Attribute
                    </button>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3.5">
                    {attributes.length === 0 ? (
                      <div className="col-span-full">
                        <EmptyState compact icon={Tag} title="No variant attributes defined" />
                      </div>
                    ) : (
                      attributes.map((attr) => (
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
                    ))
                    )}
                  </div>
                </section>
              )}

              {/* 3. Global Pricelists Section */}
              {(globalSection === "all" || globalSection === "pricelists") && (
                <section className="space-y-4 pt-4 border-t border-[var(--border)]">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="label-tech">Global Pricelists &amp; Category Rules</div>
                      <div className="text-xs text-[var(--text-secondary)] mt-0.5">
                        Multi-currency pricelists and global/category discount rules. SKU-specific rules can also be managed inside each product.
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setPlOpen(true)}
                        className="nd-btn-secondary h-9 min-h-[36px] px-3.5 text-[11px] gap-1.5"
                      >
                        <Plus className="w-3.5 h-3.5" /> New Pricelist
                      </button>
                      <button
                        type="button"
                        onClick={() => setPlRuleOpen(true)}
                        className="nd-btn-primary h-9 min-h-[36px] px-3.5 text-[11px] gap-1.5"
                      >
                        <Plus className="w-3.5 h-3.5" /> Add Global Rule
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                    {pricelists.length === 0 ? (
                      <div className="col-span-full">
                        <EmptyState compact title="No pricelists configured" />
                      </div>
                    ) : (
                      pricelists.map((pl) => (
                      <div key={pl.id} className="nd-card p-5 space-y-3">
                        <div className="flex items-center justify-between">
                          <div>
                            <div className="text-base font-medium text-[var(--text-display)]">{pl.name}</div>
                            <div className="text-[11px] font-mono text-[var(--text-secondary)]">
                              Currency: {pl.currency} · {(pl.items || []).length} rules
                            </div>
                          </div>
                          <StatusBadge value={pl.active ? "active" : "inactive"} />
                        </div>

                        <div className="divide-y divide-[var(--border)] border-t border-[var(--border)]">
                          {(pl.items || []).length === 0 ? (
                            <div className="py-4 text-xs font-mono text-[var(--text-secondary)]">
                              No rules yet — base list price applies.
                            </div>
                          ) : (
                            (pl.items || []).map((it) => (
                              <div key={it.id} className="py-2.5 flex items-center justify-between text-xs font-mono">
                                <div>
                                  <span className="uppercase text-[var(--text-display)]">{it.applied_on}</span>
                                  {it.sku ? ` · ${it.sku}` : ""}
                                  {it.category_id ? ` · Cat #${it.category_id}` : ""}
                                  <span className="text-[var(--text-secondary)]"> · Min {it.min_quantity}</span>
                                </div>
                                <div className="font-bold text-[var(--accent)]">
                                  {it.compute_price === "fixed"
                                    ? `$${it.fixed_price.toFixed(2)}`
                                    : `${it.price_discount}% OFF`}
                                </div>
                              </div>
                            ))
                          )}
                        </div>
                      </div>
                    ))
                    )}
                  </div>
                </section>
              )}

              {/* 4. Global Units of Measure Section */}
              {(globalSection === "all" || globalSection === "uoms") && (
                <section className="space-y-4 pt-4 border-t border-[var(--border)]">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="label-tech">Units of Measure &amp; Conversion Ratios</div>
                      <div className="text-xs text-[var(--text-secondary)] mt-0.5">
                        Global packaging and measurement units for receiving and stock counts.
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setUomOpen(true)}
                      className="nd-btn-secondary h-9 min-h-[36px] px-4 text-[11px] gap-1.5"
                    >
                      <Ruler className="w-3.5 h-3.5" /> New UoM
                    </button>
                  </div>

                  <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
                    {uoms.length === 0 ? (
                      <div className="col-span-full">
                        <EmptyState compact icon={Ruler} title="No units of measure" />
                      </div>
                    ) : (
                      uoms.map((u) => (
                      <div key={u.id} className="nd-card p-3.5 space-y-1">
                        <div className="text-sm font-medium text-[var(--text-display)]">{u.name}</div>
                        <div className="text-[11px] font-mono text-[var(--text-secondary)]">{u.category}</div>
                        <div className="text-[11px] font-mono text-[var(--accent)] pt-1">
                          {u.uom_type} · {u.ratio}x
                        </div>
                      </div>
                    ))
                    )}
                  </div>
                </section>
              )}
            </div>
          )}
        </div>
      </SkeletonProvider>

      {/* Unified Product Studio Drawer (Details & Category | Variants | Pricing & Rules | Suppliers) */}
      <SlideDrawer
        open={Boolean(studioProduct)}
        onClose={() => setStudioProduct(null)}
        title={studioProduct?.name || "Product Studio"}
        subtitle={
          studioProduct
            ? `${studioProduct.sku} · ${studioProduct.category_name}${
                studioProduct.attributes?.ParentSKU ? ` · Variant of ${studioProduct.attributes.ParentSKU}` : ""
              }`
            : undefined
        }
        widthClass="md:max-w-[600px]"
      >
        {studioProduct && (
          <div className="space-y-5">
            {studioProduct.attributes?.ParentSKU && studioParent && (
              <button
                type="button"
                onClick={() => openProductStudio(studioParent, "variants")}
                className="inline-flex items-center gap-1.5 text-xs font-mono uppercase tracking-[0.06em] text-[var(--accent)] hover:underline"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Back to Base Template ({studioParent.sku})</span>
              </button>
            )}

            {/* Studio Inner Section Switcher */}
            <div className="grid grid-cols-4 gap-1 p-1 rounded-[10px] border border-[var(--border-visible)] bg-[var(--surface-raised)]">
              {(
                [
                  { id: "details", label: "Details" },
                  { id: "variants", label: `Variants (${studioVariants.length})` },
                  { id: "pricing", label: "Pricing" },
                  { id: "suppliers", label: `Suppliers (${vendorInfos.length})` },
                ] as Array<{ id: StudioSection; label: string }>
              ).map((sec) => (
                <button
                  key={sec.id}
                  type="button"
                  onClick={() => setStudioSection(sec.id)}
                  className={`h-8 px-2 rounded-[8px] text-[10px] font-mono uppercase tracking-[0.04em] transition-all ${
                    studioSection === sec.id
                      ? "bg-[var(--surface-invert)] text-[var(--text-on-invert)] font-bold"
                      : "text-[var(--text-secondary)] hover:text-[var(--text-display)]"
                  }`}
                >
                  {sec.label}
                </button>
              ))}
            </div>

            {/* Section 1: Details, Photo & Category Assignment */}
            {studioSection === "details" && (
              <form onSubmit={handleUpdateProduct} className="space-y-4 anim-fade-in">
                <label className="block space-y-1.5">
                  <span className="label-tech">Product Name</span>
                  <input
                    required
                    value={formName}
                    onChange={(e) => setFormName(e.target.value)}
                    className="h-11 w-full px-3.5 rounded-[10px] border border-[var(--border-visible)] bg-transparent text-sm text-[var(--text-display)]"
                  />
                </label>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="label-tech">Category</span>
                    <button
                      type="button"
                      onClick={() => setNewCatOpen((v) => !v)}
                      className="text-[11px] font-mono uppercase text-[var(--accent)] hover:underline"
                    >
                      {newCatOpen ? "Cancel" : "+ New Category"}
                    </button>
                  </div>
                  <PopoverSelect
                    value={formCatId}
                    onChange={setFormCatId}
                    ariaLabel="Assign product category"
                    options={categories.map((c) => ({ value: String(c.id), label: c.name }))}
                  />
                  {newCatOpen && (
                    <div className="p-3 rounded-[10px] border border-[var(--border-visible)] bg-[var(--surface-raised)] flex items-center gap-2 mt-2 anim-popover-in">
                      <input
                        value={newCatName}
                        onChange={(e) => setNewCatName(e.target.value)}
                        placeholder="New category name..."
                        className="h-9 flex-1 px-2.5 rounded-[8px] border border-[var(--border-visible)] bg-[var(--surface)] text-xs text-[var(--text-display)]"
                      />
                      <button
                        type="button"
                        disabled={busy || !newCatName.trim()}
                        onClick={(e) => handleCreateCategory(e, true)}
                        className="h-9 px-3 rounded-[8px] bg-[var(--surface-invert)] text-[var(--text-on-invert)] text-[11px] font-mono uppercase"
                      >
                        Add &amp; Select
                      </button>
                    </div>
                  )}
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <label className="block space-y-1.5">
                    <span className="label-tech">List Price ($)</span>
                    <input
                      type="number"
                      step="0.01"
                      value={formListPrice}
                      onChange={(e) => setFormListPrice(e.target.value)}
                      className="h-11 w-full px-3 rounded-[10px] border border-[var(--border-visible)] bg-transparent text-sm font-mono text-[var(--text-display)]"
                    />
                  </label>
                  <label className="block space-y-1.5">
                    <span className="label-tech">Discount %</span>
                    <input
                      type="number"
                      min={0}
                      max={90}
                      value={formDiscPct}
                      onChange={(e) => setFormDiscPct(e.target.value)}
                      className="h-11 w-full px-3 rounded-[10px] border border-[var(--border-visible)] bg-transparent text-sm font-mono text-[var(--text-display)]"
                    />
                  </label>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <label className="block space-y-1.5">
                    <span className="label-tech">Weight (kg)</span>
                    <input
                      type="number"
                      step="0.01"
                      value={formWeight}
                      onChange={(e) => setFormWeight(e.target.value)}
                      className="h-11 w-full px-3 rounded-[10px] border border-[var(--border-visible)] bg-transparent text-sm font-mono text-[var(--text-display)]"
                    />
                  </label>
                  <div className="space-y-1.5">
                    <span className="label-tech">Traceability</span>
                    <PopoverSelect
                      value={formTracking}
                      onChange={setFormTracking}
                      options={[
                        { value: "none", label: "None" },
                        { value: "lot", label: "By Lot" },
                        { value: "serial", label: "By Serial" },
                      ]}
                    />
                  </div>
                </div>

                <label className="block space-y-1.5">
                  <span className="label-tech">Tags (comma separated)</span>
                  <input
                    value={formTags}
                    onChange={(e) => setFormTags(e.target.value)}
                    className="h-11 w-full px-3 rounded-[10px] border border-[var(--border-visible)] bg-transparent text-sm text-[var(--text-display)]"
                  />
                </label>

                <PhotoUploader
                  label="Product / Variant Photo"
                  value={formImageUrl}
                  folder="products"
                  onChange={setFormImageUrl}
                />

                <button type="submit" disabled={busy} className="nd-btn-primary w-full h-11 justify-center">
                  Save Product Changes
                </button>
              </form>
            )}

            {/* Section 2: Integrated Per-Product Variants & Variant Photos */}
            {studioSection === "variants" && (
              <div className="space-y-4 anim-fade-in">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <div className="label-tech">Variants Under {studioBaseSku}</div>
                    <div className="text-xs text-[var(--text-secondary)]">
                      Each variant has its own SKU, finish photo, stock level, and pricing.
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setAddVarOpen((v) => !v);
                      setVarSku(`${studioBaseSku}-`);
                    }}
                    className="nd-btn-primary h-9 min-h-[36px] px-3.5 text-[11px] gap-1.5"
                  >
                    <Layers className="w-3.5 h-3.5" />
                    <span>{addVarOpen ? "Close" : "Add Variant"}</span>
                  </button>
                </div>

                {addVarOpen && (
                  <form
                    onSubmit={handleCreateStudioVariant}
                    className="pb-4 border-b border-[var(--border)] space-y-3 anim-popover-in"
                  >
                    <div className="grid grid-cols-2 gap-3">
                      <label className="block space-y-1">
                        <span className="label-tech">Variant SKU</span>
                        <input
                          required
                          value={varSku}
                          onChange={(e) => setVarSku(e.target.value)}
                          placeholder="SKU-1-RED-512"
                          className="h-10 w-full px-3 rounded-[8px] border border-[var(--border-visible)] bg-[var(--surface)] text-xs font-mono text-[var(--text-display)]"
                        />
                      </label>
                      <label className="block space-y-1">
                        <span className="label-tech">Variant Name</span>
                        <input
                          value={varName}
                          onChange={(e) => setVarName(e.target.value)}
                          placeholder="Auto-generated if blank"
                          className="h-10 w-full px-3 rounded-[8px] border border-[var(--border-visible)] bg-[var(--surface)] text-xs text-[var(--text-display)]"
                        />
                      </label>
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                      <label className="block space-y-1">
                        <span className="label-tech">Finish / Color</span>
                        <input
                          value={varColor}
                          onChange={(e) => setVarColor(e.target.value)}
                          placeholder="Black, White, Silver..."
                          className="h-10 w-full px-3 rounded-[8px] border border-[var(--border-visible)] bg-[var(--surface)] text-xs text-[var(--text-display)]"
                        />
                      </label>
                      <label className="block space-y-1">
                        <span className="label-tech">Swatch Hex</span>
                        <input
                          value={varColorHex}
                          onChange={(e) => setVarColorHex(e.target.value)}
                          placeholder="#1E232B"
                          className="h-10 w-full px-3 rounded-[8px] border border-[var(--border-visible)] bg-[var(--surface)] text-xs font-mono text-[var(--text-display)]"
                        />
                      </label>
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                      <div className="space-y-1">
                        <span className="label-tech">Spec Attribute</span>
                        <PopoverSelect
                          value={varAttrKey}
                          onChange={setVarAttrKey}
                          options={[
                            { value: "Capacity", label: "Capacity" },
                            { value: "Plug", label: "Plug / Region" },
                            { value: "Band", label: "Band / Fit" },
                          ]}
                        />
                      </div>
                      <label className="block space-y-1">
                        <span className="label-tech">Spec Value</span>
                        <input
                          value={varAttrVal}
                          onChange={(e) => setVarAttrVal(e.target.value)}
                          placeholder="e.g. 16+512GB or US / Type-A"
                          className="h-10 w-full px-3 rounded-[8px] border border-[var(--border-visible)] bg-[var(--surface)] text-xs text-[var(--text-display)]"
                        />
                      </label>
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                      <label className="block space-y-1">
                        <span className="label-tech">Variant Price ($)</span>
                        <input
                          type="number"
                          step="0.01"
                          value={varPrice}
                          onChange={(e) => setVarPrice(e.target.value)}
                          className="h-10 w-full px-3 rounded-[8px] border border-[var(--border-visible)] bg-[var(--surface)] text-xs font-mono text-[var(--text-display)]"
                        />
                      </label>
                      <label className="block space-y-1">
                        <span className="label-tech">Initial Stock</span>
                        <input
                          type="number"
                          value={varStock}
                          onChange={(e) => setVarStock(e.target.value)}
                          className="h-10 w-full px-3 rounded-[8px] border border-[var(--border-visible)] bg-[var(--surface)] text-xs font-mono text-[var(--text-display)]"
                        />
                      </label>
                    </div>

                    <PhotoUploader
                      label="Variant Finish Photo"
                      value={varImageUrl}
                      folder="products"
                      onChange={setVarImageUrl}
                    />

                    <button type="submit" disabled={busy} className="nd-btn-primary w-full h-10 text-xs">
                      Create Variant SKU
                    </button>
                  </form>
                )}

                <div className="space-y-2">
                  {studioVariants.length === 0 ? (
                    <EmptyState
                      compact
                      icon={Layers}
                      title="No child variants yet"
                      description='Click "Add Variant" above to create finish, capacity, or plug variants.'
                    />
                  ) : (
                    <div className="divide-y divide-[var(--border)] border-y border-[var(--border)]">
                      {studioVariants.map((v) => (
                        <div
                          key={v.sku}
                          className="py-3 flex items-center justify-between gap-3 hover:bg-[var(--surface)] transition-colors"
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <ProductThumb sku={v.sku} categoryName={v.category_name} imageUrl={v.image_url} />
                            <div className="min-w-0">
                              <div className="text-sm font-medium text-[var(--text-display)] truncate">{v.name}</div>
                              <div className="text-[11px] font-mono text-[var(--text-secondary)] flex flex-wrap items-center gap-2 mt-0.5">
                                <span>{v.sku}</span>
                                {v.attributes?.Color && (
                                  <span className="inline-flex items-center gap-1">
                                    {v.attributes?.ColorHex && (
                                      <span
                                        className="w-2 h-2 rounded-full border border-black/20"
                                        style={{ backgroundColor: v.attributes.ColorHex }}
                                      />
                                    )}
                                    {v.attributes.Color}
                                  </span>
                                )}
                                {v.attributes?.Capacity && <span>· {v.attributes.Capacity}</span>}
                                {v.attributes?.Plug && <span>· {v.attributes.Plug}</span>}
                              </div>
                            </div>
                          </div>

                          <div className="text-right shrink-0 space-y-1">
                            <div className="text-xs font-mono font-bold text-[var(--text-display)] tabular-nums">
                              ${v.price.toFixed(2)} · {Math.round(v.free_qty)} free
                            </div>
                            <button
                              type="button"
                              onClick={() => openProductStudio(v, "details")}
                              className="text-[10px] font-mono uppercase tracking-[0.06em] text-[var(--accent)] hover:underline"
                            >
                              Edit Photo / Price
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* Section 3: Integrated Per-Product Pricing & Tier Rules */}
            {studioSection === "pricing" && (
              <div className="space-y-5 anim-fade-in">
                <form onSubmit={runStudioPriceEval} className="pb-4 border-b border-[var(--border)] space-y-3">
                  <div className="flex items-center gap-2">
                    <Calculator className="w-4 h-4 text-[var(--accent)]" />
                    <span className="label-tech">Live Price &amp; Volume Simulator ({studioProduct.sku})</span>
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div className="space-y-1">
                      <span className="label-tech">Pricelist</span>
                      <PopoverSelect
                        value={evalPricelistId}
                        onChange={setEvalPricelistId}
                        options={pricelists.map((pl) => ({ value: String(pl.id), label: `${pl.name} (${pl.currency})` }))}
                      />
                    </div>
                    <label className="block space-y-1">
                      <span className="label-tech">Quantity</span>
                      <input
                        type="number"
                        min={1}
                        value={evalQty}
                        onChange={(e) => setEvalQty(e.target.value)}
                        className="h-11 w-full px-3 rounded-[10px] border border-[var(--border-visible)] bg-transparent text-sm font-mono text-[var(--text-display)]"
                      />
                    </label>
                  </div>
                  <button type="submit" disabled={busy} className="nd-btn-secondary w-full h-10 text-xs">
                    Simulate Unit Price
                  </button>
                  {evalResult && (
                    <div className="pt-2 flex items-center justify-between text-xs font-mono">
                      <span>Rule: {evalResult.rule_applied || "Base"}</span>
                      <span className="text-base font-bold text-[var(--text-display)]">
                        ${evalResult.unit_price.toFixed(2)} ({evalResult.discount_pct}% off)
                      </span>
                    </div>
                  )}
                </form>

                <div className="space-y-2">
                  <div className="label-tech">Active Rules Affecting This Product ({studioApplicableRules.length})</div>
                  <div className="divide-y divide-[var(--border)] border-y border-[var(--border)]">
                    {studioApplicableRules.length === 0 ? (
                      <div className="py-4 text-xs font-mono text-[var(--text-secondary)]">
                        No special rules — standard list price (${studioProduct.list_price.toFixed(2)}) applies.
                      </div>
                    ) : (
                      studioApplicableRules.map(({ pricelistName, item }) => (
                        <div key={`${pricelistName}-${item.id}`} className="py-3 flex items-center justify-between text-xs font-mono">
                          <div>
                            <div className="text-[var(--text-display)]">{pricelistName}</div>
                            <div className="text-[10px] text-[var(--text-secondary)]">
                              Scope: {item.applied_on} · Min Qty {item.min_quantity}
                            </div>
                          </div>
                          <span className="font-bold text-[var(--accent)]">
                            {item.compute_price === "fixed"
                              ? `$${item.fixed_price.toFixed(2)}`
                              : `${item.price_discount}% OFF`}
                          </span>
                        </div>
                      ))
                    )}
                  </div>
                </div>

                <form onSubmit={handleAddSkuRule} className="pt-3 border-t border-[var(--border)] space-y-3">
                  <div className="label-tech">Add SKU-Specific Tier Rule</div>
                  <div className="grid grid-cols-2 gap-3">
                    <div className="space-y-1">
                      <span className="label-tech">Pricelist</span>
                      <PopoverSelect
                        value={skuRulePlId}
                        onChange={setSkuRulePlId}
                        options={pricelists.map((pl) => ({ value: String(pl.id), label: pl.name }))}
                      />
                    </div>
                    <label className="block space-y-1">
                      <span className="label-tech">Min Qty</span>
                      <input
                        type="number"
                        min={1}
                        value={skuRuleMinQty}
                        onChange={(e) => setSkuRuleMinQty(e.target.value)}
                        className="h-11 w-full px-3 rounded-[10px] border border-[var(--border-visible)] bg-transparent text-sm font-mono text-[var(--text-display)]"
                      />
                    </label>
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div className="space-y-1">
                      <span className="label-tech">Method</span>
                      <PopoverSelect
                        value={skuRuleCompute}
                        onChange={setSkuRuleCompute}
                        options={[
                          { value: "percentage", label: "Percentage Off" },
                          { value: "fixed", label: "Fixed Price ($)" },
                        ]}
                      />
                    </div>
                    {skuRuleCompute === "fixed" ? (
                      <label className="block space-y-1">
                        <span className="label-tech">Fixed ($)</span>
                        <input
                          type="number"
                          step="0.01"
                          value={skuRuleFixed}
                          onChange={(e) => setSkuRuleFixed(e.target.value)}
                          className="h-11 w-full px-3 rounded-[10px] border border-[var(--border-visible)] bg-transparent text-sm font-mono text-[var(--text-display)]"
                        />
                      </label>
                    ) : (
                      <label className="block space-y-1">
                        <span className="label-tech">Discount %</span>
                        <input
                          type="number"
                          step="0.5"
                          value={skuRuleDiscount}
                          onChange={(e) => setSkuRuleDiscount(e.target.value)}
                          className="h-11 w-full px-3 rounded-[10px] border border-[var(--border-visible)] bg-transparent text-sm font-mono text-[var(--text-display)]"
                        />
                      </label>
                    )}
                  </div>
                  <button type="submit" disabled={busy} className="nd-btn-primary w-full h-10 text-xs">
                    Attach Rule to {studioProduct.sku}
                  </button>
                </form>
              </div>
            )}

            {/* Section 4: Integrated Per-Product Suppliers */}
            {studioSection === "suppliers" && (
              <div className="space-y-4 anim-fade-in">
                <div className="space-y-2">
                  <div className="label-tech">Assigned Vendors ({vendorInfos.length})</div>
                  {vendorInfos.length === 0 ? (
                    <EmptyState
                      compact
                      icon={Truck}
                      title="No assigned vendors"
                      description="Add a vendor price rule below to link suppliers to this SKU."
                    />
                  ) : (
                    <div className="divide-y divide-[var(--border)] border-y border-[var(--border)]">
                      {vendorInfos.map((v) => (
                        <div
                          key={v.id}
                          className="py-3 flex items-center justify-between text-xs font-mono"
                        >
                          <div>
                            <div className="font-bold text-[var(--text-display)]">{v.supplier_name}</div>
                            <div className="text-[var(--text-secondary)]">
                              {v.vendor_code} · Lead {v.delay_days}d · Min {v.min_qty}
                            </div>
                          </div>
                          <div className="font-bold text-[var(--text-display)]">${v.price.toFixed(2)}</div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <form onSubmit={addVendorPrice} className="pt-4 border-t border-[var(--border)] space-y-3">
                  <div className="flex items-center gap-2">
                    <Truck className="w-4 h-4 text-[var(--accent)]" />
                    <span className="label-tech">Add / Update Vendor Price</span>
                  </div>
                  <PopoverSelect
                    value={vSupplierId}
                    onChange={setVSupplierId}
                    options={suppliers.map((s) => ({ value: String(s.id), label: `${s.name} (${s.code})` }))}
                  />
                  <div className="grid grid-cols-3 gap-2">
                    <input
                      value={vCode}
                      onChange={(e) => setVCode(e.target.value)}
                      placeholder="Vendor SKU"
                      className="h-10 px-3 rounded-[10px] border border-[var(--border-visible)] bg-transparent text-xs font-mono text-[var(--text-display)]"
                    />
                    <input
                      type="number"
                      step="0.01"
                      value={vPrice}
                      onChange={(e) => setVPrice(e.target.value)}
                      placeholder="Cost $"
                      className="h-10 px-3 rounded-[10px] border border-[var(--border-visible)] bg-transparent text-xs font-mono text-[var(--text-display)]"
                    />
                    <input
                      type="number"
                      value={vDelay}
                      onChange={(e) => setVDelay(e.target.value)}
                      placeholder="Days"
                      className="h-10 px-3 rounded-[10px] border border-[var(--border-visible)] bg-transparent text-xs font-mono text-[var(--text-display)]"
                    />
                  </div>
                  <button type="submit" disabled={busy} className="nd-btn-primary w-full h-10 text-xs">
                    Save Vendor Pricing
                  </button>
                </form>
              </div>
            )}
          </div>
        )}
      </SlideDrawer>

      {/* Add New Product Drawer */}
      <SlideDrawer open={createOpen} onClose={() => setCreateOpen(false)} title="Add New Product">
        <form onSubmit={handleCreateProduct} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <label className="block space-y-1.5">
              <span className="label-tech">SKU</span>
              <input
                required
                value={formSku}
                onChange={(e) => setFormSku(e.target.value)}
                placeholder="SKU-17"
                className="h-11 w-full px-3 rounded-[10px] border border-[var(--border-visible)] bg-transparent text-sm font-mono text-[var(--text-display)]"
              />
            </label>
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="label-tech">Category</span>
                <button
                  type="button"
                  onClick={() => setNewCatOpen((v) => !v)}
                  className="text-[10px] font-mono uppercase text-[var(--accent)] hover:underline"
                >
                  + New
                </button>
              </div>
              <PopoverSelect
                value={formCatId}
                onChange={setFormCatId}
                options={categories.map((c) => ({ value: String(c.id), label: c.name }))}
              />
            </div>
          </div>

          {newCatOpen && (
            <div className="p-3 rounded-[10px] border border-[var(--border-visible)] bg-[var(--surface-raised)] flex items-center gap-2 anim-popover-in">
              <input
                value={newCatName}
                onChange={(e) => setNewCatName(e.target.value)}
                placeholder="New category name..."
                className="h-9 flex-1 px-2.5 rounded-[8px] border border-[var(--border-visible)] bg-[var(--surface)] text-xs text-[var(--text-display)]"
              />
              <button
                type="button"
                disabled={busy || !newCatName.trim()}
                onClick={(e) => handleCreateCategory(e, true)}
                className="h-9 px-3 rounded-[8px] bg-[var(--surface-invert)] text-[var(--text-on-invert)] text-[11px] font-mono uppercase"
              >
                Add
              </button>
            </div>
          )}

          <label className="block space-y-1.5">
            <span className="label-tech">Product Name</span>
            <input
              required
              value={formName}
              onChange={(e) => setFormName(e.target.value)}
              placeholder="Nothing Ear (3) Pro"
              className="h-11 w-full px-3.5 rounded-[10px] border border-[var(--border-visible)] bg-transparent text-sm text-[var(--text-display)]"
            />
          </label>

          <div className="grid grid-cols-3 gap-3">
            <label className="block space-y-1.5">
              <span className="label-tech">Net Price ($)</span>
              <input
                type="number"
                step="0.01"
                value={formListPrice}
                onChange={(e) => setFormListPrice(e.target.value)}
                className="h-11 w-full px-3 rounded-[10px] border border-[var(--border-visible)] bg-transparent text-sm font-mono text-[var(--text-display)]"
              />
            </label>
            <label className="block space-y-1.5">
              <span className="label-tech">Discount %</span>
              <input
                type="number"
                min={0}
                max={90}
                value={formDiscPct}
                onChange={(e) => setFormDiscPct(e.target.value)}
                className="h-11 w-full px-3 rounded-[10px] border border-[var(--border-visible)] bg-transparent text-sm font-mono text-[var(--text-display)]"
              />
            </label>
            <label className="block space-y-1.5">
              <span className="label-tech">Opening Stock</span>
              <input
                type="number"
                min={0}
                value={formInitQty}
                onChange={(e) => setFormInitQty(e.target.value)}
                className="h-11 w-full px-3 rounded-[10px] border border-[var(--border-visible)] bg-transparent text-sm font-mono text-[var(--text-display)]"
              />
            </label>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <label className="block space-y-1.5">
              <span className="label-tech">Weight (kg)</span>
              <input
                type="number"
                step="0.01"
                value={formWeight}
                onChange={(e) => setFormWeight(e.target.value)}
                className="h-11 w-full px-3 rounded-[10px] border border-[var(--border-visible)] bg-transparent text-sm font-mono text-[var(--text-display)]"
              />
            </label>
            <div className="space-y-1.5">
              <span className="label-tech">Traceability</span>
              <PopoverSelect
                value={formTracking}
                onChange={setFormTracking}
                options={[
                  { value: "none", label: "None" },
                  { value: "lot", label: "By Lot" },
                  { value: "serial", label: "By Serial" },
                ]}
              />
            </div>
          </div>

          <PhotoUploader label="Product Photo" value={formImageUrl} folder="products" onChange={setFormImageUrl} />

          <button type="submit" disabled={busy} className="nd-btn-primary w-full h-11 justify-center">
            Create Product
          </button>
        </form>
      </SlideDrawer>

      {/* Global Settings Drawers (Attribute, Pricelist, Global Rule, UoM) */}
      <SlideDrawer open={attrOpen} onClose={() => setAttrOpen(false)} title="Create Global Attribute">
        <form onSubmit={handleCreateAttribute} className="space-y-4">
          <label className="block space-y-1.5">
            <span className="label-tech">Attribute Name</span>
            <input
              required
              value={attrName}
              onChange={(e) => setAttrName(e.target.value)}
              placeholder="e.g. Enclosure Material"
              className="h-11 w-full px-3 rounded-[10px] border border-[var(--border-visible)] bg-transparent text-sm text-[var(--text-display)]"
            />
          </label>
          <div className="space-y-1.5">
            <span className="label-tech">Variant Creation Mode</span>
            <PopoverSelect
              value={attrCreateMode}
              onChange={setAttrCreateMode}
              options={[
                { value: "always", label: "Always (Instantly)" },
                { value: "dynamic", label: "Dynamic (On Order)" },
                { value: "no_variant", label: "No Variant" },
              ]}
            />
          </div>
          <label className="block space-y-1.5">
            <span className="label-tech">Values (comma separated)</span>
            <input
              required
              value={attrValues}
              onChange={(e) => setAttrValues(e.target.value)}
              className="h-11 w-full px-3 rounded-[10px] border border-[var(--border-visible)] bg-transparent text-sm text-[var(--text-display)]"
            />
          </label>
          <button type="submit" disabled={busy} className="nd-btn-primary w-full h-11 justify-center">
            Create Attribute
          </button>
        </form>
      </SlideDrawer>

      <SlideDrawer open={plOpen} onClose={() => setPlOpen(false)} title="Create Pricelist">
        <form onSubmit={handleCreatePricelist} className="space-y-4">
          <label className="block space-y-1.5">
            <span className="label-tech">Pricelist Name</span>
            <input
              required
              value={plName}
              onChange={(e) => setPlName(e.target.value)}
              placeholder="EU Direct Retail (EUR)"
              className="h-11 w-full px-3 rounded-[10px] border border-[var(--border-visible)] bg-transparent text-sm text-[var(--text-display)]"
            />
          </label>
          <div className="space-y-1.5">
            <span className="label-tech">Currency</span>
            <PopoverSelect
              value={plCurrency}
              onChange={setPlCurrency}
              options={[
                { value: "USD", label: "USD ($)" },
                { value: "EUR", label: "EUR (€)" },
                { value: "GBP", label: "GBP (£)" },
                { value: "JPY", label: "JPY (¥)" },
              ]}
            />
          </div>
          <button type="submit" disabled={busy} className="nd-btn-primary w-full h-11 justify-center">
            Create Pricelist
          </button>
        </form>
      </SlideDrawer>

      <SlideDrawer open={plRuleOpen} onClose={() => setPlRuleOpen(false)} title="Add Global / Category Pricing Rule">
        <form onSubmit={handleAddGlobalPricelistRule} className="space-y-4">
          <div className="space-y-1.5">
            <span className="label-tech">Pricelist</span>
            <PopoverSelect
              value={rulePlId}
              onChange={setRulePlId}
              options={pricelists.map((pl) => ({ value: String(pl.id), label: `${pl.name} (${pl.currency})` }))}
            />
          </div>
          <div className="space-y-1.5">
            <span className="label-tech">Applies To</span>
            <PopoverSelect
              value={ruleAppliedOn}
              onChange={setRuleAppliedOn}
              options={[
                { value: "category", label: "Product Category" },
                { value: "global", label: "Global (All Products)" },
                { value: "product", label: "Specific SKU" },
              ]}
            />
          </div>
          {ruleAppliedOn === "product" && (
            <div className="space-y-1.5">
              <span className="label-tech">SKU</span>
              <PopoverSelect
                value={ruleSku}
                onChange={setRuleSku}
                options={products.map((p) => ({ value: p.sku, label: `${p.sku} · ${p.name}` }))}
              />
            </div>
          )}
          {ruleAppliedOn === "category" && (
            <div className="space-y-1.5">
              <span className="label-tech">Category</span>
              <PopoverSelect
                value={ruleCatId}
                onChange={setRuleCatId}
                options={categories.map((c) => ({ value: String(c.id), label: c.name }))}
              />
            </div>
          )}
          <div className="grid grid-cols-2 gap-3">
            <label className="block space-y-1.5">
              <span className="label-tech">Min Qty</span>
              <input
                type="number"
                min={1}
                value={ruleMinQty}
                onChange={(e) => setRuleMinQty(e.target.value)}
                className="h-11 w-full px-3 rounded-[10px] border border-[var(--border-visible)] bg-transparent text-sm font-mono text-[var(--text-display)]"
              />
            </label>
            <div className="space-y-1.5">
              <span className="label-tech">Compute Method</span>
              <PopoverSelect
                value={ruleCompute}
                onChange={setRuleCompute}
                options={[
                  { value: "percentage", label: "Percentage Off" },
                  { value: "fixed", label: "Fixed Price" },
                ]}
              />
            </div>
          </div>
          {ruleCompute === "fixed" ? (
            <label className="block space-y-1.5">
              <span className="label-tech">Fixed Unit Price ($)</span>
              <input
                type="number"
                step="0.01"
                value={ruleFixedPrice}
                onChange={(e) => setRuleFixedPrice(e.target.value)}
                className="h-11 w-full px-3 rounded-[10px] border border-[var(--border-visible)] bg-transparent text-sm font-mono text-[var(--text-display)]"
              />
            </label>
          ) : (
            <label className="block space-y-1.5">
              <span className="label-tech">Discount %</span>
              <input
                type="number"
                step="0.5"
                value={ruleDiscount}
                onChange={(e) => setRuleDiscount(e.target.value)}
                className="h-11 w-full px-3 rounded-[10px] border border-[var(--border-visible)] bg-transparent text-sm font-mono text-[var(--text-display)]"
              />
            </label>
          )}
          <button type="submit" disabled={busy} className="nd-btn-primary w-full h-11 justify-center">
            Save Pricing Rule
          </button>
        </form>
      </SlideDrawer>

      <SlideDrawer open={uomOpen} onClose={() => setUomOpen(false)} title="Create Unit of Measure">
        <form onSubmit={handleCreateUoM} className="space-y-4">
          <label className="block space-y-1.5">
            <span className="label-tech">UoM Name</span>
            <input
              required
              value={uomName}
              onChange={(e) => setUomName(e.target.value)}
              placeholder="Carton of 12"
              className="h-11 w-full px-3 rounded-[10px] border border-[var(--border-visible)] bg-transparent text-sm text-[var(--text-display)]"
            />
          </label>
          <div className="grid grid-cols-2 gap-3">
            <label className="block space-y-1.5">
              <span className="label-tech">Category</span>
              <input
                value={uomCategory}
                onChange={(e) => setUomCategory(e.target.value)}
                className="h-11 w-full px-3 rounded-[10px] border border-[var(--border-visible)] bg-transparent text-sm text-[var(--text-display)]"
              />
            </label>
            <div className="space-y-1.5">
              <span className="label-tech">Type</span>
              <PopoverSelect
                value={uomType}
                onChange={setUomType}
                options={[
                  { value: "reference", label: "Reference (1.0)" },
                  { value: "bigger", label: "Bigger than Ref" },
                  { value: "smaller", label: "Smaller than Ref" },
                ]}
              />
            </div>
          </div>
          <label className="block space-y-1.5">
            <span className="label-tech">Conversion Ratio</span>
            <input
              type="number"
              step="0.001"
              value={uomRatio}
              onChange={(e) => setUomRatio(e.target.value)}
              className="h-11 w-full px-3 rounded-[10px] border border-[var(--border-visible)] bg-transparent text-sm font-mono text-[var(--text-display)]"
            />
          </label>
          <button type="submit" disabled={busy} className="nd-btn-primary w-full h-11 justify-center">
            Create UoM
          </button>
        </form>
      </SlideDrawer>
    </AppShell>
  );
}

export default function CatalogPage() {
  return (
    <Suspense
      fallback={
        <AppShell title="Product Catalog">
          <div className="py-12 text-xs font-mono text-[var(--text-secondary)]">Loading catalog...</div>
        </AppShell>
      }
    >
      <CatalogPageInner />
    </Suspense>
  );
}
