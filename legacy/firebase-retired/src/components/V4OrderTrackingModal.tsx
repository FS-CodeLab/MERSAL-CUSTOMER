import React, { useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  MessageCircle,
  Package,
  Phone,
  ShieldCheck,
  Star,
  Truck,
  X,
} from 'lucide-react';
import { Order, OrderComplaint, Profile } from '../types';
import { formatDateTime, formatMoney, ORDER_STATUS_LABELS } from '../lib/pricing';
import { submitOrderComplaint, submitOrderRating } from '../services/v12toV16Service';
import { compressImageToDataUrl } from '../lib/imageUtils';
import { extractFriendlyError } from '../lib/firebase';
import { useToast } from '../context/ToastContext';

const TRACKING_STAGES: Array<{ key: Order['status']; label: string }> = [
  { key: 'pending', label: 'تم استلام الطلب' },
  { key: 'searching_captain', label: 'جارٍ البحث عن كابتن' },
  { key: 'offered', label: 'تم إرسال العرض للكباتن' },
  { key: 'accepted', label: 'تم قبول الطلب وتعيين الكابتن' },
  { key: 'picked_up', label: 'تم استلام الطلب من نقطة الاستلام' },
  { key: 'on_the_way', label: 'في الطريق إليك الآن' },
  { key: 'delivered', label: 'تم التسليم بنجاح' },
  { key: 'completed', label: 'مكتمل ومسوّى' },
];

function stageIndex(status: Order['status']): number {
  const idx = TRACKING_STAGES.findIndex((s) => s.key === status);
  if (idx >= 0) return idx;
  return 0;
}

interface V4OrderTrackingModalProps {
  order: Order | null;
  citizen: Profile | null;
  onClose: () => void;
}

