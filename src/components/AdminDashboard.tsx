import { useEffect, useState } from 'react';
import {
  BarChart3,
  Boxes,
  Brain,
  ClipboardList,
  CreditCard,
  Download,
  FolderTree,
  LayoutDashboard,
  MessageSquare,
  Package,
  ShoppingCart,
  Tag,
  Truck,
  Users,
} from 'lucide-react';
import { apiRequest, downloadAuthedCSV } from '../api/client';
import type { AuthUser, Product } from '../types';
import { formatINR } from '../utils/commerce';
import { AdminCategoriesBrandsPanel, AdminProductsPanel } from './admin/AdminCatalogPanels';
import {
  AdminCouponsPanel,
  AdminCustomersPanel,
  AdminInventoryPanel,
  AdminOrdersPanel,
  AdminPaymentsPanel,
  AdminReviewsPanel,
  AdminShippingReturnsPanel,
} from './admin/AdminOperationsPanels';
import { AdminAIPanel, AdminAnalyticsPanel, AdminUsersAndAuditPanel } from './admin/AdminInsightsPanels';

interface Props {
  currentUser: AuthUser;
  products: Product[];
  onCatalogMutated: () => void;
  showToast: (msg: string) => void;
}

type AdminSection =
  | 'overview'
  | 'products'
  | 'catalog'
  | 'orders'
  | 'customers'
  | 'inventory'
  | 'coupons'
  | 'payments'
  | 'reviews'
  | 'shipping'
  | 'analytics'
  | 'ai'
  | 'audit';

