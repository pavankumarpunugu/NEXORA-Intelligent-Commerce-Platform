import { useEffect, useState, type FormEvent } from 'react';
import { Download, Send, ShieldCheck, UserPlus } from 'lucide-react';
import { apiRequest, downloadAuthedCSV } from '../../api/client';
import type { AuthUser } from '../../types';
import { formatINR } from '../../utils/commerce';

export function AdminAnalyticsPanel({ showToast }: { showToast: (m: string) => void }) {
  const [days, setDays] = useState(60);
  const [granularity, setGranularity] = useState<'daily' | 'weekly' | 'monthly'>('daily');
  const [data, setData] = useState<any | null>(null);

  useEffect(() => {
    apiRequest(`/api/admin/analytics?days=${days}`).then(setData).catch(() => {});
  }, [days]);

  if (!data) return <div className="text-xs text-slate-400">Loading database analytics…</div>;

  const series: { label: string; revenue: number; orders: number }[] = data[granularity] || [];
  const maxRev = Math.max(...series.map((s) => Number(s.revenue)), 1);
  const maxCat = Math.max(...(data.salesByCategory || []).map((c: any) => Number(c.revenue)), 1);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 text-xs">
          <select value={days} onChange={(e) => setDays(Number(e.target.value))} className="rounded-lg border border-white/15 bg-[#171B30] px-3 py-1.5 text-white">
            <option value={14}>Last 14 days</option>
            <option value={30}>Last 30 days</option>
            <option value={60}>Last 60 days</option>
            <option value={180}>Last 180 days</option>
          </select>
          <div className="flex rounded-lg border border-white/15 overflow-hidden">
            {(['daily', 'weekly', 'monthly'] as const).map((g) => (
              <button key={g} onClick={() => setGranularity(g)} className={`px-3 py-1.5 capitalize ${granularity === g ? 'bg-[#7657FF] text-white' : 'bg-[#171B30] text-slate-400'}`}>
                {g}
              </button>
            ))}
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          {(['orders', 'inventory', 'customers', 'payments'] as const).map((t) => (
            <button
              key={t}
              onClick={async () => {
                try { await downloadAuthedCSV(`/api/admin/export/${t}`, `nexora_${t}_report.csv`); showToast(`Exported ${t} CSV.`); }
                catch { showToast('Export failed.'); }
              }}
              className="inline-flex items-center gap-1 rounded-lg border border-white/15 px-3 py-1.5 text-xs text-slate-200 hover:bg-white/5 capitalize"
            >
              <Download className="h-3.5 w-3.5" /> {t} CSV
            </button>
          ))}
        </div>
      </div>

      {/* Revenue trend SVG */}
      <div className="rounded-xl border border-white/10 bg-[#171B30] p-6">
        <div className="flex justify-between items-center mb-4">
          <h3 className="text-sm font-semibold text-white capitalize">{granularity} Revenue & Orders Trend</h3>
          <span className="text-[11px] text-amber-300">Demo Transactions Only</span>
        </div>
        {series.length === 0 ? (
          <div className="text-xs text-slate-400 py-10 text-center">No non-cancelled orders in this window.</div>
        ) : (
          <svg viewBox="0 0 720 200" className="w-full h-52">
            {series.map((pt, i) => {
              const barW = Math.max(8, Math.floor(660 / series.length) - 6);
              const x = 24 + i * (660 / series.length);
              const h = Math.max(6, (Number(pt.revenue) / maxRev) * 148);
              const y = 168 - h;
              return (
                <g key={pt.label}>
                  <rect x={x} y={y} width={barW} height={h} rx={3} fill="#7657FF" opacity={0.9}>
                    <title>{pt.label}: {formatINR(Number(pt.revenue))} ({pt.orders} orders)</title>
                  </rect>
                  {(series.length <= 12 || i % Math.ceil(series.length / 8) === 0) && (
                    <text x={x + barW / 2} y={188} textAnchor="middle" fill="#94A3B8" fontSize="9">
                      {String(pt.label).slice(5)}
                    </text>
                  )}
                </g>
              );
            })}
          </svg>
        )}
      </div>

      <div className="grid gap-6 xl:grid-cols-2">
        {/* Category Sales */}
        <div className="rounded-xl border border-white/10 bg-[#171B30] p-5 space-y-3">
          <h3 className="text-sm font-semibold text-white">Sales by Category</h3>
          {(data.salesByCategory || []).map((c: any) => (
            <div key={c.category}>
              <div className="flex justify-between text-xs mb-1">
                <span className="text-slate-300">{c.category} ({c.units} units)</span>
                <span className="text-slate-400 tabular-nums">{formatINR(Number(c.revenue))}</span>
              </div>
              <div className="h-2 rounded-full bg-white/5 overflow-hidden">
                <div className="h-full rounded-full bg-[#42D9E8]" style={{ width: `${Math.round((Number(c.revenue) / maxCat) * 100)}%` }} />
              </div>
            </div>
          ))}
        </div>

        {/* Customer Mix + Inventory + Payment stats */}
        <div className="space-y-4">
          <div className="rounded-xl border border-white/10 bg-[#171B30] p-5 grid grid-cols-2 gap-4 text-xs">
            <div><div className="text-slate-400">New Customers (1 order)</div><div className="text-2xl font-bold text-white mt-1 tabular-nums">{data.customerMix.newCustomers}</div></div>
            <div><div className="text-slate-400">Returning Customers (2+)</div><div className="text-2xl font-bold text-[#20C997] mt-1 tabular-nums">{data.customerMix.returningCustomers}</div></div>
            <div><div className="text-slate-400">Inventory Units</div><div className="text-xl font-bold text-white mt-1 tabular-nums">{data.inventoryStats?.totalUnits || 0}</div></div>
            <div><div className="text-slate-400">Stock Valuation</div><div className="text-xl font-bold text-[#42D9E8] mt-1 tabular-nums">{formatINR(Number(data.inventoryStats?.stockValue || 0))}</div></div>
          </div>

          <div className="rounded-xl border border-white/10 bg-[#171B30] p-5 space-y-2 text-xs">
            <h4 className="font-semibold text-white">Payment Outcomes</h4>
            {(data.paymentStats || []).map((ps: any) => (
              <div key={ps.status} className="flex justify-between">
                <span className="text-slate-300">{ps.status}</span>
                <span className="tabular-nums text-slate-400">{ps.count} tx · {formatINR(Number(ps.amount))}</span>
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="grid gap-6 xl:grid-cols-2">
        <div className="rounded-xl border border-white/10 bg-[#171B30] p-5 space-y-2 text-xs">
          <h3 className="text-sm font-semibold text-white mb-2">Best-Selling Products</h3>
          {(data.bestSelling || []).map((p: any) => (
            <div key={p.sku} className="flex justify-between py-1.5 border-b border-white/5 last:border-0">
              <span className="text-white truncate pr-2">{p.name}</span>
              <span className="tabular-nums text-[#20C997] shrink-0">{p.units} sold · {formatINR(Number(p.revenue))}</span>
            </div>
          ))}
        </div>
        <div className="rounded-xl border border-white/10 bg-[#171B30] p-5 space-y-2 text-xs">
          <h3 className="text-sm font-semibold text-white mb-2">Low-Performing Products</h3>
          {(data.lowPerforming || []).map((p: any) => (
            <div key={p.sku} className="flex justify-between py-1.5 border-b border-white/5 last:border-0">
              <span className="text-slate-300 truncate pr-2">{p.name}</span>
              <span className="tabular-nums text-amber-300 shrink-0">{p.units} sold · {p.stock} in stock</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

export function AdminAIPanel({ products }: { products: { id: string; sku: string; name: string }[] }) {
  const [selectedId, setSelectedId] = useState(products[0]?.id || 'p-1');
  const [insights, setInsights] = useState<any | null>(null);
  const [chatInput, setChatInput] = useState('');
  const [chatReply, setChatReply] = useState<{ reply: string; source: string; matchedProducts: any[] } | null>(null);
  const [asking, setAsking] = useState(false);

  useEffect(() => {
    apiRequest(`/api/admin/ai/insights?productId=${encodeURIComponent(selectedId)}`).then(setInsights).catch(() => {});
  }, [selectedId]);

  const handleAsk = async (e: FormEvent) => {
    e.preventDefault();
    if (!chatInput.trim()) return;
    setAsking(true);
    try {
      const res = await apiRequest('/api/ai/assistant', { method: 'POST', body: JSON.stringify({ message: chatInput }) });
      setChatReply(res);
    } finally {
      setAsking(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Grounded AI Shopping Assistant */}
      <div className="rounded-xl border border-white/10 bg-[#171B30] p-6 space-y-4">
        <div>
          <h3 className="text-sm font-semibold text-white">AI Shopping Assistant (Live Inventory-Grounded)</h3>
          <p className="text-xs text-slate-400">Queries live store inventory & pricing. Uses Gemini server-side when GEMINI_API_KEY is configured, otherwise deterministic catalog matching.</p>
        </div>
        <form onSubmit={handleAsk} className="flex gap-2">
          <input
            value={chatInput}
            onChange={(e) => setChatInput(e.target.value)}
            placeholder="e.g., Suggest wireless headphones under 35000"
            className="flex-1 rounded-lg border border-white/15 bg-[#101426] px-3.5 py-2 text-xs text-white"
          />
          <button type="submit" disabled={asking} className="inline-flex items-center gap-1.5 rounded-lg bg-[#7657FF] px-4 py-2 text-xs font-semibold text-white">
            <Send className="h-3.5 w-3.5" /> {asking ? 'Checking…' : 'Ask'}
          </button>
        </form>
        {chatReply && (
          <div className="rounded-lg border border-white/10 bg-[#101426] p-4 space-y-2 text-xs">
            <div className="text-[10px] font-mono text-[#42D9E8] uppercase">Source: {chatReply.source}</div>
            <p className="text-slate-200 leading-relaxed">{chatReply.reply}</p>
            <div className="flex flex-wrap gap-2 pt-1">
              {chatReply.matchedProducts.map((mp) => (
                <span key={mp.id} className="rounded bg-white/5 px-2 py-1 text-[11px] text-slate-300">
                  {mp.name} · {formatINR(mp.price)} · {mp.stock} left
                </span>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* TF-IDF Similarity */}
      <div className="rounded-xl border border-white/10 bg-[#171B30] p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold text-white">Product Similarity (TF-IDF Cosine)</h3>
            <p className="text-xs text-slate-400">Live vector similarity computed across active catalog records.</p>
          </div>
          <select value={selectedId} onChange={(e) => setSelectedId(e.target.value)} className="rounded-lg border border-white/15 bg-[#101426] px-3 py-2 text-xs text-white">
            {products.slice(0, 20).map((p) => <option key={p.id} value={p.id}>{p.sku} — {p.name}</option>)}
          </select>
        </div>
        <div className="divide-y divide-white/5 text-xs">
          {(insights?.similar || []).map((s: any) => (
            <div key={s.product.id} className="py-2 flex justify-between">
              <span className="text-white">{s.product.name} <span className="text-slate-400">({s.product.brand})</span></span>
              <span className="font-mono text-[#42D9E8] tabular-nums">{s.score.toFixed(3)}</span>
            </div>
          ))}
        </div>
      </div>

      {/* K-Means RFM */}
      <div className="rounded-xl border border-white/10 bg-[#171B30] p-6 space-y-4">
        <h3 className="text-sm font-semibold text-white">Customer Segmentation (K-Means RFM on Live DB Orders)</h3>
        {insights?.rfm?.sufficient === false ? (
          <div className="text-xs text-amber-300">{insights.rfm.message}</div>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {(insights?.rfm?.segments || []).map((seg: any) => (
              <div key={seg.segment} className="rounded-lg border border-white/10 bg-[#101426] p-4">
                <div className="text-xs font-medium" style={{ color: seg.color }}>{seg.segment}</div>
                <div className="mt-1 text-xl font-bold text-white tabular-nums">{seg.customers} customer(s)</div>
                <div className="mt-2 space-y-0.5 text-[11px] text-slate-400 tabular-nums">
                  <div>Avg Recency: {seg.avgRecency}d</div>
                  <div>Avg Freq: {seg.avgFreq} orders</div>
                  <div>Avg Spend: {formatINR(seg.avgMonetary)}</div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Ridge Sales Forecasting */}
      <div className="rounded-xl border border-white/10 bg-[#171B30] p-6 space-y-4">
        <h3 className="text-sm font-semibold text-white">Sales Forecast (Ridge Linear Regression)</h3>
        {insights?.forecast?.sufficient === false ? (
          <div className="text-xs text-amber-300">{insights.forecast.message}</div>
        ) : insights?.forecast?.metrics ? (
          <>
            <div className="flex flex-wrap gap-4 text-xs text-slate-300 tabular-nums">
              <span>Training Days: <strong className="text-white">{insights.forecast.metrics.trainingDays}</strong></span>
              <span>MAE: <strong className="text-[#42D9E8]">{formatINR(insights.forecast.metrics.mae)}</strong></span>
              <span>RMSE: <strong className="text-[#42D9E8]">{formatINR(insights.forecast.metrics.rmse)}</strong></span>
              <span>Daily Trend Slope: <strong className="text-white">{formatINR(insights.forecast.metrics.dailyTrendSlope)}/d</strong></span>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-7 gap-2 text-center text-xs">
              {insights.forecast.forecast.map((pt: any) => (
                <div key={pt.day} className="rounded-lg border border-[#42D9E8]/30 bg-[#101426] p-2.5">
                  <div className="text-[10px] text-slate-400">{pt.day.slice(5)}</div>
                  <div className="mt-1 font-bold text-[#42D9E8] tabular-nums">{formatINR(pt.revenue)}</div>
                </div>
              ))}
            </div>
          </>
        ) : null}
      </div>

      {/* Review Sentiment */}
      <div className="rounded-xl border border-white/10 bg-[#171B30] p-6">
        <h3 className="text-sm font-semibold text-white mb-4">Review Sentiment Distribution</h3>
        <div className="grid gap-4 sm:grid-cols-3 text-center">
          <div className="rounded-lg bg-[#20C997]/10 p-4"><div className="text-2xl font-bold text-[#20C997] tabular-nums">{insights?.sentiment?.POSITIVE || 0}</div><div className="text-xs text-slate-300 mt-1">Positive</div></div>
          <div className="rounded-lg bg-white/5 p-4"><div className="text-2xl font-bold text-white tabular-nums">{insights?.sentiment?.NEUTRAL || 0}</div><div className="text-xs text-slate-300 mt-1">Neutral</div></div>
          <div className="rounded-lg bg-[#FF7B72]/10 p-4"><div className="text-2xl font-bold text-[#FF7B72] tabular-nums">{insights?.sentiment?.NEGATIVE || 0}</div><div className="text-xs text-slate-300 mt-1">Negative</div></div>
        </div>
      </div>
    </div>
  );
}

export function AdminUsersAndAuditPanel({ currentUser, showToast }: { currentUser: AuthUser; showToast: (m: string) => void }) {
  const [logs, setLogs] = useState<any[]>([]);
  const [q, setQ] = useState('');
  const [admins, setAdmins] = useState<AuthUser[]>([]);
  const [availablePerms, setAvailablePerms] = useState<string[]>([]);
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState<'ADMIN' | 'SUPER_ADMIN'>('ADMIN');
  const [selectedPerms, setSelectedPerms] = useState<string[]>(['overview', 'orders', 'products', 'inventory']);

  const loadLogs = async () => setLogs((await apiRequest(`/api/admin/audit-logs?q=${encodeURIComponent(q)}`)).logs);
  const loadAdmins = async () => {
    if (currentUser.role !== 'SUPER_ADMIN') return;
    try {
      const res = await apiRequest('/api/admin/users');
      setAdmins(res.admins);
      setAvailablePerms(res.availablePermissions);
    } catch {}
  };

  useEffect(() => { loadLogs(); loadAdmins(); }, []);

  const handleCreateAdmin = async (e: FormEvent) => {
    e.preventDefault();
    try {
      await apiRequest('/api/admin/users', { method: 'POST', body: JSON.stringify({ fullName, email, password, role, permissions: selectedPerms }) });
      setFullName(''); setEmail(''); setPassword(''); showToast('Admin account created.'); loadAdmins(); loadLogs();
    } catch (err) { showToast(err instanceof Error ? err.message : 'Failed to create admin.'); }
  };

  return (
    <div className="space-y-6">
      {currentUser.role === 'SUPER_ADMIN' && (
        <div className="rounded-xl border border-white/10 bg-[#171B30] p-6 space-y-4">
          <div className="flex items-center gap-2 text-sm font-semibold text-white">
            <ShieldCheck className="h-4 w-4 text-[#42D9E8]" /> Admin Users & Permissions (Super Admin Only)
          </div>
          <form onSubmit={handleCreateAdmin} className="space-y-3 text-xs">
            <div className="grid gap-2 sm:grid-cols-4">
              <input value={fullName} onChange={(e) => setFullName(e.target.value)} required placeholder="Full name" className="rounded-lg border border-white/15 bg-[#101426] px-3 py-2 text-white" />
              <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required placeholder="admin@nexora.com" className="rounded-lg border border-white/15 bg-[#101426] px-3 py-2 text-white" />
              <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} required placeholder="Strong password" className="rounded-lg border border-white/15 bg-[#101426] px-3 py-2 text-white" />
              <select value={role} onChange={(e) => setRole(e.target.value as 'ADMIN' | 'SUPER_ADMIN')} className="rounded-lg border border-white/15 bg-[#101426] px-3 py-2 text-white">
                <option value="ADMIN">Administrator</option><option value="SUPER_ADMIN">Super Administrator</option>
              </select>
            </div>
            {role === 'ADMIN' && (
              <div className="flex flex-wrap gap-2">
                {availablePerms.map((p) => (
                  <label key={p} className="flex items-center gap-1 rounded bg-[#101426] border border-white/10 px-2 py-1 text-[11px] text-slate-300">
                    <input
                      type="checkbox"
                      checked={selectedPerms.includes(p)}
                      onChange={() => setSelectedPerms((prev) => prev.includes(p) ? prev.filter((x) => x !== p) : [...prev, p])}
                    /> {p}
                  </label>
                ))}
              </div>
            )}
            <button type="submit" className="inline-flex items-center gap-1.5 rounded-lg bg-[#7657FF] px-4 py-2 font-semibold text-white"><UserPlus className="h-3.5 w-3.5" /> Create Admin</button>
          </form>

          <div className="divide-y divide-white/5 text-xs">
            {admins.map((a) => (
              <div key={a.id} className="py-2.5 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <span className="font-medium text-white">{a.fullName}</span> <span className="text-slate-400">({a.email})</span>
                  <div className="text-[11px] text-slate-500">Role: {a.role} · Perms: {a.permissions.join(', ')}</div>
                </div>
                <button
                  disabled={a.id === currentUser.id}
                  onClick={async () => {
                    await apiRequest(`/api/admin/users/${a.id}`, { method: 'PATCH', body: JSON.stringify({ isActive: !a.isActive }) });
                    showToast('Updated admin status.'); loadAdmins(); loadLogs();
                  }}
                  className="rounded border border-white/15 px-2.5 py-1 text-[11px] disabled:opacity-40"
                >
                  {a.isActive ? 'Deactivate' : 'Activate'}
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="rounded-xl border border-white/10 bg-[#171B30] p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-semibold text-white">Administrator Audit Logs</h3>
          <input value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && loadLogs()} placeholder="Filter logs…" className="rounded-lg border border-white/15 bg-[#101426] px-3 py-1.5 text-xs text-white" />
        </div>
        <div className="divide-y divide-white/5 text-xs max-h-[500px] overflow-y-auto">
          {logs.map((log) => (
            <div key={log.id} className="py-2.5 flex flex-wrap items-center justify-between gap-2">
              <div>
                <span className="font-mono text-[#42D9E8]">{log.action}</span>
                <span className="mx-2 text-slate-500">·</span>
                <span className="text-white">{log.summary}</span>
              </div>
              <span className="text-slate-400 tabular-nums">{log.actor} ({log.role}) · {log.time}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
