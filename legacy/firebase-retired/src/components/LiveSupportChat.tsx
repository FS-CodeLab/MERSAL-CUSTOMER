import React, { useEffect, useRef, useState } from 'react';
import {
  collection,
  limit,
  onSnapshot,
  orderBy,
  query,
  where,
} from 'firebase/firestore';
import {
  ArrowRight,
  Clock,
  Headphones,
  ImagePlus,
  MessageCircle,
  MessageSquarePlus,
  Phone,
  Send,
  X,
} from 'lucide-react';
import { db, extractFriendlyError } from '../lib/firebase';
import { formatDateTime } from '../lib/pricing';
import { compressImageToDataUrl } from '../lib/imageUtils';
import {
  createSupportConversation,
  markConversationReadByUser,
  sendSupportMessage,
} from '../services/mersalService';
import {
  Order,
  PlatformSettings,
  Profile,
  SupportConversation,
  SupportConversationCategory,
  SupportMessage,
} from '../types';
import { useToast } from '../context/ToastContext';
import { GenericStatusText } from './StatusText';

interface LiveSupportChatProps {
  profile: Profile | null;
  orders: Order[];
  settings: PlatformSettings;
}

const CATEGORY_LABELS: Record<SupportConversationCategory, string> = {
  order: 'طلب توصيل',
  wallet: 'المحفظة والشحن',
  refund: 'استرداد مبلغ',
  captain: 'الكابتن',
  merchant: 'المتجر / المطعم',
  complaint: 'شكوى',
  technical: 'مشكلة تقنية',
  general: 'استفسار عام',
};

