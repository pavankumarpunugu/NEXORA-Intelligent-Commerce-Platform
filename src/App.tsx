import { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  Check,
  ChevronLeft,
  ChevronRight,
  Eye,
  Heart,
  MapPin,
  Scale,
  Search,
  ShoppingBag,
  SlidersHorizontal,
  Star,
  User,
  X,
} from 'lucide-react';
import {
  CATEGORIES,
  CATEGORY_THUMBS,
  HERO_IMAGE_URL,
  INITIAL_COUPONS,
  INITIAL_PRODUCTS,
  INITIAL_REVIEWS,
} from './data/catalog';
import type {
  ActiveRoute,
  AuthUser,
  CartItem,
  CategorySlug,
  Coupon,
  InfoPageKey,
  Product,
  ProductQuestion,
  Review,
} from './types';
import { apiRequest, setAuthToken } from './api/client';
import { formatINR } from './utils/commerce';
import { BrandMark, ProductVisual } from './components/BrandMark';
import { CartDrawer } from './components/CartDrawer';
import { ProductDetailView } from './components/ProductDetailView';
import { CheckoutView } from './components/CheckoutView';
import { AdminDashboard } from './components/AdminDashboard';
import { SupportPages } from './components/SupportPages';
import { CompareModal } from './components/CompareModal';
import { QuickViewModal } from './components/QuickViewModal';
import { AuthView } from './components/AuthView';
import { AccountDashboard } from './components/AccountDashboard';

const STORAGE_KEY = 'nexora_preview_state_v2';

const INITIAL_QUESTIONS: ProductQuestion[] = [
  {
    id: 'q-1',
    productId: 'p-1',
    question: 'Does this include an official India warranty and GST invoice?',
    answer: 'Yes, all flagship electronics ship with 1 year official warranty and a demo GST breakdown.',
    author: 'Nikhil S.',
    date: '2026-12-10',
  },
];

function discPct(price: number, original: number): number {
  return original > price ? Math.round(((original - price) / original) * 100) : 0;
}

