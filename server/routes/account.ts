import express from 'express';
import { db, nowIso, withTransaction } from '../db.ts';
import { createNotification, fetchOrderFull, mapReviewRow, newId } from '../helpers.ts';
import { classifySentimentServer } from '../ml.ts';
import { requireAuth } from './auth.ts';

export const accountRouter = express.Router();
accountRouter.use(requireAuth);

accountRouter.get('/overview', (req, res) => {
  const user = req.authUser!;
  const orderStats = db
    .prepare(
      `SELECT COUNT(*) AS count, COALESCE(SUM(CASE WHEN status != 'CANCELLED' THEN total ELSE 0 END), 0) AS total_spent
       FROM orders WHERE user_id = ? OR LOWER(customer_email) = ?`,
    )
    .get(user.id, user.email) as { count: number; total_spent: number };
  const wishlistCount = (
    db.prepare('SELECT COUNT(*) AS c FROM wishlist_items WHERE user_id = ?').get(user.id) as { c: number }
  ).c;
  const unreadCount = (
    db.prepare('SELECT COUNT(*) AS c FROM notifications WHERE user_id = ? AND is_read = 0').get(user.id) as { c: number }
  ).c;
  const reviewCount = (
    db.prepare('SELECT COUNT(*) AS c FROM reviews WHERE user_id = ?').get(user.id) as { c: number }
  ).c;
  res.json({
    orderCount: Number(orderStats.count),
    totalSpent: Number(orderStats.total_spent),
    wishlistCount,
    unreadNotifications: unreadCount,
    reviewCount,
    loyaltyPoints: user.loyaltyPoints,
  });
});

// Addresses CRUD
accountRouter.get('/addresses', (req, res) => {
  const rows = db
    .prepare('SELECT * FROM addresses WHERE user_id = ? ORDER BY is_default DESC, created_at DESC')
    .all(req.authUser!.id) as Record<string, unknown>[];
  res.json({
    addresses: rows.map((r) => ({
      id: String(r.id),
      label: String(r.label),
      name: String(r.name),
      phone: String(r.phone),
      line: String(r.line),
      city: String(r.city),
      state: String(r.state || ''),
      pincode: String(r.pincode),
      isDefault: Boolean(r.is_default),
    })),
  });
});

