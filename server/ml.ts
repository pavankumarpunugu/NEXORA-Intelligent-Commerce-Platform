import { GoogleGenAI } from '@google/genai';

export interface MLProductRow {
  id: string;
  sku: string;
  name: string;
  brand: string;
  categoryLabel: string;
  price: number;
  stock: number;
  tags: string[];
  shortDescription: string;
}

const STOP_WORDS = new Set([
  'the', 'and', 'for', 'with', 'that', 'this', 'from', 'are', 'your', 'our', 'into', 'have', 'was',
]);

function tokenize(text: string): string[] {
  return (text.toLowerCase().match(/[a-z0-9]+/g) || []).filter(
    (t) => t.length > 1 && !STOP_WORDS.has(t),
  );
}

const POS_WORDS = new Set([
  'excellent', 'amazing', 'great', 'love', 'fast', 'premium', 'solid', 'comfortable',
  'sharp', 'crisp', 'reliable', 'worth', 'best', 'smooth', 'sleek', 'outstanding',
  'quiet', 'clean', 'happy', 'superb', 'impressive', 'durable', 'perfect',
]);
const NEG_WORDS = new Set([
  'bad', 'poor', 'terrible', 'broken', 'slow', 'heavy', 'cheap', 'disappointed',
  'defect', 'worst', 'noisy', 'uncomfortable', 'damaged', 'overpriced', 'issue',
  'problem', 'hate', 'awful', 'returned', 'waste',
]);

export function classifySentimentServer(
  text: string,
  rating: number,
): { sentiment: 'POSITIVE' | 'NEUTRAL' | 'NEGATIVE'; score: number } {
  const tokens = tokenize(text);
  let pos = 0;
  let neg = 0;
  for (const t of tokens) {
    if (POS_WORDS.has(t)) pos += 1;
    if (NEG_WORDS.has(t)) neg += 1;
  }
  const lex = (pos - neg) / Math.max(1, pos + neg);
  const sig = (rating - 3) / 2;
  const score = Number((0.6 * sig + 0.4 * lex).toFixed(2));
  if (score >= 0.25) return { sentiment: 'POSITIVE', score };
  if (score <= -0.25) return { sentiment: 'NEGATIVE', score };
  return { sentiment: 'NEUTRAL', score };
}

export function computeTfidfSimilar(
  targetId: string,
  products: MLProductRow[],
  limit = 6,
): { product: MLProductRow; score: number }[] {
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
    .filter((x): x is { product: MLProductRow; score: number } => x !== null)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);
}

export interface RfmCustomer {
  email: string;
  recencyDays: number;
  frequency: number;
  monetary: number;
}

export function computeKMeansRfm(customers: RfmCustomer[]) {
  if (customers.length < 4) {
    return {
      sufficient: false,
      message: `Need at least 4 customers with non-cancelled orders to compute K-Means RFM clusters (currently ${customers.length}).`,
      segments: [],
      assignments: [],
    };
  }

  // Standardize R (inverted so higher is better), F, M
  const norm = (vals: number[]) => {
    const mean = vals.reduce((a, b) => a + b, 0) / vals.length;
    const std = Math.sqrt(vals.reduce((a, b) => a + (b - mean) ** 2, 0) / vals.length) || 1;
    return vals.map((v) => (v - mean) / std);
  };

  const rZ = norm(customers.map((c) => -c.recencyDays));
  const fZ = norm(customers.map((c) => c.frequency));
  const mZ = norm(customers.map((c) => c.monetary));
  const pts = customers.map((_, i) => [rZ[i], fZ[i], mZ[i]]);

  // Deterministic k=4 initialization spread by composite score
  const k = Math.min(4, customers.length);
  const scored = pts.map((p, idx) => ({ idx, s: p[0] + p[1] + p[2] })).sort((a, b) => b.s - a.s);
  let centroids = Array.from({ length: k }, (_, c) => {
    const pick = scored[Math.min(scored.length - 1, Math.floor((c * scored.length) / k))].idx;
    return [...pts[pick]];
  });

  let labels = new Array<number>(pts.length).fill(0);
  for (let iter = 0; iter < 15; iter++) {
    let changed = false;
    labels = pts.map((p, idx) => {
      let best = 0;
      let bestDist = Infinity;
      for (let c = 0; c < k; c++) {
        const d = (p[0] - centroids[c][0]) ** 2 + (p[1] - centroids[c][1]) ** 2 + (p[2] - centroids[c][2]) ** 2;
        if (d < bestDist) {
          bestDist = d;
          best = c;
        }
      }
      if (best !== labels[idx]) changed = true;
      return best;
    });
    centroids = Array.from({ length: k }, (_, c) => {
      const members = pts.filter((_, i) => labels[i] === c);
      if (!members.length) return centroids[c];
      return [0, 1, 2].map((dim) => members.reduce((s, m) => s + m[dim], 0) / members.length);
    });
    if (!changed) break;
  }

  // Sort cluster indices by avg monetary desc so labels are meaningful
  const clusterMeta = Array.from({ length: k }, (_, c) => {
    const members = customers.filter((_, i) => labels[i] === c);
    const avgRecency = members.length ? members.reduce((s, m) => s + m.recencyDays, 0) / members.length : 0;
    const avgFreq = members.length ? members.reduce((s, m) => s + m.frequency, 0) / members.length : 0;
    const avgMonetary = members.length ? members.reduce((s, m) => s + m.monetary, 0) / members.length : 0;
    return { c, members, avgRecency, avgFreq, avgMonetary };
  }).sort((a, b) => b.avgMonetary - a.avgMonetary);

  const names = ['Champions', 'Loyal Customers', 'Growth Potential', 'At-Risk / Dormant'];
  const colors = ['#42D9E8', '#7657FF', '#20C997', '#FF7B72'];

  const clusterNameMap = new Map<number, string>();
  const segments = clusterMeta.map((cm, rank) => {
    const segment = names[rank] || `Cluster ${rank + 1}`;
    clusterNameMap.set(cm.c, segment);
    return {
      segment,
      customers: cm.members.length,
      avgRecency: Number(cm.avgRecency.toFixed(1)),
      avgFreq: Number(cm.avgFreq.toFixed(2)),
      avgMonetary: Math.round(cm.avgMonetary),
      color: colors[rank] || '#536DFF',
    };
  });

  const assignments = customers.map((cust, i) => ({
    ...cust,
    segment: clusterNameMap.get(labels[i]) || 'Growth Potential',
  }));

  return { sufficient: true, message: null, segments, assignments };
}

