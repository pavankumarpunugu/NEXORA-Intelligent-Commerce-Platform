import { useEffect, useState, type FormEvent } from 'react';
import { Check, Plus, Printer, RotateCcw, Search, Trash2, X } from 'lucide-react';
import { apiRequest } from '../../api/client';
import type { OrderFull, OrderStatus } from '../../types';
import { formatINR } from '../../utils/commerce';

const ORDER_STATUSES: OrderStatus[] = [
  'PENDING', 'CONFIRMED', 'PROCESSING', 'SHIPPED', 'DELIVERED', 'CANCELLED', 'RETURN_REQUESTED', 'REFUNDED',
];

export function AdminOrdersPanel({ showToast }: { showToast: (m: string) => void }) {
  const [orders, setOrders] = useState<OrderFull[]>([]);
  const [q, setQ] = useState('');
  const [status, setStatus] = useState('all');
  const [paymentStatus, setPaymentStatus] = useState('all');
  const [detail, setDetail] = useState<OrderFull | null>(null);

  const load = async () => {
    const data = await apiRequest(`/api/admin/orders?q=${encodeURIComponent(q)}&status=${status}&paymentStatus=${paymentStatus}`);
    setOrders(data.orders);
  };
  useEffect(() => { load(); }, [status, paymentStatus]);

  const updateStatus = async (orderNumber: string, newStatus: string) => {
    try {
      const res = await apiRequest(`/api/admin/orders/${orderNumber}/status`, {
        method: 'POST',
        body: JSON.stringify({ status: newStatus }),
      });
      setOrders((prev) => prev.map((o) => (o.orderNumber === orderNumber ? res.order : o)));
      if (detail?.orderNumber === orderNumber) setDetail(res.order);
      showToast(`${orderNumber} → ${newStatus}`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Status update failed.');
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2">
        <div className="relative">
          <Search className="h-3.5 w-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && load()} placeholder="Order #, customer, email…" className="rounded-lg border border-white/15 bg-[#171B30] pl-8 pr-3 py-1.5 text-xs text-white" />
        </div>
        <select value={status} onChange={(e) => setStatus(e.target.value)} className="rounded-lg border border-white/15 bg-[#171B30] px-2.5 py-1.5 text-xs text-white">
          <option value="all">All Order Status</option>
          {ORDER_STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
        </select>
        <select value={paymentStatus} onChange={(e) => setPaymentStatus(e.target.value)} className="rounded-lg border border-white/15 bg-[#171B30] px-2.5 py-1.5 text-xs text-white">
          <option value="all">All Payments</option>
          {['SUCCESS', 'PENDING', 'FAILED', 'CANCELLED', 'REFUNDED'].map((s) => <option key={s} value={s}>{s}</option>)}
        </select>
      </div>

      <div className="overflow-x-auto rounded-xl border border-white/10 bg-[#171B30]">
        <table className="w-full text-left text-xs">
          <thead className="border-b border-white/10 text-slate-400">
            <tr>
              <th className="px-4 py-3">Order</th>
              <th className="px-4 py-3">Customer</th>
              <th className="px-4 py-3">Payment</th>
              <th className="px-4 py-3 text-right">Total</th>
              <th className="px-4 py-3">Status</th>
              <th className="px-4 py-3 text-right">Detail</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-white/5">
            {orders.map((o) => (
              <tr key={o.orderNumber} className="hover:bg-white/[0.02]">
                <td className="px-4 py-3 font-mono text-[#42D9E8]">{o.orderNumber}</td>
                <td className="px-4 py-3"><div className="text-white font-medium">{o.customerName}</div><div className="text-[11px] text-slate-400">{o.customerEmail} · {o.date}</div></td>
                <td className="px-4 py-3 text-slate-300">{o.paymentMethod} · {o.paymentStatus}</td>
                <td className="px-4 py-3 text-right tabular-nums text-white font-medium">{formatINR(o.total)}</td>
                <td className="px-4 py-3">
                  <select value={o.status} onChange={(e) => updateStatus(o.orderNumber, e.target.value)} className="rounded border border-white/15 bg-[#101426] px-2 py-1 text-[11px] text-white">
                    {[...ORDER_STATUSES, 'PACKED'].map((s) => <option key={s} value={s}>{s}</option>)}
                  </select>
                </td>
                <td className="px-4 py-3 text-right">
                  <button onClick={() => setDetail(o)} className="text-[#42D9E8] hover:underline">Invoice</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {detail && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
          <div className="w-full max-w-xl max-h-[90vh] overflow-y-auto rounded-2xl border border-white/15 bg-[#171B30] p-6 space-y-4 text-xs text-slate-200">
            <div className="flex items-center justify-between border-b border-white/10 pb-3">
              <div>
                <h3 className="text-base font-bold text-white">{detail.orderNumber}</h3>
                <p className="text-[11px] text-amber-300">SIMULATED DEMO ORDER — NO REAL PAYMENT</p>
              </div>
              <div className="flex gap-2">
                <button onClick={() => window.print()} className="inline-flex items-center gap-1 rounded border border-white/15 px-2.5 py-1"><Printer className="h-3 w-3" /> Print</button>
                <button onClick={() => setDetail(null)}><X className="h-4 w-4 text-slate-400" /></button>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3 text-[11px]">
              <div><div className="text-slate-400">Customer</div><div className="text-white font-medium">{detail.customerName}</div><div>{detail.address}</div></div>
              <div><div className="text-slate-400">Payment Ref</div><div className="font-mono text-[#42D9E8]">{detail.transactionRef}</div><div>{detail.paymentMethod} · {detail.paymentStatus}</div></div>
            </div>
            <div className="divide-y divide-white/5 border-t border-white/10">
              {detail.items.map((it) => (
                <div key={it.sku} className="py-2 flex justify-between">
                  <span>{it.name} ({it.variantLabel}) × {it.quantity}</span>
                  <span className="tabular-nums text-white">{formatINR(it.lineTotal)}</span>
                </div>
              ))}
            </div>
            <div className="border-t border-white/10 pt-2 flex justify-between font-bold text-sm text-white">
              <span>Total</span><span className="tabular-nums">{formatINR(detail.total)}</span>
            </div>
            {detail.statusHistory && (
              <div className="border-t border-white/10 pt-3 space-y-1">
                <div className="font-semibold text-white">Status History</div>
                {detail.statusHistory.map((h) => (
                  <div key={h.id} className="flex justify-between text-[11px] text-slate-400">
                    <span>{h.fromStatus} → <strong className="text-white">{h.toStatus}</strong> ({h.note})</span>
                    <span>{h.createdAt.slice(0, 16).replace('T', ' ')}</span>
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

export function AdminCustomersPanel({ showToast }: { showToast: (m: string) => void }) {
  const [customers, setCustomers] = useState<any[]>([]);
  const [q, setQ] = useState('');
  const [status, setStatus] = useState('all');
  const [selected, setSelected] = useState<any | null>(null);

  const load = async () => {
    const data = await apiRequest(`/api/admin/customers?q=${encodeURIComponent(q)}&status=${status}`);
    setCustomers(data.customers);
  };
  useEffect(() => { load(); }, [status]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2">
        <input value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && load()} placeholder="Search customer…" className="rounded-lg border border-white/15 bg-[#171B30] px-3 py-1.5 text-xs text-white" />
        <select value={status} onChange={(e) => setStatus(e.target.value)} className="rounded-lg border border-white/15 bg-[#171B30] px-2.5 py-1.5 text-xs text-white">
          <option value="all">All</option><option value="active">Active</option><option value="inactive">Deactivated</option>
        </select>
      </div>
      <div className="overflow-x-auto rounded-xl border border-white/10 bg-[#171B30]">
        <table className="w-full text-left text-xs">
          <thead className="border-b border-white/10 text-slate-400">
            <tr><th className="px-4 py-3">Customer</th><th className="px-4 py-3 text-right">Orders</th><th className="px-4 py-3 text-right">Demo Spend</th><th className="px-4 py-3">Status</th><th className="px-4 py-3 text-right">Actions</th></tr>
          </thead>
          <tbody className="divide-y divide-white/5">
            {customers.map((c) => (
              <tr key={c.id} className="hover:bg-white/[0.02]">
                <td className="px-4 py-3"><div className="font-medium text-white">{c.fullName}</div><div className="text-[11px] text-slate-400">{c.email} · Joined {c.createdAt.slice(0, 10)}</div></td>
                <td className="px-4 py-3 text-right tabular-nums">{c.orderCount}</td>
                <td className="px-4 py-3 text-right tabular-nums text-white">{formatINR(c.totalSpent)}</td>
                <td className="px-4 py-3"><span className={`rounded px-2 py-0.5 text-[10px] font-medium ${c.isActive ? 'bg-[#20C997]/20 text-[#20C997]' : 'bg-[#FF7B72]/20 text-[#FF7B72]'}`}>{c.isActive ? 'ACTIVE' : 'DEACTIVATED'}</span></td>
                <td className="px-4 py-3 text-right space-x-3">
                  <button onClick={async () => setSelected(await apiRequest(`/api/admin/customers/${c.id}`))} className="text-[#42D9E8] hover:underline">Profile</button>
                  <button
                    onClick={async () => {
                      await apiRequest(`/api/admin/customers/${c.id}/active`, { method: 'PATCH', body: JSON.stringify({ isActive: !c.isActive }) });
                      showToast(c.isActive ? 'Customer deactivated.' : 'Customer activated.');
                      load();
                    }}
                    className="text-slate-300 hover:text-white"
                  >
                    {c.isActive ? 'Deactivate' : 'Activate'}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {selected && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
          <div className="w-full max-w-lg rounded-2xl border border-white/15 bg-[#171B30] p-6 space-y-4 text-xs text-slate-200">
            <div className="flex justify-between items-center border-b border-white/10 pb-3">
              <div><h3 className="text-base font-bold text-white">{selected.customer.fullName}</h3><div className="text-slate-400">{selected.customer.email} · {selected.customer.phone || 'No phone'}</div></div>
              <button onClick={() => setSelected(null)}><X className="h-4 w-4 text-slate-400" /></button>
            </div>
            <div className="text-slate-400">Loyalty Points: <strong className="text-white">{selected.customer.loyaltyPoints}</strong> · Order Count: <strong className="text-white">{selected.orders.length}</strong></div>
            <div className="max-h-60 overflow-y-auto divide-y divide-white/5">
              {selected.orders.map((o: OrderFull) => (
                <div key={o.orderNumber} className="py-2 flex justify-between">
                  <span className="font-mono text-[#42D9E8]">{o.orderNumber} ({o.date})</span>
                  <span className="tabular-nums">{formatINR(o.total)} · {o.status}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export function AdminInventoryPanel({ showToast }: { showToast: (m: string) => void }) {
  const [data, setData] = useState<{ products: any[]; transactions: any[]; lowStockCount: number; outOfStockCount: number } | null>(null);
  const [note, setNote] = useState('Restock shipment');

  const load = async () => setData(await apiRequest('/api/admin/inventory'));
  useEffect(() => { load(); }, []);

  const adjust = async (productId: string, delta: number) => {
    try {
      await apiRequest('/api/admin/inventory/adjust', { method: 'POST', body: JSON.stringify({ productId, delta, note }) });
      showToast(`Adjusted stock (${delta > 0 ? `+${delta}` : delta}).`);
      load();
    } catch (err) { showToast(err instanceof Error ? err.message : 'Adjustment failed.'); }
  };

  if (!data) return <div className="text-xs text-slate-400">Loading inventory…</div>;

  return (
    <div className="space-y-6">
      <div className="grid sm:grid-cols-3 gap-4">
        <div className="rounded-xl border border-white/10 bg-[#171B30] p-4"><div className="text-xs text-slate-400">Total SKUs</div><div className="text-2xl font-bold text-white mt-1 tabular-nums">{data.products.length}</div></div>
        <div className="rounded-xl border border-white/10 bg-[#171B30] p-4"><div className="text-xs text-slate-400">Low-Stock Alerts</div><div className="text-2xl font-bold text-amber-400 mt-1 tabular-nums">{data.lowStockCount}</div></div>
        <div className="rounded-xl border border-white/10 bg-[#171B30] p-4"><div className="text-xs text-slate-400">Out of Stock</div><div className="text-2xl font-bold text-[#FF7B72] mt-1 tabular-nums">{data.outOfStockCount}</div></div>
      </div>

      <div className="flex items-center gap-2 text-xs">
        <span className="text-slate-400">Adjustment reason:</span>
        <input value={note} onChange={(e) => setNote(e.target.value)} className="rounded-lg border border-white/15 bg-[#171B30] px-3 py-1.5 text-white w-64" />
      </div>

      <div className="overflow-x-auto rounded-xl border border-white/10 bg-[#171B30]">
        <table className="w-full text-left text-xs">
          <thead className="border-b border-white/10 text-slate-400">
            <tr><th className="px-4 py-3">SKU</th><th className="px-4 py-3">Product</th><th className="px-4 py-3 text-right">Stock</th><th className="px-4 py-3 text-right">Adjust</th></tr>
          </thead>
          <tbody className="divide-y divide-white/5">
            {data.products.map((p) => (
              <tr key={p.id}>
                <td className="px-4 py-2.5 font-mono text-slate-400">{p.sku}</td>
                <td className="px-4 py-2.5 text-white">{p.name}</td>
                <td className={`px-4 py-2.5 text-right font-semibold tabular-nums ${p.stock === 0 ? 'text-[#FF7B72]' : p.stock <= p.lowStockThreshold ? 'text-amber-400' : 'text-[#20C997]'}`}>{p.stock}</td>
                <td className="px-4 py-2.5 text-right space-x-1">
                  <button onClick={() => adjust(p.id, -1)} className="rounded border border-white/15 px-2 py-0.5 hover:bg-white/10">-1</button>
                  <button onClick={() => adjust(p.id, 10)} className="rounded border border-white/15 px-2 py-0.5 hover:bg-white/10">+10</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="rounded-xl border border-white/10 bg-[#171B30] p-5 space-y-3">
        <h3 className="text-sm font-semibold text-white">Recent Stock Movements</h3>
        <div className="max-h-60 overflow-y-auto divide-y divide-white/5 text-xs">
          {data.transactions.slice(0, 20).map((t) => (
            <div key={t.id} className="py-2 flex flex-wrap justify-between gap-2">
              <span><span className="font-mono text-[#42D9E8]">{t.sku}</span> · {t.txType} · {t.note}</span>
              <span className="tabular-nums text-slate-300">{t.quantityDelta > 0 ? `+${t.quantityDelta}` : t.quantityDelta} → {t.stockAfter}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

export function AdminCouponsPanel({ showToast }: { showToast: (m: string) => void }) {
  const [coupons, setCoupons] = useState<any[]>([]);
  const [code, setCode] = useState('');
  const [type, setType] = useState<'PERCENT' | 'FIXED'>('PERCENT');
  const [value, setValue] = useState('15');
  const [minOrder, setMinOrder] = useState('2999');
  const [maxDiscount, setMaxDiscount] = useState('2000');
  const [expiresAt, setExpiresAt] = useState('2027-12-31');

  const load = async () => setCoupons((await apiRequest('/api/admin/coupons')).coupons);
  useEffect(() => { load(); }, []);

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault();
    try {
      await apiRequest('/api/admin/coupons', {
        method: 'POST',
        body: JSON.stringify({ code, type, value: Number(value), minOrder: Number(minOrder), maxDiscount: Number(maxDiscount) || null, expiresAt }),
      });
      setCode(''); showToast('Coupon created.'); load();
    } catch (err) { showToast(err instanceof Error ? err.message : 'Coupon error.'); }
  };

  return (
    <div className="space-y-5">
      <form onSubmit={handleCreate} className="rounded-xl border border-white/10 bg-[#171B30] p-5 grid gap-2 sm:grid-cols-6 text-xs">
        <input value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} required placeholder="CODE20" className="rounded-lg border border-white/15 bg-[#101426] px-3 py-2 text-white font-mono" />
        <select value={type} onChange={(e) => setType(e.target.value as 'PERCENT' | 'FIXED')} className="rounded-lg border border-white/15 bg-[#101426] px-3 py-2 text-white">
          <option value="PERCENT">Percent %</option><option value="FIXED">Fixed ₹</option>
        </select>
        <input type="number" value={value} onChange={(e) => setValue(e.target.value)} required placeholder="Value" className="rounded-lg border border-white/15 bg-[#101426] px-3 py-2 text-white" />
        <input type="number" value={minOrder} onChange={(e) => setMinOrder(e.target.value)} placeholder="Min Order ₹" className="rounded-lg border border-white/15 bg-[#101426] px-3 py-2 text-white" />
        <input type="date" value={expiresAt} onChange={(e) => setExpiresAt(e.target.value)} className="rounded-lg border border-white/15 bg-[#101426] px-3 py-2 text-white" />
        <button type="submit" className="inline-flex items-center justify-center gap-1 rounded-lg bg-[#7657FF] py-2 font-semibold text-white"><Plus className="h-3.5 w-3.5" /> Create</button>
      </form>
      <div className="grid gap-4 md:grid-cols-2">
        {coupons.map((c) => (
          <div key={c.code} className="rounded-xl border border-white/10 bg-[#171B30] p-5 flex items-center justify-between gap-4">
            <div className="text-xs space-y-1">
              <div className="font-mono text-base font-semibold text-[#42D9E8]">{c.code}</div>
              <div className="text-slate-300">{c.description}</div>
              <div className="text-slate-400">Min: {formatINR(c.minOrder)} · Used: {c.timesUsed}/{c.usageLimit || '∞'} · Exp: {c.expiresAt || 'Never'}</div>
            </div>
            <div className="flex items-center gap-2">
              <button
                onClick={async () => { await apiRequest(`/api/admin/coupons/${c.code}`, { method: 'PATCH', body: JSON.stringify({ active: !c.active }) }); load(); }}
                className={`rounded-lg px-3 py-1.5 text-xs font-medium ${c.active ? 'bg-[#20C997]/20 text-[#20C997]' : 'bg-white/10 text-slate-400'}`}
              >
                {c.active ? 'Active' : 'Paused'}
              </button>
              <button onClick={async () => { await apiRequest(`/api/admin/coupons/${c.code}`, { method: 'DELETE' }); load(); }} className="text-slate-400 hover:text-[#FF7B72]"><Trash2 className="h-4 w-4" /></button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

export function AdminPaymentsPanel({ showToast }: { showToast: (m: string) => void }) {
  const [data, setData] = useState<{ note: string; stats: Record<string, number>; transactions: any[] } | null>(null);
  const load = async () => setData(await apiRequest('/api/admin/payments'));
  useEffect(() => { load(); }, []);
  if (!data) return <div className="text-xs text-slate-400">Loading payments…</div>;

  return (
    <div className="space-y-5">
      <div className="rounded-xl border border-amber-400/30 bg-amber-500/10 px-4 py-3 text-xs text-amber-200 font-medium">{data.note}</div>
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
        {Object.entries(data.stats).map(([k, v]) => (
          <div key={k} className="rounded-xl border border-white/10 bg-[#171B30] p-4">
            <div className="text-[11px] text-slate-400">{k}</div>
            <div className="text-xl font-bold text-white mt-1 tabular-nums">{v}</div>
          </div>
        ))}
      </div>
      <div className="overflow-x-auto rounded-xl border border-white/10 bg-[#171B30]">
        <table className="w-full text-left text-xs">
          <thead className="border-b border-white/10 text-slate-400">
            <tr><th className="px-4 py-3">Reference</th><th className="px-4 py-3">Order</th><th className="px-4 py-3">Method</th><th className="px-4 py-3 text-right">Amount</th><th className="px-4 py-3">Status</th><th className="px-4 py-3 text-right">Demo Refund</th></tr>
          </thead>
          <tbody className="divide-y divide-white/5">
            {data.transactions.map((t) => (
              <tr key={t.transactionRef}>
                <td className="px-4 py-3 font-mono text-[#42D9E8]">{t.transactionRef}</td>
                <td className="px-4 py-3 font-mono text-slate-300">{t.orderNumber}</td>
                <td className="px-4 py-3 text-slate-300">{t.method}</td>
                <td className="px-4 py-3 text-right tabular-nums text-white">{formatINR(t.amount)}</td>
                <td className="px-4 py-3">{t.status}</td>
                <td className="px-4 py-3 text-right">
                  {t.status === 'SUCCESS' ? (
                    <button
                      onClick={async () => { await apiRequest(`/api/admin/payments/${t.transactionRef}/refund`, { method: 'POST' }); showToast('Demo refund issued.'); load(); }}
                      className="inline-flex items-center gap-1 rounded border border-white/15 px-2.5 py-1 hover:bg-white/10"
                    >
                      <RotateCcw className="h-3 w-3" /> Refund
                    </button>
                  ) : <span className="text-slate-500">—</span>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function AdminReviewsPanel({ showToast }: { showToast: (m: string) => void }) {
  const [reviews, setReviews] = useState<any[]>([]);
  const [status, setStatus] = useState('all');
  const [rating, setRating] = useState('0');
  const load = async () => setReviews((await apiRequest(`/api/admin/reviews?status=${status}&rating=${rating}`)).reviews);
  useEffect(() => { load(); }, [status, rating]);

  return (
    <div className="space-y-4">
      <div className="flex gap-2">
        <select value={status} onChange={(e) => setStatus(e.target.value)} className="rounded-lg border border-white/15 bg-[#171B30] px-2.5 py-1.5 text-xs text-white">
          <option value="all">All Status</option><option value="APPROVED">Approved</option><option value="PENDING">Pending</option><option value="REJECTED">Rejected</option>
        </select>
        <select value={rating} onChange={(e) => setRating(e.target.value)} className="rounded-lg border border-white/15 bg-[#171B30] px-2.5 py-1.5 text-xs text-white">
          <option value="0">All Ratings</option>{[5, 4, 3, 2, 1].map((r) => <option key={r} value={r}>{r} Stars</option>)}
        </select>
      </div>
      <div className="space-y-3">
        {reviews.map((r) => (
          <div key={r.id} className="rounded-xl border border-white/10 bg-[#171B30] p-4 flex flex-wrap items-start justify-between gap-4 text-xs">
            <div className="space-y-1 max-w-2xl">
              <div className="text-white font-semibold">{r.productName || r.productId} · {r.rating}/5 ★ <span className="ml-2 text-[10px] font-mono text-[#42D9E8]">{r.sentiment}</span></div>
              <div className="text-slate-200 font-medium">{r.title}</div>
              <p className="text-slate-400">{r.body}</p>
              <div className="text-[11px] text-slate-500">By {r.author} · {r.date} · Status: {r.status}</div>
            </div>
            <div className="flex items-center gap-2">
              <button onClick={async () => { await apiRequest(`/api/admin/reviews/${r.id}/moderate`, { method: 'PATCH', body: JSON.stringify({ status: 'APPROVED' }) }); showToast('Approved.'); load(); }} className="rounded bg-[#20C997]/20 px-2.5 py-1 text-[#20C997]"><Check className="h-3.5 w-3.5 inline" /> Approve</button>
              <button onClick={async () => { await apiRequest(`/api/admin/reviews/${r.id}/moderate`, { method: 'PATCH', body: JSON.stringify({ status: 'REJECTED' }) }); showToast('Rejected.'); load(); }} className="rounded bg-amber-500/20 px-2.5 py-1 text-amber-300">Reject</button>
              <button onClick={async () => { await apiRequest(`/api/admin/reviews/${r.id}`, { method: 'DELETE' }); showToast('Deleted.'); load(); }} className="text-[#FF7B72]"><Trash2 className="h-3.5 w-3.5" /></button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

export function AdminShippingReturnsPanel({ showToast }: { showToast: (m: string) => void }) {
  const [shipments, setShipments] = useState<any[]>([]);
  const [returns, setReturns] = useState<any[]>([]);
  const load = async () => {
    const [s, r] = await Promise.all([apiRequest('/api/admin/shipments'), apiRequest('/api/admin/returns')]);
    setShipments(s.shipments);
    setReturns(r.returns);
  };
  useEffect(() => { load(); }, []);

  return (
    <div className="space-y-6">
      <div className="rounded-xl border border-white/10 bg-[#171B30] p-5 space-y-3">
        <h3 className="text-sm font-semibold text-white">Shipments & Tracking</h3>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-white/10 text-slate-400">
              <tr><th className="py-2 pr-3">Order</th><th className="py-2 pr-3">Customer</th><th className="py-2 pr-3">Tracking #</th><th className="py-2">Status</th></tr>
            </thead>
            <tbody className="divide-y divide-white/5">
              {shipments.slice(0, 15).map((s) => (
                <tr key={s.id}>
                  <td className="py-2 pr-3 font-mono text-[#42D9E8]">{s.orderNumber}</td>
                  <td className="py-2 pr-3 text-slate-300">{s.customerName} ({s.city})</td>
                  <td className="py-2 pr-3 font-mono text-white">{s.trackingNumber}</td>
                  <td className="py-2">
                    <select
                      value={s.status}
                      onChange={async (e) => {
                        await apiRequest(`/api/admin/shipments/${s.orderNumber}`, { method: 'PATCH', body: JSON.stringify({ status: e.target.value }) });
                        showToast(`Shipment ${s.orderNumber} → ${e.target.value}`);
                        load();
                      }}
                      className="rounded border border-white/15 bg-[#101426] px-2 py-1 text-[11px] text-white"
                    >
                      {['PREPARING', 'PACKED', 'IN_TRANSIT', 'OUT_FOR_DELIVERY', 'DELIVERED', 'RETURNED', 'CANCELLED'].map((st) => <option key={st} value={st}>{st}</option>)}
                    </select>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <div className="rounded-xl border border-white/10 bg-[#171B30] p-5 space-y-3">
        <h3 className="text-sm font-semibold text-white">Return Requests ({returns.length})</h3>
        {returns.length === 0 ? <div className="text-xs text-slate-400">No return requests.</div> : returns.map((r) => (
          <div key={r.id} className="rounded-lg border border-white/10 bg-[#101426] p-4 flex flex-wrap items-center justify-between gap-3 text-xs">
            <div>
              <div className="font-mono text-[#42D9E8]">{r.orderNumber} · {formatINR(r.refundAmount)}</div>
              <div className="text-slate-300 mt-0.5">{r.customerName} — {r.reason}</div>
              <div className="text-[11px] text-slate-400">Status: {r.status} · Refund: {r.refundStatus}</div>
            </div>
            <div className="flex gap-2">
              {['APPROVED', 'REJECTED', 'REFUNDED'].map((st) => (
                <button
                  key={st}
                  onClick={async () => {
                    await apiRequest(`/api/admin/returns/${r.id}`, { method: 'PATCH', body: JSON.stringify({ status: st }) });
                    showToast(`Return ${r.orderNumber} → ${st}`);
                    load();
                  }}
                  className="rounded border border-white/15 px-2.5 py-1 text-[11px] hover:bg-white/10"
                >
                  {st}
                </button>
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
