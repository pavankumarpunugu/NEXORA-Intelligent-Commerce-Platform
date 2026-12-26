import { useState } from 'react';
import { ArrowRight, Star, X } from 'lucide-react';
import type { Product } from '../types';
import { formatINR } from '../utils/commerce';
import { ProductVisual } from './BrandMark';

interface Props {
  product: Product | null;
  onClose: () => void;
  onAddToCart: (productId: string, variantId: string, quantity: number) => void;
  onOpenFullPage: (product: Product) => void;
}

export function QuickViewModal({ product, onClose, onAddToCart, onOpenFullPage }: Props) {
  const [variantId, setVariantId] = useState(product?.variants[0]?.id || '');

  if (!product) return null;
  const activeVariant = product.variants.find((v) => v.id === variantId) || product.variants[0];
  const price = product.price + (activeVariant?.priceDelta || 0);
  const mrp = product.originalPrice + (activeVariant?.priceDelta || 0);
  const pct = mrp > price ? Math.round(((mrp - price) / mrp) * 100) : 0;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#101426]/55 backdrop-blur-[2px] p-4">
      <div
        role="dialog"
        aria-label={`Quick view ${product.name}`}
        className="nx-animate-fade-up relative w-full max-w-2xl rounded-2xl border border-slate-200 bg-white overflow-hidden shadow-2xl grid sm:grid-cols-12"
      >
        <button
          onClick={onClose}
          aria-label="Close quick view"
          className="absolute right-3 top-3 z-10 rounded-full bg-white p-1.5 text-[#777E93] shadow-sm hover:text-[#171A2B]"
        >
          <X className="h-4 w-4" />
        </button>

        <div className="sm:col-span-5 bg-white p-4 flex items-center justify-center border-b sm:border-b-0 sm:border-r border-slate-100">
          <ProductVisual product={product} className="aspect-square w-full" />
        </div>

        <div className="sm:col-span-7 p-6 flex flex-col justify-between gap-5">
          <div>
            <div className="text-xs text-[#777E93]">
              {product.brand} · {product.categoryLabel} · <span className="font-mono">{product.sku}</span>
            </div>
            <h2 className="mt-1.5 text-lg font-bold text-[#171A2B]">{product.name}</h2>
            <div className="mt-1.5 flex items-center gap-2 text-xs">
              <span className="inline-flex items-center gap-1 font-semibold text-[#20C997] tabular-nums">
                {product.rating} <Star className="h-3 w-3 fill-current" />
              </span>
              <span className="text-[#777E93] tabular-nums">{product.ratingCount} ratings</span>
            </div>
            <div className="mt-3 flex items-baseline gap-2.5">
              <span className="text-2xl font-bold text-[#171A2B] tabular-nums">{formatINR(price)}</span>
              {pct > 0 && (
                <>
                  <span className="text-sm text-[#777E93] line-through tabular-nums">{formatINR(mrp)}</span>
                  <span className="text-xs font-semibold text-[#20C997] tabular-nums">{pct}% off</span>
                </>
              )}
            </div>
            <p className="mt-3 text-xs leading-relaxed text-[#777E93]">{product.shortDescription}</p>

            <div className="mt-4">
              <div className="mb-1.5 text-[11px] font-medium text-[#171A2B]">Select Option</div>
              <div className="flex flex-wrap gap-1.5">
                {product.variants.map((v) => (
                  <button
                    key={v.id}
                    onClick={() => setVariantId(v.id)}
                    className={`rounded-lg border px-2.5 py-1.5 text-xs font-medium ${
                      activeVariant.id === v.id
                        ? 'border-[#101426] bg-[#101426] text-white'
                        : 'border-slate-200 text-[#171A2B] hover:border-slate-400'
                    }`}
                  >
                    {v.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="space-y-2">
            <button
              onClick={() => {
                onAddToCart(product.id, activeVariant.id, 1);
                onClose();
              }}
              className="w-full rounded-lg bg-[#101426] py-2.5 text-sm font-medium text-white hover:bg-[#171B30]"
            >
              Add to Bag
            </button>
            <button
              onClick={() => {
                onClose();
                onOpenFullPage(product);
              }}
              className="w-full inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-200 py-2 text-xs font-medium text-[#171A2B] hover:bg-slate-50"
            >
              View Full Specifications, EMI & Q&A <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
