import 'dotenv/config';
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { createServer as createViteServer } from 'vite';
import { db, initSchema, nowIso, withTransaction } from './server/db.ts';
import {
  computeServerTotals,
  createNotification,
  fetchAllProducts,
  fetchOrderFull,
  mapCouponRow,
  mapReviewRow,
  newId,
} from './server/helpers.ts';
import { classifySentimentServer, computeTfidfSimilar, runShoppingAssistant } from './server/ml.ts';
import { accountRouter } from './server/routes/account.ts';
import { adminRouter } from './server/routes/admin.ts';
import { attachAuth, authRouter, requireAuth } from './server/routes/auth.ts';
import { isValidEmail, UPLOADS_DIR } from './server/security.ts';
import { seedDatabase } from './server/seed.ts';

initSchema();
seedDatabase();

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);
app.use(express.json({ limit: '4mb' }));

// Confine uploaded images strictly inside UPLOADS_DIR
app.get('/uploads/:filename', (req, res) => {
  const filename = path.basename(String(req.params.filename || ''));
  const target = path.resolve(UPLOADS_DIR, filename);
  if (!target.startsWith(UPLOADS_DIR + path.sep) || !fs.existsSync(target)) {
    return res.status(404).end();
  }
  res.sendFile(target);
});

app.use('/api', attachAuth);
app.use('/api/auth', authRouter);
app.use('/api/account', accountRouter);
app.use('/api/admin', adminRouter);

// ============================================================
// PUBLIC STOREFRONT CATALOG & AI ROUTES
// ============================================================
app.get('/api/catalog/bootstrap', (_req, res) => {
  const products = fetchAllProducts(false);
  const categories = db.prepare('SELECT id, slug, label, description, image_url FROM categories ORDER BY label ASC').all();
  const brands = db.prepare('SELECT id, slug, name, description FROM brands ORDER BY name ASC').all();
  const coupons = (db.prepare('SELECT * FROM coupons WHERE active = 1').all() as Record<string, unknown>[]).map(mapCouponRow);
  const reviews = (
    db.prepare(`SELECT * FROM reviews WHERE status = 'APPROVED' ORDER BY created_at DESC`).all() as Record<string, unknown>[]
  ).map(mapReviewRow);
  const questions = db.prepare('SELECT * FROM product_questions ORDER BY date DESC').all() as Record<string, unknown>[];
  res.json({
    products,
    categories,
    brands,
    coupons,
    reviews,
    questions: questions.map((q) => ({
      id: String(q.id),
      productId: String(q.product_id),
      author: String(q.author),
      question: String(q.question),
      answer: String(q.answer),
      date: String(q.date),
    })),
  });
});

app.post('/api/coupons/validate', (req, res) => {
  const code = String(req.body?.code || '').trim().toUpperCase();
  const subtotal = Math.max(0, Number(req.body?.subtotal || 0));
  if (!code) return res.json({ valid: false, discount: 0, error: null });

  const row = db.prepare('SELECT * FROM coupons WHERE code = ?').get(code) as Record<string, unknown> | undefined;
  if (!row || !row.active) return res.status(400).json({ valid: false, discount: 0, error: 'Invalid or inactive coupon code.' });

  const today = new Date().toISOString().slice(0, 10);
  if (row.expires_at && String(row.expires_at) < today) {
    return res.status(400).json({ valid: false, discount: 0, error: 'This coupon has expired.' });
  }
  const usageLimit = Number(row.usage_limit || 0);
  if (usageLimit > 0 && Number(row.times_used || 0) >= usageLimit) {
    return res.status(400).json({ valid: false, discount: 0, error: 'Coupon usage limit has been reached.' });
  }
  const perCust = Number(row.per_customer_limit || 0);
  if (perCust > 0 && req.authUser) {
    const usedByUser = (
      db.prepare('SELECT COUNT(*) AS c FROM coupon_usages WHERE coupon_code = ? AND user_id = ?').get(code, req.authUser.id) as { c: number }
    ).c;
    if (usedByUser >= perCust) {
      return res.status(400).json({ valid: false, discount: 0, error: 'You have already reached the usage limit for this coupon.' });
    }
  }
  const minOrder = Number(row.min_order || 0);
  if (subtotal < minOrder) {
    return res.status(400).json({ valid: false, discount: 0, error: `Minimum order of ₹${minOrder.toLocaleString('en-IN')} required.` });
  }
  const raw = row.type === 'PERCENT' ? (subtotal * Number(row.value)) / 100 : Number(row.value);
  const capped = row.max_discount ? Math.min(raw, Number(row.max_discount)) : raw;
  const discount = Math.round(Math.min(capped, subtotal) * 100) / 100;
  res.json({ valid: true, coupon: mapCouponRow(row), discount, error: null });
});

