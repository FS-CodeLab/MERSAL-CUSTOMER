import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  Edit3,
  Plus,
  Search,
  Store,
  Trash2,
  UtensilsCrossed,
  X,
} from 'lucide-react';
import { Merchant, MerchantProduct } from '../types';
import { extractFriendlyError } from '../lib/firebase';
import { formatMoney, makeId } from '../lib/pricing';
import { useToast } from '../context/ToastContext';
import {
  deleteMerchantProduct,
  fetchMerchantProductsList,
  saveMerchantProduct,
} from '../services/mersalService';

export const AdminProductsPanel: React.FC<{ merchants: Merchant[] }> = ({ merchants }) => {
  const { showToast, confirmAction } = useToast();
  const [selectedMerchantId, setSelectedMerchantId] = useState<string>(merchants[0]?.id || '');
  const [products, setProducts] = useState<MerchantProduct[]>([]);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('الكل');

  // Modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<MerchantProduct | null>(null);
  const [name, setName] = useState('');
  const [category, setCategory] = useState('الوجبات الرئيسية');
  const [price, setPrice] = useState('');
  const [originalPrice, setOriginalPrice] = useState('');
  const [prepTimeMin, setPrepTimeMin] = useState('20');
  const [description, setDescription] = useState('');
  const [isAvailable, setIsAvailable] = useState(true);

  useEffect(() => {
    if (!selectedMerchantId && merchants[0]?.id) {
      setSelectedMerchantId(merchants[0].id);
    }
  }, [merchants, selectedMerchantId]);

  const loadProducts = useCallback(async () => {
    if (!selectedMerchantId) {
      setProducts([]);
      return;
    }
    setLoading(true);
    try {
      const list = await fetchMerchantProductsList(selectedMerchantId);
      setProducts(list);
    } catch (err) {
      showToast(extractFriendlyError(err), 'error');
    } finally {
      setLoading(false);
    }
  }, [selectedMerchantId, showToast]);

  useEffect(() => {
    loadProducts();
  }, [loadProducts]);

  const selectedMerchant = merchants.find((m) => m.id === selectedMerchantId) || null;

  const categories = useMemo(() => {
    const set = new Set<string>(['الكل']);
    products.forEach((p) => {
      if (p.category) set.add(p.category);
    });
    return Array.from(set);
  }, [products]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return products.filter((p) => {
      if (categoryFilter !== 'الكل' && p.category !== categoryFilter) return false;
      if (q && !`${p.name} ${p.category} ${p.description || ''}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [products, search, categoryFilter]);

  const openAdd = () => {
    setEditing(null);
    setName('');
    setCategory(selectedMerchant?.businessType === 'restaurant' ? 'الوجبات الرئيسية' : 'أصناف عامة');
    setPrice('');
    setOriginalPrice('');
    setPrepTimeMin('20');
    setDescription('');
    setIsAvailable(true);
    setModalOpen(true);
  };

  const openEdit = (p: MerchantProduct) => {
    setEditing(p);
    setName(p.name);
    setCategory(p.category || 'عام');
    setPrice(String(p.price));
    setOriginalPrice(p.originalPrice ? String(p.originalPrice) : '');
    setPrepTimeMin(String(p.prepTimeMin ?? 20));
    setDescription(p.description || '');
    setIsAvailable(p.isAvailable);
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedMerchantId) return;
    const priceNum = Number(price);
    const origNum = originalPrice.trim() ? Number(originalPrice) : undefined;
    if (!name.trim() || !priceNum || priceNum <= 0) {
      showToast('يرجى إدخال اسم المنتج والسعر الصحيح.', 'error');
      return;
    }
    setBusy(true);
    try {
      await saveMerchantProduct(selectedMerchantId, {
        id: editing ? editing.id : makeId('prd'),
        merchantId: selectedMerchantId,
        name: name.trim(),
        category: category.trim() || 'عام',
        price: priceNum,
        ...(origNum && origNum > priceNum ? { originalPrice: origNum } : {}),
        prepTimeMin: Math.max(0, Number(prepTimeMin) || 0),
        description: description.trim(),
        ...(editing?.imageUrl ? { imageUrl: editing.imageUrl } : {}),
        isAvailable,
        createdAt: editing ? editing.createdAt : new Date().toISOString(),
      });
      setModalOpen(false);
      await loadProducts();
      showToast(editing ? 'تم تعديل المنتج من لوحة الإدارة.' : 'تم إضافة المنتج للمتجر بنجاح.', 'success');
    } catch (err) {
      showToast(extractFriendlyError(err), 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleToggle = async (p: MerchantProduct) => {
    try {
      await saveMerchantProduct(selectedMerchantId, { ...p, isAvailable: !p.isAvailable });
      await loadProducts();
      showToast(p.isAvailable ? 'تم إيقاف المنتج.' : 'تم تفعيل المنتج.', 'info');
    } catch (err) {
      showToast(extractFriendlyError(err), 'error');
    }
  };

  const handleDelete = async (p: MerchantProduct) => {
    const ok = await confirmAction({
      title: `حذف المنتج "${p.name}"`,
      description: `سيتم حذف المنتج من منيو ${selectedMerchant?.name || 'المتجر'} نهائياً.`,
      confirmText: 'حذف',
      danger: true,
    });
    if (!ok) return;
    try {
      await deleteMerchantProduct(selectedMerchantId, p.id);
      await loadProducts();
      showToast('تم حذف المنتج بنجاح.', 'success');
    } catch (err) {
      showToast(extractFriendlyError(err), 'error');
    }
  };

  if (merchants.length === 0) return null;

  return (
    <div className="m-card space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-black inline-flex items-center gap-1.5">
            <UtensilsCrossed className="w-4 h-4 text-[#D4AF37]" />
            إدارة منتجات المطاعم والمتاجر والأسعار ({products.length})
          </h3>
          <p className="text-[11px] m-muted">تحكم مركزي كامل بالإدارة: إضافة وتعديل وحذف وإيقاف أصناف أي متجر معتمد.</p>
        </div>
        <button
          type="button"
          onClick={openAdd}
          disabled={!selectedMerchantId}
          className="h-9 px-3.5 rounded-xl gold-btn text-xs font-black inline-flex items-center gap-1.5"
        >
          <Plus className="w-3.5 h-3.5" />
          إضافة منتج للمتجر
        </button>
      </div>

      <div className="flex flex-wrap items-center gap-2.5">
        <div className="flex items-center gap-1.5">
          <Store className="w-4 h-4 text-[#D4AF37]" />
          <select
            value={selectedMerchantId}
            onChange={(e) => {
              setSelectedMerchantId(e.target.value);
              setCategoryFilter('الكل');
            }}
            className="m-input h-10 w-60"
          >
            {merchants.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name} ({m.zoneName || m.zoneId})
              </option>
            ))}
          </select>
        </div>

        <div className="relative flex-1 min-w-[180px]">
          <Search className="w-4 h-4 m-muted absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="m-input h-10 pr-9"
            placeholder="بحث باسم المنتج أو التصنيف..."
          />
        </div>
      </div>

      <div className="flex gap-1.5 overflow-x-auto pb-1">
        {categories.map((c) => (
          <button
            key={c}
            type="button"
            onClick={() => setCategoryFilter(c)}
            className={`m-chip text-[11px] py-1 px-2.5 ${categoryFilter === c ? 'm-chip-active' : ''}`}
          >
            {c}
          </button>
        ))}
      </div>

      {loading ? (
        <p className="text-xs m-muted text-center py-6">جارٍ تحميل منتجات المتجر...</p>
      ) : filtered.length === 0 ? (
        <div className="m-surface-2 rounded-xl p-6 text-center text-xs m-muted font-bold">
          لا توجد منتجات مسجلة لهذا المتجر حالياً.
        </div>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-[var(--m-border)]">
          <table className="w-full text-xs">
            <thead className="m-surface-2 border-b border-[var(--m-border)] font-black">
              <tr>
                <th className="px-3 py-2.5 text-right">الصنف</th>
                <th className="px-3 py-2.5 text-right">التصنيف</th>
                <th className="px-3 py-2.5 text-left">السعر</th>
                <th className="px-3 py-2.5 text-right">الحالة</th>
                <th className="px-3 py-2.5 text-right">تحكم</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--m-border)]">
              {filtered.map((p) => (
                <tr key={p.id} className="hover:bg-[var(--m-surface-2)]/50">
                  <td className="px-3 py-2.5">
                    <div className="flex items-center gap-2">
                      {p.imageUrl ? (
                        <img src={p.imageUrl} alt={p.name} className="w-9 h-9 rounded-lg object-cover border border-[#D4AF37]/40 shrink-0" />
                      ) : (
                        <div className="w-9 h-9 rounded-lg m-surface-2 border flex items-center justify-center shrink-0">
                          <UtensilsCrossed className="w-4 h-4 text-[#D4AF37]" />
                        </div>
                      )}
                      <div>
                        <p className="font-black">{p.name}</p>
                        {p.prepTimeMin ? <p className="text-[10px] m-muted">{p.prepTimeMin} دقيقة</p> : null}
                      </div>
                    </div>
                  </td>
                  <td className="px-3 py-2.5 font-bold m-muted">{p.category}</td>
                  <td className="px-3 py-2.5 text-left font-mono font-black tabular-nums">
                    <span>{formatMoney(p.price)}</span>
                    {p.originalPrice && p.originalPrice > p.price && (
                      <span className="block text-[10px] line-through m-muted">{formatMoney(p.originalPrice)}</span>
                    )}
                  </td>
                  <td className="px-3 py-2.5">
                    <button
                      type="button"
                      onClick={() => handleToggle(p)}
                      className={`text-[10px] font-black px-2 py-1 rounded-full inline-flex items-center gap-1 ${
                        p.isAvailable
                          ? 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-400'
                          : 'bg-rose-500/12 text-rose-600 dark:text-rose-400'
                      }`}
                    >
                      <CheckCircle2 className="w-3 h-3" />
                      {p.isAvailable ? 'متاح' : 'موقوف'}
                    </button>
                  </td>
                  <td className="px-3 py-2.5">
                    <div className="flex items-center gap-2 font-black">
                      <button type="button" onClick={() => openEdit(p)} className="text-[#9F7C33] dark:text-[#F5DE8A] hover:underline inline-flex items-center gap-0.5">
                        <Edit3 className="w-3 h-3" /> تعديل
                      </button>
                      <button type="button" onClick={() => handleDelete(p)} className="text-rose-600 dark:text-rose-400 hover:underline inline-flex items-center gap-0.5">
                        <Trash2 className="w-3 h-3" /> حذف
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {modalOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={(e) => e.target === e.currentTarget && setModalOpen(false)}
        >
          <form onSubmit={handleSave} className="w-full max-w-md m-surface rounded-2xl border border-[#D4AF37]/50 p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h4 className="text-sm font-black">{editing ? 'تعديل المنتج' : `إضافة منتج جديد — ${selectedMerchant?.name || ''}`}</h4>
              <button type="button" onClick={() => setModalOpen(false)} className="w-8 h-8 rounded-lg m-surface-2 border flex items-center justify-center">
                <X className="w-4 h-4" />
              </button>
            </div>
            <input value={name} onChange={(e) => setName(e.target.value)} required className="m-input" placeholder="اسم المنتج أو الوجبة *" />
            <div className="grid grid-cols-2 gap-2.5">
              <input value={category} onChange={(e) => setCategory(e.target.value)} className="m-input" placeholder="التصنيف" />
              <input type="number" min="0" value={prepTimeMin} onChange={(e) => setPrepTimeMin(e.target.value)} className="m-input tabular-nums" placeholder="مدة التحضير (د)" />
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <input type="number" step="0.01" min="0.5" value={price} onChange={(e) => setPrice(e.target.value)} required className="m-input tabular-nums" placeholder="السعر الحالي (₪) *" />
              <input type="number" step="0.01" min="0" value={originalPrice} onChange={(e) => setOriginalPrice(e.target.value)} className="m-input tabular-nums" placeholder="قبل العرض (اختياري)" />
            </div>
            <textarea rows={2} value={description} onChange={(e) => setDescription(e.target.value)} className="m-textarea" placeholder="وصف مختصر..." />
            <label className="flex items-center gap-2 text-xs font-bold cursor-pointer">
              <input type="checkbox" checked={isAvailable} onChange={(e) => setIsAvailable(e.target.checked)} className="accent-[#D4AF37]" />
              متاح للطلب حالياً
            </label>
            <button disabled={busy} className="w-full h-11 rounded-xl gold-btn text-xs font-black">
              {busy ? 'جارٍ الحفظ...' : editing ? 'حفظ التعديلات' : 'إضافة المنتج'}
            </button>
          </form>
        </div>
      )}
    </div>
  );
};