accountRouter.post('/addresses', (req, res) => {
  const user = req.authUser!;
  const label = ['HOME', 'WORK', 'OTHER'].includes(req.body?.label) ? req.body.label : 'HOME';
  const name = String(req.body?.name || '').trim();
  const phone = String(req.body?.phone || '').trim();
  const line = String(req.body?.line || '').trim();
  const city = String(req.body?.city || '').trim();
  const state = String(req.body?.state || '').trim();
  const pincode = String(req.body?.pincode || '').trim();
  const isDefault = Boolean(req.body?.isDefault);

  if (!name || !line || !city || !pincode) {
    return res.status(400).json({ error: 'Name, address line, city, and pincode are required.' });
  }
  const id = newId('addr');
  withTransaction(() => {
    if (isDefault) {
      db.prepare('UPDATE addresses SET is_default = 0 WHERE user_id = ?').run(user.id);
    }
    db.prepare(
      `INSERT INTO addresses (id, user_id, label, name, phone, line, city, state, pincode, is_default, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(id, user.id, label, name, phone, line, city, state, pincode, isDefault ? 1 : 0, nowIso());
  });
  res.status(201).json({ id });
});

accountRouter.patch('/addresses/:id', (req, res) => {
  const user = req.authUser!;
  const existing = db
    .prepare('SELECT * FROM addresses WHERE id = ? AND user_id = ?')
    .get(req.params.id, user.id) as Record<string, unknown> | undefined;
  if (!existing) return res.status(404).json({ error: 'Address not found.' });

  const label = ['HOME', 'WORK', 'OTHER'].includes(req.body?.label) ? req.body.label : String(existing.label);
  const name = String(req.body?.name ?? existing.name).trim();
  const phone = String(req.body?.phone ?? existing.phone).trim();
  const line = String(req.body?.line ?? existing.line).trim();
  const city = String(req.body?.city ?? existing.city).trim();
  const state = String(req.body?.state ?? existing.state).trim();
  const pincode = String(req.body?.pincode ?? existing.pincode).trim();
  const isDefault = req.body?.isDefault !== undefined ? Boolean(req.body.isDefault) : Boolean(existing.is_default);

  withTransaction(() => {
    if (isDefault) {
      db.prepare('UPDATE addresses SET is_default = 0 WHERE user_id = ?').run(user.id);
    }
    db.prepare(
      `UPDATE addresses SET label = ?, name = ?, phone = ?, line = ?, city = ?, state = ?, pincode = ?, is_default = ?
       WHERE id = ? AND user_id = ?`,
    ).run(label, name, phone, line, city, state, pincode, isDefault ? 1 : 0, req.params.id, user.id);
  });
  res.json({ ok: true });
});

accountRouter.delete('/addresses/:id', (req, res) => {
  const result = db.prepare('DELETE FROM addresses WHERE id = ? AND user_id = ?').run(req.params.id, req.authUser!.id);
  if (result.changes === 0) return res.status(404).json({ error: 'Address not found.' });
  res.json({ ok: true });
});

// Wishlist synced with DB
accountRouter.get('/wishlist', (req, res) => {
  const rows = db
    .prepare('SELECT product_id FROM wishlist_items WHERE user_id = ? ORDER BY created_at DESC')
    .all(req.authUser!.id) as { product_id: string }[];
  res.json({ productIds: rows.map((r) => r.product_id) });
});

accountRouter.post('/wishlist/:productId', (req, res) => {
  const exists = db.prepare('SELECT id FROM products WHERE id = ?').get(req.params.productId);
  if (!exists) return res.status(404).json({ error: 'Product not found.' });
  db.prepare(
    `INSERT OR IGNORE INTO wishlist_items (user_id, product_id, created_at) VALUES (?, ?, ?)`,
  ).run(req.authUser!.id, req.params.productId, nowIso());
  res.json({ ok: true });
});

accountRouter.delete('/wishlist/:productId', (req, res) => {
  db.prepare('DELETE FROM wishlist_items WHERE user_id = ? AND product_id = ?').run(
    req.authUser!.id,
    req.params.productId,
  );
  res.json({ ok: true });
});

// Customer orders (strict ownership check)
accountRouter.get('/orders', (req, res) => {
  const user = req.authUser!;
  const rows = db
    .prepare(
      `SELECT order_number FROM orders WHERE user_id = ? OR LOWER(customer_email) = ? ORDER BY created_at DESC`,
    )
    .all(user.id, user.email) as { order_number: string }[];
  const orders = rows.map((r) => fetchOrderFull(r.order_number)).filter(Boolean);
  res.json({ orders });
});

accountRouter.get('/orders/:orderNumber', (req, res) => {
  const user = req.authUser!;
  const row = db
    .prepare('SELECT user_id, customer_email FROM orders WHERE order_number = ?')
    .get(req.params.orderNumber) as { user_id: string | null; customer_email: string } | undefined;
  if (!row) return res.status(404).json({ error: 'Order not found.' });
  const isOwner = row.user_id === user.id || row.customer_email.toLowerCase() === user.email;
  if (!isOwner && user.role === 'CUSTOMER') {
    return res.status(403).json({ error: 'You do not have permission to view this order.' });
  }
  res.json({ order: fetchOrderFull(req.params.orderNumber) });
});

accountRouter.post('/orders/:orderNumber/cancel', (req, res) => {
  const user = req.authUser!;
  const order = db
    .prepare('SELECT * FROM orders WHERE order_number = ?')
    .get(req.params.orderNumber) as Record<string, unknown> | undefined;
  if (!order) return res.status(404).json({ error: 'Order not found.' });
  const isOwner = order.user_id === user.id || String(order.customer_email).toLowerCase() === user.email;
  if (!isOwner) return res.status(403).json({ error: 'Not authorized to cancel this order.' });

  const curr = String(order.status);
  if (!['PENDING', 'CONFIRMED', 'PROCESSING'].includes(curr)) {
    return res.status(400).json({ error: `Cannot cancel order in ${curr} status.` });
  }
  const now = nowIso();
  withTransaction(() => {
    db.prepare(`UPDATE orders SET status = 'CANCELLED', updated_at = ? WHERE order_number = ?`).run(now, req.params.orderNumber);
    db.prepare(
      `INSERT INTO order_status_history (id, order_number, from_status, to_status, actor_email, note, created_at)
       VALUES (?, ?, ?, 'CANCELLED', ?, 'Cancelled by customer', ?)`,
    ).run(newId('osh'), req.params.orderNumber, curr, user.email, now);
    // Restore stock
    const items = db
      .prepare('SELECT product_id, variant_id, sku, quantity FROM order_items WHERE order_number = ?')
      .all(req.params.orderNumber) as { product_id: string | null; variant_id: string | null; sku: string; quantity: number }[];
    for (const it of items) {
      if (it.product_id) {
        db.prepare('UPDATE products SET stock = stock + ? WHERE id = ?').run(it.quantity, it.product_id);
        const prod = db.prepare('SELECT stock FROM products WHERE id = ?').get(it.product_id) as { stock: number } | undefined;
        if (it.variant_id) {
          db.prepare('UPDATE product_variants SET stock = stock + ? WHERE id = ?').run(it.quantity, it.variant_id);
        }
        db.prepare(
          `INSERT INTO inventory_transactions (id, product_id, variant_id, sku, tx_type, quantity_delta, stock_after, reference, actor_email, note, created_at)
           VALUES (?, ?, ?, ?, 'CANCEL_RESTORE', ?, ?, ?, ?, 'Restored after customer cancellation', ?)`,
        ).run(newId('inv'), it.product_id, it.variant_id, it.sku, it.quantity, prod?.stock ?? 0, req.params.orderNumber, user.email, now);
      }
    }
    db.prepare(`UPDATE shipments SET status = 'CANCELLED', updated_at = ? WHERE order_number = ?`).run(now, req.params.orderNumber);
    createNotification(user.id, 'Order Cancelled', `Order ${req.params.orderNumber} has been cancelled and stock restored.`, 'ORDER');
  });
  res.json({ order: fetchOrderFull(req.params.orderNumber) });
});

accountRouter.post('/orders/:orderNumber/return', (req, res) => {
  const user = req.authUser!;
  const reason = String(req.body?.reason || '').trim() || 'Requested via customer account';
  const order = db
    .prepare('SELECT * FROM orders WHERE order_number = ?')
    .get(req.params.orderNumber) as Record<string, unknown> | undefined;
  if (!order) return res.status(404).json({ error: 'Order not found.' });
  const isOwner = order.user_id === user.id || String(order.customer_email).toLowerCase() === user.email;
  if (!isOwner) return res.status(403).json({ error: 'Not authorized to return this order.' });
  if (String(order.status) !== 'DELIVERED') {
    return res.status(400).json({ error: 'Only delivered orders are eligible for return.' });
  }
  const existing = db.prepare(`SELECT id FROM returns WHERE order_number = ? AND status != 'REJECTED'`).get(req.params.orderNumber);
  if (existing) return res.status(409).json({ error: 'A return request already exists for this order.' });

  const now = nowIso();
  withTransaction(() => {
    db.prepare(
      `INSERT INTO returns (id, order_number, user_id, reason, status, refund_status, refund_amount, admin_note, created_at, updated_at)
       VALUES (?, ?, ?, ?, 'REQUESTED', 'PENDING', ?, '', ?, ?)`,
    ).run(newId('ret'), req.params.orderNumber, user.id, reason, Number(order.total), now, now);
    db.prepare(`UPDATE orders SET status = 'RETURN_REQUESTED', updated_at = ? WHERE order_number = ?`).run(now, req.params.orderNumber);
    db.prepare(
      `INSERT INTO order_status_history (id, order_number, from_status, to_status, actor_email, note, created_at)
       VALUES (?, ?, 'DELIVERED', 'RETURN_REQUESTED', ?, ?, ?)`,
    ).run(newId('osh'), req.params.orderNumber, user.email, `Return requested: ${reason}`, now);
    createNotification(user.id, 'Return Requested', `Return request submitted for order ${req.params.orderNumber}.`, 'ORDER');
  });
  res.json({ order: fetchOrderFull(req.params.orderNumber) });
});

// Customer's own reviews
accountRouter.get('/reviews', (req, res) => {
  const rows = db
    .prepare(
      `SELECT r.*, p.name AS product_name
       FROM reviews r
       LEFT JOIN products p ON p.id = r.product_id
       WHERE r.user_id = ?
       ORDER BY r.created_at DESC`,
    )
    .all(req.authUser!.id) as Record<string, unknown>[];
  res.json({ reviews: rows.map(mapReviewRow) });
});

accountRouter.patch('/reviews/:id', (req, res) => {
  const row = db
    .prepare('SELECT * FROM reviews WHERE id = ? AND user_id = ?')
    .get(req.params.id, req.authUser!.id) as Record<string, unknown> | undefined;
  if (!row) return res.status(404).json({ error: 'Review not found.' });
  const rating = Math.min(5, Math.max(1, Number(req.body?.rating ?? row.rating)));
  const title = String(req.body?.title ?? row.title).trim();
  const body = String(req.body?.body ?? row.body).trim();
  const sent = classifySentimentServer(`${title} ${body}`, rating);
  db.prepare(`UPDATE reviews SET rating = ?, title = ?, body = ?, sentiment = ?, score = ? WHERE id = ?`).run(
    rating, title, body, sent.sentiment, sent.score, req.params.id,
  );
  res.json({ ok: true });
});

accountRouter.delete('/reviews/:id', (req, res) => {
  const result = db.prepare('DELETE FROM reviews WHERE id = ? AND user_id = ?').run(req.params.id, req.authUser!.id);
  if (result.changes === 0) return res.status(404).json({ error: 'Review not found.' });
  res.json({ ok: true });
});

// Notifications
accountRouter.get('/notifications', (req, res) => {
  const rows = db
    .prepare('SELECT * FROM notifications WHERE user_id = ? ORDER BY created_at DESC LIMIT 50')
    .all(req.authUser!.id) as Record<string, unknown>[];
  res.json({
    notifications: rows.map((r) => ({
      id: String(r.id),
      title: String(r.title),
      message: String(r.message),
      type: String(r.type),
      isRead: Boolean(r.is_read),
      createdAt: String(r.created_at),
    })),
  });
});

accountRouter.post('/notifications/:id/read', (req, res) => {
  db.prepare('UPDATE notifications SET is_read = 1 WHERE id = ? AND user_id = ?').run(req.params.id, req.authUser!.id);
  res.json({ ok: true });
});

accountRouter.post('/notifications/read-all', (req, res) => {
  db.prepare('UPDATE notifications SET is_read = 1 WHERE user_id = ?').run(req.authUser!.id);
  res.json({ ok: true });
});