export function AdminDashboard({ currentUser, products, onCatalogMutated, showToast }: Props) {
  const [section, setSection] = useState<AdminSection>('overview');
  const [days, setDays] = useState(30);
  const [overview, setOverview] = useState<any | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadOverview = async () => {
    setError(null);
    try {
      const data = await apiRequest(`/api/admin/overview?days=${days}`);
      setOverview(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load dashboard overview.');
    }
  };

  useEffect(() => {
    if (section === 'overview') loadOverview();
  }, [section, days]);

  const navItems: { key: AdminSection; label: string; icon: typeof LayoutDashboard }[] = [
    { key: 'overview', label: 'Overview', icon: LayoutDashboard },
    { key: 'products', label: 'Products', icon: Package },
    { key: 'catalog', label: 'Categories & Brands', icon: FolderTree },
    { key: 'orders', label: 'Orders', icon: ShoppingCart },
    { key: 'customers', label: 'Customers', icon: Users },
    { key: 'inventory', label: 'Inventory', icon: Boxes },
    { key: 'coupons', label: 'Coupons', icon: Tag },
    { key: 'payments', label: 'Payments', icon: CreditCard },
    { key: 'reviews', label: 'Reviews', icon: MessageSquare },
    { key: 'shipping', label: 'Shipping & Returns', icon: Truck },
    { key: 'analytics', label: 'Analytics & Reports', icon: BarChart3 },
    { key: 'ai', label: 'AI & ML Insights', icon: Brain },
    { key: 'audit', label: 'Admins & Audit Logs', icon: ClipboardList },
  ];

  const maxDaily = Math.max(...(overview?.dailySeries || []).map((d: any) => Number(d.revenue)), 1);

  return (
    <div className="min-h-[calc(100vh-64px)] bg-[#101426] text-slate-100">
      <div className="mx-auto flex max-w-[1440px] flex-col lg:flex-row">
        {/* Sidebar */}
        <aside className="border-b border-white/10 lg:w-64 lg:shrink-0 lg:border-b-0 lg:border-r p-5 space-y-5">
          <div>
            <div className="text-[11px] font-medium text-[#42D9E8]">{currentUser.role.replace('_', ' ')}</div>
            <div className="mt-1 text-lg font-bold tracking-tight text-white">NEXORA Admin</div>
            <p className="mt-1 text-[11px] text-slate-400 truncate">{currentUser.email}</p>
          </div>
          <nav className="flex flex-wrap gap-1 lg:flex-col">
            {navItems.map(({ key, label, icon: Icon }) => (
              <button
                key={key}
                onClick={() => { if (key === "overview") setSection(key); else window.open(((import.meta as any).env?.VITE_API_BASE_URL || "") + "/django-admin/", "_blank", "noopener,noreferrer"); }}
                className={`flex items-center gap-2.5 rounded-lg px-3 py-2 text-xs font-medium transition-colors whitespace-nowrap ${
                  section === key
                    ? 'bg-[#7657FF]/25 text-white'
                    : 'text-slate-400 hover:bg-white/5 hover:text-white'
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" /> {label}
              </button>
            ))}
          </nav>
          <div className="hidden lg:block border-t border-white/10 pt-4 space-y-2">
            <button
              onClick={() => downloadAuthedCSV('/api/admin/export/orders', 'nexora_demo_orders.csv').catch(() => showToast('Export failed.'))}
              className="flex w-full items-center gap-2 rounded-lg border border-white/10 px-3 py-2 text-xs text-slate-300 hover:bg-white/5"
            >
              <Download className="h-3.5 w-3.5" /> Export Orders CSV
            </button>
            <button
              onClick={() => downloadAuthedCSV('/api/admin/export/inventory', 'nexora_inventory.csv').catch(() => showToast('Export failed.'))}
              className="flex w-full items-center gap-2 rounded-lg border border-white/10 px-3 py-2 text-xs text-slate-300 hover:bg-white/5"
            >
              <Download className="h-3.5 w-3.5" /> Export Inventory CSV
            </button>
          </div>
        </aside>

        {/* Main Workspace */}
        <div className="flex-1 p-6 lg:p-8 space-y-6 min-w-0">
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-white/10 pb-4">
            <div>
              <h1 className="text-xl font-bold text-white">{navItems.find((n) => n.key === section)?.label}</h1>
              <p className="mt-0.5 text-xs text-slate-400">
                Role-protected store management · Simulated demo payments only (no real money received).
              </p>
            </div>
            <a href={(import.meta as any).env?.VITE_API_BASE_URL ? (import.meta as any).env.VITE_API_BASE_URL + "/django-admin/" : "/django-admin/"} target="_blank" rel="noreferrer" className="rounded-lg border border-white/15 px-3 py-1.5 text-xs text-slate-300 hover:bg-white/5">Full database admin ↗</a>
            {section === 'overview' && (
              <select value={days} onChange={(e) => setDays(Number(e.target.value))} className="rounded-lg border border-white/15 bg-[#171B30] px-3 py-1.5 text-xs text-white">
                <option value={7}>Last 7 Days</option>
                <option value={30}>Last 30 Days</option>
                <option value={90}>Last 90 Days</option>
              </select>
            )}
          </div>

          {error && <div className="rounded-xl border border-[#FF7B72]/40 bg-[#FF7B72]/10 p-4 text-xs text-[#FF7B72]">{error}</div>}

          {section === 'overview' && overview && (
            <div className="space-y-6">
              <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
                {[
                  { label: `Demo Revenue (${days}d)`, value: formatINR(overview.kpis.totalRevenue.value), delta: `${overview.kpis.totalRevenue.deltaPct >= 0 ? '+' : ''}${overview.kpis.totalRevenue.deltaPct}% vs prior ${days}d`, color: 'text-[#42D9E8]' },
                  { label: `Active Orders (${days}d)`, value: overview.kpis.totalOrders.value, delta: `${overview.kpis.totalOrders.deltaPct >= 0 ? '+' : ''}${overview.kpis.totalOrders.deltaPct}% vs prior ${days}d`, color: 'text-[#20C997]' },
                  { label: 'Total Customers', value: overview.kpis.totalCustomers.value, delta: `New customer trend: ${overview.kpis.totalCustomers.deltaPct >= 0 ? '+' : ''}${overview.kpis.totalCustomers.deltaPct}%`, color: 'text-white' },
                  { label: 'Avg Order Value', value: formatINR(overview.kpis.averageOrderValue.value), delta: `${overview.kpis.totalProducts.value} total catalog products`, color: 'text-white' },
                ].map((k) => (
                  <div key={k.label} className="rounded-xl border border-white/10 bg-[#171B30] p-5">
                    <div className="text-xs text-slate-400">{k.label}</div>
                    <div className={`mt-2 text-2xl font-bold tabular-nums ${k.color}`}>{k.value}</div>
                    <div className="mt-1 text-[11px] text-slate-400">{k.delta}</div>
                  </div>
                ))}
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <button onClick={() => setSection('orders')} className="text-left rounded-xl border border-white/10 bg-[#171B30] p-4 hover:border-[#7657FF]/60 transition-colors">
                  <div className="text-xs text-slate-400">Pending / In-Progress Orders</div>
                  <div className="mt-1 text-xl font-bold text-amber-300 tabular-nums">{overview.kpis.pendingOrders.value}</div>
                </button>
                <button onClick={() => setSection('inventory')} className="text-left rounded-xl border border-white/10 bg-[#171B30] p-4 hover:border-[#FF7B72]/60 transition-colors">
                  <div className="text-xs text-slate-400">Low-Stock Products</div>
                  <div className="mt-1 text-xl font-bold text-[#FF7B72] tabular-nums">{overview.kpis.lowStockProducts.value} SKUs</div>
                </button>
              </div>

              {/* Daily revenue trend */}
              <div className="rounded-xl border border-white/10 bg-[#171B30] p-6">
                <h2 className="text-sm font-semibold text-white mb-4">Daily Demo Revenue ({days}d Window)</h2>
                <svg viewBox="0 0 700 180" className="w-full h-44">
                  {(overview.dailySeries || []).map((pt: any, i: number, arr: any[]) => {
                    const barW = Math.max(8, Math.floor(640 / arr.length) - 5);
                    const x = 24 + i * (640 / arr.length);
                    const h = Math.max(6, (Number(pt.revenue) / maxDaily) * 135);
                    return (
                      <g key={pt.day}>
                        <rect x={x} y={150 - h} width={barW} height={h} rx={3} fill="#7657FF" opacity={0.9}>
                          <title>{pt.day}: {formatINR(Number(pt.revenue))}</title>
                        </rect>
                        {(arr.length <= 10 || i % Math.ceil(arr.length / 7) === 0) && (
                          <text x={x + barW / 2} y={170} textAnchor="middle" fill="#94A3B8" fontSize="9">{pt.day.slice(5)}</text>
                        )}
                      </g>
                    );
                  })}
                </svg>
              </div>

              <div className="grid gap-6 xl:grid-cols-3">
                <div className="rounded-xl border border-white/10 bg-[#171B30] p-5 space-y-3 text-xs">
                  <h3 className="text-sm font-semibold text-white">Recent Orders</h3>
                  {(overview.recentOrders || []).map((o: any) => (
                    <div key={o.order_number} className="flex justify-between py-1.5 border-b border-white/5 last:border-0">
                      <div><div className="font-mono text-[#42D9E8]">{o.order_number}</div><div className="text-slate-400">{o.customer_name}</div></div>
                      <div className="text-right tabular-nums"><div className="text-white">{formatINR(Number(o.total))}</div><div className="text-slate-400">{o.status}</div></div>
                    </div>
                  ))}
                </div>
                <div className="rounded-xl border border-white/10 bg-[#171B30] p-5 space-y-3 text-xs">
                  <h3 className="text-sm font-semibold text-white">Recent Customers</h3>
                  {(overview.recentCustomers || []).map((c: any) => (
                    <div key={c.id} className="flex justify-between py-1.5 border-b border-white/5 last:border-0">
                      <div className="min-w-0 pr-2"><div className="truncate text-white">{c.full_name}</div><div className="truncate text-slate-400">{c.email}</div></div>
                      <div className="text-right tabular-nums shrink-0"><div className="text-[#20C997]">{formatINR(Number(c.total_spent))}</div><div className="text-slate-400">{c.order_count} orders</div></div>
                    </div>
                  ))}
                </div>
                <div className="rounded-xl border border-white/10 bg-[#171B30] p-5 space-y-3 text-xs">
                  <h3 className="text-sm font-semibold text-white">Best-Selling Products</h3>
                  {(overview.bestSellers || []).map((p: any) => (
                    <div key={p.sku} className="flex justify-between py-1.5 border-b border-white/5 last:border-0">
                      <div className="truncate pr-2 text-white">{p.name}</div>
                      <div className="text-right tabular-nums shrink-0 text-[#42D9E8]">{p.units} sold</div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {section === 'products' && <AdminProductsPanel showToast={showToast} onCatalogMutated={onCatalogMutated} />}
          {section === 'catalog' && <AdminCategoriesBrandsPanel showToast={showToast} onCatalogMutated={onCatalogMutated} />}
          {section === 'orders' && <AdminOrdersPanel showToast={showToast} />}
          {section === 'customers' && <AdminCustomersPanel showToast={showToast} />}
          {section === 'inventory' && <AdminInventoryPanel showToast={showToast} />}
          {section === 'coupons' && <AdminCouponsPanel showToast={showToast} />}
          {section === 'payments' && <AdminPaymentsPanel showToast={showToast} />}
          {section === 'reviews' && <AdminReviewsPanel showToast={showToast} />}
          {section === 'shipping' && <AdminShippingReturnsPanel showToast={showToast} />}
          {section === 'analytics' && <AdminAnalyticsPanel showToast={showToast} />}
          {section === 'ai' && <AdminAIPanel products={products} />}
          {section === 'audit' && <AdminUsersAndAuditPanel currentUser={currentUser} showToast={showToast} />}
        </div>
      </div>
    </div>
  );
}
