import {
  CATEGORIES,
  CATEGORY_THUMBS,
  INITIAL_COUPONS,
  INITIAL_ORDERS,
  INITIAL_PRODUCTS,
  INITIAL_REVIEWS,
} from '../src/data/catalog.ts';
import { db, formatTimestamp, nowIso, withTransaction } from './db.ts';
import { ADMIN_PERMISSIONS, computeServerTotals, newId } from './helpers.ts';
import { hashPassword, slugify } from './security.ts';

export function seedDatabase(): void {
  // Always apply optional env-configured SUPER_ADMIN credentials if supplied
  const envEmail = (process.env.ADMIN_BOOTSTRAP_EMAIL || '').trim().toLowerCase();
  const envPassword = process.env.ADMIN_BOOTSTRAP_PASSWORD || '';
  if (envEmail && envPassword.length >= 8) {
    const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(envEmail) as { id: string } | undefined;
    const now = nowIso();
    const hash = hashPassword(envPassword);
    if (existing) {
      db.prepare(
        `UPDATE users SET password_hash = ?, role = 'SUPER_ADMIN', is_active = 1, permissions_json = ?, updated_at = ? WHERE id = ?`,
      ).run(hash, JSON.stringify([...ADMIN_PERMISSIONS]), now, existing.id);
    } else {
      db.prepare(
        `INSERT INTO users (id, email, full_name, phone, password_hash, role, is_active, is_email_verified, permissions_json, created_at, updated_at)
         VALUES (?, ?, 'NEXORA Super Admin', '', ?, 'SUPER_ADMIN', 1, 1, ?, ?, ?)`,
      ).run(newId('usr'), envEmail, hash, JSON.stringify([...ADMIN_PERMISSIONS]), now, now);
    }
  }

  const productCount = (db.prepare('SELECT COUNT(*) AS c FROM products').get() as { c: number }).c;
  if (productCount > 0) return;

  const now = nowIso();
  withTransaction(() => {
    // 1. Seed Categories
    const catIdBySlug = new Map<string, string>();
    for (const c of CATEGORIES) {
      const cid = `cat-${c.slug}`;
      catIdBySlug.set(c.slug, cid);
      db.prepare(
        `INSERT OR IGNORE INTO categories (id, slug, label, description, image_url, created_at)
         VALUES (?, ?, ?, ?, ?, ?)`,
      ).run(cid, c.slug, c.label, c.description, CATEGORY_THUMBS[c.slug] || '', now);
    }

    // 2. Seed Brands
    const brandIdByName = new Map<string, string>();
    const uniqueBrands = Array.from(new Set(INITIAL_PRODUCTS.map((p) => p.brand))).sort();
    for (const name of uniqueBrands) {
      const slug = slugify(name);
      const bid = `brd-${slug}`;
      brandIdByName.set(name, bid);
      db.prepare(
        `INSERT OR IGNORE INTO brands (id, slug, name, description, logo_url, created_at)
         VALUES (?, ?, ?, ?, '', ?)`,
      ).run(bid, slug, name, `Curated ${name} catalog partner.`, now);
    }

    // 3. Seed 42 Products + Variants + Seed Inventory Transactions
    const insertProduct = db.prepare(
      `INSERT INTO products (
        id, sku, name, brand_id, category_id, price, original_price, stock, low_stock_threshold,
        rating, rating_count, sold_count, is_featured, is_trending, is_bestseller, is_new_arrival,
        is_active, short_description, description, tags_json, specs_json, image_url, gallery_json,
        created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 10, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?, ?, ?, ?, ?, ?)`,
    );
    const insertVariant = db.prepare(
      `INSERT INTO product_variants (id, product_id, label, price_delta, stock) VALUES (?, ?, ?, ?, ?)`,
    );
    const insertInv = db.prepare(
      `INSERT INTO inventory_transactions (id, product_id, variant_id, sku, tx_type, quantity_delta, stock_after, reference, actor_email, note, created_at)
       VALUES (?, ?, NULL, ?, 'SEED', ?, ?, 'INITIAL_SEED', 'system', 'Initial catalog stock load', ?)`,
    );

    for (const p of INITIAL_PRODUCTS) {
      const bid = brandIdByName.get(p.brand)!;
      const cid = catIdBySlug.get(p.category)!;
      const gallery = p.imageUrl ? [p.imageUrl] : [];
      insertProduct.run(
        p.id, p.sku, p.name, bid, cid, p.price, p.originalPrice, p.stock,
        p.rating, p.ratingCount, p.soldCount,
        p.isFeatured ? 1 : 0, p.isTrending ? 1 : 0, p.isBestseller ? 1 : 0, p.isNewArrival ? 1 : 0,
        p.shortDescription, p.description, JSON.stringify(p.tags), JSON.stringify(p.specs),
        p.imageUrl || '', JSON.stringify(gallery), now, now,
      );
      for (const v of p.variants) {
        insertVariant.run(v.id, p.id, v.label, v.priceDelta, v.stock);
      }
      insertInv.run(newId('inv'), p.id, p.sku, p.stock, p.stock, now);
    }

    // 4. Seed Coupons
    for (const c of INITIAL_COUPONS) {
      db.prepare(
        `INSERT INTO coupons (code, type, value, max_discount, min_order, usage_limit, per_customer_limit, times_used, expires_at, category_restriction, product_restriction, description, active, created_at)
         VALUES (?, ?, ?, ?, ?, 100, 3, 2, '2027-12-31', '', '', ?, ?, ?)`,
      ).run(c.code, c.type, c.value, c.maxDiscount ?? null, c.minOrder, c.description, c.active ? 1 : 0, now);
    }

    // 5. Seed Reviews
    for (const r of INITIAL_REVIEWS) {
      db.prepare(
        `INSERT INTO reviews (id, product_id, user_id, author, rating, title, body, sentiment, score, status, verified, date, created_at)
         VALUES (?, ?, NULL, ?, ?, ?, ?, ?, ?, 'APPROVED', ?, ?, ?)`,
      ).run(r.id, r.productId, r.author, r.rating, r.title, r.body, r.sentiment, r.score, r.verified ? 1 : 0, r.date, `${r.date}T10:00:00.000Z`);
    }

    // 6. Seed Product Question
    db.prepare(
      `INSERT INTO product_questions (id, product_id, author, question, answer, date)
       VALUES ('q-1', 'p-1', 'Nikhil S.', 'Does this include an official India warranty and GST invoice?', 'Yes, all flagship electronics ship with 1 year official warranty and a demo GST breakdown.', '2026-12-10')`,
    ).run();

    // 7. Seed Demo Customer Profiles (unusable password hash — cannot be logged into!)
    const demoCustomers = [
      { id: 'cust-1', email: 'aarav.mehta@example.com', name: 'Aarav Mehta', phone: '+91 98450 11223', city: 'Bengaluru', daysAgo: 52, points: 1240 },
      { id: 'cust-2', email: 'neha.k@example.com', name: 'Neha Kapoor', phone: '+91 98200 44120', city: 'Mumbai', daysAgo: 44, points: 980 },
      { id: 'cust-3', email: 'karthik.r@example.com', name: 'Karthik Reddy', phone: '+91 90001 88776', city: 'Hyderabad', daysAgo: 38, points: 540 },
      { id: 'cust-4', email: 'divya.s@example.com', name: 'Divya Sharma', phone: '+91 98111 33450', city: 'New Delhi', daysAgo: 31, points: 420 },
      { id: 'cust-5', email: 'rohan.k@example.com', name: 'Rohan Kulkarni', phone: '+91 98801 55670', city: 'Pune', daysAgo: 25, points: 1620 },
      { id: 'cust-6', email: 'meera.iyer@example.com', name: 'Meera Iyer', phone: '+91 97901 22411', city: 'Chennai', daysAgo: 19, points: 790 },
    ];
    for (const cu of demoCustomers) {
      const created = new Date(Date.now() - cu.daysAgo * 86400000).toISOString();
      db.prepare(
        `INSERT INTO users (id, email, full_name, phone, password_hash, role, is_active, is_email_verified, loyalty_points, permissions_json, created_at, updated_at)
         VALUES (?, ?, ?, ?, 'DISABLED_DEMO_SEED', 'CUSTOMER', 1, 1, ?, '[]', ?, ?)`,
      ).run(cu.id, cu.email, cu.name, cu.phone, cu.points, created, created);
      db.prepare(
        `INSERT INTO addresses (id, user_id, label, name, phone, line, city, state, pincode, is_default, created_at)
         VALUES (?, ?, 'HOME', ?, ?, 'Main Commercial Avenue', ?, '', '560038', 1, ?)`,
      ).run(newId('addr'), cu.id, cu.name, cu.phone, cu.city, created);
    }

    const custIdByEmail = new Map(demoCustomers.map((c) => [c.email, c.id]));

    // 8. Seed initial 4 demo orders
    for (const o of INITIAL_ORDERS) {
      const createdAt = `${o.date}T12:00:00.000Z`;
      db.prepare(
        `INSERT INTO orders (
          order_number, user_id, date, customer_name, customer_email, customer_phone, city, address,
          delivery_method, payment_method, payment_status, transaction_ref, status,
          subtotal, discount, tax, shipping, total, coupon_code, is_demo, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`,
      ).run(
        o.orderNumber, custIdByEmail.get(o.customerEmail) || null, o.date, o.customerName, o.customerEmail,
        o.customerPhone, o.city, o.address, o.deliveryMethod, o.paymentMethod, o.paymentStatus,
        o.transactionRef, o.status, o.subtotal, o.discount, o.tax, o.shipping, o.total,
        o.couponCode || null, createdAt, createdAt,
      );
      for (const item of o.items) {
        const prod = INITIAL_PRODUCTS.find((p) => p.sku === item.sku);
        db.prepare(
          `INSERT INTO order_items (id, order_number, product_id, variant_id, sku, name, variant_label, unit_price, quantity, line_total)
           VALUES (?, ?, ?, NULL, ?, ?, ?, ?, ?, ?)`,
        ).run(newId('oi'), o.orderNumber, prod?.id || null, item.sku, item.name, item.variantLabel, item.unitPrice, item.quantity, item.lineTotal);
      }
      db.prepare(
        `INSERT INTO order_status_history (id, order_number, from_status, to_status, actor_email, note, created_at)
         VALUES (?, ?, 'NEW', ?, 'system', 'Seeded demonstration order', ?)`,
      ).run(newId('osh'), o.orderNumber, o.status, createdAt);
      db.prepare(
        `INSERT INTO payment_transactions (id, transaction_ref, order_number, method, status, amount, currency, is_demo, created_at)
         VALUES (?, ?, ?, ?, ?, ?, 'INR', 1, ?)`,
      ).run(newId('pay'), o.transactionRef, o.orderNumber, o.paymentMethod, o.paymentStatus, o.total, createdAt);
      db.prepare(
        `INSERT INTO shipments (id, order_number, carrier, tracking_number, status, estimated_delivery, updated_at)
         VALUES (?, ?, 'NEXORA Express', ?, ?, ?, ?)`,
      ).run(
        newId('shp'),
        o.orderNumber,
        `NXRTRK${o.orderNumber.slice(-4)}`,
        o.status === 'DELIVERED' ? 'DELIVERED' : o.status === 'SHIPPED' ? 'IN_TRANSIT' : o.status === 'CANCELLED' ? 'CANCELLED' : 'PREPARING',
        o.date,
        createdAt,
      );
    }

    // 9. Seed 24 additional historical demo orders across past 50 days for real SQL analytics, comparisons, RFM & forecast
    const methods: ('UPI' | 'CARD' | 'NET_BANKING' | 'WALLET')[] = ['UPI', 'CARD', 'NET_BANKING', 'WALLET'];
    const statuses: ('DELIVERED' | 'SHIPPED' | 'CONFIRMED' | 'PROCESSING')[] = ['DELIVERED', 'DELIVERED', 'DELIVERED', 'SHIPPED'];
    const sampleProducts = INITIAL_PRODUCTS.slice(0, 14);
    for (let i = 0; i < 24; i++) {
      const daysAgo = 2 + Math.floor(i * 2.1);
      const dt = new Date(Date.now() - daysAgo * 86400000);
      const dateStr = dt.toISOString().slice(0, 10);
      const createdAt = dt.toISOString();
      const cu = demoCustomers[i % demoCustomers.length];
      const p = sampleProducts[(i * 3) % sampleProducts.length];
      const qty = (i % 2) + 1;
      const sub = p.price * qty;
      const disc = i % 5 === 0 ? Math.min(5000, sub * 0.1) : 0;
      const deliv = i % 4 === 0 ? 'EXPRESS' : 'STANDARD';
      const totals = computeServerTotals(sub, disc, deliv);
      const orderNum = `NXR-DEMO-${1001 + i}`;
      const txRef = `TXN-DEMO-H${1000 + i}`;
      const st = daysAgo > 12 ? 'DELIVERED' : statuses[i % statuses.length];
      const pm = methods[i % methods.length];

      db.prepare(
        `INSERT INTO orders (
          order_number, user_id, date, customer_name, customer_email, customer_phone, city, address,
          delivery_method, payment_method, payment_status, transaction_ref, status,
          subtotal, discount, tax, shipping, total, coupon_code, is_demo, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'SUCCESS', ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`,
      ).run(
        orderNum, cu.id, dateStr, cu.name, cu.email, cu.phone, cu.city,
        `12 Main St, ${cu.city}`, deliv, pm, txRef, st,
        totals.subtotal, totals.discount, totals.tax, totals.shipping, totals.total,
        disc > 0 ? 'NEXORA10' : null, createdAt, createdAt,
      );
      db.prepare(
        `INSERT INTO order_items (id, order_number, product_id, variant_id, sku, name, variant_label, unit_price, quantity, line_total)
         VALUES (?, ?, ?, NULL, ?, ?, ?, ?, ?, ?)`,
      ).run(newId('oi'), orderNum, p.id, p.sku, p.name, p.variants[0].label, p.price, qty, sub);
      db.prepare(
        `INSERT INTO order_status_history (id, order_number, from_status, to_status, actor_email, note, created_at)
         VALUES (?, ?, 'NEW', ?, 'system', 'Historical demo order', ?)`,
      ).run(newId('osh'), orderNum, st, createdAt);
      db.prepare(
        `INSERT INTO payment_transactions (id, transaction_ref, order_number, method, status, amount, currency, is_demo, created_at)
         VALUES (?, ?, ?, ?, 'SUCCESS', ?, 'INR', 1, ?)`,
      ).run(newId('pay'), txRef, orderNum, pm, totals.total, createdAt);
      db.prepare(
        `INSERT INTO shipments (id, order_number, carrier, tracking_number, status, estimated_delivery, updated_at)
         VALUES (?, ?, 'NEXORA Express', ?, ?, ?, ?)`,
      ).run(newId('shp'), orderNum, `NXRTRKH${1001 + i}`, st === 'DELIVERED' ? 'DELIVERED' : 'IN_TRANSIT', dateStr, createdAt);
    }

    // 10. Seed one sample return request for Admin demo workflow
    db.prepare(
      `INSERT INTO returns (id, order_number, user_id, reason, status, refund_status, refund_amount, admin_note, created_at, updated_at)
       VALUES ('ret-demo-1', 'NXR-DEMO-1048', 'cust-1', 'Considering alternate color finish', 'REQUESTED', 'PENDING', 35388.2, '', ?, ?)`,
    ).run(now, now);

    // 11. Initial audit log
    db.prepare(
      `INSERT INTO audit_logs (id, time, actor_id, actor_email, actor_role, action, target, summary, created_at)
       VALUES ('aud-seed-1', ?, NULL, 'system', 'SYSTEM', 'DATABASE_SEEDED', '42 SKUs / 28 orders', 'Initialized SQLite schema with 42 products, 8 categories, 28 historical demo orders, and 6 sample customers.', ?)`,
    ).run(formatTimestamp(now), now);
  });
}
