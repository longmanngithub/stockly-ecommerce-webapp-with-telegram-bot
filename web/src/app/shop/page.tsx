"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  Check,
  LayoutDashboard,
  LogOut,
  Menu,
  Minus,
  Moon,
  Package,
  Plus,
  RotateCcw,
  Search,
  ShieldCheck,
  ShoppingBag,
  SlidersHorizontal,
  Sun,
  Trash2,
  Truck,
  User,
  X,
} from "lucide-react";
import { PopoverSelect } from "@/components/ui/PopoverSelect";
import { ProductThumb } from "@/components/ui/ProductThumb";
import { SkeletonBox, SkeletonProvider } from "@/components/ui/Skeleton";
import { SlideDrawer } from "@/components/ui/SlideDrawer";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { useInfiniteScroll } from "@/hooks/useInfiniteScroll";
import {
  api,
  parseApiError,
  type AuthUser,
  type Category,
  type PriceEval,
  type Product,
  type SaleOrder,
} from "@/lib/api";

interface BagItem {
  sku: string;
  name: string;
  price: number;
  maxQty: number;
  categoryName: string;
  imageUrl?: string;
  quantity: number;
}

interface HeroSlide {
  id: string;
  num: string;
  sku: string;
  kicker: string;
  title: string;
  subtitle: string;
  ctaLabel: string;
  image: string;
  fallbackPrice: number;
}

const HERO_SLIDES: HeroSlide[] = [
  {
    id: "phone-3a-pro",
    num: "01",
    sku: "SKU-1",
    kicker: "LONDON DESIGN // PERISCOPE FLAGSHIP",
    title: "Phone (3a) Pro",
    subtitle: "50MP periscope telephoto optics framed in transparent architectural glass with curved Glyph LED light instrumentation.",
    ctaLabel: "Buy Phone (3a) Pro",
    image: "/products/hero-phone-3a-pro.png",
    fallbackPrice: 459.0,
  },
  {
    id: "nothing-ear",
    num: "02",
    sku: "SKU-5",
    kicker: "PURE ACOUSTICS // 11MM CERAMIC DRIVER",
    title: "Nothing Ear",
    subtitle: "High-resolution lossless LDAC audio, 45 dB Smart Active Noise Cancellation, and crystal polycarbonate case design.",
    ctaLabel: "Buy Nothing Ear",
    image: "/products/hero-ear.svg",
    fallbackPrice: 149.0,
  },
  {
    id: "cmf-phone-1",
    num: "03",
    sku: "SKU-9",
    kicker: "CMF BY NOTHING // MODULAR HARDWARE",
    title: "CMF Phone 1",
    subtitle: "Interchangeable matte orange housing with stainless thumb-screws, Accessory Point dial, and 120Hz Super AMOLED display.",
    ctaLabel: "Buy CMF Phone 1",
    image: "/products/hero-cmf.svg",
    fallbackPrice: 199.0,
  },
];

const CATEGORY_TILES = [
  { name: "Phones", tag: "PHONES", image: "/products/phone-3a.png", desc: "Glyph & transparent glass" },
  { name: "Audio", tag: "AUDIO", image: "/products/ear.svg", desc: "In-ear & over-ear ANC" },
  { name: "Watches", tag: "WATCHES", image: "/products/cmf-watch-pro-2.svg", desc: "AMOLED & GPS tracking" },
  { name: "CMF", tag: "CMF", image: "/products/cmf-phone-1.svg", desc: "Modular everyday tech" },
  { name: "Accessories", tag: "ACCESSORIES", image: "/products/power-65w.svg", desc: "GaN power & cables" },
];

const TEMPLATE_SHOP_PRODUCTS: Product[] = Array.from({ length: 6 }).map((_, idx) => ({
  id: -(idx + 1),
  sku: `SKU-${idx + 1}`,
  name: "Loading Nothing hardware unit",
  type: "consu",
  is_storable: true,
  category_id: 2,
  category_name: "Phones",
  price: 399,
  list_price: 399,
  old_price: 429,
  standard_price: 220,
  sale_discount_pct: 7,
  stock: 50,
  qty_available: 50,
  reserved_qty: 0,
  free_qty: 50,
  incoming_qty: 0,
  outgoing_qty: 0,
  virtual_available: 50,
  min_qty: 10,
  is_low_stock: false,
}));

function isCmfProduct(p: Product): boolean {
  const nameLower = p.name.toLowerCase();
  const catLower = (p.category_name || "").toLowerCase();
  return catLower === "cmf" || nameLower.startsWith("cmf") || Boolean(p.tags?.includes("cmf"));
}

function getSwatchColor(p: Product): string {
  const color = (p.attributes?.Color || "").toLowerCase();
  if (color.includes("orange")) return "#F4491D";
  if (color.includes("yellow")) return "#F2C800";
  if (color.includes("white")) return "#F5F5F5";
  if (color.includes("silver") || color.includes("metallic")) return "#C4C7CE";
  if (color.includes("dark")) return "#222428";
  return "#787B82";
}

function formatSpecLine(p: Product): string {
  const vals = Object.values(p.attributes || {}).slice(0, 3);
  if (vals.length > 0) return vals.join(" · ");
  return p.category_name;
}

