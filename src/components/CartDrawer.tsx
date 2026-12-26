import { useState } from 'react';
import { Bookmark, Minus, Plus, Trash2, X } from 'lucide-react';
import type { CartItem, Coupon, Product } from '../types';
import { computeTotals, formatINR, validateCoupon } from '../utils/commerce';
import { ProductVisual } from './BrandMark';

interface Props {
  open: boolean;
  onClose: () => void;
  items: CartItem[];
  savedForLater: CartItem[];
  products: Product[];
  coupons: Coupon[];
  appliedCoupon: string;
  onApplyCoupon: (code: string) => void;
  onUpdateQty: (productId: string, variantId: string, delta: number) => void;
  onRemove: (productId: string, variantId: string) => void;
  onSaveForLater: (item: CartItem) => void;
  onMoveToCart: (item: CartItem) => void;
  onRemoveSaved: (productId: string, variantId: string) => void;
  onCheckout: () => void;
}

export function CartDrawer({
  open,
  onClose,
  items,
  savedForLater,
  products,
  coupons,
  appliedCoupon,
  onApplyCoupon,
  onUpdateQty,
  onRemove,
  onSaveForLater,
  onMoveToCart,
  onRemoveSaved,
  onCheckout,
}: Props) {
  const [couponInput, setCouponInput] = useState(appliedCoupon);
  const [couponMsg, setCouponMsg] = useState<string | null>(null);

  if (!open) return null;

  const resolved = items
    .map((item) => {
      const product = products.find((p) => p.id === item.productId);
      if (!product) return null;
      const variant = product.variants.find((v) => v.id === item.variantId) || product.variants[0];
      const unitPrice = product.price + (variant?.priceDelta || 0);
      return { item, product, variant, unitPrice, lineTotal: unitPrice * item.quantity };
    })
    .filter((x): x is NonNullable<typeof x> => x !== null);

  const subtotal = resolved.reduce((acc, r) => acc + r.lineTotal, 0);
  const mrpTotal = resolved.reduce((acc, r) => {
    const vDelta = r.variant?.priceDelta || 0;
    return acc + (r.product.originalPrice + vDelta) * r.item.quantity;
  }, 0);
  const mrpSavings = Math.max(0, mrpTotal - subtotal);

  const couponResult = validateCoupon(appliedCoupon, subtotal, coupons);
  const totals = computeTotals(subtotal, couponResult.discount, 'STANDARD');

  const applyCode = (code: string) => {
    setCouponInput(code);
    const res = validateCoupon(code, subtotal, coupons);
    if (res.error) {
      setCouponMsg(res.error);
      onApplyCoupon('');
    } else if (res.coupon) {
      setCouponMsg(`Applied ${res.coupon.code} (−${formatINR(res.discount)})`);
      onApplyCoupon(res.coupon.code);
    } else {
      setCouponMsg(null);
      onApplyCoupon('');
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-[#101426]/40 backdrop-blur-[2px]">
      <div
        className="nx-animate-drawer flex h-full w-full max-w-md flex-col bg-white shadow-2xl"
        role="dialog"
        aria-label="Shopping Bag"
      >
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
          <h2 className="text-base font-semibold text-[#171A2B]">
            Shopping Bag <span className="ml-1 font-normal text-[#777E93] tabular-nums">({resolved.reduce((s, r) => s + r.item.quantity, 0)})</span>
          </h2>
          <button
            onClick={onClose}
            aria-label="Close bag"
            className="rounded-lg p-2 text-[#777E93] hover:bg-slate-100 hover:text-[#171A2B]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-6 py-4 space-y-6">
          {resolved.length === 0 ? (
            <div className="py-12 text-center">
              <p className="text-base font-medium text-[#171A2B]">Your bag is empty</p>
              <p className="mt-1 text-sm text-[#777E93]">Add items from the catalog or move one up from Saved for Later.</p>
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {resolved.map(({ item, product, variant, unitPrice, lineTotal }) => (
                <div key={`${item.productId}-${item.variantId}`} className="flex gap-4 py-4">
                  <div className="w-20 shrink-0 overflow-hidden rounded-lg border border-slate-100">
                    <ProductVisual product={product} className="aspect-square" />
                  </div>
                  <div className="flex flex-1 flex-col justify-between min-w-0">
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <p className="truncate text-sm font-semibold text-[#171A2B]">{product.name}</p>
                        <button
                          onClick={() => onRemove(item.productId, item.variantId)}
                          aria-label={`Remove ${product.name}`}
                          className="text-[#777E93] hover:text-[#FF7B72] shrink-0"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                      <p className="text-xs text-[#777E93]">{product.brand} · {variant?.label}</p>
                    </div>
                    <div className="mt-3 flex items-center justify-between gap-2">
                      <div className="inline-flex items-center rounded-lg border border-slate-200">
                        <button onClick={() => onUpdateQty(item.productId, item.variantId, -1)} className="px-2 py-1 hover:bg-slate-50" aria-label="Decrease">
                          <Minus className="h-3.5 w-3.5" />
                        </button>
                        <span className="px-2 text-xs font-medium tabular-nums">{item.quantity}</span>
                        <button
                          onClick={() => onUpdateQty(item.productId, item.variantId, 1)}
                          disabled={item.quantity >= (variant?.stock ?? product.stock)}
                          className="px-2 py-1 hover:bg-slate-50 disabled:opacity-40"
                          aria-label="Increase"
                        >
                          <Plus className="h-3.5 w-3.5" />
                        </button>
                      </div>
                      <div className="text-right">
                        <div className="text-sm font-semibold text-[#171A2B] tabular-nums">{formatINR(lineTotal)}</div>
                        {item.quantity > 1 && <div className="text-[11px] text-[#777E93] tabular-nums">{formatINR(unitPrice)} each</div>}
                      </div>
                    </div>
                    <button
                      onClick={() => onSaveForLater(item)}
                      className="mt-2 inline-flex items-center gap-1 text-[11px] font-medium text-[#536DFF] hover:underline self-start"
                    >
                      <Bookmark className="h-3 w-3" /> Save for later
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Save for Later Shelf (Flipkart feature) */}
          {savedForLater.length > 0 && (
            <div className="border-t border-slate-200 pt-4">
              <div className="text-xs font-semibold text-[#171A2B] mb-2">Saved for Later ({savedForLater.length})</div>
              <div className="space-y-3">
                {savedForLater.map((s) => {
                  const p = products.find((x) => x.id === s.productId);
                  if (!p) return null;
                  return (
                    <div key={`${s.productId}-${s.variantId}`} className="flex items-center justify-between gap-3 rounded-lg bg-[#F8F9FC] p-2.5 text-xs">
                      <div className="min-w-0">
                        <div className="truncate font-medium text-[#171A2B]">{p.name}</div>
                        <div className="text-[#777E93] tabular-nums">{formatINR(p.price)}</div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <button onClick={() => onMoveToCart(s)} className="font-semibold text-[#536DFF] hover:underline">Move to Bag</button>
                        <button onClick={() => onRemoveSaved(s.productId, s.variantId)} className="text-[#777E93] hover:text-[#FF7B72]">Remove</button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {resolved.length > 0 && (
          <div className="border-t border-slate-200 bg-[#F8F9FC] px-6 py-4 space-y-3">
            <div>
              <div className="flex gap-2">
                <input
                  value={couponInput}
                  onChange={(e) => setCouponInput(e.target.value)}
                  placeholder="Enter coupon code"
                  className="flex-1 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-[#171A2B] focus:border-[#7657FF] focus:outline-none"
                />
                <button
                  onClick={() => applyCode(couponInput)}
                  className="rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium hover:bg-slate-50"
                >
                  Apply
                </button>
              </div>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {coupons.filter((c) => c.active).map((c) => (
                  <button
                    key={c.code}
                    onClick={() => applyCode(c.code)}
                    className="text-[11px] font-mono text-[#536DFF] underline underline-offset-2 hover:text-[#101426]"
                  >
                    Use {c.code}
                  </button>
                ))}
              </div>
              {couponMsg && <p className="mt-1 text-xs text-[#536DFF]">{couponMsg}</p>}
            </div>

            <div className="space-y-1 text-xs">
              <div className="flex justify-between text-[#777E93]">
                <span>Price ({resolved.reduce((s, r) => s + r.item.quantity, 0)} items)</span>
                <span className="tabular-nums text-[#171A2B]">{formatINR(totals.subtotal)}</span>
              </div>
              {totals.discount > 0 && (
                <div className="flex justify-between text-[#20C997]">
                  <span>Coupon Discount</span>
                  <span className="tabular-nums">−{formatINR(totals.discount)}</span>
                </div>
              )}
              <div className="flex justify-between text-[#777E93]">
                <span>Estimated GST (18%)</span>
                <span className="tabular-nums text-[#171A2B]">{formatINR(totals.tax)}</span>
              </div>
              <div className="flex justify-between text-[#777E93]">
                <span>Delivery</span>
                <span className="tabular-nums text-[#171A2B]">{totals.shipping === 0 ? 'Free' : formatINR(totals.shipping)}</span>
              </div>
              <div className="flex justify-between border-t border-slate-200 pt-2 text-sm font-bold text-[#171A2B]">
                <span>Total Amount</span>
                <span className="tabular-nums">{formatINR(totals.total)}</span>
              </div>
              {(mrpSavings + totals.discount) > 0 && (
                <div className="text-[11px] font-medium text-[#20C997]">
                  You will save {formatINR(mrpSavings + totals.discount)} on this order
                </div>
              )}
            </div>

            <button
              onClick={onCheckout}
              className="w-full rounded-lg bg-[#101426] py-3 text-sm font-medium text-white hover:bg-[#171B30]"
            >
              Proceed to Demo Checkout
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
