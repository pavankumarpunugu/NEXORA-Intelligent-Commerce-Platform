import { Star, X } from 'lucide-react';
import type { Product } from '../types';
import { formatINR } from '../utils/commerce';
import { ProductVisual } from './BrandMark';

interface Props {
  open: boolean;
  products: Product[];
  onClose: () => void;
  onRemove: (id: string) => void;
  onAddToCart: (id: string) => void;
  onOpenProduct: (p: Product) => void;
}

export function CompareModal({ open, products, onClose, onRemove, onAddToCart, onOpenProduct }: Props) {
  if (!open || products.length === 0) return null;

  const specRows: { label: string; render: (p: Product) => string }[] = [
    { label: 'Brand', render: (p) => p.brand },
    { label: 'Category', render: (p) => p.categoryLabel },
    { label: 'SKU', render: (p) => p.sku },
    { label: 'Original MRP', render: (p) => formatINR(p.originalPrice) },
    {
      label: 'Discount',
      render: (p) =>
        p.originalPrice > p.price
          ? `${Math.round(((p.originalPrice - p.price) / p.originalPrice) * 100)}% off`
          : '—',
    },
    { label: 'Availability', render: (p) => (p.stock > 0 ? `${p.stock} in stock` : 'Out of stock') },
    { label: 'Delivery', render: (p) => (p.price >= 2999 ? 'Free Standard (3–5d)' : '₹149 Standard (3–5d)') },
    { label: 'Warranty', render: (p) => p.specs.Warranty || '1 Year Official' },
    { label: 'Returns', render: (p) => p.specs.Returns || '14-Day Return Window' },
  ];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#101426]/55 backdrop-blur-[2px] p-4">
      <div
        role="dialog"
        aria-label="Compare Products"
        className="nx-animate-fade-up w-full max-w-4xl max-h-[88vh] overflow-y-auto rounded-2xl border border-slate-200 bg-white shadow-2xl"
      >
        <div className="sticky top-0 z-10 flex items-center justify-between border-b border-slate-200 bg-white px-6 py-4">
          <div>
            <h2 className="text-lg font-bold text-[#171A2B]">Side-by-Side Comparison</h2>
            <p className="text-xs text-[#777E93]">Comparing {products.length} selected items</p>
          </div>
          <button
            onClick={onClose}
            aria-label="Close comparison"
            className="rounded-lg p-2 text-[#777E93] hover:bg-slate-100 hover:text-[#171A2B]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="overflow-x-auto p-6">
          <table className="w-full text-sm border-collapse min-w-[540px]">
            <thead>
              <tr>
                <th className="w-36 pb-4 text-left align-top text-xs font-semibold text-[#777E93]">Specification</th>
                {products.map((p) => (
                  <th key={p.id} className="px-3 pb-4 text-left align-top w-52">
                    <div className="relative rounded-xl border border-slate-200 p-3 bg-[#F8F9FC]">
                      <button
                        onClick={() => onRemove(p.id)}
                        aria-label={`Remove ${p.name} from compare`}
                        className="absolute right-2 top-2 rounded-full bg-white p-1 text-[#777E93] shadow-sm hover:text-[#FF7B72]"
                      >
                        <X className="h-3 w-3" />
                      </button>
                      <button onClick={() => { onClose(); onOpenProduct(p); }} className="block w-full text-left">
                        <ProductVisual product={p} className="aspect-[4/3] rounded-lg" />
                        <div className="mt-2.5 text-xs font-semibold text-[#171A2B] line-clamp-2">{p.name}</div>
                      </button>
                      <div className="mt-1.5 flex items-center justify-between">
                        <span className="text-sm font-bold text-[#171A2B] tabular-nums">{formatINR(p.price)}</span>
                        <span className="inline-flex items-center gap-0.5 text-xs font-medium text-[#20C997] tabular-nums">
                          {p.rating} <Star className="h-3 w-3 fill-current" />
                        </span>
                      </div>
                      <button
                        onClick={() => onAddToCart(p.id)}
                        className="mt-3 w-full rounded-lg bg-[#101426] py-2 text-xs font-medium text-white hover:bg-[#171B30]"
                      >
                        Add to Bag
                      </button>
                    </div>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {specRows.map((row) => (
                <tr key={row.label}>
                  <td className="py-3 text-xs font-medium text-[#777E93]">{row.label}</td>
                  {products.map((p) => (
                    <td key={p.id} className="px-3 py-3 text-xs font-medium text-[#171A2B] tabular-nums">
                      {row.render(p)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
