import { useEffect, useState, type ChangeEvent, type FormEvent } from 'react';
import { Edit3, Plus, Search, Trash2, Upload, X } from 'lucide-react';
import { apiRequest } from '../../api/client';
import { formatINR } from '../../utils/commerce';

interface CategoryRow {
  id: string;
  slug: string;
  label: string;
  description: string;
  imageUrl: string;
  productCount: number;
}

interface BrandRow {
  id: string;
  slug: string;
  name: string;
  description: string;
  logoUrl: string;
  productCount: number;
}

interface AdminProductRow {
  id: string;
  sku: string;
  name: string;
  brand: string;
  category: string;
  categoryLabel: string;
  price: number;
  originalPrice: number;
  stock: number;
  lowStockThreshold: number;
  soldCount: number;
  isFeatured: boolean;
  isActive: boolean;
  shortDescription: string;
  description: string;
  imageUrl?: string;
  gallery?: string[];
  variants: { id?: string; label: string; priceDelta: number; stock: number }[];
}

export function AdminProductsPanel({
  showToast,
  onCatalogMutated,
}: {
  showToast: (m: string) => void;
  onCatalogMutated: () => void;
}) {
  const [items, setItems] = useState<AdminProductRow[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [q, setQ] = useState('');
  const [status, setStatus] = useState('all');
  const [sort, setSort] = useState('newest');
  const [cats, setCats] = useState<CategoryRow[]>([]);
  const [brands, setBrands] = useState<BrandRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<AdminProductRow | null>(null);

  // Form state
  const [sku, setSku] = useState('');
  const [name, setName] = useState('');
  const [brandId, setBrandId] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [price, setPrice] = useState('0');
  const [origPrice, setOrigPrice] = useState('0');
  const [stock, setStock] = useState('10');
  const [imageUrl, setImageUrl] = useState('');
  const [shortDesc, setShortDesc] = useState('');
  const [desc, setDesc] = useState('');
  const [isFeatured, setIsFeatured] = useState(false);
  const [isActive, setIsActive] = useState(true);
  const [variants, setVariants] = useState<{ label: string; priceDelta: number; stock: number }[]>([
    { label: 'Standard Edition', priceDelta: 0, stock: 10 },
  ]);
  const [uploading, setUploading] = useState(false);

  const load = async () => {
    setLoading(true);
    try {
      const [prodData, catData, brdData] = await Promise.all([
        apiRequest(`/api/admin/products?q=${encodeURIComponent(q)}&status=${status}&sort=${sort}&page=${page}&perPage=10`),
        apiRequest('/api/admin/categories'),
        apiRequest('/api/admin/brands'),
      ]);
      setItems(prodData.items);
      setTotal(prodData.total);
      setTotalPages(prodData.totalPages);
      setCats(catData.categories);
      setBrands(brdData.brands);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to load products.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [page, status, sort]);

  const openCreate = () => {
    setEditing(null);
    setSku(''); setName(''); setPrice('9990'); setOrigPrice('11990'); setStock('15');
    setBrandId(brands[0]?.id || ''); setCategoryId(cats[0]?.id || '');
    setImageUrl(''); setShortDesc(''); setDesc(''); setIsFeatured(false); setIsActive(true);
    setVariants([{ label: 'Standard Edition', priceDelta: 0, stock: 15 }]);
    setModalOpen(true);
  };

  const openEdit = (p: AdminProductRow) => {
    setEditing(p);
    setSku(p.sku); setName(p.name); setPrice(String(p.price)); setOrigPrice(String(p.originalPrice)); setStock(String(p.stock));
    setBrandId(brands.find((b) => b.name === p.brand)?.id || brands[0]?.id || '');
    setCategoryId(cats.find((c) => c.slug === p.category)?.id || cats[0]?.id || '');
    setImageUrl(p.imageUrl || ''); setShortDesc(p.shortDescription || ''); setDesc(p.description || '');
    setIsFeatured(p.isFeatured); setIsActive(p.isActive);
    setVariants(p.variants.length ? p.variants.map((v) => ({ label: v.label, priceDelta: v.priceDelta, stock: v.stock })) : [{ label: 'Standard Edition', priceDelta: 0, stock: p.stock }]);
    setModalOpen(true);
  };

  const handleImageFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    const reader = new FileReader();
    reader.onload = async () => {
      try {
        const res = await apiRequest<{ url: string }>('/api/admin/uploads/image', {
          method: 'POST',
          body: JSON.stringify({ dataUrl: reader.result }),
        });
        setImageUrl(res.url);
        showToast('Image uploaded safely.');
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Upload failed.');
      } finally {
        setUploading(false);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    const payload = {
      sku, name, brandId, categoryId,
      price: Number(price), originalPrice: Number(origPrice), stock: Number(stock),
      imageUrl, shortDescription: shortDesc, description: desc,
      isFeatured, isActive, variants,
    };
    try {
      if (editing) {
        await apiRequest(`/api/admin/products/${editing.id}`, { method: 'PATCH', body: JSON.stringify(payload) });
        showToast(`Updated ${sku}.`);
      } else {
        await apiRequest('/api/admin/products', { method: 'POST', body: JSON.stringify(payload) });
        showToast(`Created ${sku}.`);
      }
      setModalOpen(false);
      await load();
      onCatalogMutated();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Save failed.');
    }
  };

  const handleDelete = async (p: AdminProductRow) => {
    try {
      await apiRequest(`/api/admin/products/${p.id}`, { method: 'DELETE' });
      showToast(`Deleted ${p.sku}.`);
      await load();
      onCatalogMutated();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Delete failed.');
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="h-3.5 w-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter') { setPage(1); load(); } }}
              placeholder="Search SKU, name, brand…"
              className="rounded-lg border border-white/15 bg-[#171B30] pl-8 pr-3 py-1.5 text-xs text-white"
            />
          </div>
          <select value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }} className="rounded-lg border border-white/15 bg-[#171B30] px-2.5 py-1.5 text-xs text-white">
            <option value="all">All Status</option>
            <option value="active">Active</option>
            <option value="inactive">Inactive</option>
            <option value="low_stock">Low Stock</option>
          </select>
          <select value={sort} onChange={(e) => setSort(e.target.value)} className="rounded-lg border border-white/15 bg-[#171B30] px-2.5 py-1.5 text-xs text-white">
            <option value="newest">Featured First</option>
            <option value="price_asc">Price: Low to High</option>
            <option value="price_desc">Price: High to Low</option>
            <option value="stock_asc">Lowest Stock</option>
            <option value="sold_desc">Best Selling</option>
          </select>
        </div>
        <button onClick={openCreate} className="inline-flex items-center gap-1.5 rounded-lg bg-[#7657FF] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#536DFF]">
          <Plus className="h-3.5 w-3.5" /> Add Product
        </button>
      </div>

      <div className="overflow-x-auto rounded-xl border border-white/10 bg-[#171B30]">
        <table className="w-full text-left text-xs">
          <thead className="border-b border-white/10 text-slate-400">
            <tr>
              <th className="px-4 py-3">SKU</th>
              <th className="px-4 py-3">Product</th>
              <th className="px-4 py-3">Category</th>
              <th className="px-4 py-3 text-right">Price</th>
              <th className="px-4 py-3 text-right">Stock</th>
              <th className="px-4 py-3">Status</th>
              <th className="px-4 py-3 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-white/5">
            {loading ? (
              <tr><td colSpan={7} className="p-6 text-center text-slate-400">Loading products…</td></tr>
            ) : items.map((p) => (
              <tr key={p.id} className="hover:bg-white/[0.02]">
                <td className="px-4 py-3 font-mono text-slate-400">{p.sku}</td>
                <td className="px-4 py-3">
                  <div className="flex items-center gap-2.5">
                    {p.imageUrl && <img src={p.imageUrl} alt="" className="h-9 w-9 rounded object-cover bg-white" />}
                    <div>
                      <div className="font-medium text-white">{p.name}</div>
                      <div className="text-[11px] text-slate-400">{p.brand} · {p.variants.length} variant(s)</div>
                    </div>
                  </div>
                </td>
                <td className="px-4 py-3 text-slate-300">{p.categoryLabel}</td>
                <td className="px-4 py-3 text-right tabular-nums">
                  <div className="text-white font-medium">{formatINR(p.price)}</div>
                  {p.originalPrice > p.price && <div className="text-[10px] text-slate-500 line-through">{formatINR(p.originalPrice)}</div>}
                </td>
                <td className={`px-4 py-3 text-right tabular-nums font-medium ${p.stock <= p.lowStockThreshold ? 'text-[#FF7B72]' : 'text-[#20C997]'}`}>{p.stock}</td>
                <td className="px-4 py-3">
                  <span className={`rounded px-2 py-0.5 text-[10px] font-medium ${p.isActive ? 'bg-[#20C997]/20 text-[#20C997]' : 'bg-white/10 text-slate-400'}`}>
                    {p.isActive ? 'ACTIVE' : 'HIDDEN'}
                  </span>
                </td>
                <td className="px-4 py-3 text-right space-x-2">
                  <button onClick={() => openEdit(p)} className="text-slate-300 hover:text-[#42D9E8]" aria-label={`Edit ${p.sku}`}><Edit3 className="h-3.5 w-3.5 inline" /></button>
                  <button onClick={() => handleDelete(p)} className="text-slate-400 hover:text-[#FF7B72]" aria-label={`Delete ${p.sku}`}><Trash2 className="h-3.5 w-3.5 inline" /></button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="flex items-center justify-between text-xs text-slate-400">
        <span>Showing {items.length} of {total} products</span>
        <div className="flex items-center gap-2">
          <button disabled={page <= 1} onClick={() => setPage((p) => p - 1)} className="rounded border border-white/15 px-3 py-1 disabled:opacity-40">Prev</button>
          <span className="tabular-nums">{page} / {totalPages}</span>
          <button disabled={page >= totalPages} onClick={() => setPage((p) => p + 1)} className="rounded border border-white/15 px-3 py-1 disabled:opacity-40">Next</button>
        </div>
      </div>

      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
          <form onSubmit={handleSave} className="w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-2xl border border-white/15 bg-[#171B30] p-6 space-y-4 text-xs text-slate-200">
            <div className="flex items-center justify-between border-b border-white/10 pb-3">
              <h3 className="text-base font-bold text-white">{editing ? `Edit ${editing.sku}` : 'Add New Product'}</h3>
              <button type="button" onClick={() => setModalOpen(false)}><X className="h-4 w-4 text-slate-400" /></button>
            </div>
            <div className="grid sm:grid-cols-2 gap-3">
              <input value={sku} onChange={(e) => setSku(e.target.value)} required placeholder="SKU (e.g. NXR-AUD-099)" className="rounded-lg border border-white/15 bg-[#101426] px-3 py-2 text-white font-mono" />
              <input value={name} onChange={(e) => setName(e.target.value)} required placeholder="Product Name" className="rounded-lg border border-white/15 bg-[#101426] px-3 py-2 text-white" />
              <select value={categoryId} onChange={(e) => setCategoryId(e.target.value)} required className="rounded-lg border border-white/15 bg-[#101426] px-3 py-2 text-white">
                {cats.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
              </select>
              <select value={brandId} onChange={(e) => setBrandId(e.target.value)} required className="rounded-lg border border-white/15 bg-[#101426] px-3 py-2 text-white">
                {brands.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
              </select>
              <input type="number" value={price} onChange={(e) => setPrice(e.target.value)} required placeholder="Selling Price INR" className="rounded-lg border border-white/15 bg-[#101426] px-3 py-2 text-white" />
              <input type="number" value={origPrice} onChange={(e) => setOrigPrice(e.target.value)} required placeholder="MRP INR" className="rounded-lg border border-white/15 bg-[#101426] px-3 py-2 text-white" />
              <input type="number" value={stock} onChange={(e) => setStock(e.target.value)} required placeholder="Total Stock" className="rounded-lg border border-white/15 bg-[#101426] px-3 py-2 text-white" />
              <label className="flex items-center justify-center gap-2 rounded-lg border border-dashed border-white/25 bg-[#101426] px-3 py-2 cursor-pointer hover:border-[#42D9E8]">
                <Upload className="h-3.5 w-3.5 text-[#42D9E8]" />
                <span>{uploading ? 'Uploading…' : 'Upload JPEG/PNG/WebP'}</span>
                <input type="file" accept="image/jpeg,image/png,image/webp" onChange={handleImageFile} className="hidden" />
              </label>
            </div>
            <input value={imageUrl} onChange={(e) => setImageUrl(e.target.value)} placeholder="Image URL (or upload above)" className="w-full rounded-lg border border-white/15 bg-[#101426] px-3 py-2 text-white" />
            <input value={shortDesc} onChange={(e) => setShortDesc(e.target.value)} placeholder="Short description" className="w-full rounded-lg border border-white/15 bg-[#101426] px-3 py-2 text-white" />
            <textarea value={desc} onChange={(e) => setDesc(e.target.value)} rows={2} placeholder="Full description" className="w-full rounded-lg border border-white/15 bg-[#101426] px-3 py-2 text-white" />
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-white">Variants</span>
                <button type="button" onClick={() => setVariants((v) => [...v, { label: 'New Option', priceDelta: 0, stock: 5 }])} className="text-[#42D9E8] hover:underline">+ Add Variant</button>
              </div>
              {variants.map((v, i) => (
                <div key={i} className="grid grid-cols-12 gap-2">
                  <input value={v.label} onChange={(e) => setVariants((prev) => prev.map((x, idx) => idx === i ? { ...x, label: e.target.value } : x))} className="col-span-6 rounded bg-[#101426] border border-white/15 px-2 py-1.5 text-white" placeholder="Label" />
                  <input type="number" value={v.priceDelta} onChange={(e) => setVariants((prev) => prev.map((x, idx) => idx === i ? { ...x, priceDelta: Number(e.target.value) } : x))} className="col-span-3 rounded bg-[#101426] border border-white/15 px-2 py-1.5 text-white" placeholder="+/- ₹" />
                  <input type="number" value={v.stock} onChange={(e) => setVariants((prev) => prev.map((x, idx) => idx === i ? { ...x, stock: Number(e.target.value) } : x))} className="col-span-2 rounded bg-[#101426] border border-white/15 px-2 py-1.5 text-white" placeholder="Stock" />
                  <button type="button" onClick={() => setVariants((prev) => prev.filter((_, idx) => idx !== i))} className="col-span-1 text-[#FF7B72]">×</button>
                </div>
              ))}
            </div>
            <div className="flex items-center gap-5">
              <label className="flex items-center gap-2"><input type="checkbox" checked={isFeatured} onChange={(e) => setIsFeatured(e.target.checked)} /> Featured</label>
              <label className="flex items-center gap-2"><input type="checkbox" checked={isActive} onChange={(e) => setIsActive(e.target.checked)} /> Active</label>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setModalOpen(false)} className="rounded-lg border border-white/15 px-4 py-2">Cancel</button>
              <button type="submit" className="rounded-lg bg-[#7657FF] px-5 py-2 font-semibold text-white">Save Product</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

export function AdminCategoriesBrandsPanel({
  showToast,
  onCatalogMutated,
}: {
  showToast: (m: string) => void;
  onCatalogMutated: () => void;
}) {
  const [cats, setCats] = useState<CategoryRow[]>([]);
  const [brands, setBrands] = useState<BrandRow[]>([]);
  const [catName, setCatName] = useState('');
  const [catDesc, setCatDesc] = useState('');
  const [brandName, setBrandName] = useState('');
  const [brandDesc, setBrandDesc] = useState('');

  const load = async () => {
    const [c, b] = await Promise.all([apiRequest('/api/admin/categories'), apiRequest('/api/admin/brands')]);
    setCats(c.categories);
    setBrands(b.brands);
  };
  useEffect(() => { load(); }, []);

  return (
    <div className="grid gap-6 xl:grid-cols-2">
      <div className="rounded-xl border border-white/10 bg-[#171B30] p-5 space-y-4">
        <h3 className="text-sm font-semibold text-white">Categories ({cats.length})</h3>
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            try {
              await apiRequest('/api/admin/categories', { method: 'POST', body: JSON.stringify({ label: catName, description: catDesc }) });
              setCatName(''); setCatDesc(''); showToast('Category added.'); await load(); onCatalogMutated();
            } catch (err) { showToast(err instanceof Error ? err.message : 'Error.'); }
          }}
          className="flex gap-2"
        >
          <input value={catName} onChange={(e) => setCatName(e.target.value)} required placeholder="New category name" className="flex-1 rounded-lg border border-white/15 bg-[#101426] px-3 py-1.5 text-xs text-white" />
          <input value={catDesc} onChange={(e) => setCatDesc(e.target.value)} placeholder="Description" className="flex-1 rounded-lg border border-white/15 bg-[#101426] px-3 py-1.5 text-xs text-white" />
          <button type="submit" className="rounded-lg bg-[#7657FF] px-3 py-1.5 text-xs font-semibold text-white">Add</button>
        </form>
        <div className="divide-y divide-white/5 text-xs">
          {cats.map((c) => (
            <div key={c.id} className="py-2.5 flex items-center justify-between gap-2">
              <div>
                <div className="font-medium text-white">{c.label} <span className="text-slate-400">({c.productCount} products)</span></div>
                <div className="text-[11px] text-slate-400">{c.description}</div>
              </div>
              <button
                onClick={async () => {
                  try { await apiRequest(`/api/admin/categories/${c.id}`, { method: 'DELETE' }); showToast('Category deleted.'); await load(); }
                  catch (err) { showToast(err instanceof Error ? err.message : 'In use.'); }
                }}
                className="text-slate-400 hover:text-[#FF7B72]"
                title="Delete category"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
          ))}
        </div>
      </div>

      <div className="rounded-xl border border-white/10 bg-[#171B30] p-5 space-y-4">
        <h3 className="text-sm font-semibold text-white">Brands ({brands.length})</h3>
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            try {
              await apiRequest('/api/admin/brands', { method: 'POST', body: JSON.stringify({ name: brandName, description: brandDesc }) });
              setBrandName(''); setBrandDesc(''); showToast('Brand added.'); await load();
            } catch (err) { showToast(err instanceof Error ? err.message : 'Error.'); }
          }}
          className="flex gap-2"
        >
          <input value={brandName} onChange={(e) => setBrandName(e.target.value)} required placeholder="New brand name" className="flex-1 rounded-lg border border-white/15 bg-[#101426] px-3 py-1.5 text-xs text-white" />
          <input value={brandDesc} onChange={(e) => setBrandDesc(e.target.value)} placeholder="Description" className="flex-1 rounded-lg border border-white/15 bg-[#101426] px-3 py-1.5 text-xs text-white" />
          <button type="submit" className="rounded-lg bg-[#7657FF] px-3 py-1.5 text-xs font-semibold text-white">Add</button>
        </form>
        <div className="divide-y divide-white/5 text-xs max-h-96 overflow-y-auto">
          {brands.map((b) => (
            <div key={b.id} className="py-2.5 flex items-center justify-between gap-2">
              <div>
                <div className="font-medium text-white">{b.name} <span className="text-slate-400">({b.productCount})</span></div>
                <div className="text-[11px] text-slate-400">{b.description}</div>
              </div>
              <button
                onClick={async () => {
                  try { await apiRequest(`/api/admin/brands/${b.id}`, { method: 'DELETE' }); showToast('Brand deleted.'); await load(); }
                  catch (err) { showToast(err instanceof Error ? err.message : 'In use.'); }
                }}
                className="text-slate-400 hover:text-[#FF7B72]"
                title="Delete brand"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
