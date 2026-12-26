import express from 'express';
import { db, nowIso, withTransaction } from '../db.ts';
import {
  ADMIN_PERMISSIONS,
  createNotification,
  fetchAllProducts,
  fetchOrderFull,
  fetchProductById,
  hasPermission,
  logAudit,
  mapCouponRow,
  mapReviewRow,
  newId,
  serializeUser,
} from '../helpers.ts';
import { computeKMeansRfm, computeSalesForecast, computeTfidfSimilar } from '../ml.ts';
import {
  hashPassword,
  isValidEmail,
  sanitizeUrl,
  saveValidatedImageUpload,
  slugify,
  validatePasswordStrength,
} from '../security.ts';
import { requireAdmin, requireSuperAdmin } from './auth.ts';

export const adminRouter = express.Router();
adminRouter.use(requireAdmin);

function pctChange(curr: number, prev: number): number {
  if (prev <= 0) return curr > 0 ? 100 : 0;
  return Number((((curr - prev) / prev) * 100).toFixed(1));
}

function csvCell(v: unknown): string {
  return `"${String(v ?? '').replace(/"/g, '""')}"`;
}

// ============================================================
// A. OVERVIEW
// ============================================================
adminRouter.get('/overview', (req, res) => {
  const days = Math.min(365, Math.max(7, Number(req.query.days) || 30));
  const now = Date.now();
  const startIso = new Date(now - days * 86400000).toISOString();
  const prevStartIso = new Date(now - days * 2 * 86400000).toISOString();

  const currOrders = db
    .prepare(`SELECT * FROM orders WHERE created_at >= ?`)
    .all(startIso) as Record<string, unknown>[];
  const prevOrders = db
    .prepare(`SELECT * FROM orders WHERE created_at >= ? AND created_at < ?`)
    .all(prevStartIso, startIso) as Record<string, unknown>[];

  const activeCurr = currOrders.filter((o) => o.status !== 'CANCELLED');
  const activePrev = prevOrders.filter((o) => o.status !== 'CANCELLED');

  const grossRevenue = activeCurr.reduce((s, o) => s + Number(o.total), 0);
  const prevGross = activePrev.reduce((s, o) => s + Number(o.total), 0);
  const refunded = currOrders.filter((o) => o.status === 'REFUNDED').reduce((s, o) => s + Number(o.total), 0);
  const netRevenue = Math.max(0, grossRevenue - refunded);
  const aov = activeCurr.length ? grossRevenue / activeCurr.length : 0;
  const prevAov = activePrev.length ? prevGross / activePrev.length : 0;

  const totalCustomers = (db.prepare(`SELECT COUNT(*) AS c FROM users WHERE role = 'CUSTOMER'`).get() as { c: number }).c;
  const newCustomers = (
    db.prepare(`SELECT COUNT(*) AS c FROM users WHERE role = 'CUSTOMER' AND created_at >= ?`).get(startIso) as { c: number }
  ).c;
  const prevNewCustomers = (
    db
      .prepare(`SELECT COUNT(*) AS c FROM users WHERE role = 'CUSTOMER' AND created_at >= ? AND created_at < ?`)
      .get(prevStartIso, startIso) as { c: number }
  ).c;

  const totalProducts = (db.prepare(`SELECT COUNT(*) AS c FROM products`).get() as { c: number }).c;
  const pendingOrders = (
    db
      .prepare(`SELECT COUNT(*) AS c FROM orders WHERE status IN ('PENDING','CONFIRMED','PROCESSING','PACKED')`)
      .get() as { c: number }
  ).c;
  const lowStockProducts = (
    db.prepare(`SELECT COUNT(*) AS c FROM products WHERE stock <= low_stock_threshold AND is_active = 1`).get() as { c: number }
  ).c;

  const recentOrders = (
    db.prepare(`SELECT order_number, date, customer_name, customer_email, status, payment_status, total FROM orders ORDER BY created_at DESC LIMIT 6`).all()
  );
  const recentCustomers = db
    .prepare(
      `SELECT u.id, u.full_name, u.email, u.created_at, u.is_active,
              COUNT(o.order_number) AS order_count,
              COALESCE(SUM(CASE WHEN o.status != 'CANCELLED' THEN o.total ELSE 0 END), 0) AS total_spent
       FROM users u
       LEFT JOIN orders o ON o.user_id = u.id OR LOWER(o.customer_email) = u.email
       WHERE u.role = 'CUSTOMER'
       GROUP BY u.id
       ORDER BY u.created_at DESC LIMIT 5`,
    )
    .all();

  const bestSellers = db
    .prepare(
      `SELECT oi.sku, oi.name, SUM(oi.quantity) AS units, SUM(oi.line_total) AS revenue
       FROM order_items oi
       JOIN orders o ON o.order_number = oi.order_number
       WHERE o.status != 'CANCELLED'
       GROUP BY oi.sku, oi.name
       ORDER BY revenue DESC LIMIT 6`,
    )
    .all();

  const dailyRows = db
    .prepare(
      `SELECT date AS day, SUM(total) AS revenue, COUNT(*) AS orders
       FROM orders
       WHERE created_at >= ? AND status != 'CANCELLED'
       GROUP BY date
       ORDER BY date ASC`,
    )
    .all(startIso);

  res.json({
    days,
    note: 'All revenue metrics represent SIMULATED DEMO transactions, not real money received.',
    kpis: {
      totalRevenue: { value: Math.round(grossRevenue), deltaPct: pctChange(grossRevenue, prevGross) },
      netRevenue: { value: Math.round(netRevenue), deltaPct: pctChange(netRevenue, prevGross) },
      totalOrders: { value: activeCurr.length, deltaPct: pctChange(activeCurr.length, activePrev.length) },
      totalCustomers: { value: totalCustomers, deltaPct: pctChange(newCustomers, prevNewCustomers) },
      totalProducts: { value: totalProducts },
      averageOrderValue: { value: Math.round(aov), deltaPct: pctChange(aov, prevAov) },
      pendingOrders: { value: pendingOrders },
      lowStockProducts: { value: lowStockProducts },
    },
    recentOrders,
    recentCustomers,
    bestSellers,
    dailySeries: dailyRows,
  });
});

// ============================================================
// B. PRODUCTS + IMAGE UPLOAD
// ============================================================
adminRouter.post('/uploads/image', (req, res) => {
  const dataUrl = String(req.body?.dataUrl || '');
  try {
    const url = saveValidatedImageUpload(dataUrl);
    logAudit(req.authUser!, 'IMAGE_UPLOADED', url, `Uploaded validated product image ${url}`);
    res.status(201).json({ url });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Image upload failed.' });
  }
});

adminRouter.get('/products', (req, res) => {
  const q = String(req.query.q || '').trim().toLowerCase();
  const category = String(req.query.category || '').trim();
  const status = String(req.query.status || 'all');
  const sort = String(req.query.sort || 'newest');
  const page = Math.max(1, Number(req.query.page) || 1);
  const perPage = Math.min(100, Math.max(5, Number(req.query.perPage) || 12));

  let list = fetchAllProducts(true);
  if (q) {
    list = list.filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        p.sku.toLowerCase().includes(q) ||
        p.brand.toLowerCase().includes(q),
    );
  }
  if (category && category !== 'all') list = list.filter((p) => p.category === category);
  if (status === 'active') list = list.filter((p) => p.isActive);
  if (status === 'inactive') list = list.filter((p) => !p.isActive);
  if (status === 'low_stock') list = list.filter((p) => p.stock <= p.lowStockThreshold);

  if (sort === 'price_asc') list.sort((a, b) => a.price - b.price);
  else if (sort === 'price_desc') list.sort((a, b) => b.price - a.price);
  else if (sort === 'stock_asc') list.sort((a, b) => a.stock - b.stock);
  else if (sort === 'sold_desc') list.sort((a, b) => b.soldCount - a.soldCount);

  const total = list.length;
  const items = list.slice((page - 1) * perPage, page * perPage);
  res.json({ items, total, page, perPage, totalPages: Math.max(1, Math.ceil(total / perPage)) });
});

