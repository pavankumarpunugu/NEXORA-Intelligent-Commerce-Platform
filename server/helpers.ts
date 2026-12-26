import crypto from 'node:crypto';
import { db, formatTimestamp, nowIso } from './db.ts';
import type { Coupon, OrderRecord, Product, Review } from '../src/types.ts';

export const TAX_RATE = 0.18;
export const FREE_SHIPPING_THRESHOLD = 2999;
export const STANDARD_SHIPPING_FEE = 149;
export const EXPRESS_SHIPPING_FEE = 349;

export const ADMIN_PERMISSIONS = [
  'overview',
  'products',
  'catalog',
  'orders',
  'customers',
  'inventory',
  'coupons',
  'payments',
  'reviews',
  'shipping',
  'analytics',
  'ai',
  'audit',
] as const;

export type AdminPermission = (typeof ADMIN_PERMISSIONS)[number];

export function newId(prefix = 'id'): string {
  return `${prefix}-${crypto.randomBytes(6).toString('hex')}`;
}

export function computeServerTotals(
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
  return {
    subtotal: subPaisa / 100,
    discount: discPaisa / 100,
    tax: taxPaisa / 100,
    shipping: shipPaisa / 100,
    total: (taxablePaisa + taxPaisa + shipPaisa) / 100,
  };
}

export function serializeUser(row: Record<string, unknown>) {
  let permissions: string[] = [];
  try {
    permissions = JSON.parse(String(row.permissions_json || '[]'));
  } catch {
    permissions = [];
  }
  return {
    id: String(row.id),
    email: String(row.email),
    fullName: String(row.full_name),
    phone: String(row.phone || ''),
    role: String(row.role) as 'CUSTOMER' | 'ADMIN' | 'SUPER_ADMIN',
    isActive: Boolean(row.is_active),
    isEmailVerified: Boolean(row.is_email_verified),
    preferredCategory: String(row.preferred_category || ''),
    newsletterOptIn: Boolean(row.newsletter_opt_in),
    loyaltyPoints: Number(row.loyalty_points || 0),
    permissions: row.role === 'SUPER_ADMIN' ? [...ADMIN_PERMISSIONS] : permissions,
    createdAt: String(row.created_at),
  };
}

export function hasPermission(user: ReturnType<typeof serializeUser>, perm: AdminPermission): boolean {
  if (user.role === 'SUPER_ADMIN') return true;
  if (user.role !== 'ADMIN') return false;
  return user.permissions.includes(perm) || user.permissions.length === 0;
}

