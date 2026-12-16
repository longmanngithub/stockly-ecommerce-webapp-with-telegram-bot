"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Check,
  ChevronLeft,
  ChevronRight,
  CreditCard,
  Ear,
  ExternalLink,
  Headphones,
  LayoutDashboard,
  Loader2,
  LogOut,
  Menu,
  Minus,
  Package,
  Plug,
  Plus,
  QrCode,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldCheck,
  ShoppingBag,
  SlidersHorizontal,
  Tag,
  Trash2,
  Truck,
  User,
  Volume2,
  X,
  Zap,
} from "lucide-react";
import { SlideDrawer } from "@/components/ui/SlideDrawer";
import { StatusBadge } from "@/components/ui/StatusBadge";
import type { StripeModalState } from "@/components/shop/StripePaymentModal";
import { useInfiniteScroll } from "@/hooks/useInfiniteScroll";

const InquiryModal = dynamic(
  () => import("@/components/shop/InquiryModal").then((m) => m.InquiryModal),
  { ssr: false }
);
const StripePaymentModal = dynamic(
  () => import("@/components/shop/StripePaymentModal").then((m) => m.StripePaymentModal),
  { ssr: false }
);
import { acquireScrollLock, releaseScrollLock } from "@/lib/scrollLock";
import { useServerEvents } from "@/lib/useServerEvents";
import {
  api,
  isStaffUser,
  parseApiError,
  type AuthUser,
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

type CollectionKey =
  | "ALL"
  | "AUDIO"
  | "HEADPHONES"
  | "EARBUDS"
  | "PHONES"
  | "SPEAKERS"
  | "WATCHES"
  | "CMF"
  | "ACCESSORIES"
  | "OFFERS";

type HoverMenuKey = "AUDIO" | "PHONES";
type MegaRowIcon = "arrow" | "headphones" | "earbuds" | "speakers" | "accessories" | "offers";

interface MegaMenuFeaturedItem {
  sku: string;
  label: string;
  fallbackImage: string;
}

interface MegaMenuRowLink {
  key: CollectionKey;
  label: string;
  icon: MegaRowIcon;
}

const MEGA_MENUS: Record<
  HoverMenuKey,
  {
    title: string;
    featured: MegaMenuFeaturedItem[];
    rows: MegaMenuRowLink[];
  }
> = {
  AUDIO: {
    title: "AUDIO",
    featured: [
      {
        sku: "SKU-5",
        label: "HEADPHONE (1) PRO",
        fallbackImage:
          "https://cdn.shopify.com/s/files/1/0376/5420/0459/files/headphone-1-pro-black.webp?v=1790058506&width=2000&height=2000&crop=center",
      },
      {
        sku: "SKU-6",
        label: "EAR (3A)",
        fallbackImage:
          "https://cdn.shopify.com/s/files/1/0376/5420/0459/files/product-thumbnail-pink.png?v=1782317092&width=1000&height=1000&crop=center",
      },
      {
        sku: "SKU-13",
        label: "HEADPHONE (A)",
        fallbackImage:
          "https://cdn.shopify.com/s/files/1/0376/5420/0459/files/headphone-a-yellow-3_4-view-thumbnail.webp?v=1788847550&width=2000&height=2000&crop=center",
      },
    ],
    rows: [
      { key: "AUDIO", label: "ALL AUDIO", icon: "arrow" },
      { key: "HEADPHONES", label: "HEADPHONES", icon: "headphones" },
      { key: "EARBUDS", label: "EARBUDS", icon: "earbuds" },
      { key: "SPEAKERS", label: "SPEAKERS", icon: "speakers" },
      { key: "ACCESSORIES", label: "ACCESSORIES", icon: "accessories" },
      { key: "OFFERS", label: "OFFERS", icon: "offers" },
    ],
  },
  PHONES: {
    title: "PHONES",
    featured: [
      {
        sku: "SKU-1",
        label: "PHONE (4A) PRO",
        fallbackImage:
          "https://cdn.shopify.com/s/files/1/0376/5420/0459/files/Phone-4a-Pro-Pink.png?v=1771948206&width=2000&height=2000&crop=center",
      },
      {
        sku: "SKU-2",
        label: "PHONE (4A)",
        fallbackImage:
          "https://cdn.shopify.com/s/files/1/0376/5420/0459/files/Phone-4a-White.png?v=1771948069&width=2000&height=2000&crop=center",
      },
      {
        sku: "SKU-8",
        label: "PHONE (3)",
        fallbackImage:
          "https://cdn.shopify.com/s/files/1/0376/5420/0459/files/0000s_0011_Phone-3-white.png?v=1753434595&width=2000&height=2000&crop=center",
      },
    ],
    rows: [
      { key: "PHONES", label: "ALL PHONES", icon: "arrow" },
      { key: "ACCESSORIES", label: "ACCESSORIES", icon: "accessories" },
      { key: "OFFERS", label: "OFFERS", icon: "offers" },
    ],
  },
};

function renderMegaRowIcon(icon: MegaRowIcon) {
  switch (icon) {
    case "arrow":
      return <ChevronRight className="w-3.5 h-3.5 text-black/70 shrink-0" />;
    case "headphones":
      return <Headphones className="w-3.5 h-3.5 text-black/70 shrink-0" />;
    case "earbuds":
      return <Ear className="w-3.5 h-3.5 text-black/70 shrink-0" />;
    case "speakers":
      return <Volume2 className="w-3.5 h-3.5 text-black/70 shrink-0" />;
    case "accessories":
      return <Plug className="w-3.5 h-3.5 text-black/70 shrink-0" />;
    case "offers":
      return <Zap className="w-3.5 h-3.5 text-black/70 shrink-0" />;
  }
}

const OFFICIAL_MEDIA = {
  heroHeadphone1Pro:
    "https://cdn.sanity.io/images/gtd4w1cq/production/5aa0cea03d493da0ac84c160d0f52edda5a99075-4096x2305.webp?auto=format&fit=max&w=1080",
  categoryEarbuds:
    "https://cdn.sanity.io/images/gtd4w1cq/production/5d9c0c7b4fb57a0b36ea19fea809acdc7d4e7c0b-1000x1000.webp?auto=format&fit=min&w=1000&h=1000",
  categoryHeadphones:
    "https://cdn.sanity.io/images/gtd4w1cq/production/0039bedb58eeb1eb8ca5b3b3c9f108431de8be20-1000x1000.webp?auto=format&fit=min&w=1000&h=1000",
  categoryPhones:
    "https://cdn.sanity.io/images/gtd4w1cq/production/e9f0bd866dafffb3fb3fc5b3e0134240c4e3f47f-1000x1000.webp?auto=format&fit=min&w=1000&h=1000",
  categoryCmf:
    "https://cdn.sanity.io/images/gtd4w1cq/production/b6e221c969dc6513dca20e642b844b2ac523ef2c-1000x1000.webp?auto=format&fit=min&w=1000&h=1000",
  makeItYoursHeadphoneA:
    "https://cdn.sanity.io/images/gtd4w1cq/production/95bf58a4be5f9c85d2c5b94526a6bc6bc3c8b486-2000x1500.jpg?auto=format&fit=min&w=1080&h=1080",
  makeItYoursPhone4aPro:
    "https://cdn.sanity.io/images/gtd4w1cq/production/94c7db124f13bb521cfc7e715508d30cc93b1c27-2000x1500.jpg?auto=format&fit=min&w=1080&h=1080",
  makeItYoursEar3a:
    "https://cdn.sanity.io/images/gtd4w1cq/production/6db7dc4d07e0f68fa6acdff0fe3b6c02ea735738-2000x1500.jpg?auto=format&fit=min&w=1080&h=1080",
  cmfSpeakerMBanner:
    "https://cdn.sanity.io/images/gtd4w1cq/production/7ccf8309039b2f6ba683a75b1dca1e825bb85774-2000x1500.webp?auto=format&fit=min&w=1080&h=810",
  cmfSpeakerSBanner:
    "https://cdn.sanity.io/images/gtd4w1cq/production/f63ac0ee6f5c91f0509c081b251edb9e04702773-2000x1500.webp?auto=format&fit=min&w=1080&h=810",
};

const HEADER_LINKS: Array<{ key: CollectionKey; label: string; hoverMenu?: HoverMenuKey }> = [
  { key: "AUDIO", label: "AUDIO", hoverMenu: "AUDIO" },
  { key: "PHONES", label: "PHONES", hoverMenu: "PHONES" },
  { key: "WATCHES", label: "WATCHES" },
  { key: "CMF", label: "CMF" },
  { key: "ALL", label: "SHOP ALL" },
];

const COLLECTION_TABS: Array<{ key: CollectionKey; label: string }> = [
  { key: "ALL", label: "ALL" },
  { key: "AUDIO", label: "AUDIO" },
  { key: "HEADPHONES", label: "HEADPHONES" },
  { key: "EARBUDS", label: "EARBUDS" },
  { key: "PHONES", label: "PHONES" },
  { key: "SPEAKERS", label: "SPEAKERS" },
  { key: "WATCHES", label: "WATCHES" },
  { key: "CMF", label: "CMF" },
  { key: "ACCESSORIES", label: "ACCESSORIES" },
  { key: "OFFERS", label: "OFFERS" },
];

const COLLECTION_TITLES: Record<CollectionKey, string> = {
  ALL: "ALL PRODUCTS",
  AUDIO: "AUDIO",
  HEADPHONES: "HEADPHONES",
  EARBUDS: "EARBUDS",
  PHONES: "PHONES",
  SPEAKERS: "SPEAKERS",
  WATCHES: "WATCHES",
  CMF: "CMF BY NOTHING",
  ACCESSORIES: "ACCESSORIES",
  OFFERS: "OFFERS",
};

const SHOP_CATEGORIES = [
  { key: "EARBUDS" as CollectionKey, label: "EARBUDS", image: OFFICIAL_MEDIA.categoryEarbuds },
  { key: "HEADPHONES" as CollectionKey, label: "HEADPHONES", image: OFFICIAL_MEDIA.categoryHeadphones },
  { key: "PHONES" as CollectionKey, label: "PHONES", image: OFFICIAL_MEDIA.categoryPhones },
  { key: "CMF" as CollectionKey, label: "CMF", image: OFFICIAL_MEDIA.categoryCmf },
];

function matchesCollection(p: Product, col: CollectionKey): boolean {
  if (col === "ALL") return true;
  const cat = (p.category_name || "").toLowerCase();
  const tags = p.tags || [];
  const name = p.name.toLowerCase();

  switch (col) {
    case "PHONES":
      return cat === "phones";
    case "AUDIO":
      return cat === "audio" || tags.includes("headphones") || tags.includes("earbuds") || tags.includes("speakers");
    case "HEADPHONES":
      return tags.includes("headphones") || name.includes("headphone");
    case "EARBUDS":
      return tags.includes("earbuds") || name.includes("ear") || name.includes("buds");
    case "SPEAKERS":
      return tags.includes("speakers") || name.includes("speaker");
    case "WATCHES":
      return cat === "watches" || tags.includes("watches") || name.includes("watch");
    case "CMF":
      return cat === "cmf" || tags.includes("cmf") || name.startsWith("cmf");
    case "ACCESSORIES":
      return cat === "accessories" || tags.includes("accessories") || name.includes("power");
    case "OFFERS":
      return p.old_price > p.price || p.sale_discount_pct > 0;
    default:
      return true;
  }
}

function getSwatches(p: Product): string[] {
  const raw = p.attributes?.Swatches;
  if (raw) {
    return raw
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
  }
  return ["#FBFBFB", "#1E232B"];
}

export default function ShopPage() {
  const router = useRouter();
  const [user, setUser] = useState<AuthUser | null>(null);
  const [authLoaded, setAuthLoaded] = useState(false);

  const [allProducts, setAllProducts] = useState<Product[]>([]);
  const [orders, setOrders] = useState<SaleOrder[]>([]);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);

  // Store navigation view: "home" shows full editorial landing + ALL PRODUCTS grid; "collection" focuses top collection bar
  const [viewMode, setViewMode] = useState<"home" | "collection">("home");
  const [activeCollection, setActiveCollection] = useState<CollectionKey>("ALL");
  const [hoveredMenu, setHoveredMenu] = useState<HoverMenuKey | null>(null);
  const [megaSearch, setMegaSearch] = useState("");
  const [megaSearchFocused, setMegaSearchFocused] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [inquiryOpen, setInquiryOpen] = useState(false);
  const [mobileSubMenu, setMobileSubMenu] = useState<HoverMenuKey | null>(null);
  const [mobileSearch, setMobileSearch] = useState("");
  const [mobileNavDirection, setMobileNavDirection] = useState<"forward" | "back" | null>(null);
  const hoverCloseTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const keepMegaOpenRef = useRef(false);

  useEffect(() => {
    keepMegaOpenRef.current = megaSearchFocused || megaSearch.trim().length > 0;
  }, [megaSearchFocused, megaSearch]);

  function cancelHoverClose() {
    if (hoverCloseTimer.current) {
      clearTimeout(hoverCloseTimer.current);
      hoverCloseTimer.current = null;
    }
  }

  function openHoverMenu(key: HoverMenuKey) {
    cancelHoverClose();
    if (hoveredMenu !== key) {
      setMegaSearch("");
    }
    setHoveredMenu(key);
  }

  function scheduleHoverClose() {
    cancelHoverClose();
    hoverCloseTimer.current = setTimeout(() => {
      if (keepMegaOpenRef.current) return;
      setHoveredMenu(null);
      setMegaSearch("");
    }, 120);
  }

  useEffect(() => {
    function handleEscape(e: KeyboardEvent) {
      if (e.key === "Escape") {
        setHoveredMenu(null);
        setMegaSearch("");
        setMegaSearchFocused(false);
        setMobileMenuOpen(false);
        setMobileSubMenu(null);
        setMobileSearch("");
        setFilterModalOpen(false);
      }
    }
    window.addEventListener("keydown", handleEscape);
    return () => {
      window.removeEventListener("keydown", handleEscape);
      cancelHoverClose();
    };
  }, []);

  // Filter & Sort Modal state (matching nothing.tech)
  const [filterModalOpen, setFilterModalOpen] = useState(false);
  const [selectedColours, setSelectedColours] = useState<string[]>([]);
  const [sortBy, setSortBy] = useState<"featured" | "price_asc" | "price_desc">("featured");
  const [gridColumns, setGridColumns] = useState<3 | 2>(3);

  // Selected swatch preview per SKU
  const [activeSwatchBySku, setActiveSwatchBySku] = useState<Record<string, number>>({});

  // Slide-over Drawers
  const [quickViewProduct, setQuickViewProduct] = useState<Product | null>(null);
  const [qvQty, setQvQty] = useState(1);
  const [qvPriceEval, setQvPriceEval] = useState<PriceEval | null>(null);

  const [bag, setBag] = useState<BagItem[]>([]);
  const [bagOpen, setBagOpen] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);
  const [cancelTarget, setCancelTarget] = useState<SaleOrder | null>(null);
  const [paymentMethod, setPaymentMethod] = useState<"cutluy" | "stripe">("cutluy");
  const [cutluyModal, setCutluyModal] = useState<{
    orderName: string;
    paymentId: string;
    amount: number;
    status: string;
    checkoutUrl?: string | null;
    qrString?: string | null;
    qrDataUrl?: string;
    paid?: boolean;
  } | null>(null);
  const [checkingPayment, setCheckingPayment] = useState(false);
  const [stripeModal, setStripeModal] = useState<StripeModalState | null>(null);
  const checkoutIdemRef = useRef<{ signature: string; key: string } | null>(null);

  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => setNotice(""), 6000);
    return () => clearTimeout(t);
  }, [notice]);

  const fetchShopPage = useCallback(async (pageNum: number, append: boolean) => {
    if (append) setLoadingMore(true);
    else setLoading(true);
    try {
      const res = await api.listProducts({ page: pageNum, per_page: 100 });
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

  const syncCartToRedis = useCallback((nextBag: BagItem[]) => {
    api.saveCart(nextBag).catch(() => {
      // Ignore transient cart save errors; local state stays intact
    });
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
    try {
      const cartRes = await api.getCart();
      if (Array.isArray(cartRes.items)) {
        setBag(cartRes.items.map((item) => ({
          sku: item.sku,
          name: item.name,
          price: item.price,
          maxQty: item.maxQty,
          categoryName: item.categoryName,
          imageUrl: item.imageUrl ?? undefined,
          quantity: item.quantity,
        })));
      }
    } catch {
      // ignore offline cart load failure
    }
  }, []);

  useEffect(() => {
    loadAccountAndOrders();
    const handleTgAuth = () => {
      loadAccountAndOrders();
    };
    window.addEventListener("stockly:tg-auth", handleTgAuth);
    return () => {
      window.removeEventListener("stockly:tg-auth", handleTgAuth);
    };
  }, [loadAccountAndOrders]);

  useEffect(() => {
    if (!mobileMenuOpen && !filterModalOpen && !cutluyModal && !stripeModal) return;
    acquireScrollLock();
    return () => releaseScrollLock();
  }, [mobileMenuOpen, filterModalOpen, cutluyModal, stripeModal]);

  // Verify Stripe Sandbox return redirect (?payment=stripe&session_id=...&order=...)
  const stripeVerifyRanRef = useRef(false);
  useEffect(() => {
    if (stripeVerifyRanRef.current) return;
    const params = new URLSearchParams(window.location.search);
    const paymentParam = params.get("payment");
    if (!paymentParam) return;
    stripeVerifyRanRef.current = true;

    if (paymentParam === "cancelled") {
      setNotice("Stripe checkout was cancelled. Your order remains unpaid until completed.");
      window.history.replaceState({}, "", "/");
      return;
    }

    const sessionId = params.get("session_id");
    const orderRef = params.get("order") || undefined;
    if (paymentParam === "stripe" && sessionId) {
      setBusy(true);
      api
        .verifyStripeSession(sessionId, orderRef)
        .then(async (res) => {
          if (res.paid) {
            setBag([]);
            api.clearCart().catch(() => {});
            setNotice(`[PAID & CONFIRMED] Order ${res.order_name} verified via Stripe and stock reserved.`);
            setAccountOpen(true);
            await Promise.all([fetchShopPage(1, false), loadAccountAndOrders()]);
          } else {
            setNotice(`[PAYMENT ${res.status.toUpperCase()}] Awaiting Stripe settlement for ${res.order_name}.`);
          }
        })
        .catch((err) => {
          setError(parseApiError(err, "Unable to verify Stripe payment"));
        })
        .finally(() => {
          setBusy(false);
          window.history.replaceState({}, "", "/");
        });
    }
  }, [fetchShopPage, loadAccountAndOrders]);

  // Support Telegram Bot deep-link `/shop?pay=SO00042&method=stripe|cutluy` to launch in-app payment modal immediately
  const deepLinkPayRanRef = useRef(false);
  useEffect(() => {
    if (deepLinkPayRanRef.current || !authLoaded || !user) return;
    const params = new URLSearchParams(window.location.search);
    const payOrder = params.get("pay")?.trim();
    if (!payOrder) return;
    const methodParam = params.get("method")?.trim().toLowerCase() === "cutluy" ? "cutluy" : "stripe";
    deepLinkPayRanRef.current = true;
    window.history.replaceState({}, "", "/");
    const matched = orders.find((o) => o.name === payOrder);
    void initiateOrderPayment(payOrder, methodParam, matched?.amount_total ?? 0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authLoaded, user, orders]);

  // Real-time SSE push for payment status (CutLuy/Stripe webhooks) & order confirmations
  useServerEvents({
    enabled: Boolean(user),
    events: ["payment.updated", "order.confirmed"],
    onEvent: (evt) => {
      if (evt.type === "payment.updated") {
        const orderName = String(evt.order_name || "");
        const nextStatus = String(evt.status || "");
        const isPaid = Boolean(evt.paid) || nextStatus === "paid";

        setCutluyModal((prev) =>
          prev && prev.orderName === orderName
            ? { ...prev, status: nextStatus || prev.status, paid: isPaid || prev.paid }
            : prev
        );
        if (isPaid) {
          setStripeModal((prev) =>
            prev && prev.orderName === orderName ? { ...prev, paid: true } : prev
          );
          setBag([]);
          api.clearCart().catch(() => {});
          setNotice(`[PAID & CONFIRMED] Payment verified for ${orderName} and stock reserved.`);
          void Promise.all([fetchShopPage(1, false), loadAccountAndOrders()]);
        } else if (nextStatus === "scanned") {
          setNotice("KHQR scanned in your banking app — please finish confirming the transfer.");
        }
      } else if (evt.type === "order.confirmed") {
        void Promise.all([fetchShopPage(1, false), loadAccountAndOrders()]);
      }
    },
  });

  // 15s fallback safety poll while CutLuy QR modal is open (primary updates arrive via SSE)
  useEffect(() => {
    if (!cutluyModal || cutluyModal.paid) return;
    const orderName = cutluyModal.orderName;
    const timer = setInterval(async () => {
      try {
        const res = await api.getPaymentStatus(orderName, false);
        setCutluyModal((prev) =>
          prev && prev.orderName === orderName
            ? { ...prev, status: res.status, paid: res.paid }
            : prev
        );
        if (res.paid) {
          setBag([]);
          api.clearCart().catch(() => {});
          setNotice(`[PAID & CONFIRMED] KHQR payment verified for ${res.order_name} and stock reserved.`);
          await Promise.all([fetchShopPage(1, false), loadAccountAndOrders()]);
        }
      } catch {
        // Ignore transient status check errors
      }
    }, 15_000);
    return () => clearInterval(timer);
  }, [cutluyModal, fetchShopPage, loadAccountAndOrders]);

  const sentinelRef = useInfiniteScroll({
    hasMore,
    loading: loading || loadingMore,
    onLoadMore: () => fetchShopPage(page + 1, true),
  });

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

  const productBySku = useMemo(() => {
    const m = new Map<string, Product>();
    for (const p of allProducts) m.set(p.sku, p);
    return m;
  }, [allProducts]);

  const baseProducts = useMemo(
    () => allProducts.filter((p) => !p.attributes?.ParentSKU),
    [allProducts]
  );

  const familyByBaseSku = useMemo(() => {
    const map = new Map<string, Product[]>();
    for (const base of baseProducts) {
      map.set(base.sku, [base]);
    }
    for (const p of allProducts) {
      const parentSku = p.attributes?.ParentSKU;
      if (!parentSku) continue;
      const list = map.get(parentSku);
      if (list) list.push(p);
    }
    return map;
  }, [allProducts, baseProducts]);

  const availableColours = useMemo(() => {
    const counts = new Map<string, number>();
    for (const p of baseProducts) {
      if (!matchesCollection(p, activeCollection)) continue;
      const family = familyByBaseSku.get(p.sku) || [p];
      const uniqueCols = new Set<string>();
      for (const v of family) {
        const col = (v.attributes?.Color || "").trim();
        if (col) uniqueCols.add(col);
      }
      for (const col of uniqueCols) {
        counts.set(col, (counts.get(col) || 0) + 1);
      }
    }
    return Array.from(counts.entries())
      .map(([colour, count]) => ({ colour, count }))
      .sort((a, b) => a.colour.localeCompare(b.colour));
  }, [baseProducts, familyByBaseSku, activeCollection]);

  const displayedProducts = useMemo(() => {
    const filtered = baseProducts.filter((p) => {
      if (!matchesCollection(p, activeCollection)) return false;
      if (selectedColours.length > 0) {
        const family = familyByBaseSku.get(p.sku) || [p];
        const hasMatch = family.some((v) =>
          selectedColours.includes((v.attributes?.Color || "").trim())
        );
        if (!hasMatch) return false;
      }
      return true;
    });
    const sorted = [...filtered];
    if (sortBy === "price_asc") sorted.sort((a, b) => a.price - b.price);
    else if (sortBy === "price_desc") sorted.sort((a, b) => b.price - a.price);
    else sorted.sort((a, b) => a.id - b.id);
    return sorted;
  }, [baseProducts, familyByBaseSku, activeCollection, selectedColours, sortBy]);

  function openCollection(key: CollectionKey, focusCollectionView = true) {
    cancelHoverClose();
    setHoveredMenu(null);
    setMegaSearch("");
    setMegaSearchFocused(false);
    setActiveCollection(key);
    setSelectedColours([]);
    setMobileMenuOpen(false);
    setMobileSubMenu(null);
    setMobileSearch("");
    setMobileNavDirection(null);
    if (focusCollectionView) {
      setViewMode("collection");
      window.scrollTo({ top: 0, behavior: "smooth" });
    } else {
      const el = document.getElementById("collection-grid");
      if (el) el.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }

  function openHome() {
    cancelHoverClose();
    setHoveredMenu(null);
    setMegaSearch("");
    setMegaSearchFocused(false);
    setViewMode("home");
    setActiveCollection("ALL");
    setSelectedColours([]);
    setMobileMenuOpen(false);
    setMobileSubMenu(null);
    setMobileSearch("");
    setMobileNavDirection(null);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function openQuickViewBySku(sku: string) {
    cancelHoverClose();
    setHoveredMenu(null);
    setMegaSearch("");
    setMegaSearchFocused(false);
    setMobileMenuOpen(false);
    setMobileSubMenu(null);
    setMobileSearch("");
    setMobileNavDirection(null);
    const found = productBySku.get(sku);
    if (found) {
      setQuickViewProduct(found);
      setQvQty(1);
    }
  }

  function addToBag(p: Product, qty = 1) {
    setNotice("");
    setError("");
    const safeMax = Math.max(1, Math.round(p.free_qty));
    setBag((prev) => {
      const existing = prev.find((item) => item.sku === p.sku);
      const next = existing
        ? prev.map((item) =>
            item.sku === p.sku
              ? { ...item, quantity: Math.min(safeMax, item.quantity + qty) }
              : item
          )
        : [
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
      syncCartToRedis(next);
      return next;
    });
    setQuickViewProduct(null);
    setBagOpen(true);
  }

  function updateBagQty(sku: string, delta: number) {
    setBag((prev) => {
      const next = prev
        .map((item) =>
          item.sku === sku
            ? { ...item, quantity: Math.min(item.maxQty, item.quantity + delta) }
            : item
        )
        .filter((item) => item.quantity > 0);
      syncCartToRedis(next);
      return next;
    });
  }

  const deepLinkAppliedRef = useRef(false);
  useEffect(() => {
    if (deepLinkAppliedRef.current || allProducts.length === 0) return;
    const params = new URLSearchParams(window.location.search);
    const q = (params.get("search") || "").trim();
    if (!q) return;
    deepLinkAppliedRef.current = true;
    const qLower = q.toLowerCase();
    const matched =
      allProducts.find((p) => p.sku.toLowerCase() === qLower) ||
      allProducts.find((p) => p.name.toLowerCase().includes(qLower));
    if (matched) {
      setViewMode("collection");
      setQuickViewProduct(matched);
      setQvQty(1);
    }
  }, [allProducts]);

  async function initiateOrderPayment(orderName: string, method: "cutluy" | "stripe", fallbackAmount = 0, idemKey?: string) {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      if (method === "stripe") {
        const stripeRes = await api.createStripeIntent(orderName, idemKey ? `${idemKey}-stripe` : undefined);
        setBagOpen(false);
        setAccountOpen(false);
        setStripeModal({
          orderName: stripeRes.order_name || orderName,
          paymentId: stripeRes.payment_id,
          clientSecret: stripeRes.client_secret,
          publishableKey: stripeRes.publishable_key,
          amount: stripeRes.amount || fallbackAmount,
          paid: stripeRes.status === "paid",
        });
        await loadAccountAndOrders();
        return;
      }

      const clRes = await api.createCutLuyPayment(orderName, idemKey ? `${idemKey}-cutluy` : undefined);
      let qrDataUrl: string | undefined;
      if (clRes.qr_string) {
        const { toDataURL } = await import("qrcode");
        qrDataUrl = await toDataURL(clRes.qr_string, { width: 260, margin: 2 });
      }
      if (clRes.status === "paid") {
        checkoutIdemRef.current = null;
        setBag([]);
        api.clearCart().catch(() => {});
      }
      setBagOpen(false);
      setAccountOpen(false);
      setCutluyModal({
        orderName,
        paymentId: clRes.payment_id,
        amount: clRes.amount || fallbackAmount,
        status: clRes.status || "pending",
        checkoutUrl: clRes.checkout_url,
        qrString: clRes.qr_string,
        qrDataUrl,
        paid: clRes.status === "paid",
      });
      await loadAccountAndOrders();
    } catch (err) {
      setError(parseApiError(err, "Unable to initialize payment"));
    } finally {
      setBusy(false);
    }
  }

  async function checkoutBag() {
    if (!user) {
      router.push("/login?next=/");
      return;
    }
    if (bag.length === 0) return;

    setBusy(true);
    setError("");
    setNotice("");
    try {
      const signature = JSON.stringify(
        bag.map((b) => ({ sku: b.sku, qty: b.quantity })).sort((a, b) => a.sku.localeCompare(b.sku))
      );
      if (!checkoutIdemRef.current || checkoutIdemRef.current.signature !== signature) {
        const rand =
          typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
            ? crypto.randomUUID()
            : `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
        checkoutIdemRef.current = { signature, key: `web-checkout-${rand}` };
      }
      const idemKey = checkoutIdemRef.current.key;

      // Order stays draft/unpaid until Stripe or CutLuy payment actually completes
      const created = await api.createOrder(
        {
          lines: bag.map((b) => ({ sku: b.sku, quantity: b.quantity })),
          auto_confirm: false,
          payment_state: "unpaid",
          source: "web",
        },
        idemKey
      );
      await initiateOrderPayment(created.name, paymentMethod, created.amount_total, idemKey);
    } catch (err) {
      setError(parseApiError(err, "Checkout payment failed"));
    } finally {
      setBusy(false);
    }
  }

  async function verifyCutLuyManual() {
    if (!cutluyModal) return;
    setCheckingPayment(true);
    setError("");
    try {
      const res = await api.getPaymentStatus(cutluyModal.orderName, true);
      setCutluyModal((prev) =>
        prev
          ? {
              ...prev,
              status: res.status,
              paid: res.paid,
            }
          : null
      );
      if (res.paid) {
        checkoutIdemRef.current = null;
        setBag([]);
        api.clearCart().catch(() => {});
        setNotice(`[PAID & CONFIRMED] Payment verified for ${res.order_name} and stock reserved.`);
        await Promise.all([fetchShopPage(1, false), loadAccountAndOrders()]);
      } else if (res.status === "scanned") {
        setNotice("KHQR scanned in your banking app — please finish confirming the transfer.");
      }
    } catch (err) {
      setError(parseApiError(err, "Unable to verify payment status yet"));
    } finally {
      setCheckingPayment(false);
    }
  }

  async function confirmCancelOrder() {
    if (!cancelTarget) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await api.cancelOrder(cancelTarget.name);
      setNotice(`[CANCELLED] Order ${cancelTarget.name} cancelled and warehouse stock released.`);
      setCancelTarget(null);
      await Promise.all([fetchShopPage(1, false), loadAccountAndOrders()]);
    } catch (err) {
      setError(parseApiError(err, "Unable to cancel order"));
    } finally {
      setBusy(false);
    }
  }

  function openManagementConsole() {
    setMobileMenuOpen(false);
    setMobileSubMenu(null);
    setMobileSearch("");
    setAccountOpen(false);
    setBagOpen(false);
    window.location.assign("/dashboard");
  }

  async function handleLogout() {
    await api.logout().catch(() => {});
    setUser(null);
    setOrders([]);
  }

  const totalBagCount = bag.reduce((s, i) => s + i.quantity, 0);
  const bagSubtotal = bag.reduce((s, i) => s + i.price * i.quantity, 0);
  const isStaff = isStaffUser(user);

  const activeMegaMenu = hoveredMenu ? MEGA_MENUS[hoveredMenu] : null;
  const activeMobileMega = mobileSubMenu ? MEGA_MENUS[mobileSubMenu] : null;

  return (
    <div className="min-h-screen nothing-dot-canvas text-[#111111]">
      {/* Dimmed Backdrop for Hover Mega-Menu / Mobile Nav Drawer */}
      {(hoveredMenu || mobileMenuOpen) && (
        <div
          aria-hidden="true"
          onClick={() => {
            cancelHoverClose();
            setHoveredMenu(null);
            setMegaSearch("");
            setMegaSearchFocused(false);
            setMobileMenuOpen(false);
            setMobileSubMenu(null);
            setMobileSearch("");
          }}
          className="fixed inset-0 z-40 bg-black/35 backdrop-blur-[1px] anim-fade-in"
        />
      )}

      {/* 1:1 nothing.tech Floating Dual-Bar Sticky Header + Safe-Area Offset */}
      <header
        onMouseEnter={cancelHoverClose}
        onMouseLeave={scheduleHoverClose}
        style={{ top: "calc(var(--app-safe-top, 0px) + 8px)" }}
        className="fixed left-1/2 -translate-x-1/2 z-50 w-[calc(100%-16px)] max-w-[720px] flex flex-col gap-2"
      >
        {/* Announcement Strip */}
        <button
          type="button"
          onClick={() => openCollection("OFFERS", true)}
          className="w-full rounded-[4px] bg-[#FFCC00] px-4 py-[7px] text-center font-mono text-[11px] uppercase tracking-[0.04em] text-black hover:bg-[#f2c200] transition-colors duration-150"
        >
          FREE STANDARD DELIVERY &amp; 30-DAY RETURNS ON ALL HARDWARE
        </button>

        {/* Main Frosted Nav Bar */}
        <div className="rounded-[4px] bg-white/85 backdrop-blur-md text-black px-4 py-3 flex items-center justify-between gap-4 border border-black/5">
          <button
            type="button"
            onClick={openHome}
            className="font-doto text-[16px] sm:text-[18px] font-bold tracking-[0.04em] text-black uppercase whitespace-nowrap hover:opacity-80 transition-opacity"
          >
            NOTHING (R)
          </button>

          <nav aria-label="Store categories" className="hidden md:flex items-center gap-5">
            {HEADER_LINKS.map((item) => {
              const active =
                hoveredMenu === item.hoverMenu ||
                (!hoveredMenu && viewMode === "collection" && activeCollection === item.key);
              const dimmed = Boolean(hoveredMenu && hoveredMenu !== item.hoverMenu);
              return (
                <button
                  key={item.key}
                  type="button"
                  aria-expanded={item.hoverMenu ? hoveredMenu === item.hoverMenu : undefined}
                  aria-haspopup={item.hoverMenu ? "true" : undefined}
                  onMouseEnter={() => {
                    if (item.hoverMenu) openHoverMenu(item.hoverMenu);
                    else {
                      cancelHoverClose();
                      setHoveredMenu(null);
                      setMegaSearch("");
                      setMegaSearchFocused(false);
                    }
                  }}
                  onFocus={() => {
                    if (item.hoverMenu) openHoverMenu(item.hoverMenu);
                  }}
                  onClick={() => openCollection(item.key, true)}
                  className={`font-mono text-[12px] uppercase tracking-[0.04em] whitespace-nowrap transition-colors duration-150 ${
                    active
                      ? "text-black font-semibold"
                      : dimmed
                        ? "text-black/45 hover:text-black"
                        : "text-[#404040] hover:text-black"
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>

          <div className="flex items-center gap-1.5">
            {isStaff && (
              <button
                type="button"
                onClick={openManagementConsole}
                title="Open Management Console"
                aria-label="Open Management Console"
                className="h-9 px-2.5 rounded-[4px] bg-black text-white hover:bg-black/85 active:scale-95 transition-all duration-150 inline-flex items-center gap-1.5 font-mono text-[11px] uppercase tracking-[0.04em] shrink-0"
              >
                <LayoutDashboard className="w-3.5 h-3.5" />
                <span>ERP</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => setBagOpen(true)}
              aria-label="Open shopping bag"
              className="h-8 px-2 rounded-[4px] flex items-center gap-1 text-black hover:bg-black/5 active:scale-95 transition-all duration-150 font-mono text-[11px]"
            >
              <ShoppingBag className="w-4 h-4" />
              {totalBagCount > 0 && <span className="tabular-nums font-bold">({totalBagCount})</span>}
            </button>

            <button
              type="button"
              onClick={() => setAccountOpen(true)}
              aria-label="Account and orders"
              className="h-8 px-2 rounded-[4px] flex items-center gap-1 text-black hover:bg-black/5 active:scale-95 transition-all duration-150 font-mono text-[11px]"
            >
              <User className="w-4 h-4" />
              {user && orders.length > 0 && <span className="hidden sm:inline tabular-nums">({orders.length})</span>}
            </button>

            <button
              type="button"
              onClick={() => {
                setMobileMenuOpen((v) => {
                  const next = !v;
                  if (!next) {
                    setMobileSubMenu(null);
                    setMobileSearch("");
                    setMobileNavDirection(null);
                  }
                  return next;
                });
              }}
              aria-label={mobileMenuOpen ? "Close navigation menu" : "Open navigation menu"}
              className="md:hidden h-8 w-8 flex items-center justify-center rounded-[4px] text-black hover:bg-black/5 active:scale-95 transition-all duration-150"
            >
              {mobileMenuOpen ? <X className="w-4 h-4" /> : <Menu className="w-4 h-4" />}
            </button>
          </div>
        </div>

        {/* Desktop Hover Mega-Menu Panel (1:1 nothing.tech AUDIO / PHONES + Live Search) */}
        {activeMegaMenu && hoveredMenu && (() => {
          const q = megaSearch.trim().toLowerCase();
          const scopedCatalog = baseProducts.filter(
            (p) =>
              matchesCollection(p, hoveredMenu) ||
              p.name.toLowerCase().includes(q) ||
              p.sku.toLowerCase().includes(q) ||
              (p.category_name || "").toLowerCase().includes(q)
          );
          const searchedProducts = q
            ? scopedCatalog
                .filter(
                  (p) =>
                    p.name.toLowerCase().includes(q) ||
                    p.sku.toLowerCase().includes(q) ||
                    (p.category_name || "").toLowerCase().includes(q) ||
                    (p.tags || []).some((t) => t.toLowerCase().includes(q))
                )
                .slice(0, 6)
            : [];
          const filteredRows = q
            ? activeMegaMenu.rows.filter((r) => r.label.toLowerCase().includes(q))
            : activeMegaMenu.rows;

          return (
            <div
              key={hoveredMenu}
              role="region"
              aria-label={`${activeMegaMenu.title} featured menu`}
              onMouseEnter={cancelHoverClose}
              className="hidden md:block rounded-[4px] bg-[#E4E4E4]/95 backdrop-blur-md text-black p-4 border border-black/5 anim-popover-in"
            >
              <div className="flex items-center justify-between gap-3 mb-3">
                <span className="font-mono text-[12px] uppercase tracking-[0.06em] text-black">
                  {activeMegaMenu.title}
                </span>

                <div className="w-56 px-2.5 py-1 rounded-[4px] bg-[#F3F3F3] border border-black/10 focus-within:border-black/40 flex items-center gap-2 transition-colors">
                  <Search className="w-3.5 h-3.5 text-black/60 shrink-0" />
                  <input
                    type="text"
                    value={megaSearch}
                    onFocus={() => setMegaSearchFocused(true)}
                    onBlur={() => setMegaSearchFocused(false)}
                    onChange={(e) => setMegaSearch(e.target.value)}
                    placeholder={`Search ${activeMegaMenu.title.toLowerCase()}...`}
                    aria-label={`Search ${activeMegaMenu.title} products and categories`}
                    className="w-full min-w-0 bg-transparent font-mono text-[11px] uppercase tracking-[0.04em] text-black placeholder:text-black/45 focus:outline-none"
                  />
                  {megaSearch && (
                    <button
                      type="button"
                      aria-label="Clear menu search"
                      onClick={() => setMegaSearch("")}
                      className="text-black/50 hover:text-black"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-12 gap-3">
                <div className="col-span-9 grid grid-cols-3 gap-2.5">
                  {q ? (
                    searchedProducts.length === 0 ? (
                      <div className="col-span-3 py-10 text-center rounded-[4px] bg-[#F3F3F3] font-mono text-[11px] uppercase tracking-[0.04em] text-black/60 space-y-2">
                        <div>No hardware matching &ldquo;{megaSearch.trim()}&rdquo;</div>
                        <button
                          type="button"
                          onClick={() => setMegaSearch("")}
                          className="underline underline-offset-4 text-black hover:opacity-70"
                        >
                          Reset search
                        </button>
                      </div>
                    ) : (
                      searchedProducts.map((p) => (
                        <button
                          key={p.sku}
                          type="button"
                          onClick={() => openQuickViewBySku(p.sku)}
                          className="text-left group"
                        >
                          <div className="aspect-square w-full bg-[#F3F3F3] rounded-[4px] flex items-center justify-center p-4 overflow-hidden">
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img
                              src={p.image_url || OFFICIAL_MEDIA.categoryPhones}
                              alt={p.name}
                              className="w-full h-full object-contain group-hover:scale-[1.04] transition-transform duration-300 ease-[cubic-bezier(0.16,1,0.3,1)]"
                            />
                          </div>
                          <div className="mt-2 font-mono text-[11px] uppercase tracking-[0.04em] text-[#222222] truncate">
                            {p.name}
                          </div>
                        </button>
                      ))
                    )
                  ) : (
                    activeMegaMenu.featured.map((item) => {
                      const liveProd = productBySku.get(item.sku);
                      return (
                        <button
                          key={item.sku}
                          type="button"
                          onClick={() => openQuickViewBySku(item.sku)}
                          className="text-left group"
                        >
                          <div className="aspect-square w-full bg-[#F3F3F3] rounded-[4px] flex items-center justify-center p-4 overflow-hidden">
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img
                              src={liveProd?.image_url || item.fallbackImage}
                              alt={item.label}
                              className="w-full h-full object-contain group-hover:scale-[1.04] transition-transform duration-300 ease-[cubic-bezier(0.16,1,0.3,1)]"
                            />
                          </div>
                          <div className="mt-2 font-mono text-[11px] uppercase tracking-[0.04em] text-[#222222] truncate">
                            {item.label}
                          </div>
                        </button>
                      );
                    })
                  )}
                </div>

                <div className="col-span-3 flex flex-col gap-1.5">
                  {filteredRows.length === 0 ? (
                    <div className="px-3 py-2.5 rounded-[4px] bg-[#F3F3F3] font-mono text-[10px] uppercase text-black/50">
                      No matching links
                    </div>
                  ) : (
                    filteredRows.map((row) => (
                      <button
                        key={row.label}
                        type="button"
                        onClick={() => openCollection(row.key, true)}
                        className="w-full flex items-center justify-between px-3 py-2.5 rounded-[4px] bg-[#F3F3F3] hover:bg-white transition-colors duration-150 font-mono text-[11px] uppercase tracking-[0.04em] text-black text-left"
                      >
                        <span>{row.label}</span>
                        {renderMegaRowIcon(row.icon)}
                      </button>
                    ))
                  )}
                </div>
              </div>
            </div>
          );
        })()}

        {/* Mobile 2-Level Drill-Down Navigation Sheet (1:1 nothing.tech + Search) */}
        {mobileMenuOpen && (() => {
          const mq = mobileSearch.trim().toLowerCase();
          const mobileMatchedProducts = mq
            ? baseProducts
                .filter(
                  (p) =>
                    p.name.toLowerCase().includes(mq) ||
                    p.sku.toLowerCase().includes(mq) ||
                    (p.category_name || "").toLowerCase().includes(mq) ||
                    (p.tags || []).some((t) => t.toLowerCase().includes(mq))
                )
                .slice(0, 8)
            : [];
          const mobileMatchedLinks = mq
            ? COLLECTION_TABS.filter((t) => t.label.toLowerCase().includes(mq))
            : [];

          return (
            <div
              data-scroll-lock-allow="true"
              style={{
                maxHeight: "calc(100svh - var(--app-safe-top, 0px) - var(--app-safe-bottom, 0px) - 120px)",
                minHeight: "calc(100svh - var(--app-safe-top, 0px) - var(--app-safe-bottom, 0px) - 120px)",
              }}
              className="md:hidden rounded-[4px] bg-[#E4E4E4]/95 backdrop-blur-md text-black p-4 border border-black/5 overflow-y-auto overscroll-contain flex flex-col justify-between anim-popover-in"
            >
              <div>
                {isStaff && (
                  <button
                    type="button"
                    onClick={openManagementConsole}
                    className="mb-3 w-full h-11 px-4 rounded-[4px] bg-black text-white font-mono text-xs uppercase tracking-[0.06em] flex items-center justify-between gap-2"
                  >
                    <span className="inline-flex items-center gap-2">
                      <LayoutDashboard className="w-4 h-4" />
                      <span>Management Console</span>
                    </span>
                    <ChevronRight className="w-4 h-4" />
                  </button>
                )}
                <div className="mb-4 px-3 py-2 rounded-[4px] bg-[#F3F3F3] border border-black/10 focus-within:border-black/40 flex items-center gap-2 transition-colors">
                  <Search className="w-3.5 h-3.5 text-black/60 shrink-0" />
                  <input
                    type="text"
                    value={mobileSearch}
                    onChange={(e) => setMobileSearch(e.target.value)}
                    placeholder="Search hardware & categories..."
                    aria-label="Search store menu"
                    className="w-full min-w-0 bg-transparent font-mono text-[11px] uppercase tracking-[0.04em] text-black placeholder:text-black/45 focus:outline-none"
                  />
                  {mobileSearch && (
                    <button
                      type="button"
                      aria-label="Clear mobile search"
                      onClick={() => setMobileSearch("")}
                      className="text-black/50 hover:text-black"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>

                {mq ? (
                  <div className="space-y-4 anim-fade-in">
                    {mobileMatchedProducts.length > 0 && (
                      <div className="space-y-2">
                        <div className="font-mono text-[10px] uppercase tracking-[0.06em] text-black/60">
                          HARDWARE ({mobileMatchedProducts.length})
                        </div>
                        <div className="flex gap-2.5 overflow-x-auto touch-pan-x overscroll-x-contain pb-4 -mx-1 px-1 snap-x">
                          {mobileMatchedProducts.map((p) => (
                            <button
                              key={p.sku}
                              type="button"
                              onClick={() => openQuickViewBySku(p.sku)}
                              className="shrink-0 w-[148px] snap-start text-left group"
                            >
                              <div className="aspect-square w-full bg-[#F3F3F3] rounded-[4px] flex items-center justify-center p-3 overflow-hidden">
                                {/* eslint-disable-next-line @next/next/no-img-element */}
                                <img
                                  src={p.image_url || OFFICIAL_MEDIA.categoryPhones}
                                  alt={p.name}
                                  className="w-full h-full object-contain group-hover:scale-[1.03] transition-transform duration-300"
                                />
                              </div>
                              <div className="mt-1.5 font-mono text-[11px] uppercase tracking-[0.04em] text-[#222222] truncate">
                                {p.name}
                              </div>
                            </button>
                          ))}
                        </div>
                      </div>
                    )}

                    {mobileMatchedLinks.length > 0 && (
                      <div className="space-y-1.5">
                        <div className="font-mono text-[10px] uppercase tracking-[0.06em] text-black/60">
                          COLLECTIONS ({mobileMatchedLinks.length})
                        </div>
                        {mobileMatchedLinks.map((t) => (
                          <button
                            key={t.key}
                            type="button"
                            onClick={() => openCollection(t.key, true)}
                            className="w-full flex items-center justify-between px-3.5 py-3 rounded-[4px] bg-[#F3F3F3] hover:bg-white transition-colors font-mono text-[11px] uppercase tracking-[0.04em] text-black text-left"
                          >
                            <span>{t.label}</span>
                            <ChevronRight className="w-3.5 h-3.5 text-black/70" />
                          </button>
                        ))}
                      </div>
                    )}

                    {mobileMatchedProducts.length === 0 && mobileMatchedLinks.length === 0 && (
                      <div className="py-10 text-center font-mono text-[11px] uppercase text-black/60">
                        No matches for &ldquo;{mobileSearch.trim()}&rdquo;
                      </div>
                    )}
                  </div>
                ) : !activeMobileMega ? (
                  <nav
                    key="mobile-root"
                    aria-label="Mobile store categories"
                    className={`flex flex-col gap-3 pt-1 ${
                      mobileNavDirection === "back" ? "anim-slide-from-left" : ""
                    }`}
                  >
                    {HEADER_LINKS.map((item) => (
                      <button
                        key={item.key}
                        type="button"
                        onClick={() => {
                          if (item.hoverMenu) {
                            setMobileNavDirection("forward");
                            setMobileSubMenu(item.hoverMenu);
                          } else {
                            openCollection(item.key, true);
                          }
                        }}
                        className="flex items-center gap-3 py-1 text-left font-doto text-[26px] leading-[1.15] tracking-[0.06em] uppercase text-black hover:opacity-75 transition-opacity"
                      >
                        <span>{item.label}</span>
                        {item.hoverMenu && <ChevronRight className="w-5 h-5 text-black/60" />}
                      </button>
                    ))}
                  </nav>
                ) : (
                  <div key={`mobile-sub-${activeMobileMega.title}`} className="anim-slide-from-right">
                    <div className="relative flex items-center justify-center pb-4">
                      <button
                        type="button"
                        onClick={() => {
                          setMobileNavDirection("back");
                          setMobileSubMenu(null);
                        }}
                        aria-label="Back to navigation menu"
                        className="absolute left-0 h-8 w-8 flex items-center justify-start text-black/80 hover:text-black transition-colors"
                      >
                        <ChevronLeft className="w-4 h-4" />
                      </button>
                      <span className="font-mono text-[12px] uppercase tracking-[0.06em] text-black">
                        {activeMobileMega.title}
                      </span>
                    </div>

                    <div className="flex gap-2.5 overflow-x-auto touch-pan-x overscroll-x-contain pb-4 -mx-1 px-1 snap-x">
                      {activeMobileMega.featured.map((item) => {
                        const liveProd = productBySku.get(item.sku);
                        return (
                          <button
                            key={item.sku}
                            type="button"
                            onClick={() => openQuickViewBySku(item.sku)}
                            className="shrink-0 w-[162px] snap-start text-left group"
                          >
                            <div className="aspect-square w-full bg-[#F3F3F3] rounded-[4px] flex items-center justify-center p-3 overflow-hidden">
                              {/* eslint-disable-next-line @next/next/no-img-element */}
                              <img
                                src={liveProd?.image_url || item.fallbackImage}
                                alt={item.label}
                                className="w-full h-full object-contain group-hover:scale-[1.03] transition-transform duration-300"
                              />
                            </div>
                            <div className="mt-2 font-mono text-[11px] uppercase tracking-[0.04em] text-[#222222] truncate">
                              {item.label}
                            </div>
                          </button>
                        );
                      })}
                    </div>

                    <div className="mt-3 flex flex-col gap-1.5">
                      {activeMobileMega.rows.map((row) => (
                        <button
                          key={row.label}
                          type="button"
                          onClick={() => openCollection(row.key, true)}
                          className="w-full flex items-center justify-between px-3.5 py-3 rounded-[4px] bg-[#F3F3F3] hover:bg-white transition-colors font-mono text-[11px] uppercase tracking-[0.04em] text-black text-left"
                        >
                          <span>{row.label}</span>
                          {renderMegaRowIcon(row.icon)}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              <div className="pt-4 mt-6 border-t border-black/10 flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono uppercase text-black/80">
                <button
                  type="button"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    setMobileSubMenu(null);
                    setMobileSearch("");
                    setAccountOpen(true);
                  }}
                >
                  MY ORDERS ({orders.length})
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    setMobileSubMenu(null);
                    setMobileSearch("");
                    setInquiryOpen(true);
                  }}
                  className="hover:underline"
                >
                  REQUEST QUOTE
                </button>
                {isStaff && (
                  <button
                    type="button"
                    onClick={openManagementConsole}
                    className="font-semibold text-black hover:underline uppercase"
                  >
                    OPEN CONSOLE →
                  </button>
                )}
              </div>
            </div>
          );
        })()}
      </header>

      {/* Status Notice Banner */}
      {(notice || error) && (
        <div className="fixed bottom-4 right-4 z-50 max-w-md rounded-[6px] border border-black/15 bg-white px-4 py-3 text-xs font-mono text-black shadow-none flex items-start gap-3 anim-toast-in">
          <div className="flex-1">
            {notice && <div className="text-[#246B34]">{notice}</div>}
            {error && <div className="text-[#C8161E]">[ERROR: {error}]</div>}
          </div>
          <button
            type="button"
            onClick={() => {
              setNotice("");
              setError("");
            }}
            aria-label="Dismiss notification"
            className="text-black/50 hover:text-black"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* STOREFRONT HOME SECTIONS (shown on initial /shop visit) */}
      {viewMode === "home" && (
        <>
          {/* Section 1: 1:1 Full-Bleed Headphone (1) Pro Hero */}
          <section className="relative w-full min-h-[100dvh] h-[100dvh] bg-black overflow-hidden flex items-end">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={OFFICIAL_MEDIA.heroHeadphone1Pro}
              alt="Headphone (1) Pro"
              className="absolute inset-0 w-full h-full object-cover"
            />
            <div
              className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/15 to-transparent pointer-events-none"
              aria-hidden="true"
            />

            <div className="relative z-10 w-full max-w-[1440px] mx-auto px-6 sm:px-8 pb-10 sm:pb-14">
              <div className="max-w-[580px] space-y-4">
                <div className="font-doto text-sm sm:text-base uppercase tracking-[0.08em] text-white/95">
                  HEADPHONE ( 1 ) PRO
                </div>
                <h1 className="font-ntype text-4xl sm:text-5xl lg:text-[48px] leading-[1.08] text-white">
                  Studio-level precision for our most advanced headphone ever.
                </h1>
                <button
                  type="button"
                  onClick={() => openQuickViewBySku("SKU-5")}
                  className="inline-flex items-center gap-3 rounded-[4px] bg-white text-black px-4 py-3 font-mono text-xs uppercase tracking-[0.06em] hover:bg-white/90 transition-colors"
                >
                  <span>DISCOVER</span>
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          </section>

          {/* Section 2: "Shop by category" — 4-Column Centered Grid */}
          <section className="py-20 sm:py-28 px-4">
            <div className="max-w-[1200px] mx-auto">
              <h2 className="font-ntype text-3xl sm:text-[42px] text-black text-center mb-10 sm:mb-12">
                Shop by category
              </h2>

              <div className="grid grid-cols-2 lg:grid-cols-4 gap-2 sm:gap-3">
                {SHOP_CATEGORIES.map((cat) => (
                  <button
                    key={cat.key}
                    type="button"
                    onClick={() => openCollection(cat.key, true)}
                    className="group text-left flex flex-col gap-3"
                  >
                    <div className="aspect-square w-full rounded-[8px] bg-[#ECECEC] overflow-hidden">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={cat.image}
                        alt={cat.label}
                        className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.02]"
                      />
                    </div>
                    <span className="inline-flex items-center gap-1.5 font-mono text-xs uppercase tracking-[0.04em] text-black underline underline-offset-4">
                      <span>{cat.label}</span>
                      <ChevronRight className="w-3.5 h-3.5" />
                    </span>
                  </button>
                ))}
              </div>
            </div>
          </section>

          {/* Section 3: "Make it yours." Staggered 3-Device Showcase */}
          <section className="py-16 sm:py-24 px-4 sm:px-8">
            <div className="max-w-[1360px] mx-auto">
              <h2 className="font-ntype text-3xl sm:text-[42px] text-black mb-8 sm:mb-10">
                Make it yours.
              </h2>

              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
                {/* Large Left Card: Headphone (a) */}
                <button
                  type="button"
                  onClick={() => openQuickViewBySku("SKU-13")}
                  className="lg:col-span-6 group text-left flex flex-col gap-3"
                >
                  <div className="aspect-[4/3] w-full rounded-[8px] bg-[#ECECEC] overflow-hidden">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={OFFICIAL_MEDIA.makeItYoursHeadphoneA}
                      alt="Headphone (a)"
                      className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.02]"
                    />
                  </div>
                  <span className="inline-flex items-center gap-1.5 font-mono text-xs uppercase tracking-[0.04em] text-black underline underline-offset-4">
                    <span>HEADPHONE (A)</span>
                    <ChevronRight className="w-3.5 h-3.5" />
                  </span>
                </button>

                {/* Right Stacked Pair: Phone (4a) Pro + Ear (3a) */}
                <div className="lg:col-span-6 grid grid-cols-1 gap-8">
                  <button
                    type="button"
                    onClick={() => openQuickViewBySku("SKU-1")}
                    className="group text-left flex flex-col gap-3"
                  >
                    <div className="aspect-[4/3] w-full rounded-[8px] bg-[#ECECEC] overflow-hidden">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={OFFICIAL_MEDIA.makeItYoursPhone4aPro}
                        alt="Phone (4a) Pro"
                        className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.02]"
                      />
                    </div>
                    <span className="inline-flex items-center gap-1.5 font-mono text-xs uppercase tracking-[0.04em] text-black underline underline-offset-4">
                      <span>PHONE (4A) PRO</span>
                      <ChevronRight className="w-3.5 h-3.5" />
                    </span>
                  </button>

                  <div className="grid grid-cols-1 sm:grid-cols-12">
                    <button
                      type="button"
                      onClick={() => openQuickViewBySku("SKU-6")}
                      className="sm:col-span-8 group text-left flex flex-col gap-3"
                    >
                      <div className="aspect-[4/3] w-full rounded-[8px] bg-[#ECECEC] overflow-hidden">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={OFFICIAL_MEDIA.makeItYoursEar3a}
                          alt="Ear (3a)"
                          className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.02]"
                        />
                      </div>
                      <span className="inline-flex items-center gap-1.5 font-mono text-xs uppercase tracking-[0.04em] text-black underline underline-offset-4">
                        <span>EAR (3A)</span>
                        <ChevronRight className="w-3.5 h-3.5" />
                      </span>
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </section>

          {/* Section 4: "Pack your sound" 50/50 CMF Speakers Split */}
          <section className="py-16 sm:py-24 px-4 sm:px-8">
            <div className="max-w-[1440px] mx-auto">
              <div className="mb-8 space-y-2">
                <h2 className="font-ntype text-3xl sm:text-[42px] text-black">
                  Pack your sound
                </h2>
                <p className="text-sm text-[#404040] max-w-xl">
                  Take the party everywhere with Custom EQs, 18 hours of play and next level water protection.
                </p>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="flex flex-col gap-3">
                  <button
                    type="button"
                    onClick={() => openQuickViewBySku("SKU-9")}
                    className="aspect-[4/3] w-full rounded-[8px] bg-[#ECECEC] overflow-hidden text-left"
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={OFFICIAL_MEDIA.cmfSpeakerMBanner}
                      alt="CMF Speaker M"
                      className="w-full h-full object-cover hover:scale-[1.02] transition-transform duration-300"
                    />
                  </button>
                  <div className="space-y-1.5">
                    <h3 className="font-ntype text-2xl text-black">CMF Speaker M</h3>
                    <p className="text-xs text-[#595959]">
                      Boosted with a two driver system for deeper bass and sharper vocals.
                    </p>
                    <button
                      type="button"
                      onClick={() => openQuickViewBySku("SKU-9")}
                      className="inline-flex items-center gap-1.5 font-mono text-xs uppercase text-black underline underline-offset-4 pt-1"
                    >
                      <span>DISCOVER</span>
                      <ChevronRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                <div className="flex flex-col gap-3">
                  <button
                    type="button"
                    onClick={() => openQuickViewBySku("SKU-11")}
                    className="aspect-[4/3] w-full rounded-[8px] bg-[#ECECEC] overflow-hidden text-left"
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={OFFICIAL_MEDIA.cmfSpeakerSBanner}
                      alt="CMF Speaker S"
                      className="w-full h-full object-cover hover:scale-[1.02] transition-transform duration-300"
                    />
                  </button>
                  <div className="space-y-1.5">
                    <h3 className="font-ntype text-2xl text-black">CMF Speaker S</h3>
                    <p className="text-xs text-[#595959]">
                      Compact form you can take everywhere.
                    </p>
                    <button
                      type="button"
                      onClick={() => openQuickViewBySku("SKU-11")}
                      className="inline-flex items-center gap-1.5 font-mono text-xs uppercase text-black underline underline-offset-4 pt-1"
                    >
                      <span>DISCOVER</span>
                      <ChevronRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </section>
        </>
      )}

      {/* Section 5: 1:1 nothing.tech Collection Toolbar & Product Grid */}
      <section
        id="collection-grid"
        style={
          viewMode === "collection"
            ? { paddingTop: "calc(var(--app-safe-top, 0px) + 128px)" }
            : undefined
        }
        className={viewMode === "collection" ? "pb-16" : "pt-12 pb-16"}
      >
        <div key={`${viewMode}-${activeCollection}`} className="max-w-[1440px] mx-auto anim-page-enter">
          <h1 className="font-doto text-4xl sm:text-5xl lg:text-[56px] uppercase tracking-[0.04em] text-black text-center px-4 mb-10 sm:mb-14">
            {COLLECTION_TITLES[activeCollection]}
          </h1>

          {/* Collection Sub-nav & Filter Trigger */}
          <div className="px-4 sm:px-6 pb-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
            <div className="flex items-center gap-4 sm:gap-6 overflow-x-auto flex-nowrap sm:flex-wrap touch-pan-x overscroll-x-contain pb-1 max-w-full">
              {COLLECTION_TABS.map((t) => {
                const active = activeCollection === t.key;
                return (
                  <button
                    key={t.key}
                    type="button"
                    onClick={() => {
                      setActiveCollection(t.key);
                      setSelectedColours([]);
                    }}
                    className={`shrink-0 whitespace-nowrap font-mono text-xs uppercase tracking-[0.04em] transition-colors ${
                      active
                        ? "text-black underline underline-offset-4"
                        : "text-[#737373] hover:text-black"
                    }`}
                  >
                    {t.label}
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              onClick={() => setFilterModalOpen(true)}
              className="inline-flex items-center gap-2 font-mono text-xs uppercase tracking-[0.04em] text-black hover:opacity-70"
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              <span>FILTER &amp; SORT</span>
              {(selectedColours.length > 0 || sortBy !== "featured") && (
                <span className="px-1.5 py-0.5 rounded-[2px] bg-black text-white text-[10px]">
                  {selectedColours.length + (sortBy !== "featured" ? 1 : 0)}
                </span>
              )}
            </button>
          </div>

          {/* Product Grid */}
          {loading && allProducts.length === 0 ? (
            <div className="py-24 text-center font-mono text-xs uppercase tracking-[0.08em] text-[#737373]">
              [LOADING HARDWARE CATALOG...]
            </div>
          ) : displayedProducts.length === 0 ? (
            <div className="mx-4 py-20 text-center rounded-[8px] bg-[#ECECEC] space-y-3">
              <div className="font-mono text-xs uppercase tracking-[0.08em] text-[#595959]">
                NO HARDWARE MATCHING ACTIVE FILTERS
              </div>
              <button
                type="button"
                onClick={() => {
                  setActiveCollection("ALL");
                  setSelectedColours([]);
                  setSortBy("featured");
                }}
                className="rounded-[4px] bg-black text-white px-4 py-2.5 font-mono text-xs uppercase"
              >
                CLEAR FILTERS
              </button>
            </div>
          ) : (
            <div
              className={`grid gap-2 px-2 ${
                gridColumns === 2
                  ? "grid-cols-1 md:grid-cols-2"
                  : "grid-cols-1 md:grid-cols-2 lg:grid-cols-3"
              }`}
            >
              {displayedProducts.map((p) => {
                const family = familyByBaseSku.get(p.sku) || [p];
                const finishOptions: Array<{ color: string; hex: string; variant: Product }> = [];
                const seenColors = new Set<string>();
                for (const v of family) {
                  const color = (v.attributes?.Color || "Standard").trim();
                  if (seenColors.has(color)) continue;
                  seenColors.add(color);
                  const hex = v.attributes?.ColorHex || getSwatches(v)[0] || "#1E232B";
                  finishOptions.push({ color, hex, variant: v });
                }
                const selectedIdx = Math.min(
                  activeSwatchBySku[p.sku] ?? 0,
                  Math.max(0, finishOptions.length - 1)
                );
                const activeVariant = finishOptions[selectedIdx]?.variant || p;
                const familyMinPrice = Math.min(...family.map((v) => v.price));
                const anyInStock = family.some((v) => Math.round(v.free_qty) > 0);

                return (
                  <article
                    key={p.sku}
                    onClick={() => {
                      setQuickViewProduct(activeVariant);
                      setQvQty(1);
                    }}
                    className="relative flex flex-col items-center rounded-[8px] bg-[#ECECEC] pt-6 pb-10 lg:pt-8 lg:pb-12 cursor-pointer group transition-transform duration-250 ease-[cubic-bezier(0.16,1,0.3,1)] hover:-translate-y-0.5"
                  >
                    <div className="w-full px-10 sm:px-12 lg:px-14 aspect-square flex items-center justify-center">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        key={activeVariant.sku}
                        src={activeVariant.image_url || p.image_url || OFFICIAL_MEDIA.categoryPhones}
                        alt={activeVariant.name}
                        loading="lazy"
                        className="w-full h-full object-contain transition-transform duration-300 group-hover:scale-[1.03] anim-fade-in"
                      />
                    </div>

                    <div className="mt-4 px-4 flex flex-col items-center text-center gap-2">
                      <h2 className="font-doto text-base sm:text-lg uppercase tracking-[0.04em] text-black">
                        {p.name}
                      </h2>

                      <div className="font-mono text-xs uppercase tracking-[0.04em] text-black tabular-nums">
                        {!anyInStock
                          ? "OUT OF STOCK"
                          : `FROM $${Math.round(Math.min(familyMinPrice, activeVariant.price))}`}
                      </div>

                      <div
                        className="flex items-center justify-center gap-2 pt-1.5"
                        onClick={(e) => e.stopPropagation()}
                      >
                        {finishOptions.map((opt, idx) => {
                          const isSelected = selectedIdx === idx;
                          return (
                            <button
                              key={`${p.sku}-${opt.color}`}
                              type="button"
                              title={opt.color}
                              aria-label={`Select ${opt.color} finish for ${p.name}`}
                              onClick={() =>
                                setActiveSwatchBySku((prev) => ({ ...prev, [p.sku]: idx }))
                              }
                              className="p-2 -m-1.5 rounded-full flex items-center justify-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--text-display)]"
                            >
                              <span
                                style={{ backgroundColor: opt.hex }}
                                className={`w-3.5 h-3.5 rounded-full ring-1 ring-black/15 transition-all block ${
                                  isSelected ? "outline outline-1 outline-offset-2 outline-[var(--text-display)]" : ""
                                }`}
                              />
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}

          <div ref={sentinelRef} className="py-4 text-center font-mono text-xs text-[#737373]">
            {loadingMore ? "[LOADING MORE PRODUCTS...]" : hasMore ? "" : ""}
          </div>
        </div>
      </section>

      {/* Section 6: "Why buy direct" 5-Column Guarantee Strip */}
      <section className="py-20 sm:py-24 px-4 sm:px-8">
        <div className="max-w-[1200px] mx-auto text-center space-y-12">
          <h2 className="font-ntype text-3xl sm:text-[42px] text-black">
            Why buy direct
          </h2>

          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-6">
            <div className="flex flex-col items-center gap-2.5">
              <Truck className="w-5 h-5 text-black" strokeWidth={1.5} />
              <span className="font-ntype text-base text-black">Free delivery</span>
            </div>
            <div className="flex flex-col items-center gap-2.5">
              <RotateCcw className="w-5 h-5 text-black" strokeWidth={1.5} />
              <span className="font-ntype text-base text-black">30-day returns</span>
            </div>
            <div className="flex flex-col items-center gap-2.5">
              <CreditCard className="w-5 h-5 text-black" strokeWidth={1.5} />
              <span className="font-ntype text-base text-black">Flexible payments</span>
            </div>
            <div className="flex flex-col items-center gap-2.5">
              <Tag className="w-5 h-5 text-black" strokeWidth={1.5} />
              <span className="font-ntype text-base text-black">Price match</span>
            </div>
            <div className="flex flex-col items-center gap-2.5 col-span-2 sm:col-span-1">
              <ShieldCheck className="w-5 h-5 text-black" strokeWidth={1.5} />
              <span className="font-ntype text-base text-black">Warranty included</span>
            </div>
          </div>
        </div>
      </section>

      {/* Section 7: 1:1 #000000 Full-Bleed Dot-Grid E-Commerce Footer */}
      <footer className="nothing-dot-canvas-dark text-white min-h-[75vh] px-4 sm:px-8 pt-20 pb-8 flex flex-col justify-between">
        <div className="max-w-[720px] mx-auto w-full flex flex-col items-center gap-12 my-auto py-8">
          <div className="flex flex-col items-center gap-2.5 text-center">
            {HEADER_LINKS.map((item) => (
              <button
                key={item.key}
                type="button"
                onClick={() => openCollection(item.key, true)}
                className="font-doto text-3xl sm:text-4xl lg:text-[44px] uppercase tracking-[0.04em] text-white hover:opacity-75 transition-opacity"
              >
                {item.label}
              </button>
            ))}
          </div>

          <div className="w-full max-w-xs space-y-1">
            <button
              type="button"
              onClick={() => setAccountOpen(true)}
              className="w-full h-12 px-4 rounded-[6px] bg-white/[0.06] hover:bg-white/[0.1] flex items-center justify-between font-mono text-xs uppercase text-white/90"
            >
              <span>MY ORDERS</span>
              <Package className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={() => setBagOpen(true)}
              className="w-full h-12 px-4 rounded-[6px] bg-white/[0.06] hover:bg-white/[0.1] flex items-center justify-between font-mono text-xs uppercase text-white/90"
            >
              <span>SHOPPING BAG</span>
              <ShoppingBag className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={() => setInquiryOpen(true)}
              className="w-full h-12 px-4 rounded-[6px] bg-white/[0.06] hover:bg-white/[0.1] flex items-center justify-between font-mono text-xs uppercase text-white/90"
            >
              <span>B2B / REQUEST QUOTE</span>
              <SlidersHorizontal className="w-4 h-4" />
            </button>

            <Link
              href={user ? "/account" : "/login?next=/"}
              className="w-full h-12 px-4 rounded-[6px] bg-white/[0.06] hover:bg-white/[0.1] flex items-center justify-between font-mono text-xs uppercase text-white/90"
            >
              <span>{user ? `ACCOUNT : ${user.name.toUpperCase()}` : "SIGN IN / ACCOUNT"}</span>
              <User className="w-4 h-4" />
            </Link>

            <div className="w-full h-12 px-4 rounded-[6px] bg-white/[0.06] flex items-center justify-between font-mono text-xs uppercase text-white/75">
              <span>STORE : UNITED STATES</span>
              <span>USD</span>
            </div>
          </div>
        </div>

        <div className="max-w-[1440px] mx-auto w-full pt-8 border-t border-white/10 flex flex-wrap items-center justify-between gap-4 font-mono text-[11px] uppercase tracking-[0.06em] text-white/60">
          <div className="flex flex-wrap items-center gap-5">
            <button type="button" onClick={openHome} className="hover:text-white">
              NOTHING STORE
            </button>
            <button type="button" onClick={() => openCollection("ALL", true)} className="hover:text-white">
              CATALOG
            </button>
            <button type="button" onClick={() => setAccountOpen(true)} className="hover:text-white">
              MY ORDERS
            </button>
            <button type="button" onClick={() => setInquiryOpen(true)} className="hover:text-white">
              REQUEST QUOTE
            </button>
          </div>
          <div className="flex items-center gap-5">
            <span>STOCKLY COMMERCE BACKEND</span>
            <span>30-DAY RETURNS</span>
          </div>
        </div>
      </footer>

      {/* 1:1 nothing.tech FILTER & SORT Modal */}
      {filterModalOpen &&
        typeof document !== "undefined" &&
        createPortal(
        <div
          className="fixed inset-0 z-[60] bg-black/50 flex items-center justify-center p-4 anim-fade-in"
          onClick={() => setFilterModalOpen(false)}
        >
          <div
            className="w-full max-w-[540px] rounded-[8px] bg-white text-black p-6 space-y-6 max-h-[90vh] overflow-y-auto anim-modal-in"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between pb-3 border-b border-black/15">
              <div className="inline-flex items-center gap-2 font-mono text-xs uppercase tracking-[0.06em]">
                <SlidersHorizontal className="w-4 h-4" />
                <span>FILTER BY</span>
              </div>
              <button
                type="button"
                aria-label="Close filter modal"
                onClick={() => setFilterModalOpen(false)}
                className="p-1 hover:opacity-60"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3">
              <div className="font-mono text-xs uppercase tracking-[0.06em] text-[#404040]">
                COLOUR
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                {availableColours.map(({ colour, count }) => {
                  const checked = selectedColours.includes(colour);
                  return (
                    <label
                      key={colour}
                      className="flex items-center gap-2.5 cursor-pointer font-mono text-xs uppercase text-black"
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() =>
                          setSelectedColours((prev) =>
                            checked ? prev.filter((c) => c !== colour) : [...prev, colour]
                          )
                        }
                        className="w-4 h-4 accent-black"
                      />
                      <span>
                        {colour} <span className="text-[#737373]">{count}</span>
                      </span>
                    </label>
                  );
                })}
              </div>
            </div>

            <div className="pt-4 border-t border-black/15 space-y-3">
              <div className="font-mono text-xs uppercase tracking-[0.06em] text-[#404040]">
                SORT BY PRICE
              </div>
              <div className="space-y-2">
                {[
                  { key: "featured" as const, label: "FEATURED" },
                  { key: "price_asc" as const, label: "LOW TO HIGH" },
                  { key: "price_desc" as const, label: "HIGH TO LOW" },
                ].map((opt) => (
                  <label
                    key={opt.key}
                    className="flex items-center gap-2.5 cursor-pointer font-mono text-xs uppercase text-black"
                  >
                    <input
                      type="radio"
                      name="shop-sort"
                      checked={sortBy === opt.key}
                      onChange={() => setSortBy(opt.key)}
                      className="w-4 h-4 accent-black"
                    />
                    <span>{opt.label}</span>
                  </label>
                ))}
              </div>
            </div>

            <div className="pt-4 border-t border-black/15 flex items-center justify-between">
              <span className="font-mono text-xs uppercase tracking-[0.06em] text-[#404040]">
                PRODUCT VIEW
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setGridColumns(3)}
                  aria-label="3-column grid view"
                  className={`px-2.5 py-1 rounded-[4px] font-mono text-[11px] uppercase border ${
                    gridColumns === 3 ? "bg-black text-white border-black" : "border-black/20 text-[#595959]"
                  }`}
                >
                  3 COL
                </button>
                <button
                  type="button"
                  onClick={() => setGridColumns(2)}
                  aria-label="2-column grid view"
                  className={`px-2.5 py-1 rounded-[4px] font-mono text-[11px] uppercase border ${
                    gridColumns === 2 ? "bg-black text-white border-black" : "border-black/20 text-[#595959]"
                  }`}
                >
                  2 COL
                </button>
              </div>
            </div>

            <div className="space-y-2.5 pt-2">
              <button
                type="button"
                onClick={() => setFilterModalOpen(false)}
                className="w-full h-12 rounded-[4px] bg-black text-white font-mono text-xs uppercase tracking-[0.06em] hover:bg-black/90"
              >
                APPLY FILTERS &amp; CLOSE
              </button>
              <button
                type="button"
                onClick={() => {
                  setSelectedColours([]);
                  setSortBy("featured");
                  setGridColumns(3);
                }}
                className="w-full py-1.5 font-mono text-xs uppercase text-[#737373] hover:text-black"
              >
                CLEAR FILTERS
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}

      {/* Product Quick-View & Buy Drawer */}
      <SlideDrawer
        open={Boolean(quickViewProduct)}
        onClose={() => setQuickViewProduct(null)}
        title={quickViewProduct?.name || ""}
        subtitle={`${quickViewProduct?.sku || ""} · ${quickViewProduct?.category_name || ""}`}
        footer={
          quickViewProduct && (
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    aria-label="Decrease quantity"
                    onClick={() => setQvQty((q) => Math.max(1, q - 1))}
                    className="h-9 w-9 rounded-[4px] border border-[var(--border-visible)] flex items-center justify-center"
                  >
                    <Minus className="w-3.5 h-3.5" />
                  </button>
                  <span className="w-8 text-center font-mono text-sm tabular-nums">{qvQty}</span>
                  <button
                    type="button"
                    aria-label="Increase quantity"
                    onClick={() =>
                      setQvQty((q) => Math.min(Math.max(1, Math.round(quickViewProduct.free_qty)), q + 1))
                    }
                    className="h-9 w-9 rounded-[4px] border border-[var(--border-visible)] flex items-center justify-center"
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
                className="w-full h-12 rounded-[4px] bg-black text-white font-mono text-xs uppercase tracking-[0.06em] flex items-center justify-center gap-2 disabled:opacity-40 hover:bg-black/90"
              >
                <span>
                  {Math.round(quickViewProduct.free_qty) <= 0
                    ? "OUT OF STOCK"
                    : `ADD TO BAG — $${((qvPriceEval?.unit_price ?? quickViewProduct.price) * qvQty).toFixed(2)}`}
                </span>
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          )
        }
      >
        {quickViewProduct && (() => {
          const baseSku = quickViewProduct.attributes?.ParentSKU || quickViewProduct.sku;
          const qvFamily = familyByBaseSku.get(baseSku) || [quickViewProduct];
          const uniqueFinishes: Array<{ color: string; hex: string }> = [];
          const seenFinish = new Set<string>();
          for (const v of qvFamily) {
            const c = (v.attributes?.Color || "").trim();
            if (!c || seenFinish.has(c)) continue;
            seenFinish.add(c);
            uniqueFinishes.push({
              color: c,
              hex: v.attributes?.ColorHex || getSwatches(v)[0] || "#1E232B",
            });
          }
          const uniqueCapacities = Array.from(
            new Set(qvFamily.map((v) => (v.attributes?.Capacity || "").trim()).filter(Boolean))
          );
          const uniquePlugs = Array.from(
            new Set(qvFamily.map((v) => (v.attributes?.Plug || "").trim()).filter(Boolean))
          );
          const activeColor = (quickViewProduct.attributes?.Color || "").trim();
          const activeCap = (quickViewProduct.attributes?.Capacity || "").trim();
          const activePlug = (quickViewProduct.attributes?.Plug || "").trim();

          const selectFinish = (color: string) => {
            const exact =
              qvFamily.find(
                (v) =>
                  (v.attributes?.Color || "").trim() === color &&
                  (!activeCap || (v.attributes?.Capacity || "").trim() === activeCap) &&
                  (!activePlug || (v.attributes?.Plug || "").trim() === activePlug)
              ) || qvFamily.find((v) => (v.attributes?.Color || "").trim() === color);
            if (exact) {
              setQuickViewProduct(exact);
              setQvQty(1);
            }
          };

          const selectCapacity = (cap: string) => {
            const exact =
              qvFamily.find(
                (v) =>
                  (v.attributes?.Capacity || "").trim() === cap &&
                  (v.attributes?.Color || "").trim() === activeColor
              ) || qvFamily.find((v) => (v.attributes?.Capacity || "").trim() === cap);
            if (exact) {
              setQuickViewProduct(exact);
              setQvQty(1);
            }
          };

          const selectPlug = (plug: string) => {
            const exact =
              qvFamily.find(
                (v) =>
                  (v.attributes?.Plug || "").trim() === plug &&
                  (v.attributes?.Color || "").trim() === activeColor
              ) || qvFamily.find((v) => (v.attributes?.Plug || "").trim() === plug);
            if (exact) {
              setQuickViewProduct(exact);
              setQvQty(1);
            }
          };

          return (
            <div className="space-y-5">
              <div className="aspect-square w-full rounded-[8px] bg-[#ECECEC] overflow-hidden flex items-center justify-center p-6">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  key={quickViewProduct.sku}
                  src={quickViewProduct.image_url || OFFICIAL_MEDIA.categoryPhones}
                  alt={quickViewProduct.name}
                  className="w-full h-full object-contain anim-fade-in"
                />
              </div>

              <div className="flex items-center justify-between text-xs font-mono">
                <span className="text-[var(--text-secondary)]">
                  AVAILABLE: {Math.round(quickViewProduct.free_qty)} UNITS
                </span>
                {quickViewProduct.old_price > quickViewProduct.price && (
                  <span className="line-through text-[var(--text-disabled)]">
                    MSRP ${quickViewProduct.old_price.toFixed(2)}
                  </span>
                )}
              </div>

              {/* Real Variant Selectors */}
              {uniqueFinishes.length > 1 && (
                <div className="space-y-2">
                  <div className="label-tech">
                    Finish — <span className="text-[var(--text-display)]">{activeColor}</span>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {uniqueFinishes.map((f) => {
                      const active = f.color === activeColor;
                      return (
                        <button
                          key={f.color}
                          type="button"
                          onClick={() => selectFinish(f.color)}
                          className={`h-9 px-3 rounded-[4px] border font-mono text-[11px] uppercase tracking-[0.04em] inline-flex items-center gap-2 transition-all duration-150 ${
                            active
                              ? "border-black bg-black text-white"
                              : "border-[var(--border-visible)] bg-[var(--surface)] text-[var(--text-primary)] hover:border-black"
                          }`}
                        >
                          <span
                            className="w-3 h-3 rounded-full border border-black/20 shrink-0"
                            style={{ backgroundColor: f.hex }}
                          />
                          <span>{f.color}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {uniqueCapacities.length > 1 && (
                <div className="space-y-2">
                  <div className="label-tech">Storage &amp; RAM</div>
                  <div className="flex flex-wrap gap-2">
                    {uniqueCapacities.map((cap) => {
                      const active = cap === activeCap;
                      return (
                        <button
                          key={cap}
                          type="button"
                          onClick={() => selectCapacity(cap)}
                          className={`h-9 px-3.5 rounded-[4px] border font-mono text-[11px] uppercase tracking-[0.04em] transition-all duration-150 ${
                            active
                              ? "border-black bg-black text-white"
                              : "border-[var(--border-visible)] bg-[var(--surface)] text-[var(--text-primary)] hover:border-black"
                          }`}
                        >
                          {cap}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {uniquePlugs.length > 1 && (
                <div className="space-y-2">
                  <div className="label-tech">Plug / Region</div>
                  <div className="flex flex-wrap gap-2">
                    {uniquePlugs.map((plug) => {
                      const active = plug === activePlug;
                      return (
                        <button
                          key={plug}
                          type="button"
                          onClick={() => selectPlug(plug)}
                          className={`h-9 px-3.5 rounded-[4px] border font-mono text-[11px] uppercase tracking-[0.04em] transition-all duration-150 ${
                            active
                              ? "border-black bg-black text-white"
                              : "border-[var(--border-visible)] bg-[var(--surface)] text-[var(--text-primary)] hover:border-black"
                          }`}
                        >
                          {plug}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              <p className="text-sm text-[var(--text-secondary)] leading-relaxed">
                {quickViewProduct.description}
              </p>

              <div className="space-y-2">
                <div className="label-tech">Specifications</div>
                <dl className="divide-y divide-[var(--border)] border-y border-[var(--border)]">
                  {Object.entries(quickViewProduct.attributes || {})
                    .filter(([k]) => k !== "Swatches" && k !== "ColorHex" && k !== "ParentSKU")
                    .map(([k, v]) => (
                      <div key={k} className="py-2.5 flex items-center justify-between gap-4">
                        <dt className="text-[11px] font-mono uppercase text-[var(--text-secondary)]">
                          {k}
                        </dt>
                        <dd className="text-xs font-mono font-bold text-[var(--text-display)] text-right">
                          {v}
                        </dd>
                      </div>
                    ))}
                  {Boolean(quickViewProduct.weight) && (
                    <div className="py-2.5 flex items-center justify-between gap-4">
                      <dt className="text-[11px] font-mono uppercase text-[var(--text-secondary)]">
                        Weight
                      </dt>
                      <dd className="text-xs font-mono font-bold text-[var(--text-display)] text-right">
                        {Math.round(quickViewProduct.weight! * 1000)}g
                      </dd>
                    </div>
                  )}
                </dl>
              </div>
            </div>
          );
        })()}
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
              <span className="text-[var(--text-secondary)]">ESTIMATED TOTAL</span>
              <span className="font-doto text-2xl font-bold tabular-nums text-[var(--text-display)]">
                ${bagSubtotal.toFixed(2)}
              </span>
            </div>

            <div className="space-y-1.5">
              <div className="text-[10px] font-mono uppercase tracking-[0.08em] text-[var(--text-secondary)]">
                Payment Method (Order confirmed after settlement)
              </div>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setPaymentMethod("cutluy")}
                  className={`h-10 px-2.5 rounded-[4px] border text-[11px] font-mono uppercase flex items-center justify-center gap-1.5 transition-colors ${
                    paymentMethod === "cutluy"
                      ? "bg-black text-white border-black"
                      : "border-[var(--border-visible)] text-[var(--text-primary)] hover:border-black"
                  }`}
                >
                  <QrCode className="w-3.5 h-3.5" />
                  CutLuy KHQR
                </button>
                <button
                  type="button"
                  onClick={() => setPaymentMethod("stripe")}
                  className={`h-10 px-2.5 rounded-[4px] border text-[11px] font-mono uppercase flex items-center justify-center gap-1.5 transition-colors ${
                    paymentMethod === "stripe"
                      ? "bg-black text-white border-black"
                      : "border-[var(--border-visible)] text-[var(--text-primary)] hover:border-black"
                  }`}
                >
                  <CreditCard className="w-3.5 h-3.5" />
                  Stripe Sandbox
                </button>
              </div>
            </div>

            <button
              type="button"
              disabled={busy || bag.length === 0}
              onClick={checkoutBag}
              className="w-full h-12 rounded-[4px] bg-black text-white font-mono text-xs uppercase tracking-[0.06em] flex items-center justify-center gap-2 disabled:opacity-40"
            >
              <span>
                {busy
                  ? "CREATING PAYMENT..."
                  : !user
                  ? "SIGN IN TO CHECKOUT"
                  : paymentMethod === "stripe"
                  ? "PAY WITH STRIPE (SANDBOX)"
                  : "PAY WITH CUTLUY KHQR (USD)"}
              </span>
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        }
      >
        {bag.length === 0 ? (
          <div className="py-12 text-center font-mono text-xs uppercase text-[var(--text-secondary)]">
            [BAG IS EMPTY]
          </div>
        ) : (
          <div className="divide-y divide-[var(--border)]">
            {bag.map((item) => (
              <div key={item.sku} className="py-3.5 flex items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-12 h-12 rounded-[6px] bg-[#ECECEC] p-1 shrink-0 flex items-center justify-center">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={item.imageUrl || OFFICIAL_MEDIA.categoryPhones}
                      alt={item.name}
                      className="w-full h-full object-contain"
                    />
                  </div>
                  <div className="min-w-0">
                    <div className="font-doto text-sm uppercase text-[var(--text-display)] truncate">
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
                    aria-label="Decrease bag quantity"
                    onClick={() => updateBagQty(item.sku, -1)}
                    className="h-8 w-8 rounded-[4px] border border-[var(--border-visible)] flex items-center justify-center"
                  >
                    <Minus className="w-3.5 h-3.5" />
                  </button>
                  <span className="w-6 text-center font-mono text-xs tabular-nums">{item.quantity}</span>
                  <button
                    type="button"
                    aria-label="Increase bag quantity"
                    onClick={() => updateBagQty(item.sku, 1)}
                    className="h-8 w-8 rounded-[4px] border border-[var(--border-visible)] flex items-center justify-center"
                  >
                    <Plus className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    aria-label="Remove bag item"
                    onClick={() => updateBagQty(item.sku, -item.quantity)}
                    className="h-8 w-8 rounded-[4px] border border-[var(--border)] text-[var(--accent)] flex items-center justify-center ml-1"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </SlideDrawer>

      {/* Customer Account & My Orders Drawer */}
      <SlideDrawer
        open={accountOpen}
        onClose={() => setAccountOpen(false)}
        title={user ? `${user.name} · Orders` : "Account & Orders"}
        subtitle={user ? user.email : "Sign in to view orders and checkout"}
      >
        {!authLoaded ? (
          <div className="py-8 text-center font-mono text-xs text-[var(--text-secondary)]">
            [CHECKING SESSION...]
          </div>
        ) : !user ? (
          <div className="space-y-3 py-4">
            <p className="text-sm text-[var(--text-secondary)] leading-relaxed">
              Sign in with Email or Telegram to track hardware orders, view real-time warehouse dispatch, and cancel pending shipments.
            </p>
            <Link
              href="/login?next=/"
              className="w-full h-12 rounded-[4px] bg-black text-white font-mono text-xs uppercase tracking-[0.06em] flex items-center justify-center gap-2"
            >
              <span>SIGN IN / TELEGRAM</span>
              <ChevronRight className="w-4 h-4" />
            </Link>
            <Link
              href="/register"
              className="w-full h-11 rounded-[4px] border border-[var(--border-visible)] text-[var(--text-display)] font-mono text-xs uppercase tracking-[0.06em] flex items-center justify-center hover:border-[var(--text-display)] transition-colors"
            >
              Create Customer Account →
            </Link>
          </div>
        ) : (
          <div className="space-y-5">
            <div className="space-y-3 pb-3 border-b border-[var(--border)]">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <StatusBadge value={user.role} />
                  <Link href="/account" className="font-mono text-xs underline text-[var(--text-secondary)]">
                    Account Settings
                  </Link>
                </div>
                <button
                  type="button"
                  onClick={handleLogout}
                  className="inline-flex items-center gap-1.5 font-mono text-xs uppercase text-[var(--accent)]"
                >
                  <LogOut className="w-3.5 h-3.5" /> Sign Out
                </button>
              </div>
              {isStaff && (
                <button
                  type="button"
                  onClick={openManagementConsole}
                  className="w-full h-11 px-4 rounded-[6px] bg-[var(--surface-invert)] text-[var(--text-on-invert)] font-mono text-xs uppercase tracking-[0.06em] flex items-center justify-between gap-2 hover:opacity-90 transition-opacity"
                >
                  <span className="inline-flex items-center gap-2">
                    <LayoutDashboard className="w-4 h-4" />
                    <span>Open Management Console</span>
                  </span>
                  <ChevronRight className="w-4 h-4" />
                </button>
              )}
            </div>

            {orders.length === 0 ? (
              <div className="py-10 text-center font-mono text-xs uppercase text-[var(--text-secondary)]">
                [NO ORDERS YET]
              </div>
            ) : (
              <div className="divide-y divide-[var(--border)]">
                {orders.map((o) => (
                  <div key={o.name} className="py-3.5 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono font-bold text-sm text-[var(--text-display)]">
                        {o.name}
                      </span>
                      <span className="font-mono font-bold text-sm tabular-nums text-[var(--text-display)]">
                        ${o.amount_total.toFixed(2)}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <StatusBadge value={o.state} />
                      <StatusBadge value={o.delivery_status} />
                      {o.payment_state && o.payment_state !== "paid" && o.state !== "cancel" && (
                        <StatusBadge value={`payment:${o.payment_state}`} />
                      )}
                    </div>
                    <div className="text-xs font-mono text-[var(--text-secondary)]">
                      {(o.lines || [])
                        .map((l) => `${l.product_name} x${l.product_uom_qty}`)
                        .join(" · ")}
                    </div>
                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      {o.state !== "cancel" && o.payment_state !== "paid" && (
                        <>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => initiateOrderPayment(o.name, "cutluy", o.amount_total)}
                            className="h-9 px-3 rounded-[4px] bg-black text-white font-mono text-[11px] uppercase inline-flex items-center gap-1.5"
                          >
                            <QrCode className="w-3.5 h-3.5" />
                            Pay KHQR
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => initiateOrderPayment(o.name, "stripe", o.amount_total)}
                            className="h-9 px-3 rounded-[4px] border border-[var(--border-visible)] text-[var(--text-display)] font-mono text-[11px] uppercase inline-flex items-center gap-1.5 hover:border-black"
                          >
                            <CreditCard className="w-3.5 h-3.5" />
                            Pay Card
                          </button>
                        </>
                      )}
                      {o.state !== "cancel" &&
                        o.delivery_status !== "delivered" &&
                        o.delivery_status !== "full" && (
                          <button
                            type="button"
                            onClick={() => setCancelTarget(o)}
                            className="h-9 px-3 rounded-[4px] border border-[var(--accent)] text-[var(--accent)] font-mono text-[11px] uppercase"
                          >
                            Cancel Order
                          </button>
                        )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </SlideDrawer>

      {/* Self-Service Order Cancellation Drawer */}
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
              className="h-11 rounded-[4px] border border-[var(--border-visible)] font-mono text-xs uppercase"
            >
              KEEP ORDER
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={confirmCancelOrder}
              className="h-11 rounded-[4px] bg-[var(--accent)] text-white font-mono text-xs uppercase"
            >
              {busy ? "CANCELLING..." : "CONFIRM CANCEL"}
            </button>
          </div>
        }
      >
        <div className="text-sm text-[var(--text-secondary)] leading-relaxed">
          Cancelling order <span className="font-mono text-[var(--text-display)]">{cancelTarget?.name}</span>{" "}
          voids the reservation and returns all stock units back to warehouse availability.
        </div>
      </SlideDrawer>

      {/* CutLuy KHQR Payment Verification Modal */}
      {cutluyModal &&
        typeof document !== "undefined" &&
        createPortal(
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="CutLuy KHQR Payment"
        >
          <div
            className="fixed inset-0 bg-black/60 backdrop-blur-xs touch-none"
            onClick={() => setCutluyModal(null)}
          />
          <div
            data-scroll-lock-allow="true"
            className="relative z-10 w-full max-w-sm rounded-[12px] border border-[var(--border-visible)] bg-[var(--surface)] p-6 space-y-4 text-center overscroll-contain max-h-[90vh] overflow-y-auto"
          >
            <div className="flex items-start justify-between gap-2 text-left">
              <div>
                <div className="label-tech">CutLuy KHQR · USD</div>
                <h2 className="font-doto text-xl font-bold text-[var(--text-display)]">
                  Order {cutluyModal.orderName}
                </h2>
              </div>
              <button
                type="button"
                aria-label="Close payment modal"
                onClick={() => setCutluyModal(null)}
                className="h-8 w-8 rounded-full border border-[var(--border)] flex items-center justify-center"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="font-doto text-3xl font-bold tabular-nums text-[var(--text-display)]">
              ${Number(cutluyModal.amount).toFixed(2)} USD
            </div>

            {cutluyModal.paid ? (
              <div className="p-4 rounded-[8px] border border-[var(--success)]/40 bg-[var(--success)]/10 text-xs font-mono text-[var(--success)] space-y-2">
                <div className="font-bold uppercase">Payment Received &amp; Order Confirmed</div>
                <div>Warehouse inventory has been reserved for {cutluyModal.orderName}.</div>
              </div>
            ) : (
              <>
                {cutluyModal.qrDataUrl && (
                  <div className="mx-auto w-fit p-3 rounded-[10px] bg-white border border-black/10">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={cutluyModal.qrDataUrl}
                      alt="CutLuy KHQR Code"
                      className="w-52 h-52 object-contain"
                    />
                  </div>
                )}

                <div className="px-3 py-2 rounded-[6px] border border-[var(--border)] bg-[var(--surface-raised)] text-xs font-mono text-[var(--text-primary)] flex items-center justify-center gap-2">
                  {cutluyModal.status === "scanned" ? (
                    <span>QR scanned in banking app — awaiting transfer confirmation</span>
                  ) : (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      <span>Status: {cutluyModal.status.toUpperCase()} — waiting for payment</span>
                    </>
                  )}
                </div>

                <div className="space-y-2 pt-1">
                  <button
                    type="button"
                    disabled={checkingPayment}
                    onClick={verifyCutLuyManual}
                    className="w-full h-11 rounded-[4px] bg-[var(--surface-invert)] text-[var(--text-on-invert)] font-mono text-xs uppercase tracking-[0.06em] inline-flex items-center justify-center gap-2 hover:opacity-90"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${checkingPayment ? "animate-spin" : ""}`} />
                    {checkingPayment ? "CHECKING..." : "VERIFY PAYMENT STATUS"}
                  </button>
                  {cutluyModal.checkoutUrl && (
                    <a
                      href={cutluyModal.checkoutUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="w-full h-10 rounded-[4px] border border-[var(--border-visible)] font-mono text-xs uppercase inline-flex items-center justify-center gap-1.5 text-[var(--text-display)]"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      Open CutLuy Checkout
                    </a>
                  )}
                </div>
              </>
            )}
          </div>
        </div>,
        document.body
      )}

      {/* In-App Stripe Sandbox Payment Element Modal (works inside Telegram Mini App) */}
      {stripeModal && (
        <StripePaymentModal
          modal={stripeModal}
          onClose={() => setStripeModal(null)}
          onPaid={async (orderName) => {
            checkoutIdemRef.current = null;
            setBag([]);
            api.clearCart().catch(() => {});
            setNotice(`[PAID & CONFIRMED] Stripe Sandbox payment verified for ${orderName} and stock reserved.`);
            await Promise.all([fetchShopPage(1, false), loadAccountAndOrders()]);
          }}
        />
      )}

      {inquiryOpen && <InquiryModal open={inquiryOpen} onClose={() => setInquiryOpen(false)} />}

      {/* Unused lucide check guard */}
      <span className="sr-only" aria-hidden="true">
        <Check className="w-0 h-0" />
      </span>
    </div>
  );
}