adminRouter.post('/products', (req, res) => {
  if (!hasPermission(req.authUser!, 'products')) return res.status(403).json({ error: 'Missing products permission.' });
  const body = req.body || {};
  const sku = String(body.sku || '').trim().toUpperCase();
  const name = String(body.name || '').trim();
  const brandId = String(body.brandId || '').trim();
  const categoryId = String(body.categoryId || '').trim();
  const price = Number(body.price);
  const originalPrice = Number(body.originalPrice ?? body.price);
  const stock = Math.max(0, Math.floor(Number(body.stock ?? 0)));

  if (!sku || !name || !brandId || !categoryId || Number.isNaN(price) || price < 0) {
    return res.status(400).json({ error: 'SKU, name, brand, category, and valid price are required.' });
  }
  const dup = db.prepare('SELECT id FROM products WHERE sku = ?').get(sku);
  if (dup) return res.status(409).json({ error: 'A product with this SKU already exists.' });

  const id = newId('prod');
  const now = nowIso();
  const imageUrl = sanitizeUrl(body.imageUrl);
  const gallery = Array.isArray(body.gallery) ? body.gallery.map(sanitizeUrl).filter(Boolean) : imageUrl ? [imageUrl] : [];
  const variants = Array.isArray(body.variants) && body.variants.length
    ? body.variants
    : [{ label: 'Standard Edition', priceDelta: 0, stock }];

  withTransaction(() => {
    db.prepare(
      `INSERT INTO products (
        id, sku, name, brand_id, category_id, price, original_price, stock, low_stock_threshold,
        rating, rating_count, sold_count, is_featured, is_trending, is_bestseller, is_new_arrival,
        is_active, short_description, description, tags_json, specs_json, image_url, gallery_json,
        created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 4.5, 0, 0, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      id, sku, name, brandId, categoryId, price, Math.max(price, originalPrice), stock,
      Math.max(1, Number(body.lowStockThreshold || 10)),
      body.isFeatured ? 1 : 0, body.isTrending ? 1 : 0, body.isBestseller ? 1 : 0, body.isNewArrival ? 1 : 1,
      body.isActive === false ? 0 : 1,
      String(body.shortDescription || ''), String(body.description || ''),
      JSON.stringify(Array.isArray(body.tags) ? body.tags : []),
      JSON.stringify(typeof body.specs === 'object' && body.specs ? body.specs : {}),
      imageUrl, JSON.stringify(gallery), now, now,
    );
    for (const v of variants) {
      db.prepare(`INSERT INTO product_variants (id, product_id, label, price_delta, stock) VALUES (?, ?, ?, ?, ?)`).run(
        newId('var'), id, String(v.label || 'Standard'), Number(v.priceDelta || 0), Math.max(0, Math.floor(Number(v.stock ?? stock))),
      );
    }
    db.prepare(
      `INSERT INTO inventory_transactions (id, product_id, variant_id, sku, tx_type, quantity_delta, stock_after, reference, actor_email, note, created_at)
       VALUES (?, ?, NULL, ?, 'RESTOCK', ?, ?, 'PRODUCT_CREATE', ?, 'Initial stock on product creation', ?)`,
    ).run(newId('inv'), id, sku, stock, stock, req.authUser!.email, now);
  });

  logAudit(req.authUser!, 'PRODUCT_CREATED', sku, `Created product ${name} (${sku})`);
  res.status(201).json({ product: fetchProductById(id) });
});

adminRouter.patch('/products/:id', (req, res) => {
  if (!hasPermission(req.authUser!, 'products')) return res.status(403).json({ error: 'Missing products permission.' });
  const existing = db.prepare('SELECT * FROM products WHERE id = ?').get(req.params.id) as Record<string, unknown> | undefined;
  if (!existing) return res.status(404).json({ error: 'Product not found.' });

  const b = req.body || {};
  const now = nowIso();
  const nextSku = b.sku !== undefined ? String(b.sku).trim().toUpperCase() : String(existing.sku);
  const nextImage = b.imageUrl !== undefined ? sanitizeUrl(b.imageUrl) : String(existing.image_url);
  const nextGallery = Array.isArray(b.gallery) ? b.gallery.map(sanitizeUrl).filter(Boolean) : undefined;

  withTransaction(() => {
    db.prepare(
      `UPDATE products SET
        sku = ?, name = ?, brand_id = ?, category_id = ?, price = ?, original_price = ?,
        stock = ?, low_stock_threshold = ?, is_featured = ?, is_trending = ?, is_bestseller = ?,
        is_new_arrival = ?, is_active = ?, short_description = ?, description = ?,
        tags_json = ?, specs_json = ?, image_url = ?, gallery_json = ?, updated_at = ?
       WHERE id = ?`,
    ).run(
      nextSku,
      String(b.name ?? existing.name).trim(),
      String(b.brandId ?? existing.brand_id),
      String(b.categoryId ?? existing.category_id),
      Number(b.price ?? existing.price),
      Number(b.originalPrice ?? existing.original_price),
      Math.max(0, Math.floor(Number(b.stock ?? existing.stock))),
      Math.max(1, Math.floor(Number(b.lowStockThreshold ?? existing.low_stock_threshold))),
      b.isFeatured !== undefined ? (b.isFeatured ? 1 : 0) : Number(existing.is_featured),
      b.isTrending !== undefined ? (b.isTrending ? 1 : 0) : Number(existing.is_trending),
      b.isBestseller !== undefined ? (b.isBestseller ? 1 : 0) : Number(existing.is_bestseller),
      b.isNewArrival !== undefined ? (b.isNewArrival ? 1 : 0) : Number(existing.is_new_arrival),
      b.isActive !== undefined ? (b.isActive ? 1 : 0) : Number(existing.is_active),
      String(b.shortDescription ?? existing.short_description),
      String(b.description ?? existing.description),
      b.tags !== undefined ? JSON.stringify(b.tags) : String(existing.tags_json),
      b.specs !== undefined ? JSON.stringify(b.specs) : String(existing.specs_json),
      nextImage,
      nextGallery !== undefined ? JSON.stringify(nextGallery) : String(existing.gallery_json),
      now,
      req.params.id,
    );
    if (Array.isArray(b.variants)) {
      db.prepare('DELETE FROM product_variants WHERE product_id = ?').run(req.params.id);
      for (const v of b.variants) {
        db.prepare(`INSERT INTO product_variants (id, product_id, label, price_delta, stock) VALUES (?, ?, ?, ?, ?)`).run(
          v.id || newId('var'), req.params.id, String(v.label || 'Standard'), Number(v.priceDelta || 0), Math.max(0, Math.floor(Number(v.stock || 0))),
        );
      }
    }
  });

  logAudit(req.authUser!, 'PRODUCT_UPDATED', nextSku, `Updated product ${nextSku}`);
  res.json({ product: fetchProductById(req.params.id) });
});

adminRouter.delete('/products/:id', (req, res) => {
  if (!hasPermission(req.authUser!, 'products')) return res.status(403).json({ error: 'Missing products permission.' });
  const existing = db.prepare('SELECT sku, name FROM products WHERE id = ?').get(req.params.id) as { sku: string; name: string } | undefined;
  if (!existing) return res.status(404).json({ error: 'Product not found.' });
  db.prepare('DELETE FROM products WHERE id = ?').run(req.params.id);
  logAudit(req.authUser!, 'PRODUCT_DELETED', existing.sku, `Deleted product ${existing.name} (${existing.sku})`);
  res.json({ ok: true });
});

// ============================================================
// C. CATEGORIES & BRANDS
// ============================================================
adminRouter.get('/categories', (_req, res) => {
  const rows = db
    .prepare(
      `SELECT c.*, COUNT(p.id) AS product_count
       FROM categories c
       LEFT JOIN products p ON p.category_id = c.id
       GROUP BY c.id
       ORDER BY c.label ASC`,
    )
    .all() as Record<string, unknown>[];
  res.json({
    categories: rows.map((r) => ({
      id: String(r.id),
      slug: String(r.slug),
      label: String(r.label),
      description: String(r.description || ''),
      imageUrl: String(r.image_url || ''),
      productCount: Number(r.product_count || 0),
    })),
  });
});

adminRouter.post('/categories', (req, res) => {
  const label = String(req.body?.label || '').trim();
  const slug = slugify(String(req.body?.slug || label));
  if (!label || !slug) return res.status(400).json({ error: 'Category name is required.' });
  const dup = db.prepare('SELECT id FROM categories WHERE slug = ?').get(slug);
  if (dup) return res.status(409).json({ error: 'Category slug already exists.' });
  const id = `cat-${slug}`;
  db.prepare(`INSERT INTO categories (id, slug, label, description, image_url, created_at) VALUES (?, ?, ?, ?, ?, ?)`).run(
    id, slug, label, String(req.body?.description || ''), sanitizeUrl(req.body?.imageUrl), nowIso(),
  );
  logAudit(req.authUser!, 'CATEGORY_CREATED', slug, `Created category ${label}`);
  res.status(201).json({ id, slug, label });
});

adminRouter.patch('/categories/:id', (req, res) => {
  const row = db.prepare('SELECT * FROM categories WHERE id = ?').get(req.params.id) as Record<string, unknown> | undefined;
  if (!row) return res.status(404).json({ error: 'Category not found.' });
  db.prepare(`UPDATE categories SET label = ?, description = ?, image_url = ? WHERE id = ?`).run(
    String(req.body?.label ?? row.label).trim(),
    String(req.body?.description ?? row.description).trim(),
    req.body?.imageUrl !== undefined ? sanitizeUrl(req.body.imageUrl) : String(row.image_url),
    req.params.id,
  );
  logAudit(req.authUser!, 'CATEGORY_UPDATED', String(row.slug), `Updated category ${row.label}`);
  res.json({ ok: true });
});

adminRouter.delete('/categories/:id', (req, res) => {
  const count = (db.prepare('SELECT COUNT(*) AS c FROM products WHERE category_id = ?').get(req.params.id) as { c: number }).c;
  if (count > 0) {
    return res.status(409).json({ error: `Cannot delete category: ${count} product(s) are assigned to it.` });
  }
  const r = db.prepare('DELETE FROM categories WHERE id = ?').run(req.params.id);
  if (r.changes === 0) return res.status(404).json({ error: 'Category not found.' });
  logAudit(req.authUser!, 'CATEGORY_DELETED', req.params.id, `Deleted category ${req.params.id}`);
  res.json({ ok: true });
});

adminRouter.get('/brands', (_req, res) => {
  const rows = db
    .prepare(
      `SELECT b.*, COUNT(p.id) AS product_count
       FROM brands b
       LEFT JOIN products p ON p.brand_id = b.id
       GROUP BY b.id
       ORDER BY b.name ASC`,
    )
    .all() as Record<string, unknown>[];
  res.json({
    brands: rows.map((r) => ({
      id: String(r.id),
      slug: String(r.slug),
      name: String(r.name),
      description: String(r.description || ''),
      logoUrl: String(r.logo_url || ''),
      productCount: Number(r.product_count || 0),
    })),
  });
});

adminRouter.post('/brands', (req, res) => {
  const name = String(req.body?.name || '').trim();
  const slug = slugify(name);
  if (!name || !slug) return res.status(400).json({ error: 'Brand name is required.' });
  const dup = db.prepare('SELECT id FROM brands WHERE slug = ? OR LOWER(name) = ?').get(slug, name.toLowerCase());
  if (dup) return res.status(409).json({ error: 'Brand already exists.' });
  const id = `brd-${slug}`;
  db.prepare(`INSERT INTO brands (id, slug, name, description, logo_url, created_at) VALUES (?, ?, ?, ?, ?, ?)`).run(
    id, slug, name, String(req.body?.description || ''), sanitizeUrl(req.body?.logoUrl), nowIso(),
  );
  logAudit(req.authUser!, 'BRAND_CREATED', slug, `Created brand ${name}`);
  res.status(201).json({ id, slug, name });
});

adminRouter.patch('/brands/:id', (req, res) => {
  const row = db.prepare('SELECT * FROM brands WHERE id = ?').get(req.params.id) as Record<string, unknown> | undefined;
  if (!row) return res.status(404).json({ error: 'Brand not found.' });
  db.prepare(`UPDATE brands SET name = ?, description = ?, logo_url = ? WHERE id = ?`).run(
    String(req.body?.name ?? row.name).trim(),
    String(req.body?.description ?? row.description).trim(),
    req.body?.logoUrl !== undefined ? sanitizeUrl(req.body.logoUrl) : String(row.logo_url),
    req.params.id,
  );
  logAudit(req.authUser!, 'BRAND_UPDATED', String(row.slug), `Updated brand ${row.name}`);
  res.json({ ok: true });
});

adminRouter.delete('/brands/:id', (req, res) => {
  const count = (db.prepare('SELECT COUNT(*) AS c FROM products WHERE brand_id = ?').get(req.params.id) as { c: number }).c;
  if (count > 0) {
    return res.status(409).json({ error: `Cannot delete brand: ${count} product(s) are assigned to it.` });
  }
  const r = db.prepare('DELETE FROM brands WHERE id = ?').run(req.params.id);
  if (r.changes === 0) return res.status(404).json({ error: 'Brand not found.' });
  logAudit(req.authUser!, 'BRAND_DELETED', req.params.id, `Deleted brand ${req.params.id}`);
  res.json({ ok: true });
});

// ============================================================
// D. ORDERS MANAGEMENT
// ============================================================
adminRouter.get('/orders', (req, res) => {
  const q = String(req.query.q || '').trim().toLowerCase();
  const status = String(req.query.status || 'all');
  const paymentStatus = String(req.query.paymentStatus || 'all');
  const dateFrom = String(req.query.dateFrom || '');
  const dateTo = String(req.query.dateTo || '');

  const rows = db.prepare('SELECT order_number FROM orders ORDER BY created_at DESC').all() as { order_number: string }[];
  let orders = rows.map((r) => fetchOrderFull(r.order_number)!).filter(Boolean);
  if (q) {
    orders = orders.filter(
      (o) =>
        o.orderNumber.toLowerCase().includes(q) ||
        o.customerName.toLowerCase().includes(q) ||
        o.customerEmail.toLowerCase().includes(q),
    );
  }
  if (status !== 'all') orders = orders.filter((o) => o.status === status);
  if (paymentStatus !== 'all') orders = orders.filter((o) => o.paymentStatus === paymentStatus);
  if (dateFrom) orders = orders.filter((o) => o.date >= dateFrom);
  if (dateTo) orders = orders.filter((o) => o.date <= dateTo);

  res.json({ orders });
});

adminRouter.post('/orders/:orderNumber/status', (req, res) => {
  if (!hasPermission(req.authUser!, 'orders')) return res.status(403).json({ error: 'Missing orders permission.' });
  const allowed = ['PENDING', 'CONFIRMED', 'PROCESSING', 'PACKED', 'SHIPPED', 'DELIVERED', 'CANCELLED', 'RETURN_REQUESTED', 'REFUNDED'];
  const newStatus = String(req.body?.status || '');
  const note = String(req.body?.note || '').trim();
  if (!allowed.includes(newStatus)) return res.status(400).json({ error: 'Invalid order status.' });

  const order = db.prepare('SELECT * FROM orders WHERE order_number = ?').get(req.params.orderNumber) as Record<string, unknown> | undefined;
  if (!order) return res.status(404).json({ error: 'Order not found.' });
  const oldStatus = String(order.status);
  const now = nowIso();

  withTransaction(() => {
    db.prepare('UPDATE orders SET status = ?, updated_at = ? WHERE order_number = ?').run(newStatus, now, req.params.orderNumber);
    db.prepare(
      `INSERT INTO order_status_history (id, order_number, from_status, to_status, actor_email, note, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
    ).run(newId('osh'), req.params.orderNumber, oldStatus, newStatus, req.authUser!.email, note || `Status updated by admin`, now);

    if (newStatus === 'CANCELLED' && oldStatus !== 'CANCELLED') {
      const items = db
        .prepare('SELECT product_id, variant_id, sku, quantity FROM order_items WHERE order_number = ?')
        .all(req.params.orderNumber) as { product_id: string | null; variant_id: string | null; sku: string; quantity: number }[];
      for (const it of items) {
        if (it.product_id) {
          db.prepare('UPDATE products SET stock = stock + ? WHERE id = ?').run(it.quantity, it.product_id);
          const prod = db.prepare('SELECT stock FROM products WHERE id = ?').get(it.product_id) as { stock: number } | undefined;
          db.prepare(
            `INSERT INTO inventory_transactions (id, product_id, variant_id, sku, tx_type, quantity_delta, stock_after, reference, actor_email, note, created_at)
             VALUES (?, ?, ?, ?, 'CANCEL_RESTORE', ?, ?, ?, ?, 'Restored after admin cancellation', ?)`,
          ).run(newId('inv'), it.product_id, it.variant_id, it.sku, it.quantity, prod?.stock ?? 0, req.params.orderNumber, req.authUser!.email, now);
        }
      }
      db.prepare(`UPDATE shipments SET status = 'CANCELLED', updated_at = ? WHERE order_number = ?`).run(now, req.params.orderNumber);
    } else if (newStatus === 'PACKED') {
      db.prepare(`UPDATE shipments SET status = 'PACKED', updated_at = ? WHERE order_number = ?`).run(now, req.params.orderNumber);
    } else if (newStatus === 'SHIPPED') {
      db.prepare(`UPDATE shipments SET status = 'IN_TRANSIT', updated_at = ? WHERE order_number = ?`).run(now, req.params.orderNumber);
    } else if (newStatus === 'DELIVERED') {
      db.prepare(`UPDATE shipments SET status = 'DELIVERED', updated_at = ? WHERE order_number = ?`).run(now, req.params.orderNumber);
    }

    if (order.user_id) {
      createNotification(String(order.user_id), `Order ${newStatus}`, `Your order ${req.params.orderNumber} is now ${newStatus}.`, 'ORDER');
    }
  });

  logAudit(req.authUser!, 'ORDER_STATUS_CHANGED', req.params.orderNumber, `${req.params.orderNumber}: ${oldStatus} → ${newStatus}`);
  res.json({ order: fetchOrderFull(req.params.orderNumber) });
});

// ============================================================
// E. CUSTOMER MANAGEMENT (never exposes passwords)
// ============================================================
adminRouter.get('/customers', (req, res) => {
  const q = String(req.query.q || '').trim().toLowerCase();
  const status = String(req.query.status || 'all');
  const rows = db
    .prepare(
      `SELECT u.id, u.email, u.full_name, u.phone, u.is_active, u.is_email_verified, u.loyalty_points, u.created_at,
              COUNT(o.order_number) AS order_count,
              COALESCE(SUM(CASE WHEN o.status != 'CANCELLED' THEN o.total ELSE 0 END), 0) AS total_spent,
              MAX(o.date) AS last_order_date
       FROM users u
       LEFT JOIN orders o ON o.user_id = u.id OR LOWER(o.customer_email) = u.email
       WHERE u.role = 'CUSTOMER'
       GROUP BY u.id
       ORDER BY total_spent DESC`,
    )
    .all() as Record<string, unknown>[];

  let customers = rows.map((r) => ({
    id: String(r.id),
    email: String(r.email),
    fullName: String(r.full_name),
    phone: String(r.phone || ''),
    isActive: Boolean(r.is_active),
    isEmailVerified: Boolean(r.is_email_verified),
    loyaltyPoints: Number(r.loyalty_points || 0),
    createdAt: String(r.created_at),
    orderCount: Number(r.order_count || 0),
    totalSpent: Math.round(Number(r.total_spent || 0)),
    lastOrderDate: r.last_order_date ? String(r.last_order_date) : null,
  }));
  if (q) customers = customers.filter((c) => c.fullName.toLowerCase().includes(q) || c.email.toLowerCase().includes(q));
  if (status === 'active') customers = customers.filter((c) => c.isActive);
  if (status === 'inactive') customers = customers.filter((c) => !c.isActive);
  res.json({ customers });
});

adminRouter.get('/customers/:id', (req, res) => {
  const userRow = db
    .prepare(`SELECT id, email, full_name, phone, role, is_active, is_email_verified, preferred_category, newsletter_opt_in, loyalty_points, permissions_json, created_at FROM users WHERE id = ? AND role = 'CUSTOMER'`)
    .get(req.params.id) as Record<string, unknown> | undefined;
  if (!userRow) return res.status(404).json({ error: 'Customer not found.' });
  const orderNums = db
    .prepare(`SELECT order_number FROM orders WHERE user_id = ? OR LOWER(customer_email) = ? ORDER BY created_at DESC`)
    .all(String(userRow.id), String(userRow.email)) as { order_number: string }[];
  const orders = orderNums.map((r) => fetchOrderFull(r.order_number)).filter(Boolean);
  res.json({ customer: serializeUser(userRow), orders });
});

adminRouter.patch('/customers/:id/active', (req, res) => {
  if (!hasPermission(req.authUser!, 'customers')) return res.status(403).json({ error: 'Missing customers permission.' });
  const isActive = Boolean(req.body?.isActive);
  const row = db.prepare(`SELECT email FROM users WHERE id = ? AND role = 'CUSTOMER'`).get(req.params.id) as { email: string } | undefined;
  if (!row) return res.status(404).json({ error: 'Customer not found.' });
  db.prepare('UPDATE users SET is_active = ?, updated_at = ? WHERE id = ?').run(isActive ? 1 : 0, nowIso(), req.params.id);
  if (!isActive) db.prepare('DELETE FROM sessions WHERE user_id = ?').run(req.params.id);
  logAudit(req.authUser!, isActive ? 'CUSTOMER_ACTIVATED' : 'CUSTOMER_DEACTIVATED', row.email, `${isActive ? 'Activated' : 'Deactivated'} customer ${row.email}`);
  res.json({ ok: true, isActive });
});

// ============================================================
// F. INVENTORY MANAGEMENT
// ============================================================
adminRouter.get('/inventory', (_req, res) => {
  const products = fetchAllProducts(true);
  const transactions = db
    .prepare(
      `SELECT t.*, p.name AS product_name
       FROM inventory_transactions t
       LEFT JOIN products p ON p.id = t.product_id
       ORDER BY t.created_at DESC
       LIMIT 100`,
    )
    .all() as Record<string, unknown>[];
  res.json({
    products: products.map((p) => ({
      id: p.id, sku: p.sku, name: p.name, brand: p.brand, categoryLabel: p.categoryLabel,
      price: p.price, stock: p.stock, lowStockThreshold: p.lowStockThreshold, variants: p.variants,
    })),
    lowStockCount: products.filter((p) => p.stock > 0 && p.stock <= p.lowStockThreshold).length,
    outOfStockCount: products.filter((p) => p.stock === 0).length,
    transactions: transactions.map((t) => ({
      id: String(t.id),
      sku: String(t.sku),
      productName: String(t.product_name || t.sku),
      txType: String(t.tx_type),
      quantityDelta: Number(t.quantity_delta),
      stockAfter: Number(t.stock_after),
      reference: String(t.reference || ''),
      actorEmail: String(t.actor_email || ''),
      note: String(t.note || ''),
      createdAt: String(t.created_at),
    })),
  });
});

adminRouter.post('/inventory/adjust', (req, res) => {
  if (!hasPermission(req.authUser!, 'inventory')) return res.status(403).json({ error: 'Missing inventory permission.' });
  const productId = String(req.body?.productId || '');
  const variantId = req.body?.variantId ? String(req.body.variantId) : null;
  const delta = Math.floor(Number(req.body?.delta));
  const note = String(req.body?.note || 'Manual stock adjustment').trim();

  if (!productId || Number.isNaN(delta) || delta === 0) {
    return res.status(400).json({ error: 'Product ID and non-zero integer delta are required.' });
  }
  const prod = db.prepare('SELECT id, sku, stock FROM products WHERE id = ?').get(productId) as
    | { id: string; sku: string; stock: number }
    | undefined;
  if (!prod) return res.status(404).json({ error: 'Product not found.' });

  const nextStock = prod.stock + delta;
  if (nextStock < 0) {
    return res.status(400).json({ error: `Cannot reduce stock below zero (current: ${prod.stock}).` });
  }

  const now = nowIso();
  withTransaction(() => {
    db.prepare('UPDATE products SET stock = ?, updated_at = ? WHERE id = ?').run(nextStock, now, productId);
    if (variantId) {
      const v = db.prepare('SELECT stock FROM product_variants WHERE id = ? AND product_id = ?').get(variantId, productId) as { stock: number } | undefined;
      if (v) {
        db.prepare('UPDATE product_variants SET stock = ? WHERE id = ?').run(Math.max(0, v.stock + delta), variantId);
      }
    }
    db.prepare(
      `INSERT INTO inventory_transactions (id, product_id, variant_id, sku, tx_type, quantity_delta, stock_after, reference, actor_email, note, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'ADMIN_ADJUST', ?, ?, ?)`,
    ).run(newId('inv'), productId, variantId, prod.sku, delta > 0 ? 'RESTOCK' : 'ADJUSTMENT', delta, nextStock, req.authUser!.email, note, now);
  });

  logAudit(req.authUser!, 'STOCK_ADJUSTED', prod.sku, `Adjusted ${prod.sku} by ${delta > 0 ? `+${delta}` : delta} → ${nextStock}`);
  res.json({ ok: true, stockAfter: nextStock });
});

// ============================================================
// G. COUPONS MANAGEMENT
// ============================================================
adminRouter.get('/coupons', (_req, res) => {
  const rows = db.prepare('SELECT * FROM coupons ORDER BY created_at DESC').all() as Record<string, unknown>[];
  res.json({ coupons: rows.map(mapCouponRow) });
});

adminRouter.post('/coupons', (req, res) => {
  const code = String(req.body?.code || '').trim().toUpperCase();
  const type = req.body?.type === 'FIXED' ? 'FIXED' : 'PERCENT';
  const value = Number(req.body?.value);
  if (!code || Number.isNaN(value) || value <= 0) return res.status(400).json({ error: 'Valid code and discount value required.' });
  const dup = db.prepare('SELECT code FROM coupons WHERE code = ?').get(code);
  if (dup) return res.status(409).json({ error: 'Coupon code already exists.' });
  db.prepare(
    `INSERT INTO coupons (code, type, value, max_discount, min_order, usage_limit, per_customer_limit, times_used, expires_at, category_restriction, product_restriction, description, active, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?, ?, ?)`,
  ).run(
    code, type, value,
    req.body?.maxDiscount ? Number(req.body.maxDiscount) : null,
    Math.max(0, Number(req.body?.minOrder || 0)),
    Math.max(0, Math.floor(Number(req.body?.usageLimit || 0))),
    Math.max(0, Math.floor(Number(req.body?.perCustomerLimit || 0))),
    req.body?.expiresAt ? String(req.body.expiresAt) : null,
    String(req.body?.categoryRestriction || ''),
    String(req.body?.productRestriction || ''),
    String(req.body?.description || `${type === 'PERCENT' ? `${value}% off` : `₹${value} off`}`),
    req.body?.active === false ? 0 : 1,
    nowIso(),
  );
  logAudit(req.authUser!, 'COUPON_CREATED', code, `Created coupon ${code}`);
  res.status(201).json({ ok: true, code });
});

adminRouter.patch('/coupons/:code', (req, res) => {
  const code = req.params.code.toUpperCase();
  const row = db.prepare('SELECT * FROM coupons WHERE code = ?').get(code) as Record<string, unknown> | undefined;
  if (!row) return res.status(404).json({ error: 'Coupon not found.' });
  db.prepare(
    `UPDATE coupons SET active = ?, description = ?, min_order = ?, max_discount = ?, expires_at = ?, usage_limit = ?, per_customer_limit = ?, category_restriction = ?
     WHERE code = ?`,
  ).run(
    req.body?.active !== undefined ? (req.body.active ? 1 : 0) : Number(row.active),
    String(req.body?.description ?? row.description),
    Number(req.body?.minOrder ?? row.min_order),
    req.body?.maxDiscount !== undefined ? (req.body.maxDiscount ? Number(req.body.maxDiscount) : null) : (row.max_discount !== null ? Number(row.max_discount) : null),
    req.body?.expiresAt !== undefined ? (req.body.expiresAt ? String(req.body.expiresAt) : null) : (row.expires_at !== null ? String(row.expires_at) : null),
    req.body?.usageLimit !== undefined ? Number(req.body.usageLimit) : Number(row.usage_limit),
    req.body?.perCustomerLimit !== undefined ? Number(req.body.perCustomerLimit) : Number(row.per_customer_limit),
    req.body?.categoryRestriction !== undefined ? String(req.body.categoryRestriction) : String(row.category_restriction),
    code,
  );
  logAudit(req.authUser!, 'COUPON_UPDATED', code, `Updated coupon ${code}`);
  res.json({ ok: true });
});

adminRouter.delete('/coupons/:code', (req, res) => {
  const code = req.params.code.toUpperCase();
  db.prepare('DELETE FROM coupons WHERE code = ?').run(code);
  logAudit(req.authUser!, 'COUPON_DELETED', code, `Deleted coupon ${code}`);
  res.json({ ok: true });
});

// ============================================================
// H. PAYMENTS (SIMULATED DEMO LEDGER)
// ============================================================
adminRouter.get('/payments', (_req, res) => {
  const rows = db
    .prepare(
      `SELECT pt.*, o.customer_name, o.customer_email, o.status AS order_status
       FROM payment_transactions pt
       LEFT JOIN orders o ON o.order_number = pt.order_number
       ORDER BY pt.created_at DESC`,
    )
    .all() as Record<string, unknown>[];
  const stats = { SUCCESS: 0, FAILED: 0, PENDING: 0, CANCELLED: 0, REFUNDED: 0 };
  for (const r of rows) {
    const s = String(r.status) as keyof typeof stats;
    if (s in stats) stats[s] += 1;
  }
  res.json({
    note: 'SIMULATED DEMO PAYMENTS — NO REAL MONEY RECEIVED OR STORED.',
    stats,
    transactions: rows.map((r) => ({
      id: String(r.id),
      transactionRef: String(r.transaction_ref),
      orderNumber: String(r.order_number),
      customerName: String(r.customer_name || ''),
      customerEmail: String(r.customer_email || ''),
      method: String(r.method),
      status: String(r.status),
      amount: Number(r.amount),
      refundAmount: Number(r.refund_amount || 0),
      refundStatus: String(r.refund_status || 'NONE'),
      isDemo: Boolean(r.is_demo),
      createdAt: String(r.created_at),
    })),
  });
});

adminRouter.post('/payments/:txRef/refund', (req, res) => {
  const row = db.prepare('SELECT * FROM payment_transactions WHERE transaction_ref = ?').get(req.params.txRef) as
    | Record<string, unknown>
    | undefined;
  if (!row) return res.status(404).json({ error: 'Transaction not found.' });
  const amount = Math.min(Number(row.amount), Math.max(0, Number(req.body?.amount ?? row.amount)));
  const now = nowIso();
  withTransaction(() => {
    db.prepare(`UPDATE payment_transactions SET status = 'REFUNDED', refund_amount = ?, refund_status = 'COMPLETED' WHERE transaction_ref = ?`).run(
      amount,
      req.params.txRef,
    );
    db.prepare(`UPDATE orders SET payment_status = 'REFUNDED', status = 'REFUNDED', updated_at = ? WHERE order_number = ?`).run(
      now,
      String(row.order_number),
    );
    db.prepare(
      `INSERT INTO order_status_history (id, order_number, from_status, to_status, actor_email, note, created_at)
       VALUES (?, ?, 'PAID', 'REFUNDED', ?, ?, ?)`,
    ).run(newId('osh'), String(row.order_number), req.authUser!.email, `Simulated demo refund of INR ${amount}`, now);
  });
  logAudit(req.authUser!, 'DEMO_REFUND_ISSUED', req.params.txRef, `Issued simulated demo refund INR ${amount} for ${row.order_number}`);
  res.json({ ok: true });
});

// ============================================================
// I. REVIEWS MODERATION
// ============================================================
adminRouter.get('/reviews', (req, res) => {
  const status = String(req.query.status || 'all');
  const rating = Number(req.query.rating || 0);
  const rows = db
    .prepare(
      `SELECT r.*, p.name AS product_name
       FROM reviews r
       LEFT JOIN products p ON p.id = r.product_id
       ORDER BY r.created_at DESC`,
    )
    .all() as Record<string, unknown>[];
  let reviews = rows.map(mapReviewRow);
  if (status !== 'all') reviews = reviews.filter((r) => r.status === status);
  if (rating > 0) reviews = reviews.filter((r) => r.rating === rating);
  res.json({ reviews });
});

adminRouter.patch('/reviews/:id/moderate', (req, res) => {
  const status = String(req.body?.status || '');
  if (!['APPROVED', 'REJECTED', 'PENDING'].includes(status)) return res.status(400).json({ error: 'Invalid status.' });
  const r = db.prepare('UPDATE reviews SET status = ? WHERE id = ?').run(status, req.params.id);
  if (r.changes === 0) return res.status(404).json({ error: 'Review not found.' });
  logAudit(req.authUser!, 'REVIEW_MODERATED', req.params.id, `Set review ${req.params.id} to ${status}`);
  res.json({ ok: true });
});

adminRouter.delete('/reviews/:id', (req, res) => {
  db.prepare('DELETE FROM reviews WHERE id = ?').run(req.params.id);
  logAudit(req.authUser!, 'REVIEW_DELETED', req.params.id, `Deleted review ${req.params.id}`);
  res.json({ ok: true });
});

// ============================================================
// J. SHIPPING & RETURNS
// ============================================================
adminRouter.get('/shipments', (_req, res) => {
  const rows = db
    .prepare(
      `SELECT s.*, o.customer_name, o.city, o.status AS order_status
       FROM shipments s
       JOIN orders o ON o.order_number = s.order_number
       ORDER BY s.updated_at DESC`,
    )
    .all() as Record<string, unknown>[];
  res.json({
    shipments: rows.map((r) => ({
      id: String(r.id),
      orderNumber: String(r.order_number),
      customerName: String(r.customer_name),
      city: String(r.city),
      carrier: String(r.carrier),
      trackingNumber: String(r.tracking_number),
      status: String(r.status),
      estimatedDelivery: String(r.estimated_delivery),
      updatedAt: String(r.updated_at),
    })),
  });
});

adminRouter.patch('/shipments/:orderNumber', (req, res) => {
  const row = db.prepare('SELECT * FROM shipments WHERE order_number = ?').get(req.params.orderNumber) as Record<string, unknown> | undefined;
  if (!row) return res.status(404).json({ error: 'Shipment not found.' });
  const allowed = ['PREPARING', 'PACKED', 'IN_TRANSIT', 'OUT_FOR_DELIVERY', 'DELIVERED', 'RETURNED', 'CANCELLED'];
  const status = allowed.includes(req.body?.status) ? req.body.status : String(row.status);
  const carrier = String(req.body?.carrier ?? row.carrier).trim();
  const trackingNumber = String(req.body?.trackingNumber ?? row.tracking_number).trim();
  const estimatedDelivery = String(req.body?.estimatedDelivery ?? row.estimated_delivery).trim();
  db.prepare(`UPDATE shipments SET carrier = ?, tracking_number = ?, status = ?, estimated_delivery = ?, updated_at = ? WHERE order_number = ?`).run(
    carrier, trackingNumber, status, estimatedDelivery, nowIso(), req.params.orderNumber,
  );
  if (status === 'DELIVERED') {
    db.prepare(`UPDATE orders SET status = 'DELIVERED', updated_at = ? WHERE order_number = ?`).run(nowIso(), req.params.orderNumber);
  }
  logAudit(req.authUser!, 'SHIPMENT_UPDATED', req.params.orderNumber, `Updated shipment ${trackingNumber} → ${status}`);
  res.json({ ok: true });
});

adminRouter.get('/returns', (_req, res) => {
  const rows = db
    .prepare(
      `SELECT r.*, o.customer_name, o.customer_email, o.total
       FROM returns r
       JOIN orders o ON o.order_number = r.order_number
       ORDER BY r.created_at DESC`,
    )
    .all() as Record<string, unknown>[];
  res.json({
    returns: rows.map((r) => ({
      id: String(r.id),
      orderNumber: String(r.order_number),
      customerName: String(r.customer_name),
      customerEmail: String(r.customer_email),
      reason: String(r.reason),
      status: String(r.status),
      refundStatus: String(r.refund_status),
      refundAmount: Number(r.refund_amount),
      adminNote: String(r.admin_note || ''),
      createdAt: String(r.created_at),
      updatedAt: String(r.updated_at),
    })),
  });
});

adminRouter.patch('/returns/:id', (req, res) => {
  const ret = db.prepare('SELECT * FROM returns WHERE id = ?').get(req.params.id) as Record<string, unknown> | undefined;
  if (!ret) return res.status(404).json({ error: 'Return request not found.' });
  const status = ['REQUESTED', 'APPROVED', 'REJECTED', 'REFUNDED'].includes(req.body?.status) ? req.body.status : String(ret.status);
  const refundStatus = ['PENDING', 'NOT_APPLICABLE', 'INITIATED', 'COMPLETED'].includes(req.body?.refundStatus)
    ? req.body.refundStatus
    : status === 'REJECTED'
    ? 'NOT_APPLICABLE'
    : status === 'REFUNDED'
    ? 'COMPLETED'
    : String(ret.refund_status);
  const adminNote = String(req.body?.adminNote ?? ret.admin_note).trim();
  const now = nowIso();

  withTransaction(() => {
    db.prepare(`UPDATE returns SET status = ?, refund_status = ?, admin_note = ?, updated_at = ? WHERE id = ?`).run(
      status, refundStatus, adminNote, now, req.params.id,
    );
    if (status === 'REFUNDED') {
      db.prepare(`UPDATE orders SET status = 'REFUNDED', payment_status = 'REFUNDED', updated_at = ? WHERE order_number = ?`).run(now, String(ret.order_number));
      db.prepare(`UPDATE payment_transactions SET status = 'REFUNDED', refund_amount = ?, refund_status = 'COMPLETED' WHERE order_number = ?`).run(
        Number(ret.refund_amount), String(ret.order_number),
      );
    } else if (status === 'REJECTED') {
      db.prepare(`UPDATE orders SET status = 'DELIVERED', updated_at = ? WHERE order_number = ?`).run(now, String(ret.order_number));
    }
    if (ret.user_id) {
      createNotification(String(ret.user_id), `Return ${status}`, `Your return request for ${ret.order_number} is now ${status}.`, 'ORDER');
    }
  });
  logAudit(req.authUser!, 'RETURN_UPDATED', String(ret.order_number), `Updated return ${req.params.id} → ${status}`);
  res.json({ ok: true });
});

// ============================================================
// K. ANALYTICS, REPORTS & CSV EXPORTS
// ============================================================
adminRouter.get('/analytics', (req, res) => {
  const days = Math.min(365, Math.max(7, Number(req.query.days) || 60));
  const startIso = new Date(Date.now() - days * 86400000).toISOString();

  const daily = db
    .prepare(
      `SELECT date AS label, ROUND(SUM(total), 2) AS revenue, COUNT(*) AS orders
       FROM orders WHERE created_at >= ? AND status != 'CANCELLED'
       GROUP BY date ORDER BY date ASC`,
    )
    .all(startIso);
  const weekly = db
    .prepare(
      `SELECT strftime('%Y-W%W', created_at) AS label, ROUND(SUM(total), 2) AS revenue, COUNT(*) AS orders
       FROM orders WHERE created_at >= ? AND status != 'CANCELLED'
       GROUP BY label ORDER BY label ASC`,
    )
    .all(startIso);
  const monthly = db
    .prepare(
      `SELECT strftime('%Y-%m', created_at) AS label, ROUND(SUM(total), 2) AS revenue, COUNT(*) AS orders
       FROM orders WHERE status != 'CANCELLED'
       GROUP BY label ORDER BY label ASC`,
    )
    .all();

  const salesByCategory = db
    .prepare(
      `SELECT c.label AS category, ROUND(SUM(oi.line_total), 2) AS revenue, SUM(oi.quantity) AS units
       FROM order_items oi
       JOIN orders o ON o.order_number = oi.order_number
       LEFT JOIN products p ON p.id = oi.product_id
       LEFT JOIN categories c ON c.id = p.category_id
       WHERE o.status != 'CANCELLED'
       GROUP BY c.label
       ORDER BY revenue DESC`,
    )
    .all();

  const bestSelling = db
    .prepare(
      `SELECT p.sku, p.name, COALESCE(SUM(oi.quantity), 0) AS units, ROUND(COALESCE(SUM(oi.line_total), 0), 2) AS revenue
       FROM products p
       LEFT JOIN order_items oi ON oi.product_id = p.id
       GROUP BY p.id
       ORDER BY revenue DESC LIMIT 6`,
    )
    .all();

  const lowPerforming = db
    .prepare(
      `SELECT p.sku, p.name, p.stock, COALESCE(SUM(oi.quantity), 0) AS units, ROUND(COALESCE(SUM(oi.line_total), 0), 2) AS revenue
       FROM products p
       LEFT JOIN order_items oi ON oi.product_id = p.id
       GROUP BY p.id
       ORDER BY units ASC, p.stock DESC LIMIT 6`,
    )
    .all();

  const custOrderCounts = db
    .prepare(
      `SELECT LOWER(customer_email) AS email, COUNT(*) AS c
       FROM orders WHERE status != 'CANCELLED'
       GROUP BY LOWER(customer_email)`,
    )
    .all() as { email: string; c: number }[];
  const newCustomers = custOrderCounts.filter((c) => c.c === 1).length;
  const returningCustomers = custOrderCounts.filter((c) => c.c > 1).length;

  const inventoryStats = db
    .prepare(
      `SELECT COUNT(*) AS totalSkus,
              SUM(stock) AS totalUnits,
              SUM(CASE WHEN stock = 0 THEN 1 ELSE 0 END) AS outOfStock,
              SUM(CASE WHEN stock > 0 AND stock <= low_stock_threshold THEN 1 ELSE 0 END) AS lowStock,
              ROUND(SUM(stock * price), 2) AS stockValue
       FROM products`,
    )
    .get();

  const paymentStats = db
    .prepare(`SELECT status, COUNT(*) AS count, ROUND(SUM(amount), 2) AS amount FROM payment_transactions GROUP BY status`)
    .all();

  res.json({
    note: 'Analytics are computed directly from SQLite database records (simulated demo transactions).',
    daily,
    weekly,
    monthly,
    salesByCategory,
    bestSelling,
    lowPerforming,
    customerMix: { newCustomers, returningCustomers },
    inventoryStats,
    paymentStats,
  });
});

adminRouter.get('/export/:type', (req, res) => {
  const type = req.params.type;
  let headers: string[] = [];
  let rows: unknown[][] = [];

  if (type === 'orders') {
    headers = ['Order Number', 'Date', 'Customer', 'Email', 'Status', 'Payment', 'Subtotal', 'Discount', 'Tax', 'Shipping', 'Total INR', 'Demo'];
    const data = db.prepare('SELECT * FROM orders ORDER BY created_at DESC').all() as Record<string, unknown>[];
    rows = data.map((o) => [o.order_number, o.date, o.customer_name, o.customer_email, o.status, o.payment_status, o.subtotal, o.discount, o.tax, o.shipping, o.total, true]);
  } else if (type === 'inventory') {
    headers = ['SKU', 'Name', 'Brand', 'Category', 'Price INR', 'Stock', 'Threshold', 'Active'];
    const data = fetchAllProducts(true);
    rows = data.map((p) => [p.sku, p.name, p.brand, p.categoryLabel, p.price, p.stock, p.lowStockThreshold, p.isActive]);
  } else if (type === 'customers') {
    headers = ['Full Name', 'Email', 'Phone', 'Active', 'Loyalty Points', 'Joined'];
    const data = db.prepare(`SELECT full_name, email, phone, is_active, loyalty_points, created_at FROM users WHERE role = 'CUSTOMER'`).all() as Record<string, unknown>[];
    rows = data.map((u) => [u.full_name, u.email, u.phone, Boolean(u.is_active), u.loyalty_points, u.created_at]);
  } else if (type === 'payments') {
    headers = ['Transaction Ref', 'Order Number', 'Method', 'Status', 'Amount INR', 'Refund INR', 'Demo', 'Created'];
    const data = db.prepare(`SELECT * FROM payment_transactions ORDER BY created_at DESC`).all() as Record<string, unknown>[];
    rows = data.map((p) => [p.transaction_ref, p.order_number, p.method, p.status, p.amount, p.refund_amount, true, p.created_at]);
  } else {
    return res.status(400).json({ error: 'Unknown export type.' });
  }

  const csv = [headers.map(csvCell).join(','), ...rows.map((r) => r.map(csvCell).join(','))].join('\n');
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="nexora_${type}_report.csv"`);
  res.send(csv);
});

// ============================================================
// L. AI / ML ADMIN ENDPOINTS (REAL DB DATA)
// ============================================================
adminRouter.get('/ai/insights', (req, res) => {
  const products = fetchAllProducts(false);
  const mlRows = products.map((p) => ({
    id: p.id, sku: p.sku, name: p.name, brand: p.brand, categoryLabel: p.categoryLabel,
    price: p.price, stock: p.stock, tags: p.tags, shortDescription: p.shortDescription,
  }));
  const targetId = String(req.query.productId || products[0]?.id || '');
  const similar = targetId ? computeTfidfSimilar(targetId, mlRows, 5) : [];

  const rfmRows = db
    .prepare(
      `SELECT LOWER(customer_email) AS email,
              MAX(created_at) AS last_order,
              COUNT(*) AS frequency,
              SUM(total) AS monetary
       FROM orders
       WHERE status != 'CANCELLED'
       GROUP BY LOWER(customer_email)`,
    )
    .all() as { email: string; last_order: string; frequency: number; monetary: number }[];
  const rfm = computeKMeansRfm(
    rfmRows.map((r) => ({
      email: r.email,
      recencyDays: Math.max(0, Math.round((Date.now() - new Date(r.last_order).getTime()) / 86400000)),
      frequency: Number(r.frequency),
      monetary: Number(r.monetary),
    })),
  );

  const dailyPoints = db
    .prepare(
      `SELECT date AS day, SUM(total) AS revenue
       FROM orders
       WHERE status != 'CANCELLED'
       GROUP BY date
       ORDER BY date ASC`,
    )
    .all() as { day: string; revenue: number }[];
  const forecast = computeSalesForecast(dailyPoints, 7);

  const sentRows = db
    .prepare(`SELECT sentiment, COUNT(*) AS c FROM reviews GROUP BY sentiment`)
    .all() as { sentiment: string; c: number }[];
  const sentiment = { POSITIVE: 0, NEUTRAL: 0, NEGATIVE: 0 };
  for (const r of sentRows) {
    if (r.sentiment in sentiment) sentiment[r.sentiment as keyof typeof sentiment] = Number(r.c);
  }

  res.json({ similar, rfm, forecast, sentiment });
});

// ============================================================
// M. ADMIN USERS, ROLES & AUDIT LOGS
// ============================================================
adminRouter.get('/users', requireSuperAdmin, (_req, res) => {
  const rows = db
    .prepare(`SELECT id, email, full_name, phone, role, is_active, is_email_verified, permissions_json, created_at FROM users WHERE role IN ('ADMIN', 'SUPER_ADMIN') ORDER BY created_at DESC`)
    .all() as Record<string, unknown>[];
  res.json({ admins: rows.map(serializeUser), availablePermissions: [...ADMIN_PERMISSIONS] });
});

adminRouter.post('/users', requireSuperAdmin, (req, res) => {
  const fullName = String(req.body?.fullName || '').trim();
  const email = String(req.body?.email || '').trim().toLowerCase();
  const password = String(req.body?.password || '');
  const role = req.body?.role === 'SUPER_ADMIN' ? 'SUPER_ADMIN' : 'ADMIN';
  const permissions = Array.isArray(req.body?.permissions)
    ? req.body.permissions.filter((p: unknown) => ADMIN_PERMISSIONS.includes(p as (typeof ADMIN_PERMISSIONS)[number]))
    : [...ADMIN_PERMISSIONS];

  if (!fullName || !isValidEmail(email)) return res.status(400).json({ error: 'Valid name and email are required.' });
  const pwErr = validatePasswordStrength(password);
  if (pwErr) return res.status(400).json({ error: pwErr });
  const dup = db.prepare('SELECT id FROM users WHERE email = ?').get(email);
  if (dup) return res.status(409).json({ error: 'Email already exists.' });

  const id = newId('adm');
  const now = nowIso();
  db.prepare(
    `INSERT INTO users (id, email, full_name, phone, password_hash, role, is_active, is_email_verified, permissions_json, created_at, updated_at)
     VALUES (?, ?, ?, '', ?, ?, 1, 1, ?, ?, ?)`,
  ).run(id, email, fullName, hashPassword(password), role, JSON.stringify(permissions), now, now);

  logAudit(req.authUser!, 'ADMIN_CREATED', email, `Created ${role} account for ${email}`);
  res.status(201).json({ id, email, role });
});

adminRouter.patch('/users/:id', requireSuperAdmin, (req, res) => {
  if (req.params.id === req.authUser!.id && req.body?.isActive === false) {
    return res.status(400).json({ error: 'You cannot deactivate your own Super Admin account.' });
  }
  const row = db.prepare(`SELECT * FROM users WHERE id = ? AND role IN ('ADMIN', 'SUPER_ADMIN')`).get(req.params.id) as Record<string, unknown> | undefined;
  if (!row) return res.status(404).json({ error: 'Admin user not found.' });
  const role = req.body?.role === 'SUPER_ADMIN' ? 'SUPER_ADMIN' : req.body?.role === 'ADMIN' ? 'ADMIN' : String(row.role);
  const isActive = req.body?.isActive !== undefined ? (req.body.isActive ? 1 : 0) : Number(row.is_active);
  const permissions = Array.isArray(req.body?.permissions)
    ? req.body.permissions.filter((p: unknown) => ADMIN_PERMISSIONS.includes(p as (typeof ADMIN_PERMISSIONS)[number]))
    : undefined;
  db.prepare(`UPDATE users SET role = ?, is_active = ?, permissions_json = ?, updated_at = ? WHERE id = ?`).run(
    role, isActive, permissions ? JSON.stringify(permissions) : String(row.permissions_json), nowIso(), req.params.id,
  );
  if (!isActive) db.prepare('DELETE FROM sessions WHERE user_id = ?').run(req.params.id);
  logAudit(req.authUser!, 'ADMIN_UPDATED', String(row.email), `Updated ${row.email} role=${role} active=${Boolean(isActive)}`);
  res.json({ ok: true });
});

adminRouter.get('/audit-logs', (req, res) => {
  const q = String(req.query.q || '').trim().toLowerCase();
  const rows = db.prepare('SELECT * FROM audit_logs ORDER BY created_at DESC LIMIT 150').all() as Record<string, unknown>[];
  let logs = rows.map((r) => ({
    id: String(r.id),
    time: String(r.time),
    actor: String(r.actor_email),
    role: String(r.actor_role || ''),
    action: String(r.action),
    target: String(r.target),
    summary: String(r.summary),
  }));
  if (q) {
    logs = logs.filter(
      (l) =>
        l.action.toLowerCase().includes(q) ||
        l.actor.toLowerCase().includes(q) ||
        l.summary.toLowerCase().includes(q) ||
        l.target.toLowerCase().includes(q),
    );
  }
  res.json({ logs });
});
