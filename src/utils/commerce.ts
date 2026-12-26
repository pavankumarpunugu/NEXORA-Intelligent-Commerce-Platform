import type { Coupon, Product } from '../types';

export const TAX_RATE = 0.18;
export const FREE_SHIPPING_THRESHOLD = 2999;
export const STANDARD_SHIPPING_FEE = 149;
export const EXPRESS_SHIPPING_FEE = 349;

export function formatINR(amount: number): string {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: amount % 1 === 0 ? 0 : 2,
  }).format(amount);
}

/** Exact integer-paisa math mirroring Django's Decimal checkout calculation. */
export function computeTotals(
  subtotal: number,
  discount: number,
  deliveryMethod: 'STANDARD' | 'EXPRESS',
) {
  const subPaisa = Math.round(subtotal * 100);
  const discPaisa = Math.round(Math.min(discount, subtotal) * 100);
  const taxablePaisa = Math.max(0, subPaisa - discPaisa);
  const taxPaisa = Math.round(taxablePaisa * TAX_RATE);
  const shipPaisa =
    deliveryMethod === 'EXPRESS'
      ? EXPRESS_SHIPPING_FEE * 100
      : taxablePaisa >= FREE_SHIPPING_THRESHOLD * 100
      ? 0
      : STANDARD_SHIPPING_FEE * 100;
  const totalPaisa = taxablePaisa + taxPaisa + shipPaisa;
  return {
    subtotal: subPaisa / 100,
    discount: discPaisa / 100,
    tax: taxPaisa / 100,
    shipping: shipPaisa / 100,
    total: totalPaisa / 100,
  };
}

export function validateCoupon(
  code: string,
  subtotal: number,
  coupons: Coupon[],
): { coupon: Coupon | null; discount: number; error: string | null } {
  const cleaned = code.trim().toUpperCase();
  if (!cleaned) return { coupon: null, discount: 0, error: null };
  const found = coupons.find((c) => c.code.toUpperCase() === cleaned && c.active);
  if (!found) return { coupon: null, discount: 0, error: 'Invalid or inactive coupon code.' };
  if (subtotal < found.minOrder) {
    return {
      coupon: null,
      discount: 0,
      error: `Minimum order amount of ${formatINR(found.minOrder)} required.`,
    };
  }
  const raw = found.type === 'PERCENT' ? (subtotal * found.value) / 100 : found.value;
  const capped = found.maxDiscount ? Math.min(raw, found.maxDiscount) : raw;
  return { coupon: found, discount: Math.round(Math.min(capped, subtotal) * 100) / 100, error: null };
}

/** Client-side TF-IDF cosine similarity mirroring apps/recommendations/tfidf_recommender.py. */
const STOP_WORDS = new Set(['the', 'and', 'for', 'with', 'that', 'this', 'from', 'are', 'your', 'our', 'into']);

function tokenize(text: string): string[] {
  return (text.toLowerCase().match(/[a-z0-9]+/g) || []).filter((t) => t.length > 1 && !STOP_WORDS.has(t));
}

export function getTfidfSimilarProducts(
  targetId: string,
  products: Product[],
  limit = 4,
): { product: Product; score: number }[] {
  const docs = products.map((p) =>
    tokenize(`${p.name} ${p.brand} ${p.categoryLabel} ${p.tags.join(' ')} ${p.shortDescription}`),
  );
  const N = docs.length;
  const df = new Map<string, number>();
  docs.forEach((tokens) => {
    new Set(tokens).forEach((t) => df.set(t, (df.get(t) || 0) + 1));
  });

  const vectors = docs.map((tokens) => {
    const tf = new Map<string, number>();
    tokens.forEach((t) => tf.set(t, (tf.get(t) || 0) + 1));
    const vec = new Map<string, number>();
    let normSq = 0;
    tf.forEach((count, term) => {
      const idf = Math.log((N + 1) / ((df.get(term) || 0) + 1)) + 1;
      const w = count * idf;
      vec.set(term, w);
      normSq += w * w;
    });
    return { vec, norm: Math.sqrt(normSq) || 1 };
  });

  const targetIdx = products.findIndex((p) => p.id === targetId);
  if (targetIdx < 0) return [];
  const tVec = vectors[targetIdx];

  return products
    .map((p, i) => {
      if (i === targetIdx) return null;
      let dot = 0;
      tVec.vec.forEach((w, term) => {
        const ow = vectors[i].vec.get(term);
        if (ow) dot += w * ow;
      });
      const score = dot / (tVec.norm * vectors[i].norm);
      return { product: p, score: Number(score.toFixed(3)) };
    })
    .filter((x): x is { product: Product; score: number } => x !== null)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);
}

const POS_WORDS = new Set([
  'excellent', 'amazing', 'great', 'love', 'fast', 'premium', 'solid', 'comfortable',
  'sharp', 'crisp', 'reliable', 'worth', 'best', 'smooth', 'sleek', 'outstanding', 'quiet', 'clean',
]);
const NEG_WORDS = new Set([
  'bad', 'poor', 'terrible', 'broken', 'slow', 'heavy', 'cheap', 'disappointed',
  'defect', 'worst', 'noisy', 'uncomfortable', 'damaged', 'overpriced', 'issue', 'problem',
]);

export function classifySentiment(
  text: string,
  rating: number,
): { sentiment: 'POSITIVE' | 'NEUTRAL' | 'NEGATIVE'; score: number } {
  const tokens = tokenize(text);
  let pos = 0;
  let neg = 0;
  tokens.forEach((t) => {
    if (POS_WORDS.has(t)) pos += 1;
    if (NEG_WORDS.has(t)) neg += 1;
  });
  const lex = (pos - neg) / Math.max(1, pos + neg);
  const sig = (rating - 3) / 2;
  const score = Number((0.6 * sig + 0.4 * lex).toFixed(2));
  if (score >= 0.25) return { sentiment: 'POSITIVE', score };
  if (score <= -0.25) return { sentiment: 'NEGATIVE', score };
  return { sentiment: 'NEUTRAL', score };
}

export function downloadCSV(filename: string, headers: string[], rows: (string | number | boolean)[][]) {
  const esc = (v: string | number | boolean) => `"${String(v).replace(/"/g, '""')}"`;
  const csv = [headers.map(esc).join(','), ...rows.map((r) => r.map(esc).join(','))].join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}
