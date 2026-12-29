import React, { useEffect, useState } from 'react';
import { X, Clock } from 'lucide-react';
import { fetchOrderStatusHistory } from '../services/mersalService';
import { formatDateTime, ORDER_STATUS_LABELS } from '../lib/pricing';
import { Order, OrderStatus } from '../types';

export const OrderTimelineModal: React.FC<{
  order: Order | null;
  onClose: () => void;
  adaptive?: boolean;
}> = ({ order, onClose, adaptive = false }) => {
  const [items, setItems] = useState<Array<Record<string, unknown>>>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!order) return;
    setLoading(true);
    fetchOrderStatusHistory(order.id)
      .then((res) => setItems(res as Array<Record<string, unknown>>))
      .finally(() => setLoading(false));
  }, [order]);

  if (!order) return null;

  if (adaptive) {
    return (
      <div
        className="fixed inset-0 z-50 bg-[#07101D]/72 backdrop-blur-xs flex items-end justify-center"
        dir="rtl"
        onClick={(e) => e.target === e.currentTarget && onClose()}
      >
        <div className="w-full max-w-[500px] m-surface rounded-t-[24px] p-5 border-t-2 border-[#D4AF37] max-h-[82vh] overflow-y-auto">
          <div className="flex items-center justify-between border-b border-[var(--m-border)] pb-3">
            <div>
              <h3 className="text-base font-black">سجل حالات الطلب {order.orderCode}</h3>
              <p className="text-xs m-muted mt-0.5">{order.zoneName} · {order.pickupAddress}</p>
            </div>
            <button
              onClick={onClose}
              className="w-9 h-9 rounded-xl m-surface-2 border flex items-center justify-center"
              aria-label="إغلاق"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="mt-4 space-y-3.5">
            {loading ? (
              <p className="text-xs m-muted text-center py-6">جارٍ تحميل السجل...</p>
            ) : items.length === 0 ? (
              <p className="text-xs m-muted text-center py-6">لا توجد سجلات انتقال بعد.</p>
            ) : (
              items.map((h, i) => (
                <div key={i} className="border-b border-[var(--m-border)] pb-3 last:border-0">
                  <div className="flex items-center justify-between text-xs gap-2">
                    <span className="font-black text-[#9F7C33] dark:text-[#F5DE8A]">
                      {ORDER_STATUS_LABELS[h.toStatus as OrderStatus] || String(h.toStatus)}
                    </span>
                    <span className="inline-flex items-center gap-1 m-muted text-[11px]">
                      <Clock className="w-3 h-3" />
                      {formatDateTime(String(h.createdAt || ''))}
                    </span>
                  </div>
                  <p className="mt-1 text-xs font-semibold">{String(h.note || '')}</p>
                  <p className="mt-0.5 text-[11px] m-muted">بواسطة: {String(h.changedByName || '')}</p>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm" dir="rtl">
      <div className="glass-surface w-full max-w-lg rounded-2xl p-6 max-h-[85vh] overflow-y-auto">
        <div className="flex items-center justify-between border-b border-white/10 pb-3">
          <div>
            <h3 className="text-base font-bold">سجل حالات الطلب {order.orderCode}</h3>
            <p className="text-xs text-slate-400 mt-0.5">{order.zoneName} · {order.pickupAddress}</p>
          </div>
          <button onClick={onClose} className="text-slate-400 hover:text-white">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="mt-5 space-y-4">
          {loading ? (
            <p className="text-sm text-slate-400 text-center py-6">جارٍ تحميل السجل...</p>
          ) : items.length === 0 ? (
            <p className="text-sm text-slate-400 text-center py-6">لا توجد سجلات انتقال بعد.</p>
          ) : (
            items.map((h, i) => (
              <div key={i} className="border-b border-white/8 pb-3 last:border-0">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-[#DFC27E]">
                    {ORDER_STATUS_LABELS[h.toStatus as OrderStatus] || String(h.toStatus)}
                  </span>
                  <span className="inline-flex items-center gap-1 text-slate-400">
                    <Clock className="w-3 h-3" />
                    {formatDateTime(String(h.createdAt || ''))}
                  </span>
                </div>
                <p className="mt-1 text-xs text-slate-200">{String(h.note || '')}</p>
                <p className="mt-0.5 text-[11px] text-slate-500">بواسطة: {String(h.changedByName || '')}</p>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
};