export const LiveSupportChat: React.FC<LiveSupportChatProps> = ({
  profile,
  orders,
  settings,
}) => {
  const { showToast } = useToast();
  const [conversations, setConversations] = useState<SupportConversation[]>([]);
  const [activeConvId, setActiveConvId] = useState<string | null>(null);
  const [messages, setMessages] = useState<SupportMessage[]>([]);
  const [showNewForm, setShowNewForm] = useState(false);

  // New conversation form
  const [category, setCategory] = useState<SupportConversationCategory>('order');
  const [subject, setSubject] = useState('');
  const [orderCode, setOrderCode] = useState('');
  const [firstMessage, setFirstMessage] = useState('');
  const [draftImage, setDraftImage] = useState('');

  // Thread reply
  const [replyText, setReplyText] = useState('');
  const [replyImage, setReplyImage] = useState('');
  const [busy, setBusy] = useState(false);
  const endRef = useRef<HTMLDivElement>(null);

  const uid = profile?.uid;
  useEffect(() => {
    if (!uid) return;
    const unsub = onSnapshot(
      query(collection(db, 'support_conversations'), where('userId', '==', uid), limit(30)),
      (snap) => {
        const list = snap.docs
          .map((d) => d.data() as SupportConversation)
          .sort((a, b) => b.lastMessageAt.localeCompare(a.lastMessageAt));
        setConversations(list);
      },
      () => {},
    );
    return () => unsub();
  }, [uid]);

  const activeConv = conversations.find((c) => c.id === activeConvId) || null;

  useEffect(() => {
    if (!activeConvId) {
      setMessages([]);
      return;
    }
    markConversationReadByUser(activeConvId);
    const unsub = onSnapshot(
      query(
        collection(db, 'support_conversations', activeConvId, 'messages'),
        orderBy('createdAt', 'asc'),
        limit(120),
      ),
      (snap) => {
        setMessages(snap.docs.map((d) => d.data() as SupportMessage));
        setTimeout(() => endRef.current?.scrollIntoView({ behavior: 'smooth' }), 60);
      },
      () => {},
    );
    return () => unsub();
  }, [activeConvId]);

  const pickImage = async (
    e: React.ChangeEvent<HTMLInputElement>,
    setter: (v: string) => void,
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const compressed = await compressImageToDataUrl(file, 540, 0.6);
      setter(compressed);
    } catch (err) {
      showToast(extractFriendlyError(err), 'error');
    }
  };

  const handleStartConversation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile) return;
    if (!subject.trim() || (!firstMessage.trim() && !draftImage)) {
      showToast('يرجى إدخال عنوان المحادثة والرسالة.', 'error');
      return;
    }
    setBusy(true);
    try {
      const id = await createSupportConversation({
        profile,
        category,
        subject,
        firstMessage,
        orderCode: orderCode || undefined,
        imageUrl: draftImage || undefined,
      });
      setSubject('');
      setFirstMessage('');
      setOrderCode('');
      setDraftImage('');
      setShowNewForm(false);
      setActiveConvId(id);
      showToast('تم فتح محادثة مباشرة مع إدارة مِرسال.', 'success');
    } catch (err) {
      showToast(extractFriendlyError(err), 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleSendReply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile || !activeConv || (!replyText.trim() && !replyImage)) return;
    setBusy(true);
    try {
      await sendSupportMessage({
        conversation: activeConv,
        sender: profile,
        senderIsAdmin: false,
        text: replyText,
        imageUrl: replyImage || undefined,
      });
      setReplyText('');
      setReplyImage('');
    } catch (err) {
      showToast(extractFriendlyError(err), 'error');
    } finally {
      setBusy(false);
    }
  };

  const whatsappDigits = (settings.supportWhatsapp || '').replace(/[^\d]/g, '');
  const hasContactInfo =
    settings.showSupportContact !== false &&
    Boolean(settings.supportPhone || whatsappDigits || settings.supportWorkingHours);

  // Thread view
  if (activeConv) {
    return (
      <div className="space-y-3">
        <div className="m-card flex items-center justify-between gap-2 py-2.5">
          <div className="flex items-center gap-2 min-w-0">
            <button
              type="button"
              onClick={() => setActiveConvId(null)}
              className="p-1.5 rounded-xl m-surface-2 border"
              aria-label="رجوع"
            >
              <ArrowRight className="w-4 h-4" />
            </button>
            <div className="min-w-0">
              <p className="text-xs font-black truncate">{activeConv.subject}</p>
              <div className="flex items-center gap-2 text-[10px] m-muted">
                <span>{CATEGORY_LABELS[activeConv.category]}</span>
                {activeConv.orderCode && <span className="font-mono">#{activeConv.orderCode}</span>}
              </div>
            </div>
          </div>
          <GenericStatusText status={activeConv.status} variant="adaptive" />
        </div>

        <div className="m-card p-3 space-y-2.5 min-h-[300px] max-h-[420px] overflow-y-auto">
          {messages.length === 0 ? (
            <p className="text-xs m-muted text-center py-8">بداية المحادثة مع إدارة مِرسال...</p>
          ) : (
            messages.map((m) => {
              const mine = m.senderId === profile?.uid && m.senderRole !== 'admin';
              return (
                <div key={m.id} className={`flex ${mine ? 'justify-start' : 'justify-end'}`}>
                  <div
                    className={`max-w-[85%] rounded-2xl px-3 py-2 text-xs space-y-1.5 ${
                      mine
                        ? 'bg-[#0E1D39] text-[#FAF8F3] rounded-tr-sm'
                        : 'bg-amber-500/12 border border-[#DFC27E]/40 text-slate-900 dark:text-slate-100 rounded-tl-sm'
                    }`}
                  >
                    {!mine && (
                      <p className="text-[10px] font-black text-[#9F7C33] dark:text-[#F5DE8A]">
                        {m.senderName}
                      </p>
                    )}
                    {m.imageUrl && (
                      <img
                        src={m.imageUrl}
                        alt="مرفق"
                        className="rounded-xl max-h-44 object-cover border border-white/15"
                      />
                    )}
                    {m.text && <p className="leading-relaxed whitespace-pre-wrap">{m.text}</p>}
                    <p className={`text-[9px] font-mono ${mine ? 'text-slate-300' : 'm-muted'}`}>
                      {formatDateTime(m.createdAt)}
                    </p>
                  </div>
                </div>
              );
            })
          )}
          <div ref={endRef} />
        </div>

        {replyImage && (
          <div className="m-card p-2 flex items-center justify-between gap-2">
            <img src={replyImage} alt="معاينة" className="w-12 h-12 rounded-lg object-cover" />
            <button
              type="button"
              onClick={() => setReplyImage('')}
              className="text-xs text-rose-500 font-bold flex items-center gap-1"
            >
              <X className="w-3.5 h-3.5" /> إزالة
            </button>
          </div>
        )}

        <form onSubmit={handleSendReply} className="flex items-center gap-2">
          <label className="w-11 h-11 rounded-xl m-surface border flex items-center justify-center cursor-pointer shrink-0">
            <ImagePlus className="w-4 h-4 text-[#D4AF37]" />
            <input
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => pickImage(e, setReplyImage)}
            />
          </label>
          <input
            value={replyText}
            onChange={(e) => setReplyText(e.target.value)}
            className="m-input flex-1"
            placeholder="اكتب ردك للإدارة..."
            maxLength={1900}
          />
          <button
            type="submit"
            disabled={busy || (!replyText.trim() && !replyImage)}
            className="w-11 h-11 rounded-xl gold-btn flex items-center justify-center shrink-0 disabled:opacity-50"
            aria-label="إرسال"
          >
            <Send className="w-4 h-4" />
          </button>
        </form>
      </div>
    );
  }

  return (
    <div className="space-y-3.5">
      {/* Official Admin Contact Card (dynamic only — no fake numbers) */}
      {hasContactInfo && (
        <div className="m-promo-banner space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <div>
              <p className="text-[11px] font-extrabold text-[#F5DE8A]">
                {settings.supportContactName || 'إدارة مِرسال الرسمية'}
              </p>
              <p className="text-xs text-slate-200 leading-relaxed mt-0.5">
                {settings.supportWelcomeMsg || 'فريق الدعم جاهز لمساعدتك والرد على استفساراتك.'}
              </p>
            </div>
            <Headphones className="w-7 h-7 text-[#F5DE8A] shrink-0" />
          </div>
          {settings.supportWorkingHours && (
            <p className="text-[11px] text-slate-300 flex items-center gap-1.5">
              <Clock className="w-3.5 h-3.5 text-[#F5DE8A]" />
              {settings.supportWorkingHours}
            </p>
          )}
          <div className="flex flex-wrap gap-2">
            {settings.directCallEnabled !== false && settings.supportPhone && (
              <a
                href={`tel:${settings.supportPhone}`}
                className="px-3.5 py-2 rounded-xl bg-[#D4AF37] text-[#081122] text-xs font-black inline-flex items-center gap-1.5"
              >
                <Phone className="w-3.5 h-3.5" />
                اتصال: <span className="font-mono" dir="ltr">{settings.supportPhone}</span>
              </a>
            )}
            {settings.whatsappEnabled !== false && whatsappDigits && (
              <a
                href={`https://wa.me/${whatsappDigits}`}
                target="_blank"
                rel="noopener noreferrer"
                className="px-3.5 py-2 rounded-xl bg-emerald-600 text-white text-xs font-black inline-flex items-center gap-1.5"
              >
                <MessageCircle className="w-3.5 h-3.5" />
                واتساب مباشر
              </a>
            )}
          </div>
        </div>
      )}

      <div className="flex items-center justify-between px-0.5">
        <h2 className="text-base font-black">تواصل مباشر مع الإدارة</h2>
        <button
          type="button"
          onClick={() => setShowNewForm((v) => !v)}
          className="px-3 h-9 rounded-xl gold-btn text-xs font-black inline-flex items-center gap-1.5"
        >
          <MessageSquarePlus className="w-3.5 h-3.5" />
          {showNewForm ? 'إلغاء' : 'محادثة جديدة'}
        </button>
      </div>

      {showNewForm && (
        <form onSubmit={handleStartConversation} className="m-card space-y-2.5 border-[#D4AF37]/50">
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="block text-[11px] font-extrabold mb-1">القسم</label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as SupportConversationCategory)}
                className="m-input text-xs"
              >
                {(Object.keys(CATEGORY_LABELS) as SupportConversationCategory[]).map((k) => (
                  <option key={k} value={k}>
                    {CATEGORY_LABELS[k]}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-extrabold mb-1">ربط بطلب (اختياري)</label>
              <select
                value={orderCode}
                onChange={(e) => setOrderCode(e.target.value)}
                className="m-input text-xs font-mono"
              >
                <option value="">بدون طلب</option>
                {orders.slice(0, 15).map((o) => (
                  <option key={o.id} value={o.orderCode}>
                    {o.orderCode}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <input
            value={subject}
            onChange={(e) => setSubject(e.target.value)}
            required
            className="m-input text-xs"
            placeholder="موضوع المحادثة..."
          />
          <textarea
            rows={3}
            value={firstMessage}
            onChange={(e) => setFirstMessage(e.target.value)}
            className="m-textarea text-xs"
            placeholder="اشرح استفسارك أو مشكلتك بالتفصيل..."
          />
          <div className="flex items-center justify-between gap-2">
            <label className="px-3 py-2 rounded-xl m-surface-2 border text-[11px] font-bold inline-flex items-center gap-1.5 cursor-pointer">
              <ImagePlus className="w-3.5 h-3.5 text-[#D4AF37]" />
              {draftImage ? 'تم إرفاق صورة' : 'إرفاق صورة (اختياري)'}
              <input
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => pickImage(e, setDraftImage)}
              />
            </label>
            <button
              type="submit"
              disabled={busy}
              className="px-5 h-10 rounded-xl gold-btn text-xs font-black"
            >
              {busy ? 'جارٍ الفتح...' : 'بدء المحادثة'}
            </button>
          </div>
        </form>
      )}

      {conversations.length === 0 ? (
        <div className="m-card text-center py-8 space-y-2">
          <Headphones className="w-9 h-9 mx-auto text-[#D4AF37]" />
          <p className="text-sm font-black">لا توجد محادثات سابقة مع الإدارة</p>
          <p className="text-xs m-muted leading-relaxed">
            افتح محادثة مباشرة في أي وقت وسيتم الرد عليك فوراً داخل التطبيق.
          </p>
        </div>
      ) : (
        <div className="space-y-2">
          {conversations.map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={() => setActiveConvId(c.id)}
              className="w-full m-card text-right flex items-center justify-between gap-3 hover:border-[#D4AF37]/60"
            >
              <div className="min-w-0 space-y-0.5">
                <div className="flex items-center gap-2">
                  <p className="text-sm font-black truncate">{c.subject}</p>
                  {c.unreadByUser > 0 && (
                    <span className="px-2 py-0.5 rounded-full bg-rose-500 text-white text-[10px] font-black tabular-nums">
                      {c.unreadByUser}
                    </span>
                  )}
                </div>
                <p className="text-xs m-muted truncate">{c.lastMessageText || '—'}</p>
                <p className="text-[10px] m-muted font-mono">
                  {CATEGORY_LABELS[c.category]} · {formatDateTime(c.lastMessageAt)}
                </p>
              </div>
              <div className="shrink-0">
                <GenericStatusText status={c.status} variant="adaptive" />
              </div>
            </button>
          ))}
        </div>
      )}
    </div>
  );
};