export const V4OrderTrackingModal: React.FC<V4OrderTrackingModalProps> = ({
  order,
  citizen,
  onClose,
}) => {
  const { showToast } = useToast();
  const [showRating, setShowRating] = useState(false);
  const [rateTarget, setRateTarget] = useState<'captain' | 'merchant'>('captain');
  const [stars, setStars] = useState(5);
  const [rateComment, setRateComment] = useState('');
  const [showComplaint, setShowComplaint] = useState(false);
  const [compCategory, setCompCategory] = useState<OrderComplaint['category']>('delay');
  const [compDesc, setCompDesc] = useState('');
  const [compPhoto, setCompPhoto] = useState('');
  const [busy, setBusy] = useState(false);

  if (!order) return null;

  const currentIdx = stageIndex(order.status);
  const isAssigned = Boolean(order.captainId);
  const isFinished = order.status === 'delivered' || order.status === 'completed';
  const waPhone = (order.captainPhone || '').replace(/[^\d]/g, '').replace(/^0/, '970');

  const handleSubmitRating = async () => {
    if (!citizen) return;
    const targetId = rateTarget === 'captain' ? order.captainId : order.merchantId;
    const targetName = rateTarget === 'captain' ? order.captainName || 'الكابتن' : order.merchantName || 'المتجر';
    if (!targetId) {
      showToast('لا توجد جهة مسندة للتقييم.', 'error');
      return;
    }
    setBusy(true);
    try {
      await submitOrderRating({
        order,
        citizen,
        targetType: rateTarget,
        targetId,
        targetName,
        stars,
        comment: rateComment,
      });
      setShowRating(false);
      setRateComment('');
      showToast('شكراً لتقييمك! تم حفظ رأيك بنجاح.', 'success');
    } catch (err) {
      showToast(extractFriendlyError(err), 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleComplaintPick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const url = await compressImageToDataUrl(file, 560, 0.6);
      setCompPhoto(url);
    } catch (err) {
      showToast(extractFriendlyError(err), 'error');
    }
  };

  const handleSubmitComplaint = async () => {
    if (!citizen) return;
    if (compDesc.trim().length < 5) {
      showToast('اكتب وصفاً واضحاً للشكوى (5 أحرف على الأقل).', 'error');
      return;
    }
    setBusy(true);
    try {
      await submitOrderComplaint({
        order,
        citizen,
        category: compCategory,
        description: compDesc,
        photoUrl: compPhoto || undefined,
      });
      setShowComplaint(false);
      setCompDesc('');
      setCompPhoto('');
      showToast('تم رفع الشكوى لإدارة مِرسال وسيتم الرد عليك.', 'success');
    } catch (err) {
      showToast(extractFriendlyError(err), 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      dir="rtl"
      className="fixed inset-0 z-[9940] flex items-end sm:items-center justify-center bg-[#070E1C]/78 backdrop-blur-md p-0 sm:p-4"
      onClick={(e) => e.target === e.currentTarget && onClose()}
    >
      <div className="w-full max-w-md max-h-[92vh] overflow-y-auto rounded-t-3xl sm:rounded-3xl bg-gradient-to-b from-[#10264B] to-[#081122] text-[#FAF8F3] border border-[#D4AF37]/40 p-5 space-y-4 shadow-2xl">
        <div className="flex items-center justify-between">
          <div>
            <p className="text-[11px] font-bold text-[#F5DE8A]">التتبع المباشر للطلب</p>
            <h2 className="text-lg font-black font-mono">{order.orderCode}</h2>
          </div>
          <button onClick={onClose} className="w-9 h-9 rounded-xl bg-white/10 flex items-center justify-center">
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Summary pill */}
        <div className="rounded-2xl bg-white/8 border border-white/10 p-3.5 flex items-center justify-between text-xs">
          <div>
            <p className="text-slate-300">الحالة الحالية</p>
            <p className="font-black text-[#FDBA74] mt-0.5">{ORDER_STATUS_LABELS[order.status] || order.status}</p>
          </div>
          <div className="text-left">
            <p className="text-slate-300">قيمة التوصيل</p>
            <p className="font-mono font-black text-[#F5DE8A] mt-0.5">{formatMoney(order.totalPrice)}</p>
          </div>
        </div>

        {/* Responsible Captain Card — Shown ONLY after captain assigned */}
        {isAssigned ? (
          <div className="rounded-2xl bg-gradient-to-l from-[#c2410c]/28 to-[#d4af37]/14 border border-[#d4af37]/45 p-4 space-y-3">
            <div className="flex items-center gap-3">
              <div className="w-12 h-12 rounded-2xl bg-[#c2410c] text-white flex items-center justify-center shrink-0">
                <Truck className="w-6 h-6" />
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-[10px] font-bold text-[#F5DE8A]">الشخص المسؤول عن توصيل طلبك</p>
                <p className="text-sm font-black truncate">{order.captainName || 'كابتن مِرسال'}</p>
                {order.captainPhone && (
                  <p className="text-xs font-mono text-slate-200" dir="ltr">{order.captainPhone}</p>
                )}
              </div>
              <ShieldCheck className="w-5 h-5 text-emerald-400 shrink-0" />
            </div>
            {order.captainPhone && (
              <div className="grid grid-cols-2 gap-2">
                <a
                  href={`tel:${order.captainPhone}`}
                  className="h-10 rounded-xl bg-white text-[#10264B] text-xs font-black inline-flex items-center justify-center gap-1.5"
                >
                  <Phone className="w-3.5 h-3.5" />
                  اتصال مباشر
                </a>
                <a
                  href={`https://wa.me/${waPhone}?text=${encodeURIComponent(`مرحباً كابتن ${order.captainName || ''}، أتابع طلبي رقم ${order.orderCode} عبر مِرسال.`)}`}
                  target="_blank"
                  rel="noreferrer"
                  className="h-10 rounded-xl bg-emerald-500 text-white text-xs font-black inline-flex items-center justify-center gap-1.5"
                >
                  <MessageCircle className="w-3.5 h-3.5" />
                  واتساب
                </a>
              </div>
            )}
          </div>
        ) : (
          <div className="rounded-2xl bg-white/6 border border-dashed border-white/20 p-3.5 text-center text-xs text-slate-300">
            <Package className="w-5 h-5 text-[#F5DE8A] mx-auto mb-1" />
            سيتم عرض اسم ورقم الكابتن فور قبول الطلب وتعيينه.
          </div>
        )}

        {/* 8 Animated Stages Timeline */}
        <div className="space-y-2">
          <p className="text-xs font-black text-[#F5DE8A]">مراحل تنفيذ الطلب</p>
          <div className="space-y-1.5">
            {TRACKING_STAGES.map((st, idx) => {
              const done = idx < currentIdx || order.status === 'completed';
              const active = idx === currentIdx && order.status !== 'cancelled';
              return (
                <div
                  key={st.key}
                  className={`flex items-center gap-3 rounded-xl px-3 py-2 text-xs transition ${
                    active
                      ? 'bg-[#c2410c]/28 border border-[#f59e0b]/60 text-white font-black'
                      : done
                        ? 'bg-emerald-500/12 text-emerald-200'
                        : 'bg-white/4 text-slate-300'
                  }`}
                >
                  <CheckCircle2
                    className={`w-4 h-4 shrink-0 ${
                      active ? 'text-[#FDBA74] animate-pulse' : done ? 'text-emerald-400' : 'text-slate-500'
                    }`}
                  />
                  <span className="flex-1">{st.label}</span>
                  <span className="text-[10px] font-mono opacity-60">{idx + 1}/8</span>
                </div>
              );
            })}
          </div>
        </div>

        <div className="text-[11px] text-slate-300 space-y-1 border-t border-white/10 pt-3">
          <p>نقطة الاستلام: <strong className="text-white">{order.pickupAddress}</strong></p>
          <p>نقطة التسليم: <strong className="text-white">{order.dropoffAddress}</strong></p>
          <p>آخر تحديث: <span className="font-mono">{formatDateTime(order.updatedAt)}</span></p>
        </div>

        {/* Post-delivery Rating & Complaint */}
        <div className="grid grid-cols-2 gap-2 pt-1">
          {isFinished && (order.captainId || order.merchantId) && (
            <button
              type="button"
              onClick={() => {
                setRateTarget(order.captainId ? 'captain' : 'merchant');
                setShowRating(true);
                setShowComplaint(false);
              }}
              className="h-10 rounded-xl gold-btn text-xs font-black inline-flex items-center justify-center gap-1.5"
            >
              <Star className="w-3.5 h-3.5" />
              تقييم الخدمة
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              setShowComplaint(true);
              setShowRating(false);
            }}
            className={`h-10 rounded-xl bg-rose-500/20 border border-rose-400/40 text-rose-200 text-xs font-black inline-flex items-center justify-center gap-1.5 ${
              isFinished && (order.captainId || order.merchantId) ? '' : 'col-span-2'
            }`}
          >
            <AlertTriangle className="w-3.5 h-3.5" />
            تقديم شكوى على الطلب
          </button>
        </div>

        {showRating && (
          <div className="rounded-2xl bg-white/8 border border-[#D4AF37]/35 p-3.5 space-y-2.5">
            <div className="flex gap-2">
              {order.captainId && (
                <button
                  type="button"
                  onClick={() => setRateTarget('captain')}
                  className={`flex-1 py-1.5 rounded-lg text-xs font-bold ${rateTarget === 'captain' ? 'bg-[#c2410c] text-white' : 'bg-white/10'}`}
                >
                  تقييم الكابتن
                </button>
              )}
              {order.merchantId && (
                <button
                  type="button"
                  onClick={() => setRateTarget('merchant')}
                  className={`flex-1 py-1.5 rounded-lg text-xs font-bold ${rateTarget === 'merchant' ? 'bg-[#c2410c] text-white' : 'bg-white/10'}`}
                >
                  تقييم المطعم/المتجر
                </button>
              )}
            </div>
            <div className="flex justify-center gap-2 py-1">
              {[1, 2, 3, 4, 5].map((n) => (
                <button key={n} type="button" onClick={() => setStars(n)} className="p-1">
                  <Star className={`w-7 h-7 ${n <= stars ? 'text-[#F5DE8A] fill-[#F5DE8A]' : 'text-slate-600'}`} />
                </button>
              ))}
            </div>
            <textarea
              value={rateComment}
              onChange={(e) => setRateComment(e.target.value)}
              rows={2}
              placeholder="ملاحظة اختيارية..."
              className="field-input text-xs"
            />
            <button disabled={busy} onClick={handleSubmitRating} className="w-full h-10 rounded-xl m-orange-btn text-xs font-black">
              إرسال التقييم
            </button>
          </div>
        )}

        {showComplaint && (
          <div className="rounded-2xl bg-white/8 border border-rose-400/35 p-3.5 space-y-2.5">
            <select
              value={compCategory}
              onChange={(e) => setCompCategory(e.target.value as OrderComplaint['category'])}
              className="field-input text-xs"
            >
              <option value="delay">تأخير في التوصيل</option>
              <option value="missing_item">نقص في الطلب</option>
              <option value="damage">تلف أو سوء تعامل</option>
              <option value="behavior">سلوك غير لائق</option>
              <option value="pricing">مشكلة في التسعير</option>
              <option value="other">أخرى</option>
            </select>
            <textarea
              value={compDesc}
              onChange={(e) => setCompDesc(e.target.value)}
              rows={3}
              placeholder="اشرح تفاصيل الشكوى..."
              className="field-input text-xs"
            />
            <input type="file" accept="image/*" onChange={handleComplaintPick} className="text-[11px] text-slate-300" />
            <button disabled={busy} onClick={handleSubmitComplaint} className="w-full h-10 rounded-xl bg-rose-500 text-white text-xs font-black">
              إرسال الشكوى للإدارة
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
