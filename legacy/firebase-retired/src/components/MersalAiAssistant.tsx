import React, { useEffect, useRef, useState } from 'react';
import { Bot, Headphones, MessageCircle, Phone, Send, Sparkles, X } from 'lucide-react';
import { auth } from '../lib/firebase';
import { Order, PlatformSettings, Profile, Wallet } from '../types';
import { ORDER_STATUS_LABELS } from '../lib/pricing';

interface AiMsg {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  isError?: boolean;
}

interface MersalAiAssistantProps {
  profile: Profile | null;
  wallet: Wallet | null;
  orders: Order[];
  settings: PlatformSettings;
  openTicketsCount?: number;
  onOpenLiveChat: () => void;
  open?: boolean;
  onOpenChange?: (next: boolean) => void;
  hideFloatingTrigger?: boolean;
}

const QUICK_PROMPTS = [
  'أين طلبي الحالي؟',
  'كم رصيد محفظتي المتاح؟',
  'كيف يمكنني إلغاء الطلب؟',
  'كيف أشحن محفظتي؟',
];

export const MersalAiAssistant: React.FC<MersalAiAssistantProps> = ({
  profile,
  wallet,
  orders,
  settings,
  openTicketsCount = 0,
  onOpenLiveChat,
  open: controlledOpen,
  onOpenChange,
  hideFloatingTrigger,
}) => {
  const [internalOpen, setInternalOpen] = useState(false);
  const open = controlledOpen !== undefined ? controlledOpen : internalOpen;
  const setOpen = (next: boolean) => {
    if (controlledOpen === undefined) setInternalOpen(next);
    onOpenChange?.(next);
  };
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [messages, setMessages] = useState<AiMsg[]>([
    {
      id: 'welcome',
      role: 'assistant',
      text: 'أهلاً بك في مساعد مِرسال الذكي. أستطيع مساعدتك في متابعة طلباتك الحالية، معرفة رصيد محفظتك، وشرح سياسات الإلغاء والشحن.',
    },
  ]);
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (open) endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, open]);

  const sendMessage = async (rawText?: string) => {
    const text = (rawText ?? input).trim();
    if (!text || sending) return;

    const userMsg: AiMsg = { id: `u_${Date.now()}`, role: 'user', text };
    setMessages((prev) => [...prev, userMsg]);
    setInput('');
    setSending(true);

    try {
      const token = await auth.currentUser?.getIdToken();
      if (!token) {
        throw new Error('يرجى تسجيل الدخول لاستخدام المساعد الذكي.');
      }

      const historyPayload = messages
        .filter((m) => m.id !== 'welcome' && !m.isError)
        .slice(-8)
        .map((m) => ({ role: m.role, text: m.text }));

      const contextPayload = {
        userName: profile?.fullName || '',
        walletBalance: Number(wallet?.balance ?? 0),
        reservedBalance: Number(wallet?.reservedBalance ?? 0),
        openTicketsCount,
        minDeliveryFee: settings.minDeliveryFee,
        supportPhone: settings.supportPhone || '',
        supportWorkingHours: settings.supportWorkingHours || '',
        recentOrders: orders.slice(0, 8).map((o) => ({
          orderCode: o.orderCode,
          status: ORDER_STATUS_LABELS[o.status] || o.status,
          paymentMethod: o.paymentMethod,
          paymentStatus: o.paymentStatus,
          totalPrice: o.totalPrice,
          zoneName: o.zoneName,
          pickupAddress: o.pickupAddress.slice(0, 120),
          dropoffAddress: o.dropoffAddress.slice(0, 120),
          ...(o.captainName ? { captainName: o.captainName } : {}),
        })),
      };

      const resp = await fetch('/api/ai/assistant', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          message: text,
          history: historyPayload,
          context: contextPayload,
        }),
      });

      const data = (await resp.json().catch(() => ({}))) as { reply?: string; error?: string };
      if (!resp.ok || !data.reply) {
        throw new Error(data.error || 'تعذّر الحصول على رد حالياً.');
      }

      setMessages((prev) => [
        ...prev,
        { id: `a_${Date.now()}`, role: 'assistant', text: data.reply || '' },
      ]);
    } catch (err) {
      setMessages((prev) => [
        ...prev,
        {
          id: `e_${Date.now()}`,
          role: 'assistant',
          text: err instanceof Error ? err.message : 'تعذّر الاتصال بالمساعد حالياً.',
          isError: true,
        },
      ]);
    } finally {
      setSending(false);
    }
  };

  const whatsappDigits = (settings.supportWhatsapp || '').replace(/[^\d]/g, '');

  return (
    <>
      {!open && !hideFloatingTrigger && (
        <button
          type="button"
          onClick={() => setOpen(true)}
          aria-label="مساعد مِرسال الذكي"
          className="fixed left-4 bottom-24 z-40 flex items-center gap-2 rounded-full bg-[#0E1D39] border border-[#DFC27E]/60 px-4 py-2.5 text-[#F5DE8A] shadow-xl hover:bg-[#13284F] active:scale-95 transition"
        >
          <Sparkles className="w-4 h-4" />
          <span className="text-xs font-extrabold whitespace-nowrap">مساعد مِرسال</span>
        </button>
      )}

      {open && (
        <div
          className="fixed inset-x-3 bottom-20 sm:inset-x-auto sm:left-5 sm:bottom-6 sm:w-[390px] z-50 rounded-3xl overflow-hidden bg-white dark:bg-[#0B1730] border border-[#DFC27E]/40 shadow-2xl flex flex-col max-h-[75vh]"
          dir="rtl"
        >
          {/* Header */}
          <div className="bg-[#0B1730] text-[#FAF8F3] px-4 py-3.5 flex items-center justify-between border-b border-[#DFC27E]/25">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-2xl bg-[#DFC27E]/15 border border-[#DFC27E]/40 flex items-center justify-center text-[#F5DE8A]">
                <Bot className="w-5 h-5" />
              </div>
              <div>
                <p className="text-sm font-extrabold text-[#F5DE8A]">مساعد مِرسال الذكي</p>
                <p className="text-[11px] text-slate-300">إرشاد فوري مبني على بيانات حسابك</p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="p-1.5 rounded-xl text-slate-300 hover:bg-white/10"
              aria-label="إغلاق المساعد"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Messages */}
          <div className="flex-1 overflow-y-auto p-3.5 space-y-2.5 bg-slate-50 dark:bg-[#081122]">
            {messages.map((m) => (
              <div
                key={m.id}
                className={`flex ${m.role === 'user' ? 'justify-start' : 'justify-end'}`}
              >
                <div
                  className={`max-w-[85%] rounded-2xl px-3.5 py-2.5 text-xs leading-relaxed whitespace-pre-wrap ${
                    m.role === 'user'
                      ? 'bg-[#0E1D39] text-[#FAF8F3] rounded-tr-sm'
                      : m.isError
                        ? 'bg-rose-50 dark:bg-rose-500/15 border border-rose-200 dark:border-rose-500/30 text-rose-700 dark:text-rose-200 rounded-tl-sm'
                        : 'bg-white dark:bg-white/10 border border-slate-200 dark:border-white/10 text-slate-800 dark:text-slate-100 rounded-tl-sm'
                  }`}
                >
                  {m.text}
                </div>
              </div>
            ))}
            {sending && (
              <div className="flex justify-end">
                <div className="bg-white dark:bg-white/10 border border-slate-200 dark:border-white/10 rounded-2xl px-3.5 py-2 text-xs text-slate-500 dark:text-slate-300">
                  جارٍ تجهيز الرد...
                </div>
              </div>
            )}
            <div ref={endRef} />
          </div>

          {/* Quick Chips */}
          <div className="px-3 pt-2 pb-1.5 flex gap-1.5 overflow-x-auto bg-white dark:bg-[#0B1730] border-t border-slate-200 dark:border-white/10">
            {QUICK_PROMPTS.map((q) => (
              <button
                key={q}
                type="button"
                disabled={sending}
                onClick={() => sendMessage(q)}
                className="shrink-0 rounded-full border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-white/5 px-3 py-1 text-[11px] font-bold text-slate-700 dark:text-[#DFC27E] hover:border-[#DFC27E]/60"
              >
                {q}
              </button>
            ))}
          </div>

          {/* Handoff Bar */}
          <div className="px-3 py-1.5 flex items-center justify-between gap-2 bg-slate-50 dark:bg-white/5 border-t border-slate-200 dark:border-white/10">
            <button
              type="button"
              onClick={() => {
                setOpen(false);
                onOpenLiveChat();
              }}
              className="flex-1 flex items-center justify-center gap-1.5 py-1.5 rounded-xl bg-amber-500/15 text-[#9F7C33] dark:text-[#F5DE8A] text-[11px] font-bold"
            >
              <Headphones className="w-3.5 h-3.5" />
              تواصل مع الإدارة
            </button>
            {settings.showSupportContact !== false && settings.directCallEnabled !== false && settings.supportPhone && (
              <a
                href={`tel:${settings.supportPhone}`}
                className="p-1.5 rounded-xl border border-slate-200 dark:border-white/15 text-slate-700 dark:text-slate-200"
                title="اتصال مباشر"
              >
                <Phone className="w-3.5 h-3.5" />
              </a>
            )}
            {settings.showSupportContact !== false && settings.whatsappEnabled !== false && whatsappDigits && (
              <a
                href={`https://wa.me/${whatsappDigits}`}
                target="_blank"
                rel="noopener noreferrer"
                className="p-1.5 rounded-xl border border-emerald-300 dark:border-emerald-500/40 text-emerald-700 dark:text-emerald-300"
                title="واتساب"
              >
                <MessageCircle className="w-3.5 h-3.5" />
              </a>
            )}
          </div>

          {/* Input */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              sendMessage();
            }}
            className="p-2.5 flex items-center gap-2 bg-white dark:bg-[#0B1730] border-t border-slate-200 dark:border-white/10"
          >
            <input
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="اكتب سؤالك هنا..."
              className="flex-1 rounded-xl border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-white/5 px-3 py-2 text-xs text-slate-900 dark:text-white focus:outline-none focus:border-[#DFC27E]"
              maxLength={1200}
            />
            <button
              type="submit"
              disabled={sending || !input.trim()}
              className="w-9 h-9 rounded-xl bg-[#DFC27E] text-[#081122] flex items-center justify-center disabled:opacity-50"
              aria-label="إرسال"
            >
              <Send className="w-4 h-4" />
            </button>
          </form>
        </div>
      )}
    </>
  );
};
