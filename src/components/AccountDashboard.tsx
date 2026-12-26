import { useEffect, useState, type FormEvent } from 'react';
import {
  Bell,
  Check,
  Edit3,
  Heart,
  KeyRound,
  LogOut,
  MapPin,
  MessageSquare,
  Package,
  Printer,
  Shield,
  Trash2,
  User as UserIcon,
  X,
} from 'lucide-react';
import { apiRequest } from '../api/client';
import type { AuthUser, OrderFull, OrderStatus, Product, Review } from '../types';
import { formatINR } from '../utils/commerce';
import { ProductVisual } from './BrandMark';

interface AddressRow {
  id: string;
  label: 'HOME' | 'WORK' | 'OTHER';
  name: string;
  phone: string;
  line: string;
  city: string;
  state: string;
  pincode: string;
  isDefault: boolean;
}

interface NotificationRow {
  id: string;
  title: string;
  message: string;
  type: string;
  isRead: boolean;
  createdAt: string;
}

interface SessionRow {
  id: string;
  rememberMe: boolean;
  userAgent: string;
  expiresAt: string;
  createdAt: string;
  isCurrent: boolean;
}

interface Props {
  user: AuthUser;
  products: Product[];
  wishlistIds: string[];
  onToggleWishlist: (productId: string) => void;
  onOpenProduct: (product: Product) => void;
  onAddToCart: (productId: string) => void;
  onUserUpdated: (user: AuthUser) => void;
  onLogout: () => void;
  onOpenAdmin: () => void;
  showToast: (msg: string) => void;
}

type AccountTab = 'overview' | 'orders' | 'addresses' | 'wishlist' | 'reviews' | 'notifications' | 'profile' | 'security';
const ORDER_STEPS: OrderStatus[] = ['PENDING', 'CONFIRMED', 'PROCESSING', 'SHIPPED', 'DELIVERED'];

