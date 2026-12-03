"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  LayoutDashboard,
  LogOut,
  Minus,
  Moon,
  Plus,
  Search,
  ShoppingBag,
  Sun,
  Trash2,
  User,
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

const TEMPLATE_SHOP_PRODUCTS: Product[] = Array.from({ length: 6 }).map((_, idx) => ({
  id: -(idx + 1),
  sku: `SKU-${idx + 1}`,
  name: "Loading seasonal catalog piece",
  type: "consu",
  is_storable: true,
  category_id: 2,
  category_name: "T-shirts",
  price: 120,
  list_price: 120,
  old_price: 140,
  standard_price: 60,
  sale_discount_pct: 10,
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

export default function ShopPage() {
  const router = useRouter();
  const [user, setUser] = useState<AuthUser | null>(null);
  const [authLoaded, setAuthLoaded] = useState(false);

  const [products, setProducts] = useState<Product[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [orders, setOrders] = useState<SaleOrder[]>([]);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);

  const [search, setSearch] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [sortBy, setSortBy] = useState<"name" | "price" | "stock">("name");

  const [bag, setBag] = useState<BagItem[]>([]);
  const [bagOpen, setBagOpen] = useState(false);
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

  const fetchShopPage = useCallback(
    async (pageNum: number, append: boolean) => {
      if (append) setLoadingMore(true);
      else setLoading(true);
      try {
        const res = await api.listProducts({
          page: pageNum,
          per_page: 12,
          category_id: categoryId || undefined,
          search: search.trim() || undefined,
          sort: sortBy,
        });
        setProducts((prev) => (append ? [...prev, ...res.data] : res.data));
        setHasMore(Boolean(res.meta?.has_more));
        setPage(pageNum);
      } catch (err) {
        setError(parseApiError(err, "Unable to load catalog"));
      } finally {
        setLoading(false);
        setLoadingMore(false);
      }
    },
    [categoryId, search, sortBy]
  );

  useEffect(() => {
    fetchShopPage(1, false);
  }, [fetchShopPage]);

  useEffect(() => {
    api
      .listCategories()
      .then((catRes) =>
        setCategories(
          (catRes.data || []).filter((c) => c.name.trim().toLowerCase() !== "all")
        )
      )
      .catch(() => {});
  }, []);

  const loadAccountAndOrders = useCallback(async () => {
    try {
      const meRes = await api.me();
      setUser(meRes.user);
      const ordRes = await api.listOrders({ per_page: 10 });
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

  function addToBag(p: Product) {
    setNotice("");
    setError("");
    setBag((prev) => {
      const existing = prev.find((item) => item.sku === p.sku);
      if (existing) {
        return prev.map((item) =>
          item.sku === p.sku
            ? { ...item, quantity: Math.min(item.maxQty, item.quantity + 1) }
            : item
        );
      }
      return [
        ...prev,
        {
          sku: p.sku,
          name: p.name,
          price: p.price,
          maxQty: Math.max(1, Math.round(p.free_qty)),
          categoryName: p.category_name,
          imageUrl: p.image_url,
          quantity: 1,
        },
      ];
    });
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
      setNotice(`[CONFIRMED] Order ${created.name} placed and stock reserved.`);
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

  const totalBagCount = bag.reduce((s, i) => s + i.quantity, 0);
  const bagSubtotal = bag.reduce((s, i) => s + i.price * i.quantity, 0);
  const isStaff = Boolean(user && user.role !== "customer");
  const visibleProducts = loading && products.length === 0 ? TEMPLATE_SHOP_PRODUCTS : products;

  return (
    <div className="min-h-screen bg-[var(--black)] text-[var(--text-primary)]">
      {/* Storefront Header */}
      <header className="sticky top-0 z-30 border-b border-[var(--border)] bg-[var(--black)]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-3">
          <Link href="/shop" className="flex items-center gap-2.5 min-w-0">
            <span className="w-9 h-9 rounded-full bg-[var(--accent)] text-white flex items-center justify-center font-doto font-bold text-lg shrink-0">
              R
            </span>
            <div>
              <h1 className="font-doto text-lg text-[var(--text-display)] tracking-[0.04em] leading-none">
                STOCKLY STORE
              </h1>
              <div className="hidden sm:block text-[10px] font-mono uppercase tracking-[0.08em] text-[var(--text-secondary)] mt-0.5">
                Direct Customer Ordering
              </div>
            </div>
          </Link>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={toggleTheme}
              aria-label="Toggle theme"
              className="h-10 w-10 rounded-full border border-[var(--border-visible)] flex items-center justify-center text-[var(--text-primary)]"
            >
              {isDark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>

            <button
              type="button"
              onClick={() => setBagOpen(true)}
              className="h-10 px-3.5 rounded-full border border-[var(--border-visible)] text-xs font-mono text-[var(--text-display)] inline-flex items-center gap-2"
            >
              <ShoppingBag className="w-4 h-4 text-[var(--accent)]" />
              <span>Bag</span>
              <span className="px-1.5 py-0.5 rounded-full bg-[var(--surface-invert)] text-[var(--text-on-invert)] text-[10px] tabular-nums">
                {totalBagCount}
              </span>
            </button>

            {isStaff && (
              <Link
                href="/"
                className="hidden sm:inline-flex h-10 px-3.5 rounded-full border border-[var(--border-visible)] text-xs font-mono text-[var(--text-primary)] items-center gap-1.5"
              >
                <LayoutDashboard className="w-3.5 h-3.5" />
                <span>Console</span>
              </Link>
            )}

            {user ? (
              <div className="flex items-center gap-1.5">
                <Link
                  href="/settings"
                  className="hidden md:inline-flex h-10 px-3 rounded-full border border-[var(--border)] text-xs font-mono items-center gap-1.5 text-[var(--text-display)]"
                >
                  <User className="w-3.5 h-3.5" />
                  {user.name}
                </Link>
                <button
                  type="button"
                  onClick={handleLogout}
                  aria-label="Sign out"
                  className="h-10 w-10 rounded-full border border-[var(--border-visible)] flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--accent)]"
                >
                  <LogOut className="w-4 h-4" />
                </button>
              </div>
            ) : (
              <Link href="/login?next=/shop" className="nd-btn-primary h-10 px-4 text-xs">
                Sign In
              </Link>
            )}
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-4 sm:px-6 py-6 space-y-8">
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

        {/* Flat Search & Sort Controls directly on canvas */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-[var(--border)]">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-[var(--text-secondary)] absolute left-3.5 top-3.5" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search products or SKUs..."
              className="h-11 w-full pl-10 pr-3.5 rounded-full border border-[var(--border-visible)] bg-transparent text-sm text-[var(--text-display)]"
            />
          </div>

          <div className="grid grid-cols-2 sm:flex items-center gap-2.5">
            <PopoverSelect
              value={categoryId}
              onChange={setCategoryId}
              className="w-full sm:w-44"
              ariaLabel="Filter category"
              options={[
                { value: "", label: "All Categories" },
                ...categories.map((c) => ({ value: String(c.id), label: c.name })),
              ]}
            />
            <PopoverSelect
              value={sortBy}
              onChange={(v) => setSortBy(v as "name" | "price" | "stock")}
              className="w-full sm:w-40"
              ariaLabel="Sort catalog"
              options={[
                { value: "name", label: "Sort: Name" },
                { value: "price", label: "Sort: Price" },
                { value: "stock", label: "Sort: Stock" },
              ]}
            />
          </div>
        </div>

        <SkeletonProvider loading={loading && products.length === 0}>
          <SkeletonBox className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {visibleProducts.map((p) => {
              const outOfStock = Math.round(p.free_qty) <= 0;
              return (
                <div key={p.sku} className="nd-card p-5 flex flex-col justify-between gap-4">
                  <div className="flex items-start gap-3.5">
                    <ProductThumb
                      sku={p.sku}
                      categoryName={p.category_name}
                      imageUrl={p.image_url}
                      size="lg"
                    />
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="label-tech">
                        {p.sku} · {p.category_name}
                      </div>
                      <h2 className="text-base font-medium text-[var(--text-display)] leading-snug">
                        {p.name}
                      </h2>
                    </div>
                  </div>

                  <div className="pt-3 border-t border-[var(--border)] space-y-3">
                    <div className="flex items-baseline justify-between gap-2">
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
                      <span
                        className={`text-[11px] font-mono uppercase tracking-[0.06em] whitespace-nowrap ${
                          outOfStock ? "text-[var(--accent)]" : "text-[var(--text-secondary)]"
                        }`}
                      >
                        {outOfStock ? "Out of stock" : `${Math.round(p.free_qty)} in stock`}
                      </span>
                    </div>

                    <button
                      type="button"
                      disabled={outOfStock}
                      onClick={() => addToBag(p)}
                      className="nd-btn-primary w-full h-11 justify-center gap-2 disabled:opacity-40"
                    >
                      <Plus className="w-4 h-4" />
                      <span>{outOfStock ? "Unavailable" : "Add to Bag"}</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </SkeletonBox>
        </SkeletonProvider>

        <div ref={sentinelRef} className="py-2 text-center text-xs font-mono text-[var(--text-secondary)]">
          {loadingMore ? "[LOADING MORE PRODUCTS...]" : hasMore ? "Scroll for more pieces" : ""}
        </div>

        {/* Strictly Customer-Scoped My Orders Section */}
        <section className="nd-section space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-doto text-2xl text-[var(--text-display)]">My Orders</h2>
              <p className="text-xs font-mono text-[var(--text-secondary)]">
                Real-time fulfillment status and self-service cancellation
              </p>
            </div>
            {user && <StatusBadge value={user.role} />}
          </div>

          {!authLoaded ? (
            <div className="py-6 text-xs font-mono text-[var(--text-secondary)]">
              [CHECKING SESSION...]
            </div>
          ) : !user ? (
            <div className="p-5 rounded-[12px] border border-[var(--border-visible)] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="space-y-1">
                <div className="text-sm font-medium text-[var(--text-display)]">
                  Sign in with Email or Telegram to view your orders
                </div>
                <div className="text-xs text-[var(--text-secondary)]">
                  Orders are strictly scoped to your authenticated customer account.
                </div>
              </div>
              <Link href="/login?next=/shop" className="nd-btn-primary h-11 px-5 shrink-0 justify-center">
                Sign In / Telegram
              </Link>
            </div>
          ) : orders.length === 0 ? (
            <div className="py-8 text-center text-xs font-mono text-[var(--text-secondary)]">
              [NO ORDERS YET]
            </div>
          ) : (
            <div className="divide-y divide-[var(--border)] border-t border-[var(--border)]">
              {orders.map((o) => (
                <div
                  key={o.name}
                  className="py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <span className="font-mono font-bold text-sm text-[var(--text-display)]">
                        {o.name}
                      </span>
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
          will void the reservation and release stock back to warehouse availability.
        </div>
      </SlideDrawer>
    </div>
  );
}
