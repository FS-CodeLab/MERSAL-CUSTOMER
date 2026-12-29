import React, { useState } from 'react';
import { AlertTriangle, Copy, MessageCircle, Phone, Send, X } from 'lucide-react';
import { ContactAttempt, Order, Profile } from '../types';
import { logContactAttempt } from '../services/v12toV16Service';
import { useToast } from '../context/ToastContext';

const SMART_TEMPLATES = [
  'مرحباً، أنا كابتن مِرسال المكلّف بتوصيل طلبك. أنا في طريقي إليك الآن.',
  'مرحباً، وصلت إلى موقع التسليم، يرجى الرد على الاتصال لاستلام الطلب.',
  'حاولت الاتصال بك بخصوص طلبك ولم أتمكن من الوصول، يرجى معاودة الاتصال.',
];

export function markInstantCallShown(orderId: string): void {
  try {
    localStorage.setItem(`mersal_instant_call_shown_${orderId}`, '1');
  } catch {
    // ignore
  }
}

export function wasInstantCallShown(orderId: string): boolean {
  try {
    return localStorage.getItem(`mersal_instant_call_shown_${orderId}`) === '1';
  } catch {
    return false;
  }
}

export const CaptainInstantCallModal: React.FC<{
  order: Order | null;
  captain: Profile | null;
  onClose: () => void;
}> = ({ order, captain, onClose }) => {
  const { showToast } = useToast();
  const [busy, setBusy] = useState(false);

  if (!order || !captain) return null;

  const cleanPhone = (order.citizenPhone || '').trim();
  const waPhone = cleanPhone.replace(/[^\d]/g, '').replace(/^0/, '970');

  const log = async (channel: ContactAttempt['channel'], outcome: ContactAttempt['outcome'], note?: string) => {
    setBusy(true);
    try {
      await logContactAttempt({ order, captain, channel, outcome, note });
      showToast(
        outcome === 'escalated' ? 'تم إبلاغ الإدارة بعدم إمكانية التواصل.' : 'تم تسجيل محاولة التواصل.',
        outcome === 'escalated' ? 'info' : 'success',
      );
    } catch {
      // keep non-blocking
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      dir="rtl"
      className="fixed inset-0 z-[9950] flex items-center justify-center p-4 bg-[#070E1C]/82 backdrop-blur-md"
      onClick={(e) => e.target === e.currentTarget && onClose()}
    >
      <div className="w-full max-w-md rounded-3xl border border-[#D4AF37]/45 bg-gradient-to-b from-[#10264B] to-[#081122] p-5 text-[#FAF8F3] space-y-4 shadow-2xl">
        <div className="flex items-center justify-between">
          <div>
            <p className="text-[11px] font-black text-[#FDBA74]">تواصل فوري مع المواطن</p>
            <h2 className="text-lg font-black">طلب {order.orderCode}</h2>
          </div>
          <button onClick={onClose} className="w-9 h-9 rounded-xl bg-white/10 flex items-center justify-center">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="rounded-2xl bg-white/8 border border-white/12 p-3.5 text-xs space-y-1">
          <p>المواطن: <strong className="text-white">{order.citizenName}</strong></p>
          <p>رقم الهاتف: <strong className="font-mono text-[#F5DE8A]" dir="ltr">{cleanPhone || 'غير مضاف'}</strong></p>
          <p>العنوان: <strong className="text-slate-200">{order.dropoffAddress}</strong></p>
        </div>

        {cleanPhone && (
          <div className="grid grid-cols-3 gap-2">
            <a
              href={`tel:${cleanPhone}`}
              onClick={() => log('call', 'called')}
              className="h-11 rounded-xl m-orange-btn text-xs font-black inline-flex items-center justify-center gap-1"
            >
              <Phone className="w-3.5 h-3.5" />
              اتصال
            </a>
            <a
              href={`https://wa.me/${waPhone}?text=${encodeURIComponent(SMART_TEMPLATES[0])}`}
              target="_blank"
              rel="noreferrer"
              onClick={() => log('whatsapp', 'message_sent')}
              className="h-11 rounded-xl bg-emerald-500 text-white text-xs font-black inline-flex items-center justify-center gap-1"
            >
              <MessageCircle className="w-3.5 h-3.5" />
              واتساب
            </a>
            <button
              type="button"
              onClick={() => {
                navigator.clipboard?.writeText(cleanPhone).catch(() => {});
                showToast('تم نسخ رقم المواطن.', 'success');
              }}
              className="h-11 rounded-xl bg-white/10 border border-white/15 text-xs font-bold inline-flex items-center justify-center gap-1"
            >
              <Copy className="w-3.5 h-3.5" />
              نسخ
            </button>
          </div>
        )}

        <div className="space-y-1.5">
          <p className="text-[11px] font-bold text-[#F5DE8A]">رسائل عربية سريعة (واتساب):</p>
          {SMART_TEMPLATES.map((tpl, i) => (
            <button
              key={i}
              type="button"
              onClick={() => {
                if (cleanPhone) {
                  window.open(`https://wa.me/${waPhone}?text=${encodeURIComponent(tpl)}`, '_blank');
                } else {
                  navigator.clipboard?.writeText(tpl).catch(() => {});
                  showToast('تم نسخ الرسالة.', 'info');
                }
                log('template', 'message_sent', tpl.slice(0, 80));
              }}
              className="w-full text-right rounded-xl bg-white/6 hover:bg-white/12 border border-white/10 p-2.5 text-[11px] text-slate-200 flex items-center justify-between gap-2"
            >
              <span>{tpl}</span>
              <Send className="w-3.5 h-3.5 text-[#FDBA74] shrink-0" />
            </button>
          ))}
        </div>

        <div className="grid grid-cols-3 gap-1.5 text-[10px] font-bold">
          <button disabled={busy} onClick={() => log('call', 'no_answer')} className="py-2 rounded-xl bg-amber-500/15 border border-amber-400/30 text-amber-200">
            لا يوجد رد
          </button>
          <button disabled={busy} onClick={() => log('call', 'busy')} className="py-2 rounded-xl bg-white/10 border border-white/15 text-slate-200">
            مشغول
          </button>
          <button disabled={busy} onClick={() => log('admin_escalation', 'escalated', 'تعذّر الوصول للمواطن')} className="py-2 rounded-xl bg-rose-500/20 border border-rose-400/40 text-rose-200 inline-flex items-center justify-center gap-1">
            <AlertTriangle className="w-3 h-3" />
            إبلاغ الإدارة
          </button>
        </div>
      </div>
    </div>
  );
};