export default function ShopPage() {
  const router = useRouter();
  const [user, setUser] = useState<AuthUser | null>(null);
  const [authLoaded, setAuthLoaded] = useState(false);

  const [allProducts, setAllProducts] = useState<Product[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [orders, setOrders] = useState<SaleOrder[]>([]);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);

  const [scrolled, setScrolled] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [activeSlideIdx, setActiveSlideIdx] = useState(0);

  const [search, setSearch] = useState("");
  const [activeCatName, setActiveCatName] = useState<string>("All");
  const [sortBy, setSortBy] = useState<"featured" | "price_asc" | "price_desc" | "stock">("featured");

  const [bag, setBag] = useState<BagItem[]>([]);
  const [bagOpen, setBagOpen] = useState(false);
  const [quickViewProduct, setQuickViewProduct] = useState<Product | null>(null);
  const [qvQty, setQvQty] = useState(1);
  const [qvPriceEval, setQvPriceEval] = useState<PriceEval | null>(null);
  const [cancelTarget, setCancelTarget] = useState<SaleOrder | null>(null);

  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [isDark, setIsDark] = useState(false);

  useEffect(() => {
    try {
      const theme = document.documentElement.getAttribute("data-theme");
      setIsDark(theme === "dark");
    } catch {
      // ignore
    }
    const onScroll = () => setScrolled(window.scrollY > 12);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  function toggleTheme() {
    const next = isDark ? "light" : "dark";
    setIsDark(!isDark);
    try {
      localStorage.setItem("stockly-theme", next);
      document.documentElement.setAttribute("data-theme", next);
    } catch {
      // ignore
    }
  }

  const fetchShopPage = useCallback(async (pageNum: number, append: boolean) => {
    if (append) setLoadingMore(true);
    else setLoading(true);
    try {
      const res = await api.listProducts({ page: pageNum, per_page: 24 });
      setAllProducts((prev) => (append ? [...prev, ...res.data] : res.data));
      setHasMore(Boolean(res.meta?.has_more));
      setPage(pageNum);
    } catch (err) {
      setError(parseApiError(err, "Unable to load store catalog"));
    } finally {
      setLoading(false);
      setLoadingMore(false);
    }
  }, []);

  useEffect(() => {
    fetchShopPage(1, false);
  }, [fetchShopPage]);

  useEffect(() => {
    api
      .listCategories()
      .then((catRes) =>
        setCategories((catRes.data || []).filter((c) => c.name.trim().toLowerCase() !== "all"))
      )
      .catch(() => {});
  }, []);

  const loadAccountAndOrders = useCallback(async () => {
    try {
      const meRes = await api.me();
      setUser(meRes.user);
      const ordRes = await api.listOrders({ per_page: 12 });
      setOrders(ordRes.data);
    } catch {
      setUser(null);
      setOrders([]);
    } finally {
      setAuthLoaded(true);
    }
  }, []);

  useEffect(() => {
    loadAccountAndOrders();
  }, [loadAccountAndOrders]);

  const sentinelRef = useInfiniteScroll({
    hasMore,
    loading: loading || loadingMore,
    onLoadMore: () => fetchShopPage(page + 1, true),
  });

  // Live tiered pricing lookup in Quick-View Spec Drawer
  useEffect(() => {
    if (!quickViewProduct || quickViewProduct.id < 0) {
      setQvPriceEval(null);
      return;
    }
    let cancelled = false;
    api
      .evaluatePrice(quickViewProduct.sku, qvQty, 1)
      .then((res) => {
        if (!cancelled) setQvPriceEval(res);
      })
      .catch(() => {
        if (!cancelled) setQvPriceEval(null);
      });
    return () => {
      cancelled = true;
    };
  }, [quickViewProduct, qvQty]);

  function selectCategoryAndScroll(catName: string) {
    setActiveCatName(catName);
    setMobileMenuOpen(false);
    const el = document.getElementById("catalog");
    if (el) el.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  function openQuickView(p: Product) {
    setQuickViewProduct(p);
    setQvQty(1);
  }

  function addToBag(p: Product, qty = 1) {
    setNotice("");
    setError("");
    const safeMax = Math.max(1, Math.round(p.free_qty));
    setBag((prev) => {
      const existing = prev.find((item) => item.sku === p.sku);
      if (existing) {
        return prev.map((item) =>
          item.sku === p.sku
            ? { ...item, quantity: Math.min(safeMax, item.quantity + qty) }
            : item
        );
      }
      return [
        ...prev,
        {
          sku: p.sku,
          name: p.name,
          price: p.price,
          maxQty: safeMax,
          categoryName: p.category_name,
          imageUrl: p.image_url,
          quantity: Math.min(safeMax, qty),
        },
      ];
    });
    setQuickViewProduct(null);
    setBagOpen(true);
  }

  function updateBagQty(sku: string, delta: number) {
    setBag((prev) =>
      prev
        .map((item) =>
          item.sku === sku
            ? { ...item, quantity: Math.min(item.maxQty, item.quantity + delta) }
            : item
        )
        .filter((item) => item.quantity > 0)
    );
  }

  async function checkoutBag() {
    if (!user) {
      router.push("/login?next=/shop");
      return;
    }
    if (bag.length === 0) return;

    setBusy(true);
    setError("");
    setNotice("");
    try {
      const created = await api.createOrder({
        lines: bag.map((b) => ({ sku: b.sku, quantity: b.quantity })),
        auto_confirm: true,
        source: "web",
      });
      setBag([]);
      setBagOpen(false);
      setNotice(`[CONFIRMED] Order ${created.name} placed and warehouse stock reserved.`);
      await Promise.all([fetchShopPage(1, false), loadAccountAndOrders()]);
    } catch (err) {
      setError(parseApiError(err, "Checkout failed"));
    } finally {
      setBusy(false);
    }
  }

  async function confirmCancelOrder() {
    if (!cancelTarget) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await api.cancelOrder(cancelTarget.name);
      setNotice(`[CANCELLED] Order ${cancelTarget.name} cancelled and stock released.`);
      setCancelTarget(null);
      await Promise.all([fetchShopPage(1, false), loadAccountAndOrders()]);
    } catch (err) {
      setError(parseApiError(err, "Unable to cancel order"));
    } finally {
      setBusy(false);
    }
  }

  async function handleLogout() {
    await api.logout().catch(() => {});
    setUser(null);
    setOrders([]);
  }

  const productBySku = useMemo(() => {
    const map = new Map<string, Product>();
    for (const p of allProducts) map.set(p.sku, p);
    return map;
  }, [allProducts]);

  const filteredProducts = useMemo(() => {
    const source = loading && allProducts.length === 0 ? TEMPLATE_SHOP_PRODUCTS : allProducts;
    const q = search.trim().toLowerCase();

    const filtered = source.filter((p) => {
      if (activeCatName !== "All") {
        if (activeCatName === "CMF") {
          if (!isCmfProduct(p)) return false;
        } else if ((p.category_name || "").toLowerCase() !== activeCatName.toLowerCase()) {
          return false;
        }
      }
      if (q) {
        const hay = `${p.name} ${p.sku} ${p.category_name} ${p.description || ""} ${(p.tags || []).join(" ")}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    const sorted = [...filtered];
    if (sortBy === "price_asc") sorted.sort((a, b) => a.price - b.price);
    else if (sortBy === "price_desc") sorted.sort((a, b) => b.price - a.price);
    else if (sortBy === "stock") sorted.sort((a, b) => b.free_qty - a.free_qty);
    else sorted.sort((a, b) => a.id - b.id);

    return sorted;
  }, [allProducts, loading, activeCatName, search, sortBy]);

  const categoryCounts = useMemo(() => {
    const counts: Record<string, number> = {
      Phones: 0,
      Audio: 0,
      Watches: 0,
      CMF: 0,
      Accessories: 0,
    };
    for (const p of allProducts) {
      if (p.category_name in counts && p.category_name !== "CMF") {
        counts[p.category_name] += 1;
      }
      if (isCmfProduct(p)) {
        counts.CMF += 1;
      }
    }
    return counts;
  }, [allProducts]);

  const activeSlide = HERO_SLIDES[activeSlideIdx] || HERO_SLIDES[0];
  const heroProduct = productBySku.get(activeSlide.sku);
  const heroPrice = heroProduct?.price ?? activeSlide.fallbackPrice;

  const totalBagCount = bag.reduce((s, i) => s + i.quantity, 0);
  const bagSubtotal = bag.reduce((s, i) => s + i.price * i.quantity, 0);
  const isStaff = Boolean(user && user.role !== "customer");

  const navCategories = useMemo(() => {
    const names = categories.length > 0 ? categories.map((c) => c.name) : CATEGORY_TILES.map((c) => c.name);
    return names;
  }, [categories]);

  return (
    <div className="min-h-screen bg-[var(--black)] text-[var(--text-primary)]">
      {/* 1:1 nothing.tech Minimal Sticky Navigation */}
      <header
        className={`sticky top-0 z-40 transition-colors duration-200 ${
          scrolled
            ? "bg-[var(--black)]/95 border-b border-[var(--border)] backdrop-blur-sm"
            : "bg-[var(--black)] border-b border-transparent"
        }`}
      >
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              aria-label="Toggle store menu"
              className="md:hidden h-9 w-9 rounded-full border border-[var(--border-visible)] flex items-center justify-center text-[var(--text-display)]"
            >
              {mobileMenuOpen ? <X className="w-4 h-4" /> : <Menu className="w-4 h-4" />}
            </button>

            <button
              type="button"
              onClick={() => {
                setActiveCatName("All");
                setSearch("");
                window.scrollTo({ top: 0, behavior: "smooth" });
              }}
              className="flex items-center gap-2 text-left"
            >
              <span className="font-doto text-xl sm:text-2xl font-bold tracking-[0.06em] text-[var(--text-display)] leading-none">
                NOTHING
              </span>
              <span className="w-1.5 h-1.5 rounded-full bg-[var(--accent)]" aria-hidden="true" />
            </button>
          </div>

          <nav aria-label="Store categories" className="hidden md:flex items-center gap-6">
            {navCategories.map((cat) => {
              const active = activeCatName === cat;
              return (
                <button
                  key={cat}
                  type="button"
                  onClick={() => selectCategoryAndScroll(cat)}
                  className={`text-xs font-mono uppercase tracking-[0.08em] transition-colors ${
                    active
                      ? "text-[var(--text-display)] underline underline-offset-8 decoration-[var(--accent)]"
                      : "text-[var(--text-secondary)] hover:text-[var(--text-display)]"
                  }`}
                >
                  {cat}
                </button>
              );
            })}
            <button
              type="button"
              onClick={() => selectCategoryAndScroll("All")}
              className={`text-xs font-mono uppercase tracking-[0.08em] transition-colors ${
                activeCatName === "All"
                  ? "text-[var(--text-display)] underline underline-offset-8 decoration-[var(--accent)]"
                  : "text-[var(--text-secondary)] hover:text-[var(--text-display)]"
              }`}
            >
              Shop All
            </button>
          </nav>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setSearchOpen((v) => !v)}
              aria-label="Search store"
              className="h-9 w-9 rounded-full border border-[var(--border-visible)] flex items-center justify-center text-[var(--text-primary)] hover:border-[var(--text-display)]"
            >
              <Search className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={toggleTheme}
              aria-label="Toggle light and dark theme"
              className="h-9 w-9 rounded-full border border-[var(--border-visible)] flex items-center justify-center text-[var(--text-primary)] hover:border-[var(--text-display)]"
            >
              {isDark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>

            <a
              href="#orders"
              aria-label="My orders"
              className="hidden sm:inline-flex h-9 px-3 rounded-full border border-[var(--border-visible)] text-[11px] font-mono uppercase tracking-[0.06em] text-[var(--text-primary)] items-center gap-1.5 hover:border-[var(--text-display)]"
            >
              <Package className="w-3.5 h-3.5" />
              <span>Orders{orders.length > 0 ? ` (${orders.length})` : ""}</span>
            </a>

            {isStaff && (
              <Link
                href="/"
                className="hidden lg:inline-flex h-9 px-3 rounded-full border border-[var(--border-visible)] text-[11px] font-mono uppercase tracking-[0.06em] text-[var(--text-primary)] items-center gap-1.5 hover:border-[var(--text-display)]"
              >
                <LayoutDashboard className="w-3.5 h-3.5" />
                <span>Console</span>
              </Link>
            )}

            <button
              type="button"
              onClick={() => setBagOpen(true)}
              aria-label="Open shopping bag"
              className="h-9 px-3.5 rounded-full bg-[var(--surface-invert)] text-[var(--text-on-invert)] text-xs font-mono inline-flex items-center gap-2 hover:opacity-90"
            >
              <ShoppingBag className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Bag</span>
              <span className="tabular-nums font-bold">{totalBagCount}</span>
            </button>

            {user ? (
              <div className="flex items-center gap-1.5">
                <Link
                  href="/settings"
                  aria-label="Account settings"
                  className="hidden xl:inline-flex h-9 px-3 rounded-full border border-[var(--border-visible)] text-[11px] font-mono items-center gap-1.5 text-[var(--text-display)]"
                >
                  <User className="w-3.5 h-3.5" />
                  <span>{user.name}</span>
                </Link>
                <button
                  type="button"
                  onClick={handleLogout}
                  aria-label="Sign out"
                  className="h-9 w-9 rounded-full border border-[var(--border-visible)] flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--accent)]"
                >
                  <LogOut className="w-3.5 h-3.5" />
                </button>
              </div>
            ) : (
              <Link
                href="/login?next=/shop"
                className="h-9 px-3.5 rounded-full border border-[var(--border-visible)] text-xs font-mono text-[var(--text-display)] inline-flex items-center hover:border-[var(--text-display)]"
              >
                Sign In
              </Link>
            )}
          </div>
        </div>

        {/* Inline Slide-Down Search Strip */}
        {searchOpen && (
          <div className="border-t border-[var(--border)] bg-[var(--black)]">
            <div className="max-w-7xl mx-auto px-4 sm:px-6 py-3 flex items-center gap-2.5">
              <Search className="w-4 h-4 text-[var(--text-secondary)] shrink-0" />
              <input
                autoFocus
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  const el = document.getElementById("catalog");
                  if (el && e.target.value.length === 1) {
                    el.scrollIntoView({ behavior: "smooth", block: "start" });
                  }
                }}
                placeholder="Search Phone (3a) Pro, Ear, CMF Watch Pro 2, 65W GaN..."
                className="flex-1 h-10 bg-transparent text-sm text-[var(--text-display)] focus:outline-none"
              />
              {search && (
                <button
                  type="button"
                  onClick={() => setSearch("")}
                  className="text-xs font-mono text-[var(--text-secondary)] hover:text-[var(--text-display)]"
                >
                  CLEAR
                </button>
              )}
            </div>
          </div>
        )}

        {/* Mobile E-Commerce Menu */}
        {mobileMenuOpen && (
          <div className="md:hidden border-t border-[var(--border)] bg-[var(--surface)] px-4 py-4 space-y-2">
            <div className="grid grid-cols-2 gap-2">
              {["All", ...navCategories].map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => selectCategoryAndScroll(cat)}
                  className={`h-10 px-3 rounded-[10px] border text-left text-xs font-mono uppercase tracking-[0.06em] ${
                    activeCatName === cat
                      ? "bg-[var(--surface-invert)] text-[var(--text-on-invert)] border-transparent"
                      : "border-[var(--border-visible)] text-[var(--text-display)]"
                  }`}
                >
                  {cat === "All" ? "Shop All" : cat}
                </button>
              ))}
            </div>
            <div className="pt-2 flex items-center justify-between border-t border-[var(--border)] text-xs font-mono">
              <a href="#orders" onClick={() => setMobileMenuOpen(false)} className="text-[var(--text-display)]">
                My Orders ({orders.length})
              </a>
              {isStaff && (
                <Link href="/" className="text-[var(--accent)]">
                  Operations Console
                </Link>
              )}
            </div>
          </div>
        )}
      </header>

      <main className="pb-16">
        {(notice || error) && (
          <div className="max-w-7xl mx-auto px-4 sm:px-6 pt-4">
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
          </div>
        )}

        {/* Section 1: Full-Width Architectural Editorial Hero (1:1 nothing.tech) */}
        <section aria-label="Featured Nothing Flagship" className="border-b border-[var(--border)]">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 py-6 sm:py-10">
            <div className="rounded-[16px] border border-[var(--border)] bg-[var(--surface)] overflow-hidden">
              <div className="grid grid-cols-1 lg:grid-cols-12 items-stretch">
                {/* Left Copy Stack */}
                <div className="lg:col-span-5 p-6 sm:p-10 flex flex-col justify-between gap-8 order-2 lg:order-1">
                  <div className="space-y-4">
                    <div className="flex items-center gap-2">
                      <span className="w-2 h-2 rounded-full bg-[var(--accent)]" />
                      <span className="label-tech">{activeSlide.kicker}</span>
                    </div>

                    <h1 className="font-doto text-4xl sm:text-5xl xl:text-6xl font-bold tracking-[-0.03em] leading-[0.98] text-[var(--text-display)]">
                      {activeSlide.title}
                    </h1>

                    <p className="text-sm sm:text-base text-[var(--text-secondary)] leading-relaxed max-w-md">
                      {activeSlide.subtitle}
                    </p>
                  </div>

                  <div className="space-y-5">
                    <div className="flex items-baseline gap-3">
                      <span className="font-doto text-3xl sm:text-4xl font-bold tabular-nums text-[var(--text-display)]">
                        ${heroPrice.toFixed(2)}
                      </span>
                      {heroProduct && heroProduct.old_price > heroProduct.price && (
                        <span className="text-sm font-mono line-through text-[var(--text-disabled)] tabular-nums">
                          ${heroProduct.old_price.toFixed(2)}
                        </span>
                      )}
                      <span className="label-tech">
                        {heroProduct ? `${Math.round(heroProduct.free_qty)} IN STOCK` : "READY TO SHIP"}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-2.5">
                      <button
                        type="button"
                        onClick={() => heroProduct && addToBag(heroProduct, 1)}
                        disabled={!heroProduct || Math.round(heroProduct.free_qty) <= 0}
                        className="nd-btn-primary h-11 px-6 text-xs font-mono uppercase tracking-[0.06em] gap-2 disabled:opacity-40"
                      >
                        <span>{activeSlide.ctaLabel}</span>
                        <ArrowRight className="w-3.5 h-3.5" />
                      </button>

                      {heroProduct && (
                        <button
                          type="button"
                          onClick={() => openQuickView(heroProduct)}
                          className="nd-btn-secondary h-11 px-5 text-xs font-mono uppercase tracking-[0.06em]"
                        >
                          Explore Specs
                        </button>
                      )}
                    </div>
                  </div>
                </div>

                {/* Right High-Key Studio Visual */}
                <div className="lg:col-span-7 relative min-h-[260px] sm:min-h-[380px] lg:min-h-[460px] bg-[#F4F4F4] order-1 lg:order-2 flex items-center justify-center overflow-hidden">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={activeSlide.image}
                    alt={activeSlide.title}
                    className="w-full h-full object-cover"
                  />
                  <div className="absolute top-4 right-4 px-2.5 py-1 rounded-full bg-black/80 text-white text-[10px] font-mono uppercase tracking-[0.08em]">
                    {`${activeSlide.sku} // IN STOCK`}
                  </div>
                </div>
              </div>

              {/* 3-Drop Switcher Footer */}
              <div className="grid grid-cols-3 border-t border-[var(--border)] divide-x divide-[var(--border)]">
                {HERO_SLIDES.map((slide, idx) => {
                  const active = idx === activeSlideIdx;
                  return (
                    <button
                      key={slide.id}
                      type="button"
                      onClick={() => setActiveSlideIdx(idx)}
                      className={`px-3 sm:px-5 py-3 text-left transition-colors ${
                        active
                          ? "bg-[var(--surface-invert)] text-[var(--text-on-invert)]"
                          : "hover:bg-[var(--surface-raised)] text-[var(--text-secondary)]"
                      }`}
                    >
                      <div className="text-[10px] font-mono uppercase tracking-[0.08em] opacity-75">
                        {`${slide.num} // DROP`}
                      </div>
                      <div className="text-xs sm:text-sm font-medium truncate mt-0.5">
                        {slide.title}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </section>

        {/* Section 2: 5-Tile Ecosystem Category Strip */}
        <section aria-label="Product Categories" className="max-w-7xl mx-auto px-4 sm:px-6 pt-10 pb-4">
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
            {CATEGORY_TILES.map((tile) => {
              const active = activeCatName === tile.name;
              const count = categoryCounts[tile.name] || 0;
              return (
                <button
                  key={tile.name}
                  type="button"
                  onClick={() => selectCategoryAndScroll(tile.name)}
                  className={`group rounded-[12px] border p-3.5 text-left transition-colors ${
                    active
                      ? "border-[var(--accent)] bg-[var(--surface)]"
                      : "border-[var(--border)] bg-[var(--surface)] hover:border-[var(--border-visible)]"
                  }`}
                >
                  <div className="aspect-[4/3] w-full rounded-[8px] bg-[#F4F4F4] overflow-hidden mb-3 flex items-center justify-center">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={tile.image}
                      alt={tile.name}
                      className="w-full h-full object-contain p-2 transition-transform duration-300 group-hover:scale-[1.03]"
                    />
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-medium text-[var(--text-display)]">{tile.name}</span>
                    <span className="text-[10px] font-mono text-[var(--text-secondary)] tabular-nums">
                      {count} SKUS
                    </span>
                  </div>
                  <div className="text-[11px] text-[var(--text-secondary)] mt-0.5 truncate">{tile.desc}</div>
                </button>
              );
            })}
          </div>
        </section>

        {/* Section 3: Dual Editorial Spotlight Grid (Audio & CMF) */}
        <section aria-label="Hardware Spotlights" className="max-w-7xl mx-auto px-4 sm:px-6 py-6">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {/* Audio Spotlight */}
            <div className="rounded-[14px] border border-[var(--border)] bg-[var(--surface)] overflow-hidden flex flex-col">
              <div className="aspect-[16/9] bg-[#F4F4F4] overflow-hidden">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src="/products/hero-ear.svg" alt="Nothing Audio Lineup" className="w-full h-full object-cover" />
              </div>
              <div className="p-6 flex flex-col sm:flex-row sm:items-end justify-between gap-4">
                <div className="space-y-1">
                  <div className="label-tech">AUDIO ECOSYSTEM</div>
                  <h2 className="font-doto text-2xl sm:text-3xl font-bold text-[var(--text-display)]">
                    Ear &amp; Headphone (1)
                  </h2>
                  <p className="text-xs sm:text-sm text-[var(--text-secondary)]">
                    Ceramic drivers, Open Sound Technology, and over-ear spatial acoustics.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => selectCategoryAndScroll("Audio")}
                  className="nd-btn-secondary h-10 px-4 text-xs font-mono uppercase tracking-[0.06em] shrink-0 gap-1.5"
                >
                  <span>Shop Audio</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            {/* CMF by Nothing Spotlight */}
            <div className="rounded-[14px] border border-[var(--border)] bg-[var(--surface)] overflow-hidden flex flex-col">
              <div className="aspect-[16/9] bg-[#F4F4F4] overflow-hidden">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src="/products/hero-cmf.svg" alt="CMF by Nothing" className="w-full h-full object-cover" />
              </div>
              <div className="p-6 flex flex-col sm:flex-row sm:items-end justify-between gap-4">
                <div className="space-y-1">
                  <div className="flex items-center gap-1.5">
                    <span className="w-2 h-2 rounded-full bg-[#F4491D]" />
                    <span className="label-tech">CMF BY NOTHING</span>
                  </div>
                  <h2 className="font-doto text-2xl sm:text-3xl font-bold text-[var(--text-display)]">
                    Wonderful by Design
                  </h2>
                  <p className="text-xs sm:text-sm text-[var(--text-secondary)]">
                    CMF Phone 1, Watch Pro 2, Buds Pro 2 Smart Dial, and 65W GaN charging.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => selectCategoryAndScroll("CMF")}
                  className="nd-btn-secondary h-10 px-4 text-xs font-mono uppercase tracking-[0.06em] shrink-0 gap-1.5"
                >
                  <span>Shop CMF</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          </div>
        </section>

        {/* Section 4: 1:1 nothing.tech Product Grid */}
        <section id="catalog" aria-label="Product Catalog" className="max-w-7xl mx-auto px-4 sm:px-6 pt-8 pb-6 space-y-6">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 pb-4 border-b border-[var(--border)]">
            <div>
              <div className="label-tech">DIRECT E-COMMERCE STORE</div>
              <h2 className="font-doto text-3xl sm:text-4xl font-bold text-[var(--text-display)] mt-1">
                {activeCatName === "All" ? "All Hardware" : activeCatName}
              </h2>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="flex items-center gap-1.5 flex-wrap">
                {["All", ...navCategories].map((cat) => {
                  const active = activeCatName === cat;
                  return (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => setActiveCatName(cat)}
                      className={`h-9 px-3.5 rounded-full text-[11px] font-mono uppercase tracking-[0.06em] transition-colors ${
                        active
                          ? "bg-[var(--surface-invert)] text-[var(--text-on-invert)]"
                          : "border border-[var(--border-visible)] text-[var(--text-secondary)] hover:text-[var(--text-display)]"
                      }`}
                    >
                      {cat}
                    </button>
                  );
                })}
              </div>

              <PopoverSelect
                value={sortBy}
                onChange={(v) => setSortBy(v as "featured" | "price_asc" | "price_desc" | "stock")}
                className="w-44"
                ariaLabel="Sort catalog"
                options={[
                  { value: "featured", label: "Sort: Featured" },
                  { value: "price_asc", label: "Price: Low -> High" },
                  { value: "price_desc", label: "Price: High -> Low" },
                  { value: "stock", label: "Availability: High -> Low" },
                ]}
              />
            </div>
          </div>

          <SkeletonProvider loading={loading && allProducts.length === 0}>
            {filteredProducts.length === 0 ? (
              <div className="py-16 text-center space-y-3 border border-dashed border-[var(--border-visible)] rounded-[12px]">
                <div className="text-xs font-mono uppercase tracking-[0.08em] text-[var(--text-secondary)]">
                  [NO MATCHING HARDWARE FOUND]
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setActiveCatName("All");
                    setSearch("");
                  }}
                  className="nd-btn-secondary h-9 px-4 text-xs"
                >
                  Reset Store Filters
                </button>
              </div>
            ) : (
              <SkeletonBox className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-5 gap-y-10">
                {filteredProducts.map((p) => {
                  const outOfStock = Math.round(p.free_qty) <= 0;
                  const swatchColor = getSwatchColor(p);
                  const badge = p.is_low_stock
                    ? "LOW STOCK"
                    : p.tags?.includes("new")
                    ? "NEW DROP"
                    : p.tags?.includes("flagship")
                    ? "FLAGSHIP"
                    : isCmfProduct(p)
                    ? "CMF"
                    : p.category_name.toUpperCase();

                  return (
                    <article key={p.sku} className="group flex flex-col gap-3.5">
                      {/* Studio Square Hardware Stage */}
                      <button
                        type="button"
                        onClick={() => openQuickView(p)}
                        className="relative aspect-square w-full rounded-[12px] border border-[var(--border)] bg-[#F4F4F4] overflow-hidden text-left transition-colors group-hover:border-[var(--border-visible)]"
                      >
                        <div className="absolute top-3 left-3 z-10 flex items-center gap-1.5">
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-mono uppercase tracking-[0.06em] ${
                              p.is_low_stock
                                ? "bg-[var(--accent)] text-white"
                                : "bg-black/85 text-white"
                            }`}
                          >
                            {badge}
                          </span>
                        </div>

                        <div
                          className="absolute top-3.5 right-3.5 z-10 w-3 h-3 rounded-full border border-black/20"
                          style={{ backgroundColor: swatchColor }}
                          title={p.attributes?.Color || "Studio finish"}
                        />

                        {p.image_url ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={p.image_url}
                            alt={p.name}
                            loading="lazy"
                            className="w-full h-full object-contain p-4 transition-transform duration-300 group-hover:scale-[1.03]"
                          />
                        ) : (
                          <div className="w-full h-full flex items-center justify-center">
                            <ProductThumb sku={p.sku} categoryName={p.category_name} size="lg" />
                          </div>
                        )}
                      </button>

                      {/* Clean Monospaced / Editorial Metadata Stack */}
                      <div className="space-y-2 px-0.5">
                        <div className="flex items-baseline justify-between gap-2">
                          <button
                            type="button"
                            onClick={() => openQuickView(p)}
                            className="text-left text-base sm:text-lg font-medium text-[var(--text-display)] hover:underline underline-offset-4 truncate"
                          >
                            {p.name}
                          </button>
                          <span
                            className={`text-[10px] font-mono uppercase tracking-[0.06em] shrink-0 ${
                              outOfStock
                                ? "text-[var(--accent)]"
                                : p.is_low_stock
                                ? "text-[var(--warning)]"
                                : "text-[var(--text-secondary)]"
                            }`}
                          >
                            {outOfStock ? "Sold Out" : `${Math.round(p.free_qty)} units`}
                          </span>
                        </div>

                        <div className="text-[11px] font-mono uppercase tracking-[0.05em] text-[var(--text-secondary)] truncate">
                          {formatSpecLine(p)}
                        </div>

                        <div className="pt-1 flex items-center justify-between gap-2">
                          <div className="flex items-baseline gap-2">
                            <span className="font-doto text-2xl font-bold tabular-nums text-[var(--text-display)]">
                              ${p.price.toFixed(2)}
                            </span>
                            {p.old_price > p.price && (
                              <span className="text-xs font-mono line-through text-[var(--text-disabled)] tabular-nums">
                                ${p.old_price.toFixed(2)}
                              </span>
                            )}
                          </div>

                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => openQuickView(p)}
                              aria-label={`Specs for ${p.name}`}
                              className="h-9 px-3 rounded-full border border-[var(--border-visible)] text-[11px] font-mono uppercase text-[var(--text-primary)] hover:border-[var(--text-display)] inline-flex items-center gap-1"
                            >
                              <SlidersHorizontal className="w-3 h-3" />
                              <span>Specs</span>
                            </button>

                            <button
                              type="button"
                              disabled={outOfStock}
                              onClick={() => addToBag(p, 1)}
                              className="nd-btn-primary h-9 min-h-[36px] px-4 text-[11px] font-mono uppercase tracking-[0.04em] gap-1 disabled:opacity-40"
                            >
                              <Plus className="w-3.5 h-3.5" />
                              <span>{outOfStock ? "Out" : "Add"}</span>
                            </button>
                          </div>
                        </div>
                      </div>
                    </article>
                  );
                })}
              </SkeletonBox>
            )}
          </SkeletonProvider>

          <div ref={sentinelRef} className="py-2 text-center text-xs font-mono text-[var(--text-secondary)]">
            {loadingMore ? "[LOADING MORE HARDWARE...]" : hasMore ? "Scroll for more models" : ""}
          </div>
        </section>

        {/* Section 5: Pure E-Commerce Store Guarantees */}
        <section aria-label="Store Benefits" className="max-w-7xl mx-auto px-4 sm:px-6 py-6">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 border-y border-[var(--border)] py-6">
            <div className="flex items-start gap-3">
              <Truck className="w-5 h-5 text-[var(--text-display)] shrink-0 mt-0.5" />
              <div>
                <div className="text-xs font-mono uppercase tracking-[0.06em] text-[var(--text-display)]">
                  Free Delivery
                </div>
                <div className="text-xs text-[var(--text-secondary)] mt-0.5">
                  Tracked courier dispatch from WH &amp; WH2 hubs.
                </div>
              </div>
            </div>
            <div className="flex items-start gap-3">
              <RotateCcw className="w-5 h-5 text-[var(--text-display)] shrink-0 mt-0.5" />
              <div>
                <div className="text-xs font-mono uppercase tracking-[0.06em] text-[var(--text-display)]">
                  30-Day Returns
                </div>
                <div className="text-xs text-[var(--text-secondary)] mt-0.5">
                  Instant self-service order cancellation prior to shipment.
                </div>
              </div>
            </div>
            <div className="flex items-start gap-3">
              <ShieldCheck className="w-5 h-5 text-[var(--text-display)] shrink-0 mt-0.5" />
              <div>
                <div className="text-xs font-mono uppercase tracking-[0.06em] text-[var(--text-display)]">
                  1-Year Warranty
                </div>
                <div className="text-xs text-[var(--text-secondary)] mt-0.5">
                  Serial-tracked hardware coverage included on all devices.
                </div>
              </div>
            </div>
            <div className="flex items-start gap-3">
              <Check className="w-5 h-5 text-[var(--text-display)] shrink-0 mt-0.5" />
              <div>
                <div className="text-xs font-mono uppercase tracking-[0.06em] text-[var(--text-display)]">
                  Live Stock Hold
                </div>
                <div className="text-xs text-[var(--text-secondary)] mt-0.5">
                  Checkout reserves inventory atomically at order placement.
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Section 6: Customer-Scoped Order History & Fulfillment */}
        <section id="orders" className="max-w-7xl mx-auto px-4 sm:px-6 pt-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-doto text-2xl sm:text-3xl text-[var(--text-display)]">My Orders</h2>
              <p className="text-xs font-mono text-[var(--text-secondary)]">
                Real-time fulfillment progress and self-service cancellation
              </p>
            </div>
            {user && <StatusBadge value={user.role} />}
          </div>

          {!authLoaded ? (
            <div className="py-6 text-xs font-mono text-[var(--text-secondary)]">[CHECKING SESSION...]</div>
          ) : !user ? (
            <div className="p-5 rounded-[12px] border border-[var(--border-visible)] bg-[var(--surface)] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="space-y-1">
                <div className="text-sm font-medium text-[var(--text-display)]">
                  Sign in with Email or Telegram to track and place orders
                </div>
                <div className="text-xs text-[var(--text-secondary)]">
                  Order history and warehouse reservations are scoped strictly to your customer account.
                </div>
              </div>
              <Link href="/login?next=/shop" className="nd-btn-primary h-11 px-5 shrink-0 justify-center">
                Sign In / Telegram
              </Link>
            </div>
          ) : orders.length === 0 ? (
            <div className="py-8 text-center text-xs font-mono text-[var(--text-secondary)] border border-[var(--border)] rounded-[12px]">
              [NO ORDERS YET — ADD HARDWARE TO BAG TO ORDER]
            </div>
          ) : (
            <div className="divide-y divide-[var(--border)] border-t border-b border-[var(--border)]">
              {orders.map((o) => (
                <div
                  key={o.name}
                  className="py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <span className="font-mono font-bold text-sm text-[var(--text-display)]">{o.name}</span>
                      <StatusBadge value={o.state} />
                      <StatusBadge value={o.delivery_status} />
                    </div>
                    <div className="text-xs font-mono text-[var(--text-secondary)]">
                      {(o.lines || [])
                        .map((l) => `${l.product_name} x${l.product_uom_qty}`)
                        .join(" · ")}
                    </div>
                  </div>
                  <div className="flex items-center justify-between sm:justify-end gap-3">
                    <span className="font-mono font-bold tabular-nums text-[var(--text-display)]">
                      ${o.amount_total.toFixed(2)}
                    </span>
                    {o.state !== "cancel" &&
                      o.delivery_status !== "delivered" &&
                      o.delivery_status !== "full" && (
                        <button
                          type="button"
                          onClick={() => setCancelTarget(o)}
                          className="nd-btn-destructive h-9 min-h-[36px] px-3 text-xs"
                        >
                          Cancel
                        </button>
                      )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </main>

      {/* Minimalist Pure E-Commerce Footer */}
      <footer className="border-t border-[var(--border)] bg-[var(--black)]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <span className="font-doto text-lg font-bold tracking-[0.06em] text-[var(--text-display)]">
              NOTHING STORE
            </span>
            <span className="text-[11px] font-mono text-[var(--text-secondary)]">
              POWERED BY STOCKLY
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-4 text-[11px] font-mono uppercase tracking-[0.06em] text-[var(--text-secondary)]">
            {CATEGORY_TILES.map((c) => (
              <button
                key={c.name}
                type="button"
                onClick={() => selectCategoryAndScroll(c.name)}
                className="hover:text-[var(--text-display)]"
              >
                {c.name}
              </button>
            ))}
            <a href="#orders" className="hover:text-[var(--text-display)]">
              Orders
            </a>
            <Link href={user ? "/settings" : "/login?next=/shop"} className="hover:text-[var(--text-display)]">
              Account
            </Link>
          </div>
        </div>
      </footer>

      {/* Hardware Quick-View & Live Volume Pricing Spec Drawer */}
      <SlideDrawer
        open={Boolean(quickViewProduct)}
        onClose={() => setQuickViewProduct(null)}
        title={quickViewProduct?.name || "Hardware Specs"}
        subtitle={`${quickViewProduct?.sku || ""} · ${quickViewProduct?.category_name || ""}`}
        footer={
          quickViewProduct && (
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    aria-label="Decrease spec quantity"
                    onClick={() => setQvQty((q) => Math.max(1, q - 1))}
                    className="h-9 w-9 rounded-full border border-[var(--border-visible)] flex items-center justify-center"
                  >
                    <Minus className="w-3.5 h-3.5" />
                  </button>
                  <span className="w-8 text-center font-mono text-sm tabular-nums">{qvQty}</span>
                  <button
                    type="button"
                    aria-label="Increase spec quantity"
                    onClick={() =>
                      setQvQty((q) => Math.min(Math.max(1, Math.round(quickViewProduct.free_qty)), q + 1))
                    }
                    className="h-9 w-9 rounded-full border border-[var(--border-visible)] flex items-center justify-center"
                  >
                    <Plus className="w-3.5 h-3.5" />
                  </button>
                </div>

                <div className="text-right">
                  <div className="font-doto text-2xl font-bold tabular-nums text-[var(--text-display)]">
                    ${((qvPriceEval?.unit_price ?? quickViewProduct.price) * qvQty).toFixed(2)}
                  </div>
                  {qvPriceEval && qvPriceEval.discount_pct > 0 && (
                    <div className="text-[10px] font-mono text-[var(--success)]">
                      Volume tier: {qvPriceEval.discount_pct}% off (${qvPriceEval.unit_price.toFixed(2)}/ea)
                    </div>
                  )}
                </div>
              </div>

              <button
                type="button"
                disabled={Math.round(quickViewProduct.free_qty) <= 0}
                onClick={() => addToBag(quickViewProduct, qvQty)}
                className="nd-btn-primary w-full h-11 justify-center gap-2 disabled:opacity-40"
              >
                <ShoppingBag className="w-4 h-4" />
                <span>
                  {Math.round(quickViewProduct.free_qty) <= 0 ? "Out of Stock" : `Add ${qvQty} to Bag`}
                </span>
              </button>
            </div>
          )
        }
      >
        {quickViewProduct && (
          <div className="space-y-5">
            <div className="aspect-square w-full rounded-[12px] border border-[var(--border)] bg-[#F4F4F4] overflow-hidden flex items-center justify-center">
              {quickViewProduct.image_url ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={quickViewProduct.image_url}
                  alt={quickViewProduct.name}
                  className="w-full h-full object-contain p-4"
                />
              ) : (
                <ProductThumb
                  sku={quickViewProduct.sku}
                  categoryName={quickViewProduct.category_name}
                  size="lg"
                />
              )}
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs font-mono">
                <span className="text-[var(--text-secondary)]">
                  AVAILABLE: {Math.round(quickViewProduct.free_qty)} UNITS
                </span>
                <span className="text-[var(--text-display)]">
                  {quickViewProduct.tracking && quickViewProduct.tracking !== "none"
                    ? `${quickViewProduct.tracking.toUpperCase()} TRACKED`
                    : "STANDARD"}
                </span>
              </div>
              <p className="text-sm text-[var(--text-secondary)] leading-relaxed">
                {quickViewProduct.description || "Engineered in London for pure functional clarity."}
              </p>
            </div>

            <div className="space-y-2">
              <div className="label-tech">Technical Specifications</div>
              <div className="grid grid-cols-2 gap-2">
                {Object.entries(quickViewProduct.attributes || {}).map(([k, v]) => (
                  <div
                    key={k}
                    className="p-3 rounded-[10px] border border-[var(--border)] bg-[var(--surface-raised)]"
                  >
                    <div className="text-[10px] font-mono uppercase tracking-[0.06em] text-[var(--text-secondary)]">
                      {k}
                    </div>
                    <div className="text-xs font-mono font-bold text-[var(--text-display)] mt-0.5">
                      {v}
                    </div>
                  </div>
                ))}
                {Boolean(quickViewProduct.weight) && (
                  <div className="p-3 rounded-[10px] border border-[var(--border)] bg-[var(--surface-raised)]">
                    <div className="text-[10px] font-mono uppercase tracking-[0.06em] text-[var(--text-secondary)]">
                      Weight
                    </div>
                    <div className="text-xs font-mono font-bold text-[var(--text-display)] mt-0.5">
                      {Math.round(quickViewProduct.weight! * 1000)}g
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        )}
      </SlideDrawer>

      {/* Shopping Bag Drawer */}
      <SlideDrawer
        open={bagOpen}
        onClose={() => setBagOpen(false)}
        title="Shopping Bag"
        subtitle={`${totalBagCount} item${totalBagCount === 1 ? "" : "s"} selected`}
        footer={
          <div className="space-y-3">
            <div className="flex items-center justify-between text-sm font-mono">
              <span className="text-[var(--text-secondary)]">Estimated Total</span>
              <span className="font-doto text-2xl font-bold tabular-nums text-[var(--text-display)]">
                ${bagSubtotal.toFixed(2)}
              </span>
            </div>
            <button
              type="button"
              disabled={busy || bag.length === 0}
              onClick={checkoutBag}
              className="nd-btn-primary w-full h-11 justify-center disabled:opacity-40"
            >
              {busy
                ? "Reserving Stock..."
                : user
                ? "Place Order & Reserve Stock"
                : "Sign In to Checkout"}
            </button>
          </div>
        }
      >
        {bag.length === 0 ? (
          <div className="py-12 text-center text-xs font-mono text-[var(--text-secondary)]">
            [BAG IS EMPTY]
          </div>
        ) : (
          <div className="divide-y divide-[var(--border)]">
            {bag.map((item) => (
              <div key={item.sku} className="py-3.5 flex items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <ProductThumb
                    sku={item.sku}
                    categoryName={item.categoryName}
                    imageUrl={item.imageUrl}
                    size="sm"
                  />
                  <div className="min-w-0">
                    <div className="text-sm font-medium text-[var(--text-display)] truncate">
                      {item.name}
                    </div>
                    <div className="text-xs font-mono text-[var(--text-secondary)] tabular-nums">
                      ${item.price.toFixed(2)} each
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    aria-label="Decrease quantity"
                    onClick={() => updateBagQty(item.sku, -1)}
                    className="h-8 w-8 rounded-full border border-[var(--border-visible)] flex items-center justify-center"
                  >
                    <Minus className="w-3.5 h-3.5" />
                  </button>
                  <span className="w-6 text-center font-mono text-xs tabular-nums">
                    {item.quantity}
                  </span>
                  <button
                    type="button"
                    aria-label="Increase quantity"
                    onClick={() => updateBagQty(item.sku, 1)}
                    className="h-8 w-8 rounded-full border border-[var(--border-visible)] flex items-center justify-center"
                  >
                    <Plus className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    aria-label="Remove item"
                    onClick={() => updateBagQty(item.sku, -item.quantity)}
                    className="h-8 w-8 rounded-full border border-[var(--border)] text-[var(--accent)] flex items-center justify-center ml-1"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </SlideDrawer>

      {/* Self-Service Order Cancel Drawer */}
      <SlideDrawer
        open={Boolean(cancelTarget)}
        onClose={() => setCancelTarget(null)}
        title={`Cancel ${cancelTarget?.name || ""}?`}
        subtitle="Release Reserved Warehouse Inventory"
        footer={
          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={() => setCancelTarget(null)}
              className="nd-btn-secondary h-11 justify-center"
            >
              Keep Order
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={confirmCancelOrder}
              className="nd-btn-destructive h-11 justify-center"
            >
              {busy ? "Cancelling..." : "Confirm Cancel"}
            </button>
          </div>
        }
      >
        <div className="text-sm text-[var(--text-secondary)] leading-relaxed">
          Cancelling order <span className="font-mono text-[var(--text-display)]">{cancelTarget?.name}</span>{" "}
          will void the reservation and release hardware stock back to warehouse availability.
        </div>
      </SlideDrawer>
    </div>
  );
}