export function computeSalesForecast(dailyPoints: { day: string; revenue: number }[], horizon = 7) {
  if (dailyPoints.length < 7) {
    return {
      sufficient: false,
      message: `Insufficient historical sales data for forecasting. Need at least 7 distinct order days (currently ${dailyPoints.length}).`,
      metrics: null,
      history: dailyPoints.map((d) => ({ ...d, forecast: false })),
      forecast: [],
    };
  }

  // Ridge-regularized linear regression (alpha = 1.0) over time index
  const n = dailyPoints.length;
  const xs = dailyPoints.map((_, i) => i);
  const ys = dailyPoints.map((d) => d.revenue);
  const xMean = xs.reduce((a, b) => a + b, 0) / n;
  const yMean = ys.reduce((a, b) => a + b, 0) / n;
  const num = xs.reduce((s, x, i) => s + (x - xMean) * (ys[i] - yMean), 0);
  const den = xs.reduce((s, x) => s + (x - xMean) ** 2, 0) + 1.0; // Ridge L2 penalty
  const slope = num / den;
  const intercept = yMean - slope * xMean;

  let absErr = 0;
  let sqErr = 0;
  for (let i = 0; i < n; i++) {
    const pred = Math.max(0, intercept + slope * i);
    absErr += Math.abs(ys[i] - pred);
    sqErr += (ys[i] - pred) ** 2;
  }
  const mae = Math.round(absErr / n);
  const rmse = Math.round(Math.sqrt(sqErr / n));

  const lastDate = new Date(dailyPoints[n - 1].day);
  const forecast = Array.from({ length: horizon }, (_, h) => {
    const d = new Date(lastDate);
    d.setDate(d.getDate() + h + 1);
    const rev = Math.max(0, Math.round(intercept + slope * (n + h)));
    return { day: d.toISOString().slice(0, 10), revenue: rev, forecast: true };
  });

  return {
    sufficient: true,
    message: null,
    metrics: { model: 'Ridge Linear Regression (alpha=1.0)', trainingDays: n, mae, rmse, dailyTrendSlope: Math.round(slope) },
    history: dailyPoints.map((d) => ({ ...d, forecast: false })),
    forecast,
  };
}

export async function runShoppingAssistant(
  question: string,
  inventory: MLProductRow[],
): Promise<{ reply: string; matchedProducts: MLProductRow[]; source: 'gemini' | 'catalog_search' }> {
  const tokens = tokenize(question);
  const scored = inventory
    .map((p) => {
      const hay = `${p.name} ${p.brand} ${p.categoryLabel} ${p.tags.join(' ')} ${p.shortDescription}`.toLowerCase();
      let score = 0;
      for (const t of tokens) {
        if (hay.includes(t)) score += 1;
      }
      if (question.toLowerCase().includes('under') || question.toLowerCase().includes('budget')) {
        const m = question.match(/(\d[\d,]*)/);
        if (m) {
          const budget = Number(m[1].replace(/,/g, ''));
          if (budget > 100 && p.price <= budget) score += 2;
        }
      }
      return { p, score };
    })
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score || b.p.stock - a.p.stock)
    .slice(0, 5)
    .map((x) => x.p);

  const shortlist = scored.length > 0 ? scored : inventory.slice(0, 5);
  const catalogContext = shortlist
    .map((p) => `- ${p.name} (${p.brand}, ${p.categoryLabel}, SKU ${p.sku}) — INR ${p.price}, Stock: ${p.stock}`)
    .join('\n');

  const apiKey = process.env.GEMINI_API_KEY;
  if (apiKey && apiKey !== 'MY_GEMINI_API_KEY') {
    try {
      const ai = new GoogleGenAI({ apiKey });
      const response = await ai.models.generateContent({
        model: 'gemini-2.5-flash',
        contents: `You are the NEXORA Shopping Assistant. Answer concisely in 2-4 sentences using ONLY the live database inventory below. Do not invent products, prices, or stock levels.\n\nLive Inventory:\n${catalogContext}\n\nUser Question: ${question}`,
      });
      const text = response.text?.trim();
      if (text) {
        return { reply: text, matchedProducts: shortlist, source: 'gemini' };
      }
    } catch {
      // Fallback transparently to deterministic live inventory match
    }
  }

  if (scored.length === 0) {
    return {
      reply: `I checked our live inventory (${inventory.length} active products) and didn't find an exact match for "${question}". Here are popular in-stock items you might explore.`,
      matchedProducts: shortlist,
      source: 'catalog_search',
    };
  }
  const summary = scored
    .slice(0, 3)
    .map((p) => `${p.name} (₹${p.price.toLocaleString('en-IN')}, ${p.stock > 0 ? `${p.stock} in stock` : 'out of stock'})`)
    .join('; ');
  return {
    reply: `Based on live NEXORA inventory, the closest matches are: ${summary}.`,
    matchedProducts: shortlist,
    source: 'catalog_search',
  };
}