// Server-authoritative Checkout (computes prices, coupons, tax, shipping, stock atomically inside SQLite transaction)
app.post('/api/orders', (req, res) => {
  const b = req.body || {};
  const customerName = String(b.customerName || req.authUser?.fullName || '').trim();
  const customerEmail = String(b.customerEmail || req.authUser?.email || '').trim().toLowerCase();
  const customerPhone = String(b.customerPhone || req.authUser?.phone || '').trim();
  const address = String(b.address || '').trim();
  const city = String(b.city || '').trim();
  const pincode = String(b.pincode || '').trim();
  const deliveryMethod = b.deliveryMethod === 'EXPRESS' ? 'EXPRESS' : 'STANDARD';
  const paymentMethod = ['CARD', 'UPI', 'NET_BANKING', 'WALLET'].includes(b.paymentMethod) ? b.paymentMethod : 'UPI';
  const outcome = ['SUCCESS', 'FAILED', 'PENDING', 'CANCELLED'].includes(b.simulatedOutcome) ? b.simulatedOutcome : 'SUCCESS';
  const couponCode = String(b.couponCode || '').trim().toUpperCase();
  const items = Array.isArray(b.items) ? b.items : [];

  if (!customerName || !isValidEmail(customerEmail) || !address || !city) {
    return res.status(400).json({ error: 'Customer name, valid email, address, and city are required.' });
  }
  if (!items.length) {
    return res.status(400).json({ error: 'Cart is empty.' });
  }

  try {
    const orderNumber = withTransaction(() => {
      const resolvedItems: {
        productId: string; variantId: string | null; sku: string; name: string;
        variantLabel: string; unitPrice: number; quantity: number; lineTotal: number;
      }[] = [];

      for (const reqItem of items) {
        const pid = String(reqItem.productId || '');
        const vid = reqItem.variantId ? String(reqItem.variantId) : null;
        const qty = Math.max(1, Math.floor(Number(reqItem.quantity || 1)));
        const prod = db.prepare('SELECT id, sku, name, price, stock, is_active FROM products WHERE id = ?').get(pid) as
          | { id: string; sku: string; name: string; price: number; stock: number; is_active: number }
          | undefined;
        if (!prod || !prod.is_active) throw new Error('One or more products are unavailable.');
        if (prod.stock < qty) throw new Error(`Insufficient stock for ${prod.name} (available: ${prod.stock}).`);

        let variantLabel = 'Standard Edition';
        let priceDelta = 0;
        if (vid) {
          const v = db.prepare('SELECT id, label, price_delta, stock FROM product_variants WHERE id = ? AND product_id = ?').get(vid, pid) as
            | { id: string; label: string; price_delta: number; stock: number }
            | undefined;
          if (v) {
            variantLabel = v.label;
            priceDelta = Number(v.price_delta || 0);
          }
        }
        const unitPrice = prod.price + priceDelta;
        resolvedItems.push({
          productId: prod.id,
          variantId: vid,
          sku: prod.sku,
          name: prod.name,
          variantLabel,
          unitPrice,
          quantity: qty,
          lineTotal: unitPrice * qty,
        });
      }

      const subtotal = resolvedItems.reduce((s, r) => s + r.lineTotal, 0);
      let discount = 0;
      let appliedCode: string | null = null;

      if (couponCode) {
        const cRow = db.prepare('SELECT * FROM coupons WHERE code = ? AND active = 1').get(couponCode) as Record<string, unknown> | undefined;
        if (cRow && subtotal >= Number(cRow.min_order || 0)) {
          const raw = cRow.type === 'PERCENT' ? (subtotal * Number(cRow.value)) / 100 : Number(cRow.value);
          const capped = cRow.max_discount ? Math.min(raw, Number(cRow.max_discount)) : raw;
          discount = Math.round(Math.min(capped, subtotal) * 100) / 100;
          appliedCode = couponCode;
        }
      }

      const totals = computeServerTotals(subtotal, discount, deliveryMethod);
      let ordNum = `NXR-DEMO-${Math.floor(2000 + Math.random() * 7900)}`;
      while (db.prepare('SELECT 1 FROM orders WHERE order_number = ?').get(ordNum)) {
        ordNum = `NXR-DEMO-${Math.floor(10000 + Math.random() * 89999)}`;
      }
      const txRef = `TXN-DEMO-${newId('tx').slice(-8).toUpperCase()}`;
      const status = outcome === 'SUCCESS' ? 'CONFIRMED' : outcome === 'PENDING' ? 'PENDING' : 'CANCELLED';
      const now = nowIso();
      const dateStr = now.slice(0, 10);

      db.prepare(
        `INSERT INTO orders (
          order_number, user_id, date, customer_name, customer_email, customer_phone, city, address,
          delivery_method, payment_method, payment_status, transaction_ref, status,
          subtotal, discount, tax, shipping, total, coupon_code, is_demo, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`,
      ).run(
        ordNum, req.authUser?.id || null, dateStr, customerName, customerEmail, customerPhone,
        city, `${address}, ${city} ${pincode}`.trim(), deliveryMethod, paymentMethod, outcome, txRef, status,
        totals.subtotal, totals.discount, totals.tax, totals.shipping, totals.total, appliedCode, now, now,
      );

      for (const it of resolvedItems) {
        db.prepare(
          `INSERT INTO order_items (id, order_number, product_id, variant_id, sku, name, variant_label, unit_price, quantity, line_total)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        ).run(newId('oi'), ordNum, it.productId, it.variantId, it.sku, it.name, it.variantLabel, it.unitPrice, it.quantity, it.lineTotal);

        if (outcome !== 'FAILED' && outcome !== 'CANCELLED') {
          db.prepare('UPDATE products SET stock = stock - ?, sold_count = sold_count + ?, updated_at = ? WHERE id = ?').run(
            it.quantity, it.quantity, now, it.productId,
          );
          if (it.variantId) {
            db.prepare('UPDATE product_variants SET stock = MAX(0, stock - ?) WHERE id = ?').run(it.quantity, it.variantId);
          }
          const after = db.prepare('SELECT stock FROM products WHERE id = ?').get(it.productId) as { stock: number };
          db.prepare(
            `INSERT INTO inventory_transactions (id, product_id, variant_id, sku, tx_type, quantity_delta, stock_after, reference, actor_email, note, created_at)
             VALUES (?, ?, ?, ?, 'SALE', ?, ?, ?, ?, 'Demo checkout order', ?)`,
          ).run(newId('inv'), it.productId, it.variantId, it.sku, -it.quantity, after.stock, ordNum, customerEmail, now);
        }
      }

      if (appliedCode && outcome !== 'FAILED' && outcome !== 'CANCELLED') {
        db.prepare('UPDATE coupons SET times_used = times_used + 1 WHERE code = ?').run(appliedCode);
        db.prepare(`INSERT INTO coupon_usages (id, coupon_code, user_id, order_number, used_at) VALUES (?, ?, ?, ?, ?)`).run(
          newId('cu'), appliedCode, req.authUser?.id || null, ordNum, now,
        );
      }

      db.prepare(
        `INSERT INTO payment_transactions (id, transaction_ref, order_number, method, status, amount, currency, is_demo, created_at)
         VALUES (?, ?, ?, ?, ?, ?, 'INR', 1, ?)`,
      ).run(newId('pay'), txRef, ordNum, paymentMethod, outcome, totals.total, now);

      db.prepare(
        `INSERT INTO order_status_history (id, order_number, from_status, to_status, actor_email, note, created_at)
         VALUES (?, ?, 'NEW', ?, ?, 'Order created via demo checkout', ?)`,
      ).run(newId('osh'), ordNum, status, customerEmail, now);

      db.prepare(
        `INSERT INTO shipments (id, order_number, carrier, tracking_number, status, estimated_delivery, updated_at)
         VALUES (?, ?, 'NEXORA Express', ?, ?, ?, ?)`,
      ).run(
        newId('shp'), ordNum, `NXRTRK${ordNum.slice(-4)}`,
        status === 'CANCELLED' ? 'CANCELLED' : 'PREPARING',
        new Date(Date.now() + (deliveryMethod === 'EXPRESS' ? 2 : 5) * 86400000).toISOString().slice(0, 10),
        now,
      );

      if (req.authUser) {
        db.prepare('UPDATE users SET loyalty_points = loyalty_points + ? WHERE id = ?').run(
          Math.floor(totals.total / 100), req.authUser.id,
        );
        createNotification(
          req.authUser.id,
          `Order ${ordNum} ${status}`,
          `Simulated ${paymentMethod} payment (${outcome}). Total: ₹${totals.total.toLocaleString('en-IN')}.`,
          'ORDER',
        );
      }

      return ordNum;
    });

    res.status(201).json({ order: fetchOrderFull(orderNumber) });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Checkout failed.' });
  }
});

// Submit Review (requires authentication so reviews belong to real accounts)
app.post('/api/reviews', requireAuth, (req, res) => {
  const user = req.authUser!;
  const productId = String(req.body?.productId || '');
  const rating = Math.min(5, Math.max(1, Math.floor(Number(req.body?.rating || 5))));
  const title = String(req.body?.title || '').trim();
  const body = String(req.body?.body || '').trim();
  if (!productId || !title || !body) {
    return res.status(400).json({ error: 'Product, title, and review body are required.' });
  }
  const prod = db.prepare('SELECT id FROM products WHERE id = ?').get(productId);
  if (!prod) return res.status(404).json({ error: 'Product not found.' });

  const sent = classifySentimentServer(`${title} ${body}`, rating);
  const id = newId('rev');
  const now = nowIso();
  const dateStr = now.slice(0, 10);
  db.prepare(
    `INSERT INTO reviews (id, product_id, user_id, author, rating, title, body, sentiment, score, status, verified, date, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'APPROVED', 1, ?, ?)`,
  ).run(id, productId, user.id, user.fullName, rating, title, body, sent.sentiment, sent.score, dateStr, now);

  res.status(201).json({
    review: {
      id, productId, author: user.fullName, rating, title, body,
      sentiment: sent.sentiment, score: sent.score, date: dateStr, verified: true, status: 'APPROVED',
    },
  });
});

// Submit Product Q&A
app.post('/api/questions', (req, res) => {
  const productId = String(req.body?.productId || '');
  const question = String(req.body?.question || '').trim();
  const author = req.authUser?.fullName || String(req.body?.author || 'Shopper').trim();
  if (!productId || !question) return res.status(400).json({ error: 'Question is required.' });
  const id = newId('q');
  const date = nowIso().slice(0, 10);
  const answer = 'Thank you for asking — our product specialist will follow up with exact specifications and India warranty details.';
  db.prepare(
    `INSERT INTO product_questions (id, product_id, author, question, answer, date) VALUES (?, ?, ?, ?, ?, ?)`,
  ).run(id, productId, author, question, answer, date);
  res.status(201).json({ question: { id, productId, author, question, answer, date } });
});

// AI Shopping Assistant & Similarity (connected to live DB inventory & pricing)
app.get('/api/ai/similar/:productId', (req, res) => {
  const products = fetchAllProducts(false).map((p) => ({
    id: p.id, sku: p.sku, name: p.name, brand: p.brand, categoryLabel: p.categoryLabel,
    price: p.price, stock: p.stock, tags: p.tags, shortDescription: p.shortDescription,
  }));
  res.json({ similar: computeTfidfSimilar(req.params.productId, products, 4) });
});

app.post('/api/ai/assistant', async (req, res) => {
  const message = String(req.body?.message || '').trim();
  if (!message) return res.status(400).json({ error: 'Message is required.' });
  const inventory = fetchAllProducts(false).map((p) => ({
    id: p.id, sku: p.sku, name: p.name, brand: p.brand, categoryLabel: p.categoryLabel,
    price: p.price, stock: p.stock, tags: p.tags, shortDescription: p.shortDescription,
  }));
  const result = await runShoppingAssistant(message, inventory);
  res.json(result);
});

// Unknown API fallback
app.use('/api', (_req, res) => {
  res.status(404).json({ error: 'API endpoint not found.' });
});

async function start() {
  const PORT = Number(process.env.PORT || 3000);
  const isProd = process.env.NODE_ENV === 'production' && fs.existsSync(path.resolve('dist/index.html'));

  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve('dist');
    app.use(express.static(distDir));
    app.use((_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`NEXORA full-stack server listening on http://localhost:${PORT}`);
  });
}

start();