export function AccountDashboard({
  user,
  products,
  wishlistIds,
  onToggleWishlist,
  onOpenProduct,
  onAddToCart,
  onUserUpdated,
  onLogout,
  onOpenAdmin,
  showToast,
}: Props) {
  const [tab, setTab] = useState<AccountTab>('overview');
  const [overview, setOverview] = useState({ orderCount: 0, totalSpent: 0, wishlistCount: 0, unreadNotifications: 0, reviewCount: 0, loyaltyPoints: user.loyaltyPoints });
  const [orders, setOrders] = useState<OrderFull[]>([]);
  const [selectedOrder, setSelectedOrder] = useState<OrderFull | null>(null);
  const [addresses, setAddresses] = useState<AddressRow[]>([]);
  const [reviews, setReviews] = useState<(Review & { productName?: string; status?: string })[]>([]);
  const [notifications, setNotifications] = useState<NotificationRow[]>([]);
  const [sessions, setSessions] = useState<SessionRow[]>([]);
  const [loading, setLoading] = useState(true);

  // Profile form
  const [profName, setProfName] = useState(user.fullName);
  const [profPhone, setProfPhone] = useState(user.phone);
  const [profCat, setProfCat] = useState(user.preferredCategory);
  const [profNews, setProfNews] = useState(user.newsletterOptIn);

  // Password form
  const [currPw, setCurrPw] = useState('');
  const [newPw, setNewPw] = useState('');
  const [confPw, setConfPw] = useState('');
  const [pwMsg, setPwMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Address form
  const [editingAddrId, setEditingAddrId] = useState<string | null>(null);
  const [addrLabel, setAddrLabel] = useState<'HOME' | 'WORK' | 'OTHER'>('HOME');
  const [addrName, setAddrName] = useState(user.fullName);
  const [addrPhone, setAddrPhone] = useState(user.phone);
  const [addrLine, setAddrLine] = useState('');
  const [addrCity, setAddrCity] = useState('');
  const [addrState, setAddrState] = useState('');
  const [addrPin, setAddrPin] = useState('');
  const [addrDefault, setAddrDefault] = useState(false);

  const loadAll = async () => {
    setLoading(true);
    try {
      const [ov, ord, addr, rev, ntf, ses] = await Promise.all([
        apiRequest('/api/account/overview'),
        apiRequest<{ orders: OrderFull[] }>('/api/account/orders'),
        apiRequest<{ addresses: AddressRow[] }>('/api/account/addresses'),
        apiRequest<{ reviews: (Review & { productName?: string; status?: string })[] }>('/api/account/reviews'),
        apiRequest<{ notifications: NotificationRow[] }>('/api/account/notifications'),
        apiRequest<{ sessions: SessionRow[] }>('/api/auth/sessions'),
      ]);
      setOverview(ov);
      setOrders(ord.orders);
      setAddresses(addr.addresses);
      setReviews(rev.reviews);
      setNotifications(ntf.notifications);
      setSessions(ses.sessions);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to load account.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAll();
  }, [user.id]);

  const handleSaveProfile = async (e: FormEvent) => {
    e.preventDefault();
    try {
      const data = await apiRequest<{ user: AuthUser }>('/api/auth/profile', {
        method: 'PATCH',
        body: JSON.stringify({ fullName: profName, phone: profPhone, preferredCategory: profCat, newsletterOptIn: profNews }),
      });
      onUserUpdated(data.user);
      showToast('Profile saved.');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not update profile.');
    }
  };

  const handleChangePassword = async (e: FormEvent) => {
    e.preventDefault();
    setPwMsg(null);
    try {
      const res = await apiRequest<{ message: string }>('/api/auth/change-password', {
        method: 'POST',
        body: JSON.stringify({ currentPassword: currPw, newPassword: newPw, confirmPassword: confPw }),
      });
      setPwMsg({ type: 'ok', text: res.message });
      setCurrPw(''); setNewPw(''); setConfPw('');
      const ses = await apiRequest<{ sessions: SessionRow[] }>('/api/auth/sessions');
      setSessions(ses.sessions);
    } catch (err) {
      setPwMsg({ type: 'err', text: err instanceof Error ? err.message : 'Could not update password.' });
    }
  };

  const handleSaveAddress = async (e: FormEvent) => {
    e.preventDefault();
    const payload = { label: addrLabel, name: addrName, phone: addrPhone, line: addrLine, city: addrCity, state: addrState, pincode: addrPin, isDefault: addrDefault };
    try {
      if (editingAddrId) {
        await apiRequest(`/api/account/addresses/${editingAddrId}`, { method: 'PATCH', body: JSON.stringify(payload) });
        showToast('Address updated.');
      } else {
        await apiRequest('/api/account/addresses', { method: 'POST', body: JSON.stringify(payload) });
        showToast('Address saved.');
      }
      setEditingAddrId(null);
      setAddrLine(''); setAddrCity(''); setAddrState(''); setAddrPin(''); setAddrDefault(false);
      const addr = await apiRequest<{ addresses: AddressRow[] }>('/api/account/addresses');
      setAddresses(addr.addresses);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Address error.');
    }
  };

  const handleDeleteAddress = async (id: string) => {
    try {
      await apiRequest(`/api/account/addresses/${id}`, { method: 'DELETE' });
      setAddresses((prev) => prev.filter((a) => a.id !== id));
      showToast('Address removed.');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not remove address.');
    }
  };

  const handleCancelOrder = async (orderNumber: string) => {
    try {
      const data = await apiRequest<{ order: OrderFull }>(`/api/account/orders/${orderNumber}/cancel`, { method: 'POST' });
      setOrders((prev) => prev.map((o) => (o.orderNumber === orderNumber ? data.order : o)));
      if (selectedOrder?.orderNumber === orderNumber) setSelectedOrder(data.order);
      showToast(`Cancelled ${orderNumber}.`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Cannot cancel order.');
    }
  };

  const handleRequestReturn = async (orderNumber: string) => {
    try {
      const data = await apiRequest<{ order: OrderFull }>(`/api/account/orders/${orderNumber}/return`, {
        method: 'POST',
        body: JSON.stringify({ reason: 'Requested from customer account dashboard' }),
      });
      setOrders((prev) => prev.map((o) => (o.orderNumber === orderNumber ? data.order : o)));
      if (selectedOrder?.orderNumber === orderNumber) setSelectedOrder(data.order);
      showToast(`Return requested for ${orderNumber}.`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Cannot request return.');
    }
  };

  const handleDeleteReview = async (id: string) => {
    try {
      await apiRequest(`/api/account/reviews/${id}`, { method: 'DELETE' });
      setReviews((prev) => prev.filter((r) => r.id !== id));
      showToast('Review deleted.');
    } catch {}
  };

  const handleMarkAllRead = async () => {
    await apiRequest('/api/account/notifications/read-all', { method: 'POST' });
    setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
    setOverview((o) => ({ ...o, unreadNotifications: 0 }));
  };

  const handleRevokeOtherSessions = async () => {
    await apiRequest('/api/auth/sessions/revoke-others', { method: 'POST' });
    const ses = await apiRequest<{ sessions: SessionRow[] }>('/api/auth/sessions');
    setSessions(ses.sessions);
    showToast('Other sessions signed out.');
  };

  const nav: { key: AccountTab; label: string; icon: typeof UserIcon; badge?: number }[] = [
    { key: 'overview', label: 'Overview', icon: UserIcon },
    { key: 'orders', label: 'Orders', icon: Package, badge: orders.length },
    { key: 'addresses', label: 'Addresses', icon: MapPin, badge: addresses.length },
    { key: 'wishlist', label: 'Wishlist', icon: Heart, badge: wishlistIds.length },
    { key: 'reviews', label: 'My Reviews', icon: MessageSquare, badge: reviews.length },
    { key: 'notifications', label: 'Notifications', icon: Bell, badge: overview.unreadNotifications || undefined },
    { key: 'profile', label: 'Profile', icon: Edit3 },
    { key: 'security', label: 'Password & Sessions', icon: KeyRound },
  ];

  const wishlistProducts = products.filter((p) => wishlistIds.includes(p.id));

  return (
    <div className="mx-auto max-w-[1440px] px-6 py-10 grid gap-8 lg:grid-cols-12 items-start">
      {/* Sidebar */}
      <aside className="lg:col-span-3 rounded-2xl border border-slate-200 bg-white p-5 space-y-5 lg:sticky lg:top-24">
        <div className="flex items-center gap-3 pb-4 border-b border-slate-100">
          <div className="h-10 w-10 rounded-full bg-[#101426] text-white flex items-center justify-center font-bold text-sm">
            {user.fullName.slice(0, 1).toUpperCase()}
          </div>
          <div className="min-w-0">
            <div className="truncate font-semibold text-sm text-[#171A2B]">{user.fullName}</div>
            <div className="truncate text-[11px] text-[#777E93]">{user.email}</div>
          </div>
        </div>

        <nav className="space-y-1">
          {nav.map(({ key, label, icon: Icon, badge }) => (
            <button
              key={key}
              onClick={() => setTab(key)}
              className={`w-full flex items-center justify-between rounded-lg px-3 py-2 text-xs font-medium transition-colors ${
                tab === key ? 'bg-[#101426] text-white' : 'text-[#777E93] hover:bg-slate-50 hover:text-[#171A2B]'
              }`}
            >
              <span className="flex items-center gap-2.5"><Icon className="h-4 w-4" /> {label}</span>
              {badge !== undefined && badge > 0 && (
                <span className={`tabular-nums text-[10px] font-semibold ${tab === key ? 'text-[#42D9E8]' : 'text-[#777E93]'}`}>
                  {badge}
                </span>
              )}
            </button>
          ))}
        </nav>

        <div className="border-t border-slate-100 pt-4 space-y-2">
          {(user.role === 'ADMIN' || user.role === 'SUPER_ADMIN') && (
            <button
              onClick={onOpenAdmin}
              className="w-full flex items-center gap-2 rounded-lg bg-[#EAE7FF] px-3 py-2 text-xs font-semibold text-[#536DFF] hover:bg-[#7657FF] hover:text-white transition-colors"
            >
              <Shield className="h-4 w-4" /> Open Admin Console
            </button>
          )}
          <button
            onClick={onLogout}
            className="w-full flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-xs font-medium text-[#777E93] hover:text-[#FF7B72] hover:border-[#FF7B72]/40"
          >
            <LogOut className="h-4 w-4" /> Sign Out
          </button>
        </div>
      </aside>

      {/* Content */}
      <div className="lg:col-span-9 space-y-6">
        {loading && (
          <div className="grid gap-4 sm:grid-cols-4">
            {[1, 2, 3, 4].map((i) => (
              <div key={i} className="h-24 rounded-2xl bg-slate-100 animate-pulse" />
            ))}
          </div>
        )}

        {!loading && tab === 'overview' && (
          <div className="space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h1 className="text-2xl font-bold text-[#171A2B]">Hello, {user.fullName}</h1>
                <p className="text-xs text-[#777E93] mt-0.5">
                  Role: <span className="font-semibold text-[#171A2B]">{user.role.replace('_', ' ')}</span> · Member since {user.createdAt.slice(0, 10)}
                </p>
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {[
                { label: 'Total Orders', value: overview.orderCount },
                { label: 'Demo Spend', value: formatINR(overview.totalSpent) },
                { label: 'Loyalty Points', value: overview.loyaltyPoints.toLocaleString('en-IN') },
                { label: 'Saved Items', value: wishlistIds.length },
              ].map((kpi) => (
                <div key={kpi.label} className="rounded-2xl border border-slate-200 bg-white p-5">
                  <div className="text-xs text-[#777E93]">{kpi.label}</div>
                  <div className="mt-2 text-2xl font-bold tabular-nums text-[#171A2B]">{kpi.value}</div>
                </div>
              ))}
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-6 space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-base font-semibold text-[#171A2B]">Recent Orders</h2>
                <button onClick={() => setTab('orders')} className="text-xs font-medium text-[#536DFF] hover:underline">View all</button>
              </div>
              {orders.length === 0 ? (
                <p className="text-xs text-[#777E93]">You haven't placed any orders yet.</p>
              ) : (
                <div className="divide-y divide-slate-100 text-xs">
                  {orders.slice(0, 4).map((o) => (
                    <div key={o.orderNumber} className="py-3 flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <span className="font-mono font-semibold text-[#171A2B]">{o.orderNumber}</span>
                        <span className="ml-2 text-[#777E93]">{o.date} · {o.items.length} item(s)</span>
                      </div>
                      <div className="flex items-center gap-3">
                        <span className="font-semibold tabular-nums">{formatINR(o.total)}</span>
                        <span className="rounded-md bg-slate-100 px-2 py-0.5 font-medium">{o.status}</span>
                        <button onClick={() => setSelectedOrder(o)} className="text-[#536DFF] hover:underline">Details</button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {!loading && tab === 'orders' && (
          <div className="space-y-4">
            <h2 className="text-xl font-bold text-[#171A2B]">Order History & Tracking</h2>
            {orders.length === 0 ? (
              <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center text-xs text-[#777E93]">
                No orders yet. Checkout any product to see real-time tracking here.
              </div>
            ) : (
              orders.map((o) => {
                const stepIdx = ORDER_STEPS.indexOf(o.status);
                return (
                  <div key={o.orderNumber} className="rounded-2xl border border-slate-200 bg-white p-5 space-y-4">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <div className="font-mono text-sm font-semibold text-[#171A2B]">{o.orderNumber}</div>
                        <div className="text-xs text-[#777E93]">
                          {o.date} · {o.paymentMethod} ({o.paymentStatus}) · DEMO ORDER
                        </div>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-base font-bold tabular-nums">{formatINR(o.total)}</span>
                        <button onClick={() => setSelectedOrder(o)} className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium hover:bg-slate-50">
                          Details / Invoice
                        </button>
                        {['PENDING', 'CONFIRMED', 'PROCESSING'].includes(o.status) && (
                          <button onClick={() => handleCancelOrder(o.orderNumber)} className="rounded-lg border border-[#FF7B72]/50 px-3 py-1.5 text-xs font-medium text-[#FF7B72] hover:bg-[#FF7B72]/10">
                            Cancel
                          </button>
                        )}
                        {o.status === 'DELIVERED' && (
                          <button onClick={() => handleRequestReturn(o.orderNumber)} className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium hover:bg-slate-50">
                            Request Return
                          </button>
                        )}
                      </div>
                    </div>

                    {stepIdx >= 0 && (
                      <div className="grid grid-cols-5 gap-1.5 text-[10px]">
                        {ORDER_STEPS.map((st, idx) => (
                          <div key={st} className="space-y-1">
                            <div className={`h-1.5 rounded-full ${idx <= stepIdx ? 'bg-[#7657FF]' : 'bg-slate-200'}`} />
                            <div className={`truncate ${idx <= stepIdx ? 'text-[#171A2B] font-semibold' : 'text-[#777E93]'}`}>{st}</div>
                          </div>
                        ))}
                      </div>
                    )}
                    {o.shipment?.trackingNumber && (
                      <div className="text-[11px] text-[#777E93]">
                        Carrier: <span className="text-[#171A2B] font-medium">{o.shipment.carrier}</span> · Tracking: <span className="font-mono text-[#171A2B]">{o.shipment.trackingNumber}</span> ({o.shipment.status})
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        )}

        {!loading && tab === 'addresses' && (
          <div className="space-y-5">
            <h2 className="text-xl font-bold text-[#171A2B]">Saved Address Book</h2>
            <div className="grid gap-3 sm:grid-cols-2">
              {addresses.map((a) => (
                <div key={a.id} className="rounded-2xl border border-slate-200 bg-white p-4 flex items-start justify-between gap-3">
                  <div className="text-xs space-y-1">
                    <div className="font-semibold text-[#171A2B]">
                      {a.name}{' '}
                      <span className="ml-1 text-[10px] font-medium text-[#536DFF]">{a.label}{a.isDefault ? ' · DEFAULT' : ''}</span>
                    </div>
                    <div className="text-[#777E93]">{a.line}, {a.city}{a.state ? `, ${a.state}` : ''} — {a.pincode}</div>
                    <div className="text-[#777E93]">{a.phone}</div>
                  </div>
                  <div className="flex items-center gap-1">
                    <button
                      onClick={() => {
                        setEditingAddrId(a.id);
                        setAddrLabel(a.label); setAddrName(a.name); setAddrPhone(a.phone);
                        setAddrLine(a.line); setAddrCity(a.city); setAddrState(a.state);
                        setAddrPin(a.pincode); setAddrDefault(a.isDefault);
                      }}
                      aria-label="Edit address"
                      className="p-1.5 text-[#777E93] hover:text-[#171A2B]"
                    >
                      <Edit3 className="h-3.5 w-3.5" />
                    </button>
                    <button onClick={() => handleDeleteAddress(a.id)} aria-label="Delete address" className="p-1.5 text-[#777E93] hover:text-[#FF7B72]">
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>

            <form onSubmit={handleSaveAddress} className="rounded-2xl border border-slate-200 bg-white p-5 space-y-3">
              <div className="text-sm font-semibold text-[#171A2B]">{editingAddrId ? 'Edit Address' : 'Add New Address'}</div>
              <div className="grid gap-3 sm:grid-cols-3">
                <select value={addrLabel} onChange={(e) => setAddrLabel(e.target.value as 'HOME' | 'WORK' | 'OTHER')} className="rounded-lg border border-slate-200 px-3 py-2 text-xs">
                  <option value="HOME">Home</option>
                  <option value="WORK">Work</option>
                  <option value="OTHER">Other</option>
                </select>
                <input value={addrName} onChange={(e) => setAddrName(e.target.value)} placeholder="Recipient name" required className="rounded-lg border border-slate-200 px-3 py-2 text-xs" />
                <input value={addrPhone} onChange={(e) => setAddrPhone(e.target.value)} placeholder="Phone number" required className="rounded-lg border border-slate-200 px-3 py-2 text-xs" />
              </div>
              <input value={addrLine} onChange={(e) => setAddrLine(e.target.value)} placeholder="Street address, apartment, landmark" required className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs" />
              <div className="grid gap-3 sm:grid-cols-3">
                <input value={addrCity} onChange={(e) => setAddrCity(e.target.value)} placeholder="City" required className="rounded-lg border border-slate-200 px-3 py-2 text-xs" />
                <input value={addrState} onChange={(e) => setAddrState(e.target.value)} placeholder="State" className="rounded-lg border border-slate-200 px-3 py-2 text-xs" />
                <input value={addrPin} onChange={(e) => setAddrPin(e.target.value)} placeholder="Pincode" maxLength={6} required className="rounded-lg border border-slate-200 px-3 py-2 text-xs" />
              </div>
              <div className="flex items-center justify-between">
                <label className="flex items-center gap-2 text-xs text-[#777E93]">
                  <input type="checkbox" checked={addrDefault} onChange={(e) => setAddrDefault(e.target.checked)} className="accent-[#7657FF]" />
                  Set as default delivery address
                </label>
                <div className="flex gap-2">
                  {editingAddrId && (
                    <button type="button" onClick={() => setEditingAddrId(null)} className="rounded-lg border border-slate-200 px-3 py-2 text-xs">Cancel</button>
                  )}
                  <button type="submit" className="rounded-lg bg-[#101426] px-5 py-2 text-xs font-semibold text-white">
                    {editingAddrId ? 'Save Changes' : 'Add Address'}
                  </button>
                </div>
              </div>
            </form>
          </div>
        )}

        {!loading && tab === 'wishlist' && (
          <div className="space-y-4">
            <h2 className="text-xl font-bold text-[#171A2B]">Wishlist ({wishlistProducts.length})</h2>
            {wishlistProducts.length === 0 ? (
              <p className="text-xs text-[#777E93]">No saved items yet. Tap the heart icon on any product to save it here.</p>
            ) : (
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {wishlistProducts.map((p) => (
                  <div key={p.id} className="rounded-2xl border border-slate-200 bg-white overflow-hidden flex flex-col">
                    <button onClick={() => onOpenProduct(p)} className="p-3 bg-white">
                      <ProductVisual product={p} className="aspect-square w-full" />
                    </button>
                    <div className="p-4 border-t border-slate-100 flex-1 flex flex-col justify-between gap-3">
                      <div>
                        <div className="text-[11px] text-[#777E93]">{p.brand}</div>
                        <div className="text-sm font-semibold text-[#171A2B] line-clamp-1">{p.name}</div>
                        <div className="mt-1 text-sm font-bold tabular-nums">{formatINR(p.price)}</div>
                      </div>
                      <div className="flex gap-2">
                        <button onClick={() => onAddToCart(p.id)} className="flex-1 rounded-lg bg-[#101426] py-2 text-xs font-medium text-white">Add to Bag</button>
                        <button onClick={() => onToggleWishlist(p.id)} className="rounded-lg border border-slate-200 px-2.5 text-[#777E93] hover:text-[#FF7B72]">
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {!loading && tab === 'reviews' && (
          <div className="space-y-4">
            <h2 className="text-xl font-bold text-[#171A2B]">My Product Reviews</h2>
            {reviews.length === 0 ? (
              <p className="text-xs text-[#777E93]">You haven't submitted any reviews yet. Visit a product page to share feedback.</p>
            ) : (
              reviews.map((r) => (
                <div key={r.id} className="rounded-2xl border border-slate-200 bg-white p-5 flex items-start justify-between gap-4">
                  <div className="space-y-1 text-xs">
                    <div className="font-semibold text-[#171A2B]">{r.productName || r.productId} · {r.rating}/5 ★</div>
                    <div className="font-medium text-[#171A2B]">{r.title}</div>
                    <p className="text-[#777E93]">{r.body}</p>
                    <div className="text-[11px] text-[#777E93]">{r.date} · Status: {r.status} · Sentiment: {r.sentiment}</div>
                  </div>
                  <button onClick={() => handleDeleteReview(r.id)} className="text-[#777E93] hover:text-[#FF7B72]">
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              ))
            )}
          </div>
        )}

        {!loading && tab === 'notifications' && (
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-xl font-bold text-[#171A2B]">Notifications</h2>
              <button onClick={handleMarkAllRead} className="text-xs font-medium text-[#536DFF] hover:underline">Mark all read</button>
            </div>
            <div className="rounded-2xl border border-slate-200 bg-white divide-y divide-slate-100">
              {notifications.length === 0 ? (
                <div className="p-8 text-center text-xs text-[#777E93]">All caught up!</div>
              ) : (
                notifications.map((n) => (
                  <div key={n.id} className={`p-4 flex items-start justify-between gap-3 text-xs ${n.isRead ? 'opacity-70' : 'bg-[#EAE7FF]/20'}`}>
                    <div>
                      <div className="font-semibold text-[#171A2B]">{n.title}</div>
                      <p className="text-[#777E93] mt-0.5">{n.message}</p>
                      <div className="text-[10px] text-[#777E93] mt-1">{n.createdAt.slice(0, 16).replace('T', ' ')}</div>
                    </div>
                    {!n.isRead && (
                      <button
                        onClick={async () => {
                          await apiRequest(`/api/account/notifications/${n.id}/read`, { method: 'POST' });
                          setNotifications((prev) => prev.map((x) => (x.id === n.id ? { ...x, isRead: true } : x)));
                          setOverview((o) => ({ ...o, unreadNotifications: Math.max(0, o.unreadNotifications - 1) }));
                        }}
                        className="text-[#536DFF]"
                        title="Mark read"
                      >
                        <Check className="h-4 w-4" />
                      </button>
                    )}
                  </div>
                ))
              )}
            </div>
          </div>
        )}

        {!loading && tab === 'profile' && (
          <form onSubmit={handleSaveProfile} className="rounded-2xl border border-slate-200 bg-white p-6 space-y-4 max-w-xl">
            <h2 className="text-xl font-bold text-[#171A2B]">Profile Details</h2>
            <div>
              <label className="mb-1 block text-xs font-medium text-[#171A2B]">Full Name</label>
              <input value={profName} onChange={(e) => setProfName(e.target.value)} required className="w-full rounded-lg border border-slate-200 px-3.5 py-2.5 text-sm" />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-[#171A2B]">Email (read-only)</label>
              <input value={user.email} disabled className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-[#777E93]" />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-[#171A2B]">Phone</label>
              <input value={profPhone} onChange={(e) => setProfPhone(e.target.value)} className="w-full rounded-lg border border-slate-200 px-3.5 py-2.5 text-sm" />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-[#171A2B]">Preferred Category</label>
              <select value={profCat} onChange={(e) => setProfCat(e.target.value)} className="w-full rounded-lg border border-slate-200 px-3.5 py-2.5 text-sm">
                <option value="">No preference</option>
                <option value="smartphones">Mobiles</option>
                <option value="laptops">Laptops</option>
                <option value="audio">Audio</option>
                <option value="wearables">Watches</option>
                <option value="footwear">Footwear</option>
                <option value="fashion">Fashion</option>
                <option value="home">Home & Decor</option>
                <option value="beauty">Beauty</option>
              </select>
            </div>
            <label className="flex items-center gap-2 text-xs text-[#777E93]">
              <input type="checkbox" checked={profNews} onChange={(e) => setProfNews(e.target.checked)} className="accent-[#7657FF]" />
              Receive product drops and seasonal updates
            </label>
            <button type="submit" className="rounded-lg bg-[#101426] px-6 py-2.5 text-sm font-semibold text-white">Save Profile</button>
          </form>
        )}

        {!loading && tab === 'security' && (
          <div className="space-y-6">
            <form onSubmit={handleChangePassword} className="rounded-2xl border border-slate-200 bg-white p-6 space-y-4 max-w-xl">
              <h2 className="text-xl font-bold text-[#171A2B]">Change Password</h2>
              {pwMsg && (
                <div className={`rounded-lg px-3.5 py-2 text-xs ${pwMsg.type === 'ok' ? 'bg-[#20C997]/15 text-emerald-900' : 'bg-[#FF7B72]/15 text-rose-800'}`}>
                  {pwMsg.text}
                </div>
              )}
              <input type="password" value={currPw} onChange={(e) => setCurrPw(e.target.value)} required placeholder="Current password" className="w-full rounded-lg border border-slate-200 px-3.5 py-2.5 text-sm" />
              <input type="password" value={newPw} onChange={(e) => setNewPw(e.target.value)} required placeholder="New password (8+ chars, A-Z, a-z, 0-9)" className="w-full rounded-lg border border-slate-200 px-3.5 py-2.5 text-sm" />
              <input type="password" value={confPw} onChange={(e) => setConfPw(e.target.value)} required placeholder="Confirm new password" className="w-full rounded-lg border border-slate-200 px-3.5 py-2.5 text-sm" />
              <button type="submit" className="rounded-lg bg-[#101426] px-6 py-2.5 text-sm font-semibold text-white">Update Password</button>
            </form>

            <div className="rounded-2xl border border-slate-200 bg-white p-6 space-y-4 max-w-xl">
              <div className="flex items-center justify-between">
                <h3 className="text-base font-semibold text-[#171A2B]">Active Sessions</h3>
                <button onClick={handleRevokeOtherSessions} className="text-xs font-medium text-[#FF7B72] hover:underline">Sign out other sessions</button>
              </div>
              <div className="divide-y divide-slate-100 text-xs">
                {sessions.map((s) => (
                  <div key={s.id} className="py-2.5 flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="truncate font-medium text-[#171A2B]">{s.userAgent.slice(0, 56)}</div>
                      <div className="text-[#777E93]">Expires {s.expiresAt.slice(0, 10)}{s.rememberMe ? ' · Remembered' : ''}</div>
                    </div>
                    {s.isCurrent && <span className="shrink-0 rounded bg-[#20C997]/15 px-2 py-0.5 font-semibold text-emerald-800">Current</span>}
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Order Detail / Invoice Modal */}
      {selectedOrder && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#101426]/60 p-4">
          <div className="w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-2xl bg-white p-6 space-y-5 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h3 className="text-lg font-bold text-[#171A2B]">Invoice · {selectedOrder.orderNumber}</h3>
                <p className="text-xs text-[#777E93]">DEMO TRANSACTION — NOT REAL MONEY RECEIVED</p>
              </div>
              <div className="flex items-center gap-2">
                <button onClick={() => window.print()} className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium">
                  <Printer className="h-3.5 w-3.5" /> Print
                </button>
                <button onClick={() => setSelectedOrder(null)} className="p-1 text-[#777E93] hover:text-[#171A2B]"><X className="h-5 w-5" /></button>
              </div>
            </div>
            <div className="grid sm:grid-cols-2 gap-4 text-xs">
              <div>
                <div className="font-semibold text-[#171A2B]">Billed To</div>
                <div className="text-[#777E93] mt-1">{selectedOrder.customerName}</div>
                <div className="text-[#777E93]">{selectedOrder.customerEmail}</div>
                <div className="text-[#777E93]">{selectedOrder.address}</div>
              </div>
              <div>
                <div className="font-semibold text-[#171A2B]">Payment & Status</div>
                <div className="text-[#777E93] mt-1">Ref: <span className="font-mono">{selectedOrder.transactionRef}</span></div>
                <div className="text-[#777E93]">Method: {selectedOrder.paymentMethod} ({selectedOrder.paymentStatus})</div>
                <div className="text-[#777E93]">Order Status: <strong className="text-[#171A2B]">{selectedOrder.status}</strong></div>
              </div>
            </div>
            <table className="w-full text-xs border-t border-slate-100">
              <thead className="text-left text-[#777E93]">
                <tr><th className="py-2">Item</th><th className="py-2 text-right">Qty</th><th className="py-2 text-right">Total</th></tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {selectedOrder.items.map((it) => (
                  <tr key={`${it.sku}-${it.variantLabel}`}>
                    <td className="py-2">{it.name} <span className="text-[#777E93]">({it.variantLabel})</span></td>
                    <td className="py-2 text-right tabular-nums">{it.quantity}</td>
                    <td className="py-2 text-right tabular-nums font-medium">{formatINR(it.lineTotal)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div className="border-t border-slate-200 pt-3 text-xs space-y-1">
              <div className="flex justify-between"><span>Subtotal</span><span className="tabular-nums">{formatINR(selectedOrder.subtotal)}</span></div>
              {selectedOrder.discount > 0 && <div className="flex justify-between text-[#20C997]"><span>Discount</span><span className="tabular-nums">−{formatINR(selectedOrder.discount)}</span></div>}
              <div className="flex justify-between"><span>GST (18%)</span><span className="tabular-nums">{formatINR(selectedOrder.tax)}</span></div>
              <div className="flex justify-between"><span>Shipping</span><span className="tabular-nums">{selectedOrder.shipping === 0 ? 'Free' : formatINR(selectedOrder.shipping)}</span></div>
              <div className="flex justify-between font-bold text-sm pt-2 border-t border-slate-100"><span>Grand Total</span><span className="tabular-nums">{formatINR(selectedOrder.total)}</span></div>
            </div>
            {selectedOrder.statusHistory && selectedOrder.statusHistory.length > 0 && (
              <div className="border-t border-slate-100 pt-3 space-y-1.5 text-xs">
                <div className="font-semibold text-[#171A2B]">Status History</div>
                {selectedOrder.statusHistory.map((h) => (
                  <div key={h.id} className="flex justify-between text-[#777E93]">
                    <span>{h.toStatus} — {h.note}</span>
                    <span className="tabular-nums">{h.createdAt.slice(0, 16).replace('T', ' ')}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