export default function App() {
  const [route, setRoute] = useState<ActiveRoute>('home');
  const [infoPage, setInfoPage] = useState<InfoPageKey>('about');
  const [bannerVisible, setBannerVisible] = useState(true);
  const [slideIdx, setSlideIdx] = useState(0);
  const [previousSlideIdx, setPreviousSlideIdx] = useState<number | null>(null);

  const [products, setProducts] = useState<Product[]>(INITIAL_PRODUCTS);
  const [reviews, setReviews] = useState<Review[]>(INITIAL_REVIEWS);
  const [questions, setQuestions] = useState<ProductQuestion[]>(INITIAL_QUESTIONS);
  const [coupons, setCoupons] = useState<Coupon[]>(INITIAL_COUPONS);
  const [currentUser, setCurrentUser] = useState<AuthUser | null>(null);
  const [needsAdminSetup, setNeedsAdminSetup] = useState(false);
  const [intendedRoute, setIntendedRoute] = useState<ActiveRoute | null>(null);
  const [authNotice, setAuthNotice] = useState<string | null>(null);
  const [cart, setCart] = useState<CartItem[]>(() => {
    try {
      const saved = localStorage.getItem(`${STORAGE_KEY}_cart`);
      return saved ? JSON.parse(saved) : [];
    } catch { return []; }
  });
  const [savedForLater, setSavedForLater] = useState<CartItem[]>(() => {
    try {
      const saved = localStorage.getItem(`${STORAGE_KEY}_later`);
      return saved ? JSON.parse(saved) : [];
    } catch { return []; }
  });
  const [wishlist, setWishlist] = useState<string[]>(() => {
    try {
      const saved = localStorage.getItem(`${STORAGE_KEY}_wish`);
      return saved ? JSON.parse(saved) : [];
    } catch { return []; }
  });
  const [compareIds, setCompareIds] = useState<string[]>([]);
  const [compareOpen, setCompareOpen] = useState(false);
  const [quickViewProduct, setQuickViewProduct] = useState<Product | null>(null);
  const [pincode, setPincode] = useState('560038');

  const [selectedProductId, setSelectedProductId] = useState<string>('p-1');
  const [cartOpen, setCartOpen] = useState(false);
  const [appliedCoupon, setAppliedCoupon] = useState('');
  const [searchFocused, setSearchFocused] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchHistory, setSearchHistory] = useState<string[]>(['iPhone', 'Sony', 'Nike']);

  // Multi-filter state
  const [selectedCategory, setSelectedCategory] = useState<CategorySlug | 'all'>('all');
  const [selectedCollection, setSelectedCollection] = useState<'all' | 'deals' | 'new' | 'bestsellers'>('all');
  const [selectedBrands, setSelectedBrands] = useState<string[]>([]);
  const [maxPrice, setMaxPrice] = useState<number>(210000);
  const [minDiscount, setMinDiscount] = useState<number>(0);
  const [minRating, setMinRating] = useState<number>(0);
  const [inStockOnly, setInStockOnly] = useState(false);
  const [sortBy, setSortBy] = useState<'featured' | 'price_asc' | 'price_desc' | 'discount' | 'rating'>('featured');
  const [page, setPage] = useState(1);
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);

  // Newsletter
  const [newsletterEmail, setNewsletterEmail] = useState('');
  const [newsletterDone, setNewsletterDone] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const loadCatalogFromServer = async () => {
    try {
      const data = await apiRequest<{
        products: Product[];
        coupons: Coupon[];
        reviews: Review[];
        questions: ProductQuestion[];
      }>('/api/catalog/bootstrap');
      if (data.products?.length) setProducts(data.products);
      if (data.coupons) setCoupons(data.coupons);
      if (data.reviews) setReviews(data.reviews);
      if (data.questions) setQuestions(data.questions);
    } catch {
      // Initial static catalog remains visible while server initializes
    }
  };

  useEffect(() => {
    loadCatalogFromServer();
    apiRequest<{ needsAdminSetup: boolean }>('/api/auth/setup-status')
      .then((s) => setNeedsAdminSetup(Boolean(s.needsAdminSetup)))
      .catch(() => {});
  }, []);

  useEffect(() => {
    try { localStorage.setItem(`${STORAGE_KEY}_cart`, JSON.stringify(cart)); } catch {}
  }, [cart]);
  useEffect(() => {
    try { localStorage.setItem(`${STORAGE_KEY}_later`, JSON.stringify(savedForLater)); } catch {}
  }, [savedForLater]);
  useEffect(() => {
    try { localStorage.setItem(`${STORAGE_KEY}_wish`, JSON.stringify(wishlist)); } catch {}
  }, [wishlist]);

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 2600);
  };

  const navigateProtected = (target: 'account' | 'admin') => {
    if (!currentUser) {
      setIntendedRoute(target);
      setAuthNotice(target === 'admin' ? 'Sign in with an Administrator or Super Administrator account to access the Admin Console.' : 'Please sign in to access your customer account.');
      setRoute('login');
      return;
    }
    if (target === 'admin' && currentUser.role === 'CUSTOMER') {
      showToast('Access denied: administrator privileges required.');
      return;
    }
    setAuthNotice(null);
    setRoute(target);
  };

  const handleAuthSuccess = async (user: AuthUser, token: string) => {
    setAuthToken(token);
    setCurrentUser(user);
    setAuthNotice(null);
    // Sync server wishlist
    try {
      const wl = await apiRequest<{ productIds: string[] }>('/api/account/wishlist');
      setWishlist((prev) => Array.from(new Set([...prev, ...wl.productIds])));
    } catch {}
    if (intendedRoute === 'checkout') {
      setRoute('checkout');
    } else if (intendedRoute === 'admin' && (user.role === 'ADMIN' || user.role === 'SUPER_ADMIN')) {
      setRoute('admin');
    } else if (intendedRoute === 'account') {
      setRoute('account');
    } else if (user.role === 'ADMIN' || user.role === 'SUPER_ADMIN') {
      setRoute('admin');
    } else {
      setRoute('account');
    }
    setIntendedRoute(null);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleLogout = async () => {
    try { await apiRequest('/api/auth/logout', { method: 'POST' }); } catch {}
    setAuthToken(null);
    setCurrentUser(null);
    setRoute('home');
    showToast('Signed out securely.');
  };

  const cartCount = cart.reduce((s, i) => s + i.quantity, 0);
  const allBrands = useMemo(() => Array.from(new Set(products.map((p) => p.brand))).sort(), [products]);

  const heroSlides = [
    {
      kicker: 'Flagship Collection',
      title: 'Everyday essentials, engineered with restraint.',
      subtitle: '11 studio-photographed flagships and 42 curated SKUs with compare, EMI estimator, exchange quotes, and save-for-later.',
      cta: 'Explore Catalog',
      cat: 'all' as const,
      image: HERO_IMAGE_URL,
      crop: 'object-right',
    },
    {
      kicker: 'Mobile & Computing',
      title: 'Titanium flagships built for speed and optics.',
      subtitle: 'Compare specs side-by-side, check pincode delivery, and estimate demo trade-in value.',
      cta: 'Shop Mobiles',
      cat: 'smartphones' as const,
      image: '/src/assets/images/product_galaxy_s25_ultra_1798261045471.jpg',
      crop: 'object-center',
    },
  ];

  const activeSlide = heroSlides[slideIdx];

  const goToSlide = (nextIndex: number) => {
    if (nextIndex === slideIdx) return;
    setPreviousSlideIdx(slideIdx);
    setSlideIdx(nextIndex);
  };

  // Keep the outgoing slide underneath the incoming slide during the crossfade.
  useEffect(() => {
    if (previousSlideIdx === null) return;
    const cleanup = window.setTimeout(() => setPreviousSlideIdx(null), 900);
    return () => window.clearTimeout(cleanup);
  }, [previousSlideIdx, slideIdx]);

  // Automatically advance the home-page hero carousel every five seconds.
  useEffect(() => {
    if (route !== 'home' || heroSlides.length < 2) return;
    const timer = window.setInterval(() => {
      setPreviousSlideIdx(slideIdx);
      setSlideIdx((current) => (current + 1) % heroSlides.length);
    }, 5000);
    return () => window.clearInterval(timer);
  }, [route, heroSlides.length, slideIdx]);

  const filteredProducts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return products
      .filter((p) => (selectedCategory === 'all' ? true : p.category === selectedCategory))
      .filter((p) => (selectedBrands.length === 0 ? true : selectedBrands.includes(p.brand)))
      .filter((p) => p.price <= maxPrice)
      .filter((p) => discPct(p.price, p.originalPrice) >= minDiscount)
      .filter((p) => p.rating >= minRating)
      .filter((p) => (inStockOnly ? p.stock > 0 : true))
      .filter((p) => selectedCollection === 'deals' ? discPct(p.price, p.originalPrice) >= 10 : selectedCollection === 'new' ? p.isNewArrival : selectedCollection === 'bestsellers' ? p.isBestseller : true)
      .filter((p) =>
        !q
          ? true
          : p.name.toLowerCase().includes(q) ||
            p.brand.toLowerCase().includes(q) ||
            p.categoryLabel.toLowerCase().includes(q) ||
            p.sku.toLowerCase().includes(q),
      )
      .sort((a, b) => {
        if (sortBy === 'price_asc') return a.price - b.price;
        if (sortBy === 'price_desc') return b.price - a.price;
        if (sortBy === 'discount') return discPct(b.price, b.originalPrice) - discPct(a.price, a.originalPrice);
        if (sortBy === 'rating') return b.rating - a.rating;
        return Number(Boolean(b.imageUrl)) - Number(Boolean(a.imageUrl)) || b.soldCount - a.soldCount;
      });
  }, [products, selectedCategory, selectedCollection, selectedBrands, maxPrice, minDiscount, minRating, inStockOnly, searchQuery, sortBy]);

  const perPage = 9;
  const totalPages = Math.max(1, Math.ceil(filteredProducts.length / perPage));
  const pagedProducts = filteredProducts.slice((page - 1) * perPage, page * perPage);

  const searchSuggestions = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (q.length < 2) return [];
    return products
      .filter((p) => p.name.toLowerCase().includes(q) || p.brand.toLowerCase().includes(q) || p.categoryLabel.toLowerCase().includes(q))
      .slice(0, 6);
  }, [products, searchQuery]);

  const addToCart = (productId: string, variantId?: string, quantity = 1) => {
    const p = products.find((x) => x.id === productId);
    if (!p) return;
    const vid = variantId || p.variants[0]?.id || 'std';
    setCart((prev) => {
      const idx = prev.findIndex((i) => i.productId === productId && i.variantId === vid);
      if (idx >= 0) {
        const next = [...prev];
        next[idx] = { ...next[idx], quantity: Math.min(p.stock, next[idx].quantity + quantity) };
        return next;
      }
      return [...prev, { productId, variantId: vid, quantity }];
    });
    showToast(`Added ${p.name} to bag`);
  };

  const beginCheckout = (items: CartItem[]) => {
    if (!items.length) {
      showToast('Your bag is empty.');
      return;
    }
    setCart(items);
    if (!currentUser) {
      setIntendedRoute('checkout');
      setAuthNotice('Please sign in or create an account before placing your order.');
      setRoute('login');
      return;
    }
    setAuthNotice(null);
    setRoute('checkout');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const updateCartQty = (productId: string, variantId: string, delta: number) => {
    setCart((prev) =>
      prev
        .map((i) => (i.productId === productId && i.variantId === variantId ? { ...i, quantity: i.quantity + delta } : i))
        .filter((i) => i.quantity > 0),
    );
  };

  const removeFromCart = (productId: string, variantId: string) => {
    setCart((prev) => prev.filter((i) => !(i.productId === productId && i.variantId === variantId)));
  };

  const saveForLaterHandler = (item: CartItem) => {
    removeFromCart(item.productId, item.variantId);
    setSavedForLater((prev) => {
      const exists = prev.some((s) => s.productId === item.productId && s.variantId === item.variantId);
      return exists ? prev : [...prev, item];
    });
    showToast('Moved item to Saved for Later');
  };

  const moveToCartHandler = (item: CartItem) => {
    setSavedForLater((prev) => prev.filter((s) => !(s.productId === item.productId && s.variantId === item.variantId)));
    addToCart(item.productId, item.variantId, item.quantity);
  };

  const toggleWishlist = (productId: string) => {
    const exists = wishlist.includes(productId);
    setWishlist((prev) => (exists ? prev.filter((id) => id !== productId) : [...prev, productId]));
    showToast(exists ? 'Removed from wishlist' : 'Saved to wishlist');
    if (currentUser) {
      apiRequest(`/api/account/wishlist/${productId}`, { method: exists ? 'DELETE' : 'POST' }).catch(() => {});
    }
  };

  const toggleCompare = (productId: string) => {
    setCompareIds((prev) => {
      if (prev.includes(productId)) return prev.filter((id) => id !== productId);
      if (prev.length >= 3) {
        showToast('You can compare up to 3 products at once');
        return prev;
      }
      return [...prev, productId];
    });
  };

  const toggleBrandFilter = (brand: string) => {
    setSelectedBrands((prev) => (prev.includes(brand) ? prev.filter((b) => b !== brand) : [...prev, brand]));
    setPage(1);
  };

  const clearFilters = () => {
    setSelectedCategory('all');
    setSelectedCollection('all');
    setSelectedBrands([]);
    setMaxPrice(210000);
    setMinDiscount(0);
    setMinRating(0);
    setInStockOnly(false);
    setSearchQuery('');
    setPage(1);
  };

  const goCategory = (slug: CategorySlug | 'all') => {
    setSelectedCollection('all');
    setSelectedCategory(slug);
    setPage(1);
    setRoute('catalog');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const goCollection = (collection: 'deals' | 'new' | 'bestsellers') => {
    setSelectedCategory('all');
    setSelectedBrands([]);
    setMaxPrice(210000);
    setMinDiscount(0);
    setMinRating(0);
    setInStockOnly(false);
    setSearchQuery('');
    setSelectedCollection(collection);
    setPage(1);
    setRoute('catalog');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const openProduct = (p: Product) => {
    setSelectedProductId(p.id);
    setRoute('product');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const openInfo = (p: InfoPageKey) => {
    setInfoPage(p);
    setRoute('info');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const selectedProduct = products.find((p) => p.id === selectedProductId) || products[0];
  const compareProducts = products.filter((p) => compareIds.includes(p.id));
  const photographedProducts = products.filter((p) => Boolean(p.imageUrl));

  const renderCard = (p: Product) => {
    const wished = wishlist.includes(p.id);
    const inCmp = compareIds.includes(p.id);
    const pct = discPct(p.price, p.originalPrice);

    return (
      <article
        key={p.id}
        className="nx-card-hover group flex flex-col rounded-2xl border border-slate-200/90 bg-white overflow-hidden"
      >
        <div className="relative bg-white">
          <button onClick={() => openProduct(p)} className="block w-full text-left">
            <ProductVisual product={p} className="aspect-[4/3]" />
          </button>
          <div className="absolute right-2.5 top-2.5 flex flex-col gap-1.5">
            <button
              onClick={() => toggleWishlist(p.id)}
              aria-label="Toggle wishlist"
              className={`rounded-full bg-white/95 p-1.5 shadow-sm border border-slate-100 transition-all duration-150 hover:scale-110 active:scale-95 ${
                wished ? 'border-[#FF7B72]/35 bg-[#FFF5F4]' : ''
              }`}
            >
              <Heart className={`h-3.5 w-3.5 transition-colors ${wished ? 'fill-[#FF7B72] text-[#FF7B72]' : 'text-[#777E93] hover:text-[#FF7B72]'}`} />
            </button>
            <button
              onClick={() => setQuickViewProduct(p)}
              aria-label="Quick view"
              className="rounded-full bg-white/95 p-1.5 text-[#777E93] shadow-sm border border-slate-100 transition-all duration-150 hover:scale-110 hover:text-[#536DFF] active:scale-95"
            >
              <Eye className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        <div className="flex flex-1 flex-col justify-between p-4 border-t border-slate-100">
          <div>
            <div className="flex items-center justify-between text-xs text-[#777E93]">
              <span className="truncate pr-2">{p.brand} · {p.categoryLabel}</span>
              <span className="inline-flex items-center gap-0.5 font-semibold text-[#13A67C] tabular-nums shrink-0">
                {p.rating} <Star className="h-3 w-3 fill-[#20C997] text-[#20C997]" />
              </span>
            </div>
            <button
              onClick={() => openProduct(p)}
              className="mt-1 line-clamp-2 text-left text-sm font-semibold text-[#171A2B] hover:text-[#7657FF] transition-colors"
            >
              {p.name}
            </button>
            <div className="mt-2 flex flex-wrap items-baseline gap-2">
              <span className="text-base font-bold text-[#171A2B] tabular-nums">{formatINR(p.price)}</span>
              {pct > 0 && (
                <>
                  <span className="text-xs text-[#777E93] line-through tabular-nums">{formatINR(p.originalPrice)}</span>
                  <span className="text-xs font-semibold text-[#13A67C] tabular-nums">{pct}% off</span>
                </>
              )}
            </div>
            <div className="mt-1 text-[11px] text-[#777E93]">
              {p.price >= 2999 ? 'Free delivery' : 'Delivery ₹149'} · Est. EMI {formatINR(Math.round(p.price / 6))}/mo
            </div>
          </div>

          <div className="mt-4 flex items-center justify-between gap-2 pt-3 border-t border-slate-100">
            <label className="inline-flex items-center gap-1.5 text-[11px] text-[#777E93] hover:text-[#171A2B] cursor-pointer select-none transition-colors">
              <input
                type="checkbox"
                checked={inCmp}
                onChange={() => toggleCompare(p.id)}
                className="accent-[#7657FF] rounded"
              />
              Compare
            </label>
            <button
              onClick={() => addToCart(p.id)}
              className="rounded-lg bg-[#101426] px-3.5 py-1.5 text-xs font-semibold text-white transition-all duration-200 hover:bg-[#7657FF] hover:shadow-md hover:shadow-[#7657FF]/25 active:scale-95 whitespace-nowrap"
            >
              Add to Bag
            </button>
          </div>
        </div>
      </article>
    );
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#F8F9FC] text-[#171A2B]">
      {/* Subtle honest top announcement bar */}
      {bannerVisible && route !== 'admin' && (
        <div className="nx-aurora-bar text-white px-4 py-1.5 text-center text-[11px] font-medium flex items-center justify-center gap-3">
          <span>
            Free delivery on orders above ₹2,999 · 14-day easy returns · Demo checkout (no real money charged)
          </span>
          <button onClick={() => setBannerVisible(false)} aria-label="Dismiss banner" className="text-white/80 hover:text-white transition-colors">
            <X className="h-3 w-3" />
          </button>
        </div>
      )}

      {/* Clean Signature NEXORA Editorial Header with Inline Search */}
      <header className="sticky top-0 z-40 border-b border-slate-200 bg-white/95 backdrop-blur-sm">
        <div className="mx-auto flex h-16 max-w-[1440px] items-center justify-between gap-4 lg:gap-8 px-6">
          <button
            onClick={() => { setRoute('home'); window.scrollTo({ top: 0, behavior: 'smooth' }); }}
            className="flex items-center gap-2.5 text-lg font-bold tracking-tight text-[#101426] whitespace-nowrap shrink-0"
          >
            <BrandMark />
            <span>NEXORA</span>
          </button>

          {/* Prominent inline marketplace search */}
          <div className="relative flex-1 max-w-lg hidden sm:block">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (searchQuery.trim() && !searchHistory.includes(searchQuery.trim())) {
                  setSearchHistory((prev) => [searchQuery.trim(), ...prev].slice(0, 5));
                }
                setSearchFocused(false);
                setRoute('catalog');
                setPage(1);
              }}
              className="flex items-center rounded-lg border border-slate-200 bg-[#F8F9FC] px-3 py-1.5 focus-within:border-[#7657FF] focus-within:bg-white transition-colors"
            >
              <Search className="h-4 w-4 text-[#777E93] shrink-0" />
              <input
                value={searchQuery}
                onFocus={() => setSearchFocused(true)}
                onBlur={() => setTimeout(() => setSearchFocused(false), 180)}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search products, brands, or SKU..."
                className="w-full bg-transparent px-2.5 text-sm text-[#171A2B] placeholder:text-[#777E93] focus:outline-none"
              />
              {searchQuery && (
                <button type="button" onClick={() => setSearchQuery('')} className="text-[#777E93] hover:text-[#171A2B]">
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </form>

            {searchFocused && (
              <div className="absolute left-0 right-0 top-full mt-2 z-50 rounded-xl border border-slate-200 bg-white shadow-xl overflow-hidden">
                {searchSuggestions.length > 0 ? (
                  <div className="divide-y divide-slate-100">
                    {searchSuggestions.map((p) => (
                      <button
                        key={p.id}
                        onMouseDown={() => openProduct(p)}
                        className="flex w-full items-center justify-between gap-3 px-3.5 py-2.5 text-left hover:bg-[#F8F9FC]"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <div className="w-9 h-9 shrink-0 overflow-hidden rounded-md border border-slate-100">
                            <ProductVisual product={p} className="aspect-square" />
                          </div>
                          <div className="min-w-0">
                            <div className="truncate text-xs font-semibold text-[#171A2B]">{p.name}</div>
                            <div className="text-[11px] text-[#777E93]">{p.brand} · {p.categoryLabel}</div>
                          </div>
                        </div>
                        <span className="text-xs font-semibold tabular-nums shrink-0">{formatINR(p.price)}</span>
                      </button>
                    ))}
                  </div>
                ) : (
                  <div className="px-4 py-3 text-xs text-[#777E93] flex flex-wrap items-center gap-2">
                    <span>Recent:</span>
                    {searchHistory.map((h) => (
                      <button
                        key={h}
                        onMouseDown={() => { setSearchQuery(h); setRoute('catalog'); setPage(1); }}
                        className="underline underline-offset-2 text-[#171A2B] hover:text-[#536DFF]"
                      >
                        {h}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>

          <nav className="hidden lg:flex items-center gap-4 text-xs font-medium text-[#777E93]">
            <button
              onClick={() => { setMinDiscount(10); setSortBy('discount'); setSelectedCategory('all'); setPage(1); setRoute('catalog'); window.scrollTo({ top: 0, behavior: 'smooth' }); }}
              className="relative py-1 whitespace-nowrap transition-colors hover:text-[#536DFF]"
            >
              Deals
            </button>
            <button onClick={() => openInfo('about')} className="py-1 whitespace-nowrap transition-colors hover:text-[#536DFF]">About</button>
            <button onClick={() => openInfo('contact')} className="py-1 whitespace-nowrap transition-colors hover:text-[#536DFF]">Contact</button>
            <button onClick={() => openInfo('faq')} className="py-1 whitespace-nowrap transition-colors hover:text-[#536DFF]">Help / FAQ</button>
            <button
              onClick={() => goCategory('all')}
              className={`relative py-1 transition-colors hover:text-[#171A2B] whitespace-nowrap ${
                route === 'catalog' ? 'text-[#536DFF] after:absolute after:bottom-0 after:left-0 after:right-0 after:h-0.5 after:rounded-full after:bg-gradient-to-r after:from-[#7657FF] after:to-[#42D9E8]' : ''
              }`}
            >
              Catalog
            </button>
            <button
              onClick={() => navigateProtected('account')}
              className={`relative py-1 transition-colors hover:text-[#171A2B] whitespace-nowrap ${
                route === 'account' ? 'text-[#536DFF] after:absolute after:bottom-0 after:left-0 after:right-0 after:h-0.5 after:rounded-full after:bg-gradient-to-r after:from-[#7657FF] after:to-[#42D9E8]' : ''
              }`}
            >
              {currentUser ? 'Account' : 'Sign In'}
            </button>
            <button onClick={() => goCollection('deals')} className="py-1 whitespace-nowrap transition-colors hover:text-[#536DFF]">Deals</button>
            <button onClick={() => goCollection('new')} className="py-1 whitespace-nowrap transition-colors hover:text-[#536DFF]">New Arrivals</button>
            <button onClick={() => goCollection('bestsellers')} className="py-1 whitespace-nowrap transition-colors hover:text-[#536DFF]">Best Sellers</button>
            <button onClick={() => openInfo('about')} className="py-1 whitespace-nowrap transition-colors hover:text-[#536DFF]">About</button>
            <button onClick={() => openInfo('contact')} className="py-1 whitespace-nowrap transition-colors hover:text-[#536DFF]">Contact</button>
            {(!currentUser || currentUser.role !== 'CUSTOMER') && (
              <button
                onClick={() => navigateProtected('admin')}
                className={`relative py-1 transition-colors hover:text-[#171A2B] whitespace-nowrap ${
                  route === 'admin' ? 'text-[#536DFF] after:absolute after:bottom-0 after:left-0 after:right-0 after:h-0.5 after:rounded-full after:bg-gradient-to-r after:from-[#7657FF] after:to-[#42D9E8]' : ''
                }`}
              >
                Admin
              </button>
            )}
          </nav>

          <div className="flex items-center gap-2 shrink-0">
            <button
              onClick={() => navigateProtected('account')}
              aria-label="Account"
              className="lg:hidden rounded-lg p-2 text-[#171A2B] hover:bg-slate-100 transition-colors"
            >
              <User className="h-4 w-4" />
            </button>
            <button
              key={cartCount}
              onClick={() => setCartOpen(true)}
              className="nx-btn-gradient nx-animate-pop inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-semibold text-white whitespace-nowrap shadow-sm"
            >
              <ShoppingBag className="h-3.5 w-3.5" />
              <span className="tabular-nums">Bag ({cartCount})</span>
            </button>
          </div>
        </div>

        {/* Compact mobile storefront navigation */}
        {route !== 'admin' && (
          <nav aria-label="Store navigation" className="lg:hidden border-t border-slate-100 bg-white">
            <div className="mx-auto flex max-w-[1440px] items-center gap-2 overflow-x-auto no-scrollbar px-4 py-2">
              <button onClick={() => goCategory('all')} className="shrink-0 rounded-full bg-[#101426] px-3 py-1.5 text-[11px] font-semibold text-white">Shop</button>
              <button onClick={() => goCollection('deals')} className="shrink-0 rounded-full border border-slate-200 px-3 py-1.5 text-[11px] font-medium text-[#171A2B]">Deals</button>
              <button onClick={() => goCollection('new')} className="shrink-0 rounded-full border border-slate-200 px-3 py-1.5 text-[11px] font-medium text-[#171A2B]">New Arrivals</button>
              <button onClick={() => goCollection('bestsellers')} className="shrink-0 rounded-full border border-slate-200 px-3 py-1.5 text-[11px] font-medium text-[#171A2B]">Best Sellers</button>
              <button onClick={() => openInfo('about')} className="shrink-0 rounded-full border border-slate-200 px-3 py-1.5 text-[11px] font-medium text-[#171A2B]">About</button>
              <button onClick={() => openInfo('contact')} className="shrink-0 rounded-full border border-slate-200 px-3 py-1.5 text-[11px] font-medium text-[#171A2B]">Contact</button>
            </div>
          </nav>
        )}

        {/* Clean Category Thumbnail Strip */}
        {route !== 'admin' && (
          <div className="border-t border-slate-100 bg-white/95">
            <div className="mx-auto flex max-w-[1440px] items-center justify-between gap-4 overflow-x-auto no-scrollbar px-6 py-2">
              <div className="flex items-center gap-5 shrink-0">
                {CATEGORIES.map((c) => {
                  const active = route === 'catalog' && selectedCategory === c.slug;
                  return (
                    <button
                      key={c.slug}
                      onClick={() => goCategory(c.slug)}
                      className="group flex items-center gap-2 shrink-0 whitespace-nowrap transition-transform duration-150 hover:-translate-y-0.5"
                    >
                      <img
                        src={CATEGORY_THUMBS[c.slug]}
                        alt={c.label}
                        referrerPolicy="no-referrer"
                        className={`h-8 w-8 rounded-full object-contain bg-white border-2 p-0.5 transition-all duration-200 ${
                          active
                            ? 'border-[#7657FF] shadow-sm shadow-[#7657FF]/30 scale-105'
                            : 'border-slate-200 group-hover:border-[#536DFF]/60'
                        }`}
                      />
                      <span className={`text-xs font-medium transition-colors ${active ? 'text-[#536DFF] font-semibold' : 'text-[#777E93] group-hover:text-[#171A2B]'}`}>
                        {c.label}
                      </span>
                    </button>
                  );
                })}
              </div>
              <div className="hidden xl:flex items-center gap-1.5 text-[11px] text-[#777E93] shrink-0">
                <MapPin className="h-3.5 w-3.5 text-[#536DFF]" />
                <span>Deliver to</span>
                <span className="font-mono font-semibold text-[#171A2B]">{pincode}</span>
              </div>
            </div>
          </div>
        )}
      </header>

      <main className="flex-1">
        {/* HOME — Signature NEXORA Editorial Layout + Marketplace Utilities */}
        {/* HOME — Vibrant Modern Storefront with Smooth Transitions */}
        {route === 'home' && (
          <div className="nx-animate-fade-up">
            {/* Colorful Aurora Carousel Hero */}
            <section className="mx-auto max-w-[1440px] px-6 py-8 lg:py-10">
              <div className="nx-hero-surface relative grid gap-6 lg:grid-cols-12 items-stretch rounded-3xl border border-[#7657FF]/15 overflow-hidden shadow-xl shadow-[#536DFF]/[0.06]">
                <div key={`copy-${slideIdx}`} className="nx-hero-copy-enter lg:col-span-5 flex flex-col justify-center p-8 lg:p-14">
                  <p className="text-xs font-semibold tracking-wide nx-gradient-text">{activeSlide.kicker}</p>
                  <h1 className="mt-2.5 text-3xl lg:text-5xl font-bold tracking-tight leading-[1.08] text-[#171A2B] [text-wrap:balance]">
                    {activeSlide.title}
                  </h1>
                  <p className="mt-4 text-sm lg:text-base leading-relaxed text-[#5F667C] max-w-md">
                    {activeSlide.subtitle}
                  </p>
                  <div className="mt-7 flex flex-wrap gap-3">
                    <button
                      onClick={() => goCategory(activeSlide.cat)}
                      className="nx-btn-gradient inline-flex items-center gap-2 rounded-xl px-6 py-3 text-sm font-semibold text-white"
                    >
                      {activeSlide.cta} <ArrowRight className="h-4 w-4" />
                    </button>
                    <button
                      onClick={() => goCategory('all')}
                      className="rounded-xl border border-slate-200 bg-white/80 backdrop-blur-sm px-5 py-3 text-sm font-medium text-[#171A2B] transition-all duration-150 hover:border-[#7657FF]/45 hover:bg-white hover:-translate-y-0.5"
                    >
                      Browse All Products
                    </button>
                  </div>
                  <div className="mt-8 flex items-center gap-2">
                    {heroSlides.map((s, i) => (
                      <button
                        key={s.title}
                        onClick={() => goToSlide(i)}
                        aria-label={`Slide ${i + 1}`}
                        className={`h-1.5 rounded-full transition-all duration-300 ${
                          i === slideIdx
                            ? 'w-8 bg-gradient-to-r from-[#7657FF] to-[#42D9E8]'
                            : 'w-2 bg-slate-300 hover:bg-[#7657FF]/50'
                        }`}
                      />
                    ))}
                  </div>
                </div>
                <div className="lg:col-span-7 relative min-h-[280px] lg:min-h-[430px] flex items-center justify-center overflow-hidden">
                  {previousSlideIdx !== null && (
                    <img
                      key={`outgoing-img-${previousSlideIdx}`}
                      src={heroSlides[previousSlideIdx].image}
                      alt=""
                      aria-hidden="true"
                      referrerPolicy="no-referrer"
                      className={`absolute inset-0 h-full w-full ${heroSlides[previousSlideIdx].crop} ${
                        previousSlideIdx === 0 ? 'object-cover' : 'object-contain bg-white/80 p-8'
                      }`}
                    />
                  )}
                  <img
                    key={`img-${slideIdx}`}
                    src={activeSlide.image}
                    alt={activeSlide.title}
                    referrerPolicy="no-referrer"
                    className={`nx-hero-image-enter relative z-[1] h-full w-full ${activeSlide.crop} ${
                      slideIdx === 0 ? 'object-cover' : 'object-contain bg-white/80 p-8 nx-animate-float'
                    }`}
                  />
                </div>
                <button
                  onClick={() => goToSlide((slideIdx - 1 + heroSlides.length) % heroSlides.length)}
                  aria-label="Previous slide"
                  className="absolute left-3 top-1/2 -translate-y-1/2 rounded-full bg-white/90 backdrop-blur-sm p-2 shadow-md border border-slate-200 text-[#171A2B] transition-all duration-150 hover:bg-white hover:scale-110 hover:text-[#7657FF]"
                >
                  <ChevronLeft className="h-4 w-4" />
                </button>
                <button
                  onClick={() => goToSlide((slideIdx + 1) % heroSlides.length)}
                  aria-label="Next slide"
                  className="absolute right-3 top-1/2 -translate-y-1/2 rounded-full bg-white/90 backdrop-blur-sm p-2 shadow-md border border-slate-200 text-[#171A2B] transition-all duration-150 hover:bg-white hover:scale-110 hover:text-[#7657FF]"
                >
                  <ChevronRight className="h-4 w-4" />
                </button>
              </div>
            </section>

            {/* Featured Flagships Grid */}
            <section className="mx-auto max-w-[1440px] px-6 py-8">
              <div className="mb-6 flex items-end justify-between gap-4">
                <div>
                  <h2 className="text-2xl font-bold tracking-tight text-[#171A2B]">Featured Flagships</h2>
                  <p className="mt-1 text-sm text-[#777E93]">Compare specs, check delivery, quick-view variants, or save items for later.</p>
                </div>
                <button
                  onClick={() => goCategory('all')}
                  className="inline-flex items-center gap-1 text-sm font-semibold text-[#536DFF] hover:text-[#7657FF] transition-colors whitespace-nowrap"
                >
                  View all {products.length} <ArrowRight className="h-3.5 w-3.5" />
                </button>
              </div>
              <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                {photographedProducts.slice(0, 8).map(renderCard)}
              </div>
            </section>

            {/* Vibrant Department Bento Grid + Ambient Newsletter */}
            <section className="mx-auto max-w-[1440px] px-6 py-10">
              <div className="grid gap-10 lg:grid-cols-12 items-start border-t border-slate-200/80 pt-10">
                <div className="lg:col-span-7">
                  <h2 className="text-2xl font-bold tracking-tight text-[#171A2B] mb-5">Shop by Department</h2>
                  <div className="grid gap-3.5 sm:grid-cols-2">
                    {CATEGORIES.map((c) => {
                      const tileStyles: Record<CategorySlug, string> = {
                        smartphones: 'from-[#EEF0FF] to-[#E2ECFF] hover:border-[#536DFF]/45',
                        laptops: 'from-[#E6F6FA] to-[#E8ECFF] hover:border-[#16A6B8]/45',
                        audio: 'from-[#F1EBFF] to-[#E5F4FA] hover:border-[#7657FF]/45',
                        wearables: 'from-[#E3F8F2] to-[#E8F0FF] hover:border-[#20C997]/50',
                        footwear: 'from-[#FFEFE9] to-[#EFEAFF] hover:border-[#FF7B72]/50',
                        fashion: 'from-[#F8F0E6] to-[#F0ECFF] hover:border-[#C0945D]/45',
                        home: 'from-[#E8F5ED] to-[#E8F4F8] hover:border-[#20A67E]/45',
                        beauty: 'from-[#FDECF1] to-[#EFEAFF] hover:border-[#E06A95]/45',
                      };
                      return (
                        <button
                          key={c.slug}
                          onClick={() => goCategory(c.slug)}
                          className={`group flex items-center justify-between gap-3 rounded-2xl border border-transparent bg-gradient-to-br p-4 text-left transition-all duration-200 hover:-translate-y-0.5 hover:shadow-md ${tileStyles[c.slug]}`}
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <img
                              src={CATEGORY_THUMBS[c.slug]}
                              alt={c.label}
                              referrerPolicy="no-referrer"
                              className="h-12 w-12 shrink-0 rounded-xl bg-white object-contain p-1 shadow-sm transition-transform duration-200 group-hover:scale-105"
                            />
                            <div className="min-w-0">
                              <div className="text-sm font-bold text-[#171A2B]">{c.label}</div>
                              <div className="truncate text-xs text-[#5F667C]">{c.description}</div>
                            </div>
                          </div>
                          <ArrowRight className="h-4 w-4 shrink-0 text-[#5F667C] transition-transform duration-200 group-hover:translate-x-1 group-hover:text-[#171A2B]" />
                        </button>
                      );
                    })}
                  </div>
                </div>
                <div className="nx-newsletter-surface lg:col-span-5 rounded-3xl p-8 text-white shadow-xl shadow-[#101426]/20 overflow-hidden relative">
                  <h3 className="text-xl font-bold">Dispatch from NEXORA</h3>
                  <p className="mt-2 text-sm text-slate-300 leading-relaxed">
                    New drops, price-drop alerts, and restock notifications for your saved catalog items.
                  </p>
                  {newsletterDone ? (
                    <div className="mt-5 inline-flex items-center gap-2 text-sm font-medium text-[#20C997] nx-animate-fade-in">
                      <Check className="h-4 w-4" /> Subscribed for updates.
                    </div>
                  ) : (
                    <form
                      onSubmit={(e) => { e.preventDefault(); if (newsletterEmail.trim()) setNewsletterDone(true); }}
                      className="mt-6 flex gap-2"
                    >
                      <input
                        type="email"
                        required
                        value={newsletterEmail}
                        onChange={(e) => setNewsletterEmail(e.target.value)}
                        placeholder="you@domain.com"
                        className="flex-1 rounded-xl border border-white/15 bg-white/10 backdrop-blur-sm px-4 py-2.5 text-sm text-white placeholder:text-slate-300 focus:border-[#42D9E8] focus:outline-none transition-colors"
                      />
                      <button type="submit" className="nx-btn-gradient rounded-xl px-5 py-2.5 text-sm font-semibold text-white">
                        Join
                      </button>
                    </form>
                  )}
                </div>
              </div>
            </section>
          </div>
        )}

        {/* CATALOG — Full Multi-Filter Marketplace Options in NEXORA Aesthetic */}
        {route === 'catalog' && (
          <div className="mx-auto max-w-[1440px] px-6 py-8">
            <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
              <div>
                <h1 className="text-3xl font-bold tracking-tight text-[#171A2B]">
                  {selectedCategory === 'all' ? 'Product Catalog' : CATEGORIES.find((c) => c.slug === selectedCategory)?.label}
                </h1>
                <p className="mt-1 text-sm text-[#777E93] tabular-nums">{filteredProducts.length} matching products</p>
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <button
                  onClick={() => setMobileFiltersOpen((v) => !v)}
                  className="lg:hidden inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium"
                >
                  <SlidersHorizontal className="h-3.5 w-3.5" /> Filters
                </button>
                <div className="flex items-center gap-1 rounded-xl bg-slate-100 p-1 text-xs">
                  {([
                    ['featured', 'Popular'],
                    ['price_asc', 'Price ↑'],
                    ['price_desc', 'Price ↓'],
                    ['discount', 'Discount'],
                    ['rating', 'Rating'],
                  ] as const).map(([key, label]) => (
                    <button
                      key={key}
                      onClick={() => setSortBy(key)}
                      className={`px-3 py-1.5 rounded-lg font-medium whitespace-nowrap transition-all duration-150 ${
                        sortBy === key ? 'bg-gradient-to-r from-[#7657FF] to-[#536DFF] text-white shadow-sm' : 'text-[#777E93] hover:text-[#171A2B]'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Active removable filter chips */}
            {(selectedCategory !== 'all' || selectedBrands.length > 0 || minDiscount > 0 || minRating > 0 || maxPrice < 210000 || searchQuery) && (
              <div className="mb-5 flex flex-wrap items-center gap-2 text-xs">
                {selectedCategory !== 'all' && (
                  <button onClick={() => setSelectedCategory('all')} className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-[#171A2B]">
                    {selectedCategory} <X className="h-3 w-3" />
                  </button>
                )}
                {selectedBrands.map((b) => (
                  <button key={b} onClick={() => toggleBrandFilter(b)} className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-[#171A2B]">
                    {b} <X className="h-3 w-3" />
                  </button>
                ))}
                {minDiscount > 0 && (
                  <button onClick={() => setMinDiscount(0)} className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-[#171A2B]">
                    {minDiscount}%+ off <X className="h-3 w-3" />
                  </button>
                )}
                {minRating > 0 && (
                  <button onClick={() => setMinRating(0)} className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-[#171A2B]">
                    {minRating}★ & up <X className="h-3 w-3" />
                  </button>
                )}
                {maxPrice < 210000 && (
                  <button onClick={() => setMaxPrice(210000)} className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-[#171A2B]">
                    ≤ {formatINR(maxPrice)} <X className="h-3 w-3" />
                  </button>
                )}
                <button onClick={clearFilters} className="text-[#536DFF] font-medium hover:underline ml-1">Clear all</button>
              </div>
            )}

            <div className="grid gap-8 lg:grid-cols-12 items-start">
              {/* Left Multi-Facet Filter Sidebar */}
              <aside className={`${mobileFiltersOpen ? 'block' : 'hidden'} lg:block lg:col-span-3 rounded-2xl border border-slate-200 bg-white p-5 space-y-6`}>
                <div>
                  <div className="mb-2 text-xs font-semibold text-[#171A2B]">Category</div>
                  <div className="space-y-1">
                    <button onClick={() => { setSelectedCategory('all'); setPage(1); }} className={`block w-full rounded-md px-2.5 py-1.5 text-left text-xs ${selectedCategory === 'all' ? 'bg-[#101426] text-white' : 'text-[#777E93] hover:text-[#171A2B]'}`}>
                      All Categories
                    </button>
                    {CATEGORIES.map((c) => (
                      <button key={c.slug} onClick={() => { setSelectedCategory(c.slug); setPage(1); }} className={`block w-full rounded-md px-2.5 py-1.5 text-left text-xs ${selectedCategory === c.slug ? 'bg-[#101426] text-white' : 'text-[#777E93] hover:text-[#171A2B]'}`}>
                        {c.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <div className="mb-2 flex justify-between text-xs font-semibold text-[#171A2B]">
                    <span>Max Price</span>
                    <span className="tabular-nums font-normal text-[#777E93]">{formatINR(maxPrice)}</span>
                  </div>
                  <input type="range" min={2000} max={210000} step={2000} value={maxPrice} onChange={(e) => { setMaxPrice(Number(e.target.value)); setPage(1); }} className="w-full accent-[#7657FF]" />
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {[15000, 50000, 100000, 210000].map((v) => (
                      <button key={v} onClick={() => { setMaxPrice(v); setPage(1); }} className={`rounded-md border px-2 py-1 text-[10px] font-medium ${maxPrice === v ? 'border-[#101426] bg-[#101426] text-white' : 'border-slate-200 text-[#777E93]'}`}>
                        {v === 210000 ? 'Any' : `≤ ₹${v / 1000}k`}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <div className="mb-2 text-xs font-semibold text-[#171A2B]">Discount</div>
                  <div className="flex flex-wrap gap-1.5">
                    {[0, 8, 12, 15].map((d) => (
                      <button key={d} onClick={() => { setMinDiscount(d); setPage(1); }} className={`rounded-md border px-2.5 py-1 text-[11px] font-medium ${minDiscount === d ? 'border-[#101426] bg-[#101426] text-white' : 'border-slate-200 text-[#777E93]'}`}>
                        {d === 0 ? 'Any' : `${d}%+ off`}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <div className="mb-2 text-xs font-semibold text-[#171A2B]">Brand (multi-select)</div>
                  <div className="max-h-40 overflow-y-auto space-y-1.5 pr-1">
                    {allBrands.map((b) => (
                      <label key={b} className="flex items-center gap-2 text-xs text-[#777E93] hover:text-[#171A2B] cursor-pointer">
                        <input
                          type="checkbox"
                          checked={selectedBrands.includes(b)}
                          onChange={() => toggleBrandFilter(b)}
                          className="accent-[#7657FF]"
                        />
                        {b}
                      </label>
                    ))}
                  </div>
                </div>

                <div>
                  <div className="mb-2 text-xs font-semibold text-[#171A2B]">Customer Ratings</div>
                  <div className="space-y-1 text-xs">
                    {[4.5, 4.0, 0].map((r) => (
                      <button key={r} onClick={() => { setMinRating(r); setPage(1); }} className={`block w-full text-left py-0.5 ${minRating === r ? 'font-semibold text-[#101426]' : 'text-[#777E93]'}`}>
                        {r === 0 ? 'All ratings' : `${r}★ & above`}
                      </button>
                    ))}
                  </div>
                </div>

                <label className="flex items-center gap-2 text-xs font-medium text-[#171A2B]">
                  <input type="checkbox" checked={inStockOnly} onChange={(e) => setInStockOnly(e.target.checked)} className="accent-[#101426]" />
                  In stock only
                </label>
              </aside>

              <div className="lg:col-span-9 space-y-6">
                {pagedProducts.length === 0 ? (
                  <div className="rounded-2xl border border-slate-200 bg-white p-14 text-center">
                    <p className="text-base font-semibold text-[#171A2B]">No products match your filters</p>
                    <button onClick={clearFilters} className="mt-4 rounded-lg bg-[#101426] px-5 py-2 text-xs font-medium text-white">Reset Filters</button>
                  </div>
                ) : (
                  <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
                    {pagedProducts.map(renderCard)}
                  </div>
                )}

                {totalPages > 1 && (
                  <div className="flex items-center justify-center gap-2 pt-2">
                    {Array.from({ length: totalPages }, (_, i) => i + 1).map((n) => (
                      <button
                        key={n}
                        onClick={() => { setPage(n); window.scrollTo({ top: 0, behavior: 'smooth' }); }}
                        className={`h-9 w-9 rounded-lg text-xs font-semibold tabular-nums ${page === n ? 'bg-[#101426] text-white' : 'border border-slate-200 bg-white text-[#777E93] hover:text-[#171A2B]'}`}
                      >
                        {n}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {/* PRODUCT DETAIL with EMI, Exchange, Offers Copy, Ratings Bars, Q&A, Compare */}
        {route === 'product' && (
          <ProductDetailView
            product={selectedProduct}
            allProducts={products}
            reviews={reviews}
            questions={questions}
            pincode={pincode}
            wishlisted={wishlist.includes(selectedProduct.id)}
            inCompare={compareIds.includes(selectedProduct.id)}
            onPincodeChange={setPincode}
            onBack={() => setRoute('catalog')}
            onSelectProduct={openProduct}
            onToggleWishlist={toggleWishlist}
            onToggleCompare={toggleCompare}
            onAddToCart={(pid, vid, qty) => addToCart(pid, vid, qty)}
            onBuyNow={(pid, vid, qty) => {
              const product = products.find((item) => item.id === pid);
              if (!product) return;
              const variantId = vid || product.variants[0]?.id || 'std';
              beginCheckout([{ productId: pid, variantId, quantity: Math.max(1, Math.min(qty, product.stock)) }]);
            }}
            onSubmitReview={async (rev) => {
              if (!currentUser) {
                setIntendedRoute('product');
                setAuthNotice('Please sign in to post a verified review.');
                setRoute('login');
                return;
              }
              try {
                const res = await apiRequest<{ review: Review }>('/api/reviews', {
                  method: 'POST',
                  body: JSON.stringify({ productId: rev.productId, rating: rev.rating, title: rev.title, body: rev.body }),
                });
                setReviews((prev) => [res.review, ...prev]);
                showToast('Review saved with sentiment analysis');
              } catch (err) {
                showToast(err instanceof Error ? err.message : 'Could not post review');
              }
            }}
            onSubmitQuestion={async (q) => {
              try {
                const res = await apiRequest<{ question: ProductQuestion }>('/api/questions', {
                  method: 'POST',
                  body: JSON.stringify({ productId: q.productId, question: q.question, author: q.author }),
                });
                setQuestions((prev) => [res.question, ...prev]);
                showToast('Question posted to database');
              } catch (err) {
                showToast(err instanceof Error ? err.message : 'Could not post question');
              }
            }}
          />
        )}

        {/* DEMO CHECKOUT (Server-authoritative SQLite transaction) */}
        {route === 'checkout' && currentUser && (
          <CheckoutView
            currentUser={currentUser}
            items={cart}
            products={products}
            coupons={coupons}
            appliedCoupon={appliedCoupon}
            onOrderCreated={() => {
              setCart([]);
              setAppliedCoupon('');
              loadCatalogFromServer();
            }}
            onCancel={() => setRoute('catalog')}
            onViewOrders={() => navigateProtected('account')}
          />
        )}

        {route === 'checkout' && !currentUser && (
          <AuthView
            mode="login"
            needsAdminSetup={needsAdminSetup}
            redirectNotice="Please sign in or create an account before placing your order."
            onModeChange={(m) => setRoute(m)}
            onAuthSuccess={handleAuthSuccess}
            onAdminSetupComplete={(u, t) => { setNeedsAdminSetup(false); handleAuthSuccess(u, t); }}
          />
        )}

        {/* AUTHENTICATION (Login / Register / Forgot / Reset / First-Run Super Admin Setup) */}
        {(route === 'login' || route === 'register' || route === 'forgot') && (
          <AuthView
            mode={route}
            needsAdminSetup={needsAdminSetup}
            redirectNotice={authNotice}
            onModeChange={(m) => { setAuthNotice(null); setRoute(m); }}
            onAuthSuccess={handleAuthSuccess}
            onAdminSetupComplete={(u, t) => {
              setNeedsAdminSetup(false);
              handleAuthSuccess(u, t);
            }}
          />
        )}

        {/* PROTECTED CUSTOMER ACCOUNT DASHBOARD */}
        {route === 'account' && (
          currentUser ? (
            <AccountDashboard
              user={currentUser}
              products={products}
              wishlistIds={wishlist}
              onToggleWishlist={toggleWishlist}
              onOpenProduct={openProduct}
              onAddToCart={(pid) => addToCart(pid)}
              onUserUpdated={setCurrentUser}
              onLogout={handleLogout}
              onOpenAdmin={() => navigateProtected('admin')}
              showToast={showToast}
            />
          ) : (
            <AuthView
              mode="login"
              needsAdminSetup={needsAdminSetup}
              redirectNotice="Please sign in to access your customer account."
              onModeChange={(m) => setRoute(m)}
              onAuthSuccess={handleAuthSuccess}
              onAdminSetupComplete={(u, t) => {
                setNeedsAdminSetup(false);
                handleAuthSuccess(u, t);
              }}
            />
          )
        )}

        {/* PROTECTED MIDNIGHT NAVY ADMIN (STRICT RBAC) */}
        {route === 'admin' && (
          currentUser && (currentUser.role === 'ADMIN' || currentUser.role === 'SUPER_ADMIN') ? (
            <AdminDashboard
              currentUser={currentUser}
              products={products}
              onCatalogMutated={loadCatalogFromServer}
              showToast={showToast}
            />
          ) : currentUser ? (
            <div className="mx-auto max-w-xl px-6 py-20 text-center space-y-4">
              <h1 className="text-2xl font-bold text-[#171A2B]">Access Denied (403)</h1>
              <p className="text-sm text-[#777E93]">
                Customer accounts cannot access the NEXORA Administrator Console. This restriction is also enforced on every <code className="font-mono">/api/admin/*</code> endpoint.
              </p>
              <button onClick={() => setRoute('account')} className="rounded-lg bg-[#101426] px-5 py-2.5 text-xs font-semibold text-white">
                Return to Account
              </button>
            </div>
          ) : (
            <AuthView
              mode="login"
              needsAdminSetup={needsAdminSetup}
              redirectNotice="Sign in with an Administrator or Super Administrator account to access the Admin Console."
              onModeChange={(m) => setRoute(m)}
              onAuthSuccess={handleAuthSuccess}
              onAdminSetupComplete={(u, t) => {
                setNeedsAdminSetup(false);
                handleAuthSuccess(u, t);
              }}
            />
          )
        )}

        {route === 'info' && <SupportPages page={infoPage} onSelect={openInfo} />}
      </main>

      {/* Footer */}
      {route !== 'admin' && (
        <footer className="border-t border-slate-200 bg-white mt-16">
          <div className="mx-auto max-w-[1440px] px-6 py-10 flex flex-wrap items-center justify-between gap-6 text-xs text-[#777E93]">
            <div className="flex items-center gap-2 text-[#171A2B] font-semibold">
              <BrandMark /> NEXORA Intelligent Commerce
            </div>
            <div className="flex flex-wrap gap-5">
              {(['about', 'contact', 'faq', 'shipping', 'returns', 'privacy', 'terms'] as InfoPageKey[]).map((k) => (
                <button key={k} onClick={() => openInfo(k)} className="capitalize hover:text-[#171A2B]">
                  {k}
                </button>
              ))}
            </div>
            <span>© {new Date().getFullYear()} NEXORA · Demo checkout mode</span>
          </div>
        </footer>
      )}

      {/* Floating Compare Tray */}
      {compareIds.length > 0 && route !== 'admin' && (
        <div className="fixed bottom-4 right-4 z-40 flex items-center gap-3 rounded-xl bg-[#101426] px-4 py-3 text-white shadow-2xl border border-white/10">
          <Scale className="h-4 w-4 text-[#42D9E8]" />
          <span className="text-xs font-medium tabular-nums">Compare ({compareIds.length}/3)</span>
          <button
            onClick={() => setCompareOpen(true)}
            className="rounded-lg bg-[#7657FF] px-3 py-1.5 text-xs font-semibold hover:bg-[#536DFF]"
          >
            View Table
          </button>
          <button onClick={() => setCompareIds([])} aria-label="Clear compare" className="text-slate-400 hover:text-white">
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      <CartDrawer
        open={cartOpen}
        onClose={() => setCartOpen(false)}
        items={cart}
        savedForLater={savedForLater}
        products={products}
        coupons={coupons}
        appliedCoupon={appliedCoupon}
        onApplyCoupon={setAppliedCoupon}
        onUpdateQty={updateCartQty}
        onRemove={removeFromCart}
        onSaveForLater={saveForLaterHandler}
        onMoveToCart={moveToCartHandler}
        onRemoveSaved={(pid, vid) => setSavedForLater((prev) => prev.filter((s) => !(s.productId === pid && s.variantId === vid)))}
        onCheckout={() => { setCartOpen(false); beginCheckout(cart); }}
      />

      <CompareModal
        open={compareOpen}
        products={compareProducts}
        onClose={() => setCompareOpen(false)}
        onRemove={(id) => setCompareIds((prev) => prev.filter((x) => x !== id))}
        onAddToCart={(id) => addToCart(id)}
        onOpenProduct={openProduct}
      />

      <QuickViewModal
        key={quickViewProduct?.id ?? 'none'}
        product={quickViewProduct}
        onClose={() => setQuickViewProduct(null)}
        onAddToCart={(pid, vid, qty) => addToCart(pid, vid, qty)}
        onOpenFullPage={openProduct}
      />

      {toast && (
        <div role="status" className="nx-animate-toast fixed bottom-6 left-1/2 z-50 inline-flex items-center gap-2 rounded-xl bg-[#101426] px-4 py-2.5 text-xs font-medium text-white shadow-2xl border border-white/10">
          <Check className="h-3.5 w-3.5 text-[#20C997]" />
          <span>{toast}</span>
        </div>
      )}
    </div>
  );
}
