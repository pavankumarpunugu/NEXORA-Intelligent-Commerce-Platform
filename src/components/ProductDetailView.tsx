import { useMemo, useState } from 'react';
import {
  ArrowLeft,
  Check,
  Copy,
  Heart,
  RefreshCw,
  Scale,
  ShieldCheck,
  Star,
  Tag,
  Truck,
} from 'lucide-react';
import type { Product, ProductQuestion, Review } from '../types';
import { classifySentiment, formatINR, getTfidfSimilarProducts } from '../utils/commerce';
import { ProductVisual } from './BrandMark';

interface Props {
  product: Product;
  allProducts: Product[];
  reviews: Review[];
  questions: ProductQuestion[];
  pincode: string;
  wishlisted: boolean;
  inCompare: boolean;
  onPincodeChange: (pin: string) => void;
  onBack: () => void;
  onSelectProduct: (product: Product) => void;
  onToggleWishlist: (productId: string) => void;
  onToggleCompare: (productId: string) => void;
  onAddToCart: (productId: string, variantId: string, quantity: number) => void;
  onBuyNow: (productId: string, variantId: string, quantity: number) => void;
  onSubmitReview: (review: Review) => void;
  onSubmitQuestion: (q: ProductQuestion) => void;
}

export function ProductDetailView({
  product,
  allProducts,
  reviews,
  questions,
  pincode,
  wishlisted,
  inCompare,
  onPincodeChange,
  onBack,
  onSelectProduct,
  onToggleWishlist,
  onToggleCompare,
  onAddToCart,
  onBuyNow,
  onSubmitReview,
  onSubmitQuestion,
}: Props) {
  const [selectedVariantId, setSelectedVariantId] = useState(product.variants[0]?.id || '');
  const [qty, setQty] = useState(1);
  const [pinInput, setPinInput] = useState(pincode);
  const [pinMsg, setPinMsg] = useState<string | null>(
    /^\d{6}$/.test(pincode) ? `Deliverable to ${pincode} · Standard in 3–5 days, Express in 1–2 days.` : null,
  );
  const [emiMonths, setEmiMonths] = useState(6);
  const [exchangeCondition, setExchangeCondition] = useState<'none' | 'good' | 'mint'>('none');
  const [copiedCode, setCopiedCode] = useState<string | null>(null);
  const [revTitle, setRevTitle] = useState('');
  const [revBody, setRevBody] = useState('');
  const [revRating, setRevRating] = useState(5);
  const [qText, setQText] = useState('');

  const variant = product.variants.find((v) => v.id === selectedVariantId) || product.variants[0];
  const baseUnitPrice = product.price + (variant?.priceDelta || 0);
  const exchangeValue =
    ['smartphones', 'laptops', 'wearables'].includes(product.category)
      ? exchangeCondition === 'mint'
        ? Math.min(18000, Math.round(baseUnitPrice * 0.2))
        : exchangeCondition === 'good'
        ? Math.min(10000, Math.round(baseUnitPrice * 0.12))
        : 0
      : 0;
  const effectivePrice = Math.max(0, baseUnitPrice - exchangeValue);
  const originalPrice = product.originalPrice + (variant?.priceDelta || 0);
  const discountPct =
    originalPrice > baseUnitPrice ? Math.round(((originalPrice - baseUnitPrice) / originalPrice) * 100) : 0;

  const monthlyEmi = Math.round(effectivePrice / emiMonths);
  const productReviews = useMemo(() => reviews.filter((r) => r.productId === product.id), [reviews, product.id]);
  const productQuestions = useMemo(() => questions.filter((q) => q.productId === product.id), [questions, product.id]);
  const similar = useMemo(() => getTfidfSimilarProducts(product.id, allProducts, 4), [product.id, allProducts]);

  const ratingBreakdown = [
    { star: 5, pct: 68 },
    { star: 4, pct: 20 },
    { star: 3, pct: 7 },
    { star: 2, pct: 3 },
    { star: 1, pct: 2 },
  ];

  const checkPin = () => {
    if (/^\d{6}$/.test(pinInput.trim())) {
      onPincodeChange(pinInput.trim());
      setPinMsg(`Deliverable to ${pinInput.trim()} · Free standard shipping ${baseUnitPrice >= 2999 ? 'included' : 'above ₹2,999'}.`);
    } else {
      setPinMsg('Enter a valid 6-digit Indian pincode.');
    }
  };

  const copyOffer = (code: string) => {
    navigator.clipboard?.writeText(code).catch(() => {});
    setCopiedCode(code);
    setTimeout(() => setCopiedCode(null), 1600);
  };

  const handleReviewSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!revTitle.trim() || !revBody.trim()) return;
    const { sentiment, score } = classifySentiment(`${revTitle} ${revBody}`, revRating);
    onSubmitReview({
      id: `rev-${Date.now()}`,
      productId: product.id,
      author: 'Demo Customer',
      rating: revRating,
      title: revTitle.trim(),
      body: revBody.trim(),
      sentiment,
      score,
      date: new Date().toISOString().slice(0, 10),
      verified: true,
    });
    setRevTitle('');
    setRevBody('');
  };

  const handleAsk = (e: React.FormEvent) => {
    e.preventDefault();
    if (!qText.trim()) return;
    onSubmitQuestion({
      id: `q-${Date.now()}`,
      productId: product.id,
      question: qText.trim(),
      answer: 'Demo seller reply: This SKU includes official manufacturer warranty and ships sealed within 24 hours.',
      author: 'Demo Customer',
      date: new Date().toISOString().slice(0, 10),
    });
    setQText('');
  };

  return (
    <div className="nx-animate-fade-up mx-auto max-w-6xl px-6 py-8">
      <button
        onClick={onBack}
        className="mb-5 inline-flex items-center gap-2 text-xs font-medium text-[#777E93] hover:text-[#171A2B]"
      >
        <ArrowLeft className="h-3.5 w-3.5" /> Back to catalog
      </button>

      <div className="grid gap-10 lg:grid-cols-12 items-start">
        {/* Left Sticky Gallery */}
        <div className="lg:col-span-6 lg:sticky lg:top-24 space-y-4">
          <div className="relative overflow-hidden rounded-2xl border border-slate-200 bg-white">
            <ProductVisual product={product} className="aspect-[4/3]" />
          </div>
          <div className="flex items-center justify-between text-xs text-[#777E93] px-1">
            <button
              onClick={() => onToggleCompare(product.id)}
              className={`inline-flex items-center gap-1.5 font-medium ${inCompare ? 'text-[#536DFF]' : 'hover:text-[#171A2B]'}`}
            >
              <Scale className="h-3.5 w-3.5" /> {inCompare ? 'Added to Compare' : 'Compare this product'}
            </button>
            <button
              onClick={() => onToggleWishlist(product.id)}
              className={`inline-flex items-center gap-1.5 font-medium ${wishlisted ? 'text-[#FF7B72]' : 'hover:text-[#171A2B]'}`}
            >
              <Heart className={`h-3.5 w-3.5 ${wishlisted ? 'fill-current' : ''}`} /> {wishlisted ? 'Saved in Wishlist' : 'Add to Wishlist'}
            </button>
          </div>
          <div className="grid grid-cols-2 gap-3 text-xs text-[#777E93] border-t border-slate-200 pt-4">
            {Object.entries(product.specs).map(([k, v]) => (
              <div key={k}>
                <div>{k}</div>
                <div className="mt-0.5 font-medium text-[#171A2B]">{v}</div>
              </div>
            ))}
          </div>
        </div>

        {/* Right Purchase & Flipkart Feature Module */}
        <div className="lg:col-span-6 rounded-2xl border border-slate-200 bg-white p-6 space-y-6">
          <div>
            <div className="flex items-center gap-2 text-xs text-[#777E93]">
              <span>{product.brand}</span>
              <span aria-hidden="true">·</span>
              <span>{product.categoryLabel}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono">{product.sku}</span>
            </div>
            <h1 className="mt-1.5 text-2xl font-bold tracking-tight text-[#171A2B]">{product.name}</h1>
            <div className="mt-2 flex flex-wrap items-center gap-2.5 text-xs">
              <span className="inline-flex items-center gap-1 font-semibold text-[#20C997] tabular-nums">
                {product.rating} <Star className="h-3.5 w-3.5 fill-current" />
              </span>
              <span className="text-[#777E93] tabular-nums">{product.ratingCount} Ratings & {productReviews.length} Reviews</span>
              <span aria-hidden="true" className="text-[#777E93]">·</span>
              <span className="text-[#171A2B] font-medium">{(variant?.stock ?? product.stock) > 0 ? `${variant?.stock ?? product.stock} in stock` : 'Out of stock'}</span>
            </div>
          </div>

          {/* Pricing + Exchange reduction */}
          <div className="space-y-1">
            <div className="flex flex-wrap items-baseline gap-3">
              <span className="text-3xl font-bold text-[#171A2B] tabular-nums">{formatINR(effectivePrice)}</span>
              {discountPct > 0 && (
                <>
                  <span className="text-sm text-[#777E93] line-through tabular-nums">{formatINR(originalPrice)}</span>
                  <span className="text-sm font-semibold text-[#20C997] tabular-nums">{discountPct}% off</span>
                </>
              )}
            </div>
            {exchangeValue > 0 && (
              <p className="text-xs font-medium text-[#536DFF]">
                Includes estimated demo exchange value of −{formatINR(exchangeValue)}
              </p>
            )}
          </div>

          {/* Offers with Copy */}
          <div className="space-y-2 border-y border-slate-100 py-4">
            <div className="text-xs font-semibold text-[#171A2B]">Available Offers</div>
            {[
              { code: 'NEXORA10', desc: '10% off orders ₹4,999+ (max ₹5,000)' },
              { code: 'WELCOME1000', desc: 'Flat ₹1,000 off orders ₹10,000+' },
            ].map((o) => (
              <div key={o.code} className="flex items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-2 text-[#777E93]">
                  <Tag className="h-3.5 w-3.5 text-[#536DFF] shrink-0" />
                  <span><strong className="text-[#171A2B] font-mono">{o.code}</strong> — {o.desc}</span>
                </div>
                <button
                  onClick={() => copyOffer(o.code)}
                  className="inline-flex items-center gap-1 text-[11px] font-medium text-[#536DFF] hover:text-[#101426] shrink-0"
                >
                  {copiedCode === o.code ? <><Check className="h-3 w-3" /> Copied</> : <><Copy className="h-3 w-3" /> Copy</>}
                </button>
              </div>
            ))}
          </div>

          {/* Variants + Qty */}
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <div className="mb-2 text-xs font-medium text-[#171A2B]">Variant</div>
              <div className="flex flex-wrap gap-2">
                {product.variants.map((v) => (
                  <button
                    key={v.id}
                    onClick={() => setSelectedVariantId(v.id)}
                    className={`rounded-lg border px-3 py-2 text-xs font-medium transition-colors ${
                      selectedVariantId === v.id
                        ? 'border-[#101426] bg-[#101426] text-white'
                        : 'border-slate-200 bg-white text-[#171A2B] hover:border-slate-400'
                    }`}
                  >
                    {v.label} {v.priceDelta > 0 ? `(+${formatINR(v.priceDelta)})` : ''}
                  </button>
                ))}
              </div>
            </div>
            <select
              aria-label="Quantity"
              value={qty}
              onChange={(e) => setQty(Number(e.target.value))}
              className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium tabular-nums"
            >
              {[1, 2, 3, 4, 5].map((n) => (
                <option key={n} value={n}>Qty {n}</option>
              ))}
            </select>
          </div>

          {/* Exchange Estimator (for devices) */}
          {['smartphones', 'laptops', 'wearables'].includes(product.category) && (
            <div className="rounded-xl bg-[#F8F9FC] border border-slate-200 p-4 space-y-2.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-[#171A2B] inline-flex items-center gap-1.5">
                  <RefreshCw className="h-3.5 w-3.5 text-[#536DFF]" /> Demo Exchange Estimator
                </span>
                <span className="text-[11px] text-[#777E93]">Optional estimate</span>
              </div>
              <div className="flex flex-wrap gap-2">
                {([
                  ['none', 'No Exchange'],
                  ['good', 'Good Condition'],
                  ['mint', 'Flawless / Mint'],
                ] as const).map(([key, label]) => (
                  <button
                    key={key}
                    onClick={() => setExchangeCondition(key)}
                    className={`rounded-lg border px-3 py-1.5 text-xs font-medium ${
                      exchangeCondition === key ? 'border-[#536DFF] bg-[#EAE7FF]/50 text-[#536DFF]' : 'border-slate-200 bg-white text-[#777E93]'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* EMI Estimator */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 px-4 py-3 text-xs">
            <div>
              <div className="font-medium text-[#171A2B]">No-Cost Demo EMI</div>
              <div className="text-[#777E93] tabular-nums">Est. <strong className="text-[#171A2B]">{formatINR(monthlyEmi)}/mo</strong> × {emiMonths} months</div>
            </div>
            <div className="flex gap-1">
              {[3, 6, 9, 12].map((m) => (
                <button
                  key={m}
                  onClick={() => setEmiMonths(m)}
                  className={`rounded-md px-2 py-1 font-medium tabular-nums ${emiMonths === m ? 'bg-[#101426] text-white' : 'bg-slate-100 text-[#777E93]'}`}
                >
                  {m}m
                </button>
              ))}
            </div>
          </div>

          {/* Primary Actions */}
          <div className="grid grid-cols-2 gap-3">
            <button
              onClick={() => onAddToCart(product.id, variant.id, qty)}
              className="rounded-lg bg-[#101426] py-3 text-sm font-medium text-white hover:bg-[#171B30] transition-colors"
            >
              Add to Bag
            </button>
            <button
              onClick={() => onBuyNow(product.id, variant.id, qty)}
              className="rounded-lg bg-[#7657FF] py-3 text-sm font-medium text-white hover:bg-[#536DFF] transition-colors"
            >
              Buy Now
            </button>
          </div>

          {/* Delivery Pincode */}
          <div className="border-t border-slate-100 pt-4 space-y-2">
            <div className="flex gap-2">
              <input
                value={pinInput}
                onChange={(e) => setPinInput(e.target.value)}
                placeholder="Delivery pincode (e.g. 560038)"
                maxLength={6}
                className="flex-1 rounded-lg border border-slate-200 px-3 py-2 text-xs focus:border-[#7657FF] focus:outline-none"
              />
              <button onClick={checkPin} className="rounded-lg border border-slate-200 px-4 py-2 text-xs font-medium hover:bg-slate-50">
                Check
              </button>
            </div>
            {pinMsg && <p className="text-xs text-[#20C997] font-medium">{pinMsg}</p>}
            <div className="flex flex-wrap gap-4 text-xs text-[#777E93] pt-1">
              <span className="inline-flex items-center gap-1.5"><Truck className="h-3.5 w-3.5" /> Free delivery ₹2,999+</span>
              <span className="inline-flex items-center gap-1.5"><ShieldCheck className="h-3.5 w-3.5" /> 14-day replacement</span>
            </div>
          </div>
        </div>
      </div>

      {/* Ratings Breakdown + Reviews */}
      <section className="mt-14 border-t border-slate-200 pt-10 grid gap-10 lg:grid-cols-12">
        <div className="lg:col-span-4 space-y-4">
          <h2 className="text-xl font-bold text-[#171A2B]">Ratings & Reviews</h2>
          <div className="flex items-baseline gap-2">
            <span className="text-4xl font-bold text-[#171A2B] tabular-nums">{product.rating}</span>
            <Star className="h-5 w-5 fill-[#20C997] text-[#20C997]" />
            <span className="text-xs text-[#777E93] tabular-nums">{product.ratingCount} ratings</span>
          </div>
          <div className="space-y-1.5">
            {ratingBreakdown.map((b) => (
              <div key={b.star} className="flex items-center gap-2 text-xs">
                <span className="w-6 tabular-nums text-[#777E93]">{b.star}★</span>
                <div className="flex-1 h-1.5 rounded-full bg-slate-200 overflow-hidden">
                  <div className="h-full rounded-full bg-[#101426]" style={{ width: `${b.pct}%` }} />
                </div>
                <span className="w-8 text-right tabular-nums text-[#777E93]">{b.pct}%</span>
              </div>
            ))}
          </div>
          <form onSubmit={handleReviewSubmit} className="pt-4 border-t border-slate-200 space-y-3">
            <div className="text-xs font-semibold text-[#171A2B]">Write a Review</div>
            <select value={revRating} onChange={(e) => setRevRating(Number(e.target.value))} className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs">
              {[5, 4, 3, 2, 1].map((n) => <option key={n} value={n}>{n} out of 5 stars</option>)}
            </select>
            <input value={revTitle} onChange={(e) => setRevTitle(e.target.value)} placeholder="Headline" required className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs" />
            <textarea value={revBody} onChange={(e) => setRevBody(e.target.value)} placeholder="Share your experience..." rows={2} required className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs" />
            <button type="submit" className="w-full rounded-lg bg-[#101426] py-2 text-xs font-medium text-white">Submit Review</button>
          </form>
        </div>

        <div className="lg:col-span-8 space-y-8">
          <div className="divide-y divide-slate-200">
            {productReviews.length === 0 ? (
              <p className="text-sm text-[#777E93]">No reviews yet. Submit the first verified review.</p>
            ) : (
              productReviews.map((r) => (
                <article key={r.id} className="py-4 first:pt-0">
                  <div className="flex items-center justify-between text-xs text-[#777E93]">
                    <span>{r.author} · {r.date}</span>
                    <span className={r.sentiment === 'POSITIVE' ? 'text-[#20C997] font-medium' : r.sentiment === 'NEGATIVE' ? 'text-[#FF7B72] font-medium' : 'font-medium'}>
                      {r.sentiment} ({r.score})
                    </span>
                  </div>
                  <h3 className="mt-1 text-sm font-semibold text-[#171A2B]">{r.title} · {r.rating}/5</h3>
                  <p className="mt-1 text-sm text-[#777E93]">{r.body}</p>
                </article>
              ))
            )}
          </div>

          {/* Questions & Answers (Flipkart feature) */}
          <div className="border-t border-slate-200 pt-8 space-y-4">
            <h3 className="text-lg font-bold text-[#171A2B]">Questions & Answers</h3>
            <form onSubmit={handleAsk} className="flex gap-2">
              <input
                value={qText}
                onChange={(e) => setQText(e.target.value)}
                placeholder="Ask about warranty, specs, or compatibility..."
                className="flex-1 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs"
              />
              <button type="submit" className="rounded-lg bg-[#101426] px-4 py-2 text-xs font-medium text-white">Ask</button>
            </form>
            <div className="divide-y divide-slate-100">
              {productQuestions.map((q) => (
                <div key={q.id} className="py-3 text-xs space-y-1">
                  <div className="font-semibold text-[#171A2B]">Q: {q.question}</div>
                  <div className="text-[#777E93]">A: {q.answer}</div>
                </div>
              ))}
              {productQuestions.length === 0 && (
                <p className="text-xs text-[#777E93]">No questions yet. Ask the first question above.</p>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* TF-IDF Similar Products */}
      <section className="mt-14 border-t border-slate-200 pt-10">
        <div className="mb-5 flex items-baseline justify-between">
          <h2 className="text-xl font-bold text-[#171A2B]">Similar Products</h2>
          <span className="text-xs font-mono text-[#777E93]">TF-IDF Cosine Match</span>
        </div>
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {similar.map(({ product: sp, score }) => (
            <button
              key={sp.id}
              onClick={() => onSelectProduct(sp)}
              className="group text-left rounded-xl border border-slate-200 bg-white overflow-hidden hover:shadow-md transition-all"
            >
              <ProductVisual product={sp} className="aspect-[4/3]" />
              <div className="p-4">
                <div className="flex justify-between text-[11px] text-[#777E93]">
                  <span>{sp.brand}</span>
                  <span className="font-mono tabular-nums">sim {score.toFixed(2)}</span>
                </div>
                <div className="mt-1 truncate text-sm font-semibold text-[#171A2B]">{sp.name}</div>
                <div className="mt-1 text-sm font-semibold tabular-nums">{formatINR(sp.price)}</div>
              </div>
            </button>
          ))}
        </div>
      </section>
    </div>
  );
}
