export type CategorySlug =
  | 'smartphones'
  | 'laptops'
  | 'audio'
  | 'wearables'
  | 'footwear'
  | 'fashion'
  | 'home'
  | 'beauty';

export interface ProductVariant {
  id: string;
  label: string;
  priceDelta: number;
  stock: number;
}

export interface Product {
  id: string;
  sku: string;
  name: string;
  brand: string;
  category: CategorySlug;
  categoryLabel: string;
  price: number;
  originalPrice: number;
  stock: number;
  rating: number;
  ratingCount: number;
  soldCount: number;
  isFeatured: boolean;
  isTrending: boolean;
  isBestseller: boolean;
  isNewArrival: boolean;
  shortDescription: string;
  description: string;
  tags: string[];
  specs: Record<string, string>;
  variants: ProductVariant[];
  imageUrl?: string;
}

export interface CartItem {
  productId: string;
  variantId: string;
  quantity: number;
}

export interface Review {
  id: string;
  productId: string;
  author: string;
  rating: number;
  title: string;
  body: string;
  sentiment: 'POSITIVE' | 'NEUTRAL' | 'NEGATIVE';
  score: number;
  date: string;
  verified: boolean;
}

export type OrderStatus =
  | 'PENDING'
  | 'CONFIRMED'
  | 'PROCESSING'
  | 'SHIPPED'
  | 'DELIVERED'
  | 'CANCELLED'
  | 'RETURN_REQUESTED'
  | 'REFUNDED';

export interface OrderRecord {
  orderNumber: string;
  date: string;
  customerName: string;
  customerEmail: string;
  customerPhone: string;
  city: string;
  address: string;
  deliveryMethod: 'STANDARD' | 'EXPRESS';
  paymentMethod: 'CARD' | 'UPI' | 'NET_BANKING' | 'WALLET';
  paymentStatus: 'SUCCESS' | 'FAILED' | 'PENDING' | 'CANCELLED';
  transactionRef: string;
  status: OrderStatus;
  items: {
    sku: string;
    name: string;
    variantLabel: string;
    unitPrice: number;
    quantity: number;
    lineTotal: number;
  }[];
  subtotal: number;
  discount: number;
  tax: number;
  shipping: number;
  total: number;
  couponCode?: string;
  isDemo: true;
}

export interface Coupon {
  code: string;
  type: 'PERCENT' | 'FIXED';
  value: number;
  maxDiscount?: number;
  minOrder: number;
  description: string;
  active: boolean;
}

export interface AuditEntry {
  id: string;
  time: string;
  actor: string;
  action: string;
  target: string;
  summary: string;
}

export interface ProductQuestion {
  id: string;
  productId: string;
  question: string;
  answer: string;
  author: string;
  date: string;
}

export interface SavedAddress {
  id: string;
  label: 'HOME' | 'WORK';
  name: string;
  phone: string;
  line: string;
  city: string;
  pincode: string;
  isDefault: boolean;
}

export type UserRole = 'CUSTOMER' | 'ADMIN' | 'SUPER_ADMIN';

export interface AuthUser {
  id: string;
  email: string;
  fullName: string;
  phone: string;
  role: UserRole;
  isActive: boolean;
  isEmailVerified: boolean;
  preferredCategory: string;
  newsletterOptIn: boolean;
  loyaltyPoints: number;
  permissions: string[];
  createdAt: string;
}

export interface OrderHistoryEvent {
  id: string;
  fromStatus: string;
  toStatus: string;
  actorEmail: string;
  note: string;
  createdAt: string;
}

export interface OrderShipmentInfo {
  id: string;
  carrier: string;
  trackingNumber: string;
  status: string;
  estimatedDelivery: string;
  updatedAt: string;
}

export interface OrderFull extends OrderRecord {
  statusHistory?: OrderHistoryEvent[];
  shipment?: OrderShipmentInfo | null;
  payment?: {
    transactionRef: string;
    method: string;
    status: string;
    amount: number;
    refundAmount: number;
    refundStatus: string;
    isDemo: boolean;
    createdAt: string;
  } | null;
  returnRequest?: {
    id: string;
    reason: string;
    status: string;
    refundStatus: string;
    refundAmount: number;
    adminNote: string;
    createdAt: string;
  } | null;
}

export type ActiveRoute =
  | 'home'
  | 'catalog'
  | 'product'
  | 'checkout'
  | 'login'
  | 'register'
  | 'forgot'
  | 'account'
  | 'admin'
  | 'info';

export type InfoPageKey = 'about' | 'contact' | 'faq' | 'shipping' | 'returns' | 'privacy' | 'terms';