export function logAudit(
  actor: { id?: string | null; email: string; role: string },
  action: string,
  target: string,
  summary: string,
) {
  const ts = nowIso();
  db.prepare(
    `INSERT INTO audit_logs (id, time, actor_id, actor_email, actor_role, action, target, summary, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(newId('aud'), formatTimestamp(ts), actor.id || null, actor.email, actor.role, action, target, summary, ts);
}

export function createNotification(userId: string, title: string, message: string, type = 'INFO') {
  db.prepare(
    `INSERT INTO notifications (id, user_id, title, message, type, is_read, created_at)
     VALUES (?, ?, ?, ?, ?, 0, ?)`,
  ).run(newId('ntf'), userId, title, message, type, nowIso());
}

export function fetchProductById(productId: string): (Product & { isActive: boolean; lowStockThreshold: number; gallery: string[] }) | null {
  const row = db
    .prepare(
      `SELECT p.*, b.name AS brand_name, c.slug AS category_slug, c.label AS category_label
       FROM products p
       JOIN brands b ON b.id = p.brand_id
       JOIN categories c ON c.id = p.category_id
       WHERE p.id = ?`,
    )
    .get(productId) as Record<string, unknown> | undefined;
  if (!row) return null;
  const variants = db
    .prepare('SELECT id, label, price_delta, stock FROM product_variants WHERE product_id = ?')
    .all(productId) as Record<string, unknown>[];
  return mapProductRow(row, variants);
}

export function mapProductRow(
  row: Record<string, unknown>,
  variants: Record<string, unknown>[],
): Product & { isActive: boolean; lowStockThreshold: number; gallery: string[] } {
  let tags: string[] = [];
  let specs: Record<string, string> = {};
  let gallery: string[] = [];
  try { tags = JSON.parse(String(row.tags_json || '[]')); } catch {}
  try { specs = JSON.parse(String(row.specs_json || '{}')); } catch {}
  try { gallery = JSON.parse(String(row.gallery_json || '[]')); } catch {}
  return {
    id: String(row.id),
    sku: String(row.sku),
    name: String(row.name),
    brand: String(row.brand_name),
    category: String(row.category_slug) as Product['category'],
    categoryLabel: String(row.category_label),
    price: Number(row.price),
    originalPrice: Number(row.original_price),
    stock: Number(row.stock),
    lowStockThreshold: Number(row.low_stock_threshold ?? 10),
    rating: Number(row.rating),
    ratingCount: Number(row.rating_count),
    soldCount: Number(row.sold_count),
    isFeatured: Boolean(row.is_featured),
    isTrending: Boolean(row.is_trending),
    isBestseller: Boolean(row.is_bestseller),
    isNewArrival: Boolean(row.is_new_arrival),
    isActive: Boolean(row.is_active),
    shortDescription: String(row.short_description || ''),
    description: String(row.description || ''),
    tags,
    specs,
    variants: variants.map((v) => ({
      id: String(v.id),
      label: String(v.label),
      priceDelta: Number(v.price_delta || 0),
      stock: Number(v.stock || 0),
    })),
    imageUrl: row.image_url ? String(row.image_url) : undefined,
    gallery,
  };
}

export function fetchAllProducts(includeInactive = false) {
  const where = includeInactive ? '' : 'WHERE p.is_active = 1';
  const rows = db
    .prepare(
      `SELECT p.*, b.name AS brand_name, c.slug AS category_slug, c.label AS category_label
       FROM products p
       JOIN brands b ON b.id = p.brand_id
       JOIN categories c ON c.id = p.category_id
       ${where}
       ORDER BY p.is_featured DESC, p.sold_count DESC`,
    )
    .all() as Record<string, unknown>[];
  const allVars = db
    .prepare('SELECT id, product_id, label, price_delta, stock FROM product_variants')
    .all() as Record<string, unknown>[];
  const varMap = new Map<string, Record<string, unknown>[]>();
  for (const v of allVars) {
    const pid = String(v.product_id);
    if (!varMap.has(pid)) varMap.set(pid, []);
    varMap.get(pid)!.push(v);
  }
  return rows.map((r) => mapProductRow(r, varMap.get(String(r.id)) || []));
}

export function fetchOrderFull(orderNumber: string) {
  const row = db
    .prepare('SELECT * FROM orders WHERE order_number = ?')
    .get(orderNumber) as Record<string, unknown> | undefined;
  if (!row) return null;
  const items = db
    .prepare('SELECT * FROM order_items WHERE order_number = ?')
    .all(orderNumber) as Record<string, unknown>[];
  const history = db
    .prepare('SELECT * FROM order_status_history WHERE order_number = ? ORDER BY created_at ASC')
    .all(orderNumber) as Record<string, unknown>[];
  const shipment = db
    .prepare('SELECT * FROM shipments WHERE order_number = ?')
    .get(orderNumber) as Record<string, unknown> | undefined;
  const payment = db
    .prepare('SELECT * FROM payment_transactions WHERE order_number = ? ORDER BY created_at DESC LIMIT 1')
    .get(orderNumber) as Record<string, unknown> | undefined;
  const returnReq = db
    .prepare('SELECT * FROM returns WHERE order_number = ? ORDER BY created_at DESC LIMIT 1')
    .get(orderNumber) as Record<string, unknown> | undefined;
  return {
    ...mapOrderRow(row, items),
    statusHistory: history.map((h) => ({
      id: String(h.id),
      fromStatus: String(h.from_status),
      toStatus: String(h.to_status),
      actorEmail: String(h.actor_email),
      note: String(h.note || ''),
      createdAt: String(h.created_at),
    })),
    shipment: shipment
      ? {
          id: String(shipment.id),
          carrier: String(shipment.carrier),
          trackingNumber: String(shipment.tracking_number),
          status: String(shipment.status),
          estimatedDelivery: String(shipment.estimated_delivery),
          updatedAt: String(shipment.updated_at),
        }
      : null,
    payment: payment
      ? {
          transactionRef: String(payment.transaction_ref),
          method: String(payment.method),
          status: String(payment.status),
          amount: Number(payment.amount),
          refundAmount: Number(payment.refund_amount || 0),
          refundStatus: String(payment.refund_status || 'NONE'),
          isDemo: Boolean(payment.is_demo),
          createdAt: String(payment.created_at),
        }
      : null,
    returnRequest: returnReq
      ? {
          id: String(returnReq.id),
          reason: String(returnReq.reason),
          status: String(returnReq.status),
          refundStatus: String(returnReq.refund_status),
          refundAmount: Number(returnReq.refund_amount),
          adminNote: String(returnReq.admin_note || ''),
          createdAt: String(returnReq.created_at),
        }
      : null,
  };
}

export function mapOrderRow(row: Record<string, unknown>, items: Record<string, unknown>[]): OrderRecord {
  return {
    orderNumber: String(row.order_number),
    date: String(row.date),
    customerName: String(row.customer_name),
    customerEmail: String(row.customer_email),
    customerPhone: String(row.customer_phone),
    city: String(row.city),
    address: String(row.address),
    deliveryMethod: String(row.delivery_method) as 'STANDARD' | 'EXPRESS',
    paymentMethod: String(row.payment_method) as OrderRecord['paymentMethod'],
    paymentStatus: String(row.payment_status) as OrderRecord['paymentStatus'],
    transactionRef: String(row.transaction_ref),
    status: String(row.status) as OrderRecord['status'],
    items: items.map((i) => ({
      sku: String(i.sku),
      name: String(i.name),
      variantLabel: String(i.variant_label),
      unitPrice: Number(i.unit_price),
      quantity: Number(i.quantity),
      lineTotal: Number(i.line_total),
    })),
    subtotal: Number(row.subtotal),
    discount: Number(row.discount),
    tax: Number(row.tax),
    shipping: Number(row.shipping),
    total: Number(row.total),
    couponCode: row.coupon_code ? String(row.coupon_code) : undefined,
    isDemo: true,
  };
}

export function mapCouponRow(row: Record<string, unknown>): Coupon & {
  usageLimit: number;
  perCustomerLimit: number;
  timesUsed: number;
  expiresAt: string | null;
  categoryRestriction: string;
  productRestriction: string;
} {
  return {
    code: String(row.code),
    type: String(row.type) as 'PERCENT' | 'FIXED',
    value: Number(row.value),
    maxDiscount: row.max_discount !== null && row.max_discount !== undefined ? Number(row.max_discount) : undefined,
    minOrder: Number(row.min_order || 0),
    usageLimit: Number(row.usage_limit || 0),
    perCustomerLimit: Number(row.per_customer_limit || 0),
    timesUsed: Number(row.times_used || 0),
    expiresAt: row.expires_at ? String(row.expires_at) : null,
    categoryRestriction: String(row.category_restriction || ''),
    productRestriction: String(row.product_restriction || ''),
    description: String(row.description || ''),
    active: Boolean(row.active),
  };
}

export function mapReviewRow(row: Record<string, unknown>): Review & { status: 'PENDING' | 'APPROVED' | 'REJECTED'; productName?: string } {
  return {
    id: String(row.id),
    productId: String(row.product_id),
    author: String(row.author),
    rating: Number(row.rating),
    title: String(row.title),
    body: String(row.body),
    sentiment: String(row.sentiment) as Review['sentiment'],
    score: Number(row.score),
    status: String(row.status || 'APPROVED') as 'PENDING' | 'APPROVED' | 'REJECTED',
    verified: Boolean(row.verified),
    date: String(row.date),
    productName: row.product_name ? String(row.product_name) : undefined,
  };
}
