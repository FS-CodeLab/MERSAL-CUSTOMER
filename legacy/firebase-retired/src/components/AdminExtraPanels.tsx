import React, { useEffect, useRef, useState } from 'react';
import {
  collection,
  limit,
  onSnapshot,
  orderBy,
  query,
} from 'firebase/firestore';
import {
  Bot,
  CheckCircle2,
  CreditCard,
  Headphones,
  Phone,
  Plus,
  RotateCcw,
  Save,
  Send,
  Sparkles,
  Trash2,
  UserCheck,
  XCircle,
} from 'lucide-react';
import { auth, db, extractFriendlyError } from '../lib/firebase';
import { formatDateTime, formatMoney } from '../lib/pricing';
import {
  adminDeleteManualPaymentMethod,
  adminReviewCancellationRequest,
  adminSaveManualPaymentMethod,
  adminSaveSettings,
  adminUpdateSupportConversation,
  sendSupportMessage,
} from '../services/mersalService';
import {
  ManualPaymentMethod,
  OrderCancellationRequest,
  PlatformSettings,
  Profile,
  RefundRequest,
  SupportConversation,
  SupportConversationStatus,
  SupportMessage,
  Wallet,
} from '../types';
import { useToast } from '../context/ToastContext';
import { GenericStatusText } from './StatusText';
import { PAYMENT_ADAPTERS } from '../services/payments';

const CANNED_REPLIES = [
  'أهلاً بك، تم استلام رسالتك وجارٍ متابعة طلبك حالياً.',
  'تم التحقق من الطلب وتحديث حالته، يمكنك مراجعة تبويب طلباتي.',
  'يرجى تزويدنا برقم الطلب أو صورة واضحة للإيصال لنتمكن من مساعدتك بسرعة.',
  'تم تحويل ملاحظتك للقسم المالي وسيتم الرد عليك خلال وقت قصير.',
];

// ============================================================
// 1) Admin Live Support Chat Center (Real-time Firestore)
// ============================================================
export const AdminLiveChatCenter: React.FC<{ adminProfile: Profile }> = ({ adminProfile }) => {
  const { showToast } = useToast();
  const [conversations, setConversations] = useState<SupportConversation[]>([]);
  const [filter, setFilter] = useState<'all' | SupportConversationStatus>('all');
  const [activeId, setActiveId] = useState<string | null>(null);
  const [messages, setMessages] = useState<SupportMessage[]>([]);
  const [replyText, setReplyText] = useState('');
  const [noteDraft, setNoteDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const unsub = onSnapshot(
      query(collection(db, 'support_conversations'), limit(100)),
      (snap) => {
        const list = snap.docs
          .map((d) => d.data() as SupportConversation)
          .sort((a, b) => b.lastMessageAt.localeCompare(a.lastMessageAt));
        setConversations(list);
      },
      () => {},
    );
    return () => unsub();
  }, []);

  const activeConv = conversations.find((c) => c.id === activeId) || null;

  useEffect(() => {
    if (!activeId) {
      setMessages([]);
      return;
    }
    const found = conversations.find((c) => c.id === activeId);
    if (found) {
      setNoteDraft(found.internalNote || '');
      if (found.unreadByAdmin > 0) {
        adminUpdateSupportConversation(activeId, { unreadByAdmin: 0 }).catch(() => {});
      }
    }
    const unsub = onSnapshot(
      query(
        collection(db, 'support_conversations', activeId, 'messages'),
        orderBy('createdAt', 'asc'),
        limit(150),
      ),
      (snap) => {
        setMessages(snap.docs.map((d) => d.data() as SupportMessage));
        setTimeout(() => endRef.current?.scrollIntoView({ behavior: 'smooth' }), 60);
      },
      () => {},
    );
    return () => unsub();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeId]);

  const filtered = conversations.filter((c) => (filter === 'all' ? true : c.status === filter));

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeConv || !replyText.trim()) return;
    setBusy(true);
    try {
      await sendSupportMessage({
        conversation: activeConv,
        sender: adminProfile,
        senderIsAdmin: true,
        text: replyText,
      });
      setReplyText('');
    } catch (err) {
      showToast(extractFriendlyError(err), 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleStatusChange = async (status: SupportConversationStatus) => {
    if (!activeConv) return;
    try {
      await adminUpdateSupportConversation(activeConv.id, { status });
      showToast('تم تحديث حالة المحادثة.', 'success');
    } catch (err) {
      showToast(extractFriendlyError(err), 'error');
    }
  };

  const handleAssignToMe = async () => {
    if (!activeConv) return;
    try {
      await adminUpdateSupportConversation(activeConv.id, {
        assignedAdminId: adminProfile.uid,
        assignedAdminName: adminProfile.fullName,
        status: 'assigned',
      });
      showToast('تم إسناد المحادثة إليك.', 'success');
    } catch (err) {
      showToast(extractFriendlyError(err), 'error');
    }
  };

  const handleSaveNote = async () => {
    if (!activeConv) return;
    try {
      await adminUpdateSupportConversation(activeConv.id, { internalNote: noteDraft.slice(0, 990) });
      showToast('تم حفظ الملاحظة الداخلية.', 'success');
    } catch (err) {
      showToast(extractFriendlyError(err), 'error');
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Headphones className="w-5 h-5 text-[#D4AF37]" />
          <h2 className="text-lg font-black">مركز المحادثات المباشرة مع العملاء</h2>
        </div>
        <div className="flex gap-1.5 flex-wrap">
          {(['all', 'open', 'assigned', 'waiting', 'resolved', 'closed'] as const).map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => setFilter(s)}
              className={`m-chip text-[11px] py-1 px-2.5 ${filter === s ? 'm-chip-active' : ''}`}
            >
              {s === 'all' ? 'الكل' : s === 'open' ? 'مفتوحة' : s === 'assigned' ? 'معيّنة' : s === 'waiting' ? 'انتظار' : s === 'resolved' ? 'محلولة' : 'مغلقة'}
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* Conversations Inbox */}
        <div className="m-card space-y-2 max-h-[600px] overflow-y-auto">
          {filtered.length === 0 ? (
            <p className="text-xs m-muted text-center py-8">لا توجد محادثات مطابقة حالياً.</p>
          ) : (
            filtered.map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => setActiveId(c.id)}
                className={`w-full text-right rounded-xl p-3 border transition ${
                  activeId === c.id
                    ? 'border-[#D4AF37] bg-amber-500/10'
                    : 'border-[var(--m-border)] m-surface-2 hover:border-[#D4AF37]/50'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs font-black truncate">{c.userName}</p>
                  {c.unreadByAdmin > 0 && (
                    <span className="px-2 py-0.5 rounded-full bg-rose-500 text-white text-[10px] font-black">
                      {c.unreadByAdmin}
                    </span>
                  )}
                </div>
                <p className="text-xs font-bold truncate mt-0.5">{c.subject}</p>
                <p className="text-[11px] m-muted truncate">{c.lastMessageText || '—'}</p>
                <div className="flex items-center justify-between text-[10px] m-muted mt-1.5">
                  <span className="font-mono">{formatDateTime(c.lastMessageAt)}</span>
                  <GenericStatusText status={c.status} variant="adaptive" />
                </div>
              </button>
            ))
          )}
        </div>

        {/* Thread & Controls */}
        <div className="lg:col-span-2 m-card flex flex-col gap-3 min-h-[460px]">
          {!activeConv ? (
            <div className="flex-1 flex flex-col items-center justify-center text-center py-12 space-y-2">
              <Headphones className="w-10 h-10 text-[#D4AF37]" />
              <p className="text-sm font-black">اختر محادثة من القائمة لبدء الرد المباشر</p>
            </div>
          ) : (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[var(--m-border)]">
                <div>
                  <p className="text-sm font-black">{activeConv.subject}</p>
                  <p className="text-[11px] m-muted">
                    {activeConv.userName} {activeConv.userPhone ? `· ${activeConv.userPhone}` : ''}{' '}
                    {activeConv.orderCode ? `· طلب #${activeConv.orderCode}` : ''}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={handleAssignToMe}
                    className="px-2.5 py-1.5 rounded-xl navy-btn text-[11px] font-bold inline-flex items-center gap-1"
                  >
                    <UserCheck className="w-3.5 h-3.5" /> تعيين لي
                  </button>
                  <select
                    value={activeConv.status}
                    onChange={(e) => handleStatusChange(e.target.value as SupportConversationStatus)}
                    className="m-input text-xs py-1.5 w-auto"
                  >
                    <option value="open">مفتوحة</option>
                    <option value="assigned">معيّنة</option>
                    <option value="waiting">بانتظار العميل</option>
                    <option value="resolved">تم الحل</option>
                    <option value="closed">مغلقة</option>
                  </select>
                </div>
              </div>

              <div className="flex-1 overflow-y-auto space-y-2.5 max-h-[340px] p-1">
                {messages.map((m) => {
                  const isAdm = m.senderRole === 'admin';
                  return (
                    <div key={m.id} className={`flex ${isAdm ? 'justify-start' : 'justify-end'}`}>
                      <div
                        className={`max-w-[82%] rounded-2xl px-3.5 py-2 text-xs space-y-1 ${
                          isAdm
                            ? 'bg-[#0B192C] text-[#FAF8F3]'
                            : 'm-surface-2 border border-[var(--m-border)]'
                        }`}
                      >
                        <p className="text-[10px] font-black text-[#D4AF37]">{m.senderName}</p>
                        {m.imageUrl && (
                          <img src={m.imageUrl} alt="مرفق" className="rounded-xl max-h-48 object-cover" />
                        )}
                        {m.text && <p className="leading-relaxed whitespace-pre-wrap">{m.text}</p>}
                        <p className="text-[9px] font-mono opacity-70">{formatDateTime(m.createdAt)}</p>
                      </div>
                    </div>
                  );
                })}
                <div ref={endRef} />
              </div>

              {/* Canned replies */}
              <div className="flex gap-1.5 overflow-x-auto pb-1">
                {CANNED_REPLIES.map((txt) => (
                  <button
                    key={txt}
                    type="button"
                    onClick={() => setReplyText(txt)}
                    className="shrink-0 rounded-full border border-[var(--m-border)] m-surface-2 px-3 py-1 text-[10px] font-bold hover:border-[#D4AF37]"
                  >
                    {txt.slice(0, 32)}...
                  </button>
                ))}
              </div>

              <form onSubmit={handleSend} className="flex gap-2">
                <input
                  value={replyText}
                  onChange={(e) => setReplyText(e.target.value)}
                  className="m-input flex-1 text-xs"
                  placeholder="اكتب رد الإدارة للعميل..."
                />
                <button disabled={busy || !replyText.trim()} className="px-4 rounded-xl gold-btn text-xs font-black inline-flex items-center gap-1.5">
                  <Send className="w-3.5 h-3.5" /> إرسال
                </button>
              </form>

              {/* Internal admin note */}
              <div className="pt-2 border-t border-[var(--m-border)] flex items-center gap-2">
                <input
                  value={noteDraft}
                  onChange={(e) => setNoteDraft(e.target.value)}
                  className="m-input flex-1 text-xs"
                  placeholder="ملاحظة داخلية خاصة بالإدارة فقط (لا تظهر للعميل)..."
                />
                <button
                  type="button"
                  onClick={handleSaveNote}
                  className="px-3 h-10 rounded-xl m-surface-2 border text-xs font-bold inline-flex items-center gap-1"
                >
                  <Save className="w-3.5 h-3.5" /> حفظ
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};

// ============================================================
// 2) Manual Payment Methods + Official Admin Contact + Providers
// ============================================================
export const AdminManualPaymentsAndContactPanel: React.FC<{
  methods: ManualPaymentMethod[];
  settingsDraft: PlatformSettings;
  setSettingsDraft: React.Dispatch<React.SetStateAction<PlatformSettings>>;
  onRefresh: () => Promise<void>;
  refreshPublicConfig: () => Promise<void>;
}> = ({ methods, settingsDraft, setSettingsDraft, onRefresh, refreshPublicConfig }) => {
  const { showToast, confirmAction } = useToast();
  const [busy, setBusy] = useState(false);

  const [editingId, setEditingId] = useState('');
  const [name, setName] = useState('');
  const [beneficiaryName, setBeneficiaryName] = useState('');
  const [accountNumber, setAccountNumber] = useState('');
  const [providerOrBank, setProviderOrBank] = useState('بنك فلسطين');
  const [instructions, setInstructions] = useState('');
  const [minAmount, setMinAmount] = useState('10');
  const [maxAmount, setMaxAmount] = useState('5000');
  const [sortOrder, setSortOrder] = useState('1');
  const [isActive, setIsActive] = useState(true);

  const resetForm = () => {
    setEditingId('');
    setName('');
    setBeneficiaryName('');
    setAccountNumber('');
    setProviderOrBank('بنك فلسطين');
    setInstructions('');
    setMinAmount('10');
    setMaxAmount('5000');
    setSortOrder(String(methods.length + 1));
    setIsActive(true);
  };

  const handleSaveMethod = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await adminSaveManualPaymentMethod({
        id: editingId,
        name,
        beneficiaryName,
        accountNumber,
        providerOrBank,
        instructions,
        minAmount: Number(minAmount) || 0,
        maxAmount: Number(maxAmount) || 5000,
        sortOrder: Number(sortOrder) || 0,
        isActive,
      });
      resetForm();
      await onRefresh();
      showToast('تم حفظ وسيلة الشحن اليدوي بنجاح.', 'success');
    } catch (err) {
      showToast(extractFriendlyError(err), 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteMethod = async (m: ManualPaymentMethod) => {
    const ok = await confirmAction({
      title: `حذف وسيلة الشحن: ${m.name}`,
      description: 'لن تظهر هذه الوسيلة للعملاء بعد الحذف.',
      confirmText: 'حذف',
      danger: true,
    });
    if (!ok) return;
    try {
      await adminDeleteManualPaymentMethod(m.id);
      await onRefresh();
      showToast('تم حذف الوسيلة.', 'success');
    } catch (err) {
      showToast(extractFriendlyError(err), 'error');
    }
  };

  const handleSaveContactSettings = async () => {
    setBusy(true);
    try {
      await adminSaveSettings(settingsDraft);
      await refreshPublicConfig();
      showToast('تم حفظ إعدادات التواصل الرسمي والدفع التلقائي.', 'success');
    } catch (err) {
      showToast(extractFriendlyError(err), 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Manual Payment Methods CRUD */}
      <div className="m-card space-y-4">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-base font-black flex items-center gap-2">
            <CreditCard className="w-5 h-5 text-[#D4AF37]" />
            إدارة طرق الشحن اليدوي (تتحكم الإدارة بكل حساب ظاهر للعملاء)
          </h2>
          {editingId && (
            <button type="button" onClick={resetForm} className="text-xs font-bold text-rose-500">
              إلغاء التعديل
            </button>
          )}
        </div>

        <form onSubmit={handleSaveMethod} className="grid grid-cols-1 md:grid-cols-3 gap-3 p-4 rounded-xl m-surface-2 border">
          <input value={name} onChange={(e) => setName(e.target.value)} required className="m-input text-xs" placeholder="اسم الوسيلة (مثال: تحويل بنك فلسطين)" />
          <input value={providerOrBank} onChange={(e) => setProviderOrBank(e.target.value)} required className="m-input text-xs" placeholder="المزود / البنك (Jawwal Pay / PalPay / بنك فلسطين)" />
          <input value={beneficiaryName} onChange={(e) => setBeneficiaryName(e.target.value)} required className="m-input text-xs" placeholder="اسم المستفيد الكامل" />
          <input value={accountNumber} onChange={(e) => setAccountNumber(e.target.value)} required className="m-input text-xs font-mono" dir="ltr" placeholder="رقم الحساب / المحفظة / IBAN" />
          <input type="number" min="0" value={minAmount} onChange={(e) => setMinAmount(e.target.value)} className="m-input text-xs tabular-nums" placeholder="الحد الأدنى (₪)" />
          <input type="number" min="1" value={maxAmount} onChange={(e) => setMaxAmount(e.target.value)} className="m-input text-xs tabular-nums" placeholder="الحد الأقصى (₪)" />
          <textarea value={instructions} onChange={(e) => setInstructions(e.target.value)} rows={2} className="m-textarea text-xs md:col-span-2" placeholder="تعليمات التحويل للعميل (تظهر قبل رفع الإيصال)..." />
          <div className="flex flex-col justify-between gap-2">
            <label className="flex items-center gap-2 text-xs font-bold">
              <input type="checkbox" checked={isActive} onChange={(e) => setIsActive(e.target.checked)} className="accent-[#D4AF37]" />
              مفعّلة وتظهر للمواطنين
            </label>
            <button disabled={busy} className="h-10 rounded-xl gold-btn text-xs font-black inline-flex items-center justify-center gap-1.5">
              <Plus className="w-4 h-4" /> {editingId ? 'تحديث الوسيلة' : 'إضافة وسيلة شحن'}
            </button>
          </div>
        </form>

        <div className="space-y-2">
          {methods.length === 0 ? (
            <p className="text-xs m-muted text-center py-5">لا توجد وسائل شحن مضافة بعد. أضف حساباً أعلاه ليظهر فوراً في محفظة العملاء.</p>
          ) : (
            methods.map((m) => (
              <div key={m.id} className="m-surface-2 border rounded-xl p-3 flex flex-wrap items-center justify-between gap-3 text-xs">
                <div>
                  <p className="font-black">
                    {m.name} <span className="m-muted font-bold">· {m.providerOrBank}</span>{' '}
                    <span className={m.isActive ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-500'}>
                      ({m.isActive ? 'مفعّلة' : 'موقوفة'})
                    </span>
                  </p>
                  <p className="font-mono m-muted" dir="ltr">
                    {m.accountNumber} — {m.beneficiaryName}
                  </p>
                  <p className="text-[11px] m-muted">الحد: {formatMoney(m.minAmount)} – {formatMoney(m.maxAmount)}</p>
                </div>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setEditingId(m.id);
                      setName(m.name);
                      setBeneficiaryName(m.beneficiaryName);
                      setAccountNumber(m.accountNumber);
                      setProviderOrBank(m.providerOrBank);
                      setInstructions(m.instructions);
                      setMinAmount(String(m.minAmount));
                      setMaxAmount(String(m.maxAmount));
                      setSortOrder(String(m.sortOrder));
                      setIsActive(m.isActive);
                    }}
                    className="px-3 py-1.5 rounded-lg navy-btn text-[11px] font-bold"
                  >
                    تعديل
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDeleteMethod(m)}
                    className="px-2.5 py-1.5 rounded-lg bg-rose-500/15 text-rose-600 dark:text-rose-400"
                    title="حذف"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      </div>

      {/* Official Admin Contact Center */}
      <div className="m-card space-y-4">
        <h2 className="text-base font-black flex items-center gap-2">
          <Phone className="w-5 h-5 text-[#D4AF37]" />
          رقم التواصل الرسمي للإدارة (لا تظهر أي أرقام للعميل حتى تضبطها هنا)
        </h2>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
          <div>
            <label className="block font-bold mb-1">اسم جهة التواصل</label>
            <input value={settingsDraft.supportContactName || ''} onChange={(e) => setSettingsDraft({ ...settingsDraft, supportContactName: e.target.value })} className="m-input" placeholder="إدارة مِرسال الرسمية" />
          </div>
          <div>
            <label className="block font-bold mb-1">ساعات العمل الرسمية</label>
            <input value={settingsDraft.supportWorkingHours || ''} onChange={(e) => setSettingsDraft({ ...settingsDraft, supportWorkingHours: e.target.value })} className="m-input" placeholder="يومياً 9:00 صباحاً – 11:00 مساءً" />
          </div>
          <div>
            <label className="block font-bold mb-1">رقم الهاتف الرسمي</label>
            <input value={settingsDraft.supportPhone || ''} onChange={(e) => setSettingsDraft({ ...settingsDraft, supportPhone: e.target.value })} className="m-input font-mono" dir="ltr" placeholder="059xxxxxxx" />
          </div>
          <div>
            <label className="block font-bold mb-1">رقم واتساب الرسمي (بصيغة دولية)</label>
            <input value={settingsDraft.supportWhatsapp || ''} onChange={(e) => setSettingsDraft({ ...settingsDraft, supportWhatsapp: e.target.value })} className="m-input font-mono" dir="ltr" placeholder="97059xxxxxxx" />
          </div>
          <div className="md:col-span-2">
            <label className="block font-bold mb-1">رسالة ترحيب التواصل</label>
            <input value={settingsDraft.supportWelcomeMsg || ''} onChange={(e) => setSettingsDraft({ ...settingsDraft, supportWelcomeMsg: e.target.value })} className="m-input" />
          </div>
          <label className="flex items-center gap-2 font-bold">
            <input type="checkbox" checked={settingsDraft.showSupportContact !== false} onChange={(e) => setSettingsDraft({ ...settingsDraft, showSupportContact: e.target.checked })} className="accent-[#D4AF37]" />
            إظهار بيانات التواصل للمواطنين
          </label>
          <label className="flex items-center gap-2 font-bold">
            <input type="checkbox" checked={settingsDraft.directCallEnabled !== false} onChange={(e) => setSettingsDraft({ ...settingsDraft, directCallEnabled: e.target.checked })} className="accent-[#D4AF37]" />
            تفعيل زر الاتصال المباشر
          </label>
          <label className="flex items-center gap-2 font-bold">
            <input type="checkbox" checked={settingsDraft.whatsappEnabled !== false} onChange={(e) => setSettingsDraft({ ...settingsDraft, whatsappEnabled: e.target.checked })} className="accent-[#D4AF37]" />
            تفعيل زر واتساب المباشر
          </label>
        </div>
        <button disabled={busy} onClick={handleSaveContactSettings} className="px-5 h-10 rounded-xl gold-btn text-xs font-black">
          {busy ? 'جارٍ الحفظ...' : 'حفظ إعدادات التواصل والدفع'}
        </button>
      </div>

      {/* External Provider Adapters Status (Honest) */}
      <div className="m-card space-y-3">
        <h3 className="text-sm font-black">حالة بوابات الدفع الخارجية (Palestine Payment Adapters)</h3>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3">
          {PAYMENT_ADAPTERS.map((p) => (
            <div key={p.provider} className="m-surface-2 border rounded-xl p-3.5 space-y-1.5 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="font-black">{p.nameAr}</span>
                <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-700 dark:text-amber-300">
                  {p.mode === 'awaiting_credentials' ? 'بانتظار المفاتيح' : p.mode === 'live_manual' ? 'مراجعة يدوية' : 'نشط'}
                </span>
              </div>
              <p className="text-[11px] font-bold text-[#9F7C33] dark:text-[#F5DE8A]">{p.statusLabel}</p>
              <p className="text-[11px] m-muted leading-relaxed">{p.description}</p>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};

// ============================================================
// 3) Refunds, Cancellation Requests & Auto-Payout Center
// ============================================================
export const AdminRefundsAndCancellationsPanel: React.FC<{
  adminProfile: Profile;
  wallets: Wallet[];
  refunds: RefundRequest[];
  cancellations: OrderCancellationRequest[];
  settingsDraft: PlatformSettings;
  setSettingsDraft: React.Dispatch<React.SetStateAction<PlatformSettings>>;
  onRefresh: () => Promise<void>;
  refreshPublicConfig: () => Promise<void>;
}> = ({ adminProfile, wallets, refunds, cancellations, settingsDraft, setSettingsDraft, onRefresh, refreshPublicConfig }) => {
  const { showToast } = useToast();
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);

  const companyBalance = wallets.find((w) => w.id === 'company')?.balance ?? 0;
  const totalDues = wallets.filter((w) => w.walletType === 'captain' || w.walletType === 'merchant').reduce((s, w) => s + w.balance, 0);
  const totalReserved = wallets.reduce((s, w) => s + (w.reservedBalance ?? 0), 0);

  const handleReviewCancel = async (reqItem: OrderCancellationRequest, decision: 'approved' | 'rejected') => {
    setBusy(true);
    try {
      await adminReviewCancellationRequest({
        reqItem,
        decision,
        reviewNote: notes[reqItem.id] || (decision === 'approved' ? 'تمت الموافقة على الإلغاء.' : 'تم رفض طلب الإلغاء.'),
        adminProfile,
      });
      await onRefresh();
      showToast(decision === 'approved' ? 'تم اعتماد الإلغاء وتنفيذ الاسترداد المستحق.' : 'تم رفض طلب الإلغاء.', 'success');
    } catch (err) {
      showToast(extractFriendlyError(err), 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleSavePayoutCfg = async () => {
    setBusy(true);
    try {
      await adminSaveSettings(settingsDraft);
      await refreshPublicConfig();
      showToast('تم حفظ إعدادات الصرف التلقائي والحد الأدنى.', 'success');
    } catch (err) {
      showToast(extractFriendlyError(err), 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* MERSAL PAYOUT CENTER */}
      <div className="m-card space-y-4">
        <h2 className="text-base font-black">مركز المدفوعات والصرف التلقائي (MERSAL Payout Center)</h2>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
          <div className="m-surface-2 border rounded-xl p-3.5">
            <p className="m-muted font-bold">إجمالي مستحقات الكباتن والتجار</p>
            <p className="text-xl font-black text-[#D4AF37] tabular-nums mt-1">{formatMoney(totalDues)}</p>
          </div>
          <div className="m-surface-2 border rounded-xl p-3.5">
            <p className="m-muted font-bold">إجمالي المبالغ المحجوزة للسحب</p>
            <p className="text-xl font-black text-sky-500 tabular-nums mt-1">{formatMoney(totalReserved)}</p>
          </div>
          <div className="m-surface-2 border rounded-xl p-3.5">
            <p className="m-muted font-bold">سيولة محفظة الشركة الرئيسية</p>
            <p className="text-xl font-black text-emerald-600 dark:text-emerald-400 tabular-nums mt-1">{formatMoney(companyBalance)}</p>
          </div>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 text-xs items-end">
          <label className="flex items-center gap-2 font-bold">
            <input type="checkbox" checked={Boolean(settingsDraft.autoPayoutDailyEnabled)} onChange={(e) => setSettingsDraft({ ...settingsDraft, autoPayoutDailyEnabled: e.target.checked })} className="accent-[#D4AF37]" />
            تحويل يومي تلقائي
          </label>
          <label className="flex items-center gap-2 font-bold">
            <input type="checkbox" checked={Boolean(settingsDraft.instantPayoutEnabled)} onChange={(e) => setSettingsDraft({ ...settingsDraft, instantPayoutEnabled: e.target.checked })} className="accent-[#D4AF37]" />
            تحويل فوري عند الطلب
          </label>
          <label className="flex items-center gap-2 font-bold">
            <input type="checkbox" checked={Boolean(settingsDraft.weeklyPayoutEnabled)} onChange={(e) => setSettingsDraft({ ...settingsDraft, weeklyPayoutEnabled: e.target.checked })} className="accent-[#D4AF37]" />
            تحويل أسبوعي
          </label>
          <div>
            <label className="block font-bold mb-1">الحد الأدنى للصرف التلقائي (₪)</label>
            <input type="number" min="0" value={settingsDraft.minAutoPayoutAmount ?? 100} onChange={(e) => setSettingsDraft({ ...settingsDraft, minAutoPayoutAmount: Number(e.target.value) })} className="m-input tabular-nums" />
          </div>
          <button disabled={busy} onClick={handleSavePayoutCfg} className="h-10 rounded-xl gold-btn text-xs font-black">
            حفظ الإعدادات
          </button>
        </div>
        <p className="text-[11px] m-muted">
          ملاحظة تشغيلية: التحويل التلقائي الخارجي الفعلي يتم تفعيله فور ربط مفاتيح API الرسمية لـ Jawwal Pay وPalPay وبنك فلسطين على الخادم؛ حالياً تُحجز المبالغ وتُراجع وتُصرف يدوياً بأمان عبر سجل القيد المزدوج.
        </p>
      </div>

      {/* Cancellation Requests Review */}
      <div className="m-card space-y-3">
        <h3 className="text-sm font-black">طلبات الإلغاء بعد القبول (تحتاج مراجعة الإدارة)</h3>
        {cancellations.length === 0 ? (
          <p className="text-xs m-muted py-4 text-center">لا توجد طلبات إلغاء معلقة حالياً.</p>
        ) : (
          <div className="space-y-2.5">
            {cancellations.map((c) => (
              <div key={c.id} className="m-surface-2 border rounded-xl p-3.5 space-y-2 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="font-black">
                      <span className="font-mono text-[#D4AF37]">{c.orderCode}</span> · {c.citizenName}
                    </p>
                    <p className="m-muted">{c.reason}</p>
                    <p className="text-[10px] m-muted font-mono">
                      {formatMoney(c.amount)} · {c.paymentMethod} ({c.paymentStatus}) · {formatDateTime(c.createdAt)}
                    </p>
                  </div>
                  <GenericStatusText status={c.status} variant="adaptive" />
                </div>
                {c.status === 'pending' && (
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <input
                      value={notes[c.id] || ''}
                      onChange={(e) => setNotes((p) => ({ ...p, [c.id]: e.target.value }))}
                      className="m-input flex-1 text-xs min-w-[180px]"
                      placeholder="قرار وملاحظة الإدارة..."
                    />
                    <button disabled={busy} onClick={() => handleReviewCancel(c, 'approved')} className="px-3 h-9 rounded-xl bg-emerald-600 text-white font-bold inline-flex items-center gap-1">
                      <CheckCircle2 className="w-3.5 h-3.5" /> موافقة واسترداد
                    </button>
                    <button disabled={busy} onClick={() => handleReviewCancel(c, 'rejected')} className="px-3 h-9 rounded-xl bg-rose-600 text-white font-bold inline-flex items-center gap-1">
                      <XCircle className="w-3.5 h-3.5" /> رفض
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Refund Ledger */}
      <div className="m-card space-y-3">
        <h3 className="text-sm font-black flex items-center gap-2">
          <RotateCcw className="w-4 h-4 text-[#D4AF37]" />
          سجل الاستردادات المالية الموثقة (Idempotency Protected)
        </h3>
        {refunds.length === 0 ? (
          <p className="text-xs m-muted py-4 text-center">لا توجد عمليات استرداد مسجلة بعد.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-right">
              <thead className="border-b border-[var(--m-border)] m-muted">
                <tr>
                  <th className="py-2 px-2">الطلب</th>
                  <th className="py-2 px-2">العميل</th>
                  <th className="py-2 px-2">المبلغ</th>
                  <th className="py-2 px-2">المصدر</th>
                  <th className="py-2 px-2">الحالة</th>
                  <th className="py-2 px-2">التاريخ</th>
                </tr>
              </thead>
              <tbody>
                {refunds.map((r) => (
                  <tr key={r.id} className="border-b border-[var(--m-border)] last:border-0">
                    <td className="py-2 px-2 font-mono font-bold text-[#D4AF37]">{r.orderCode}</td>
                    <td className="py-2 px-2">{r.citizenName}</td>
                    <td className="py-2 px-2 font-mono font-black tabular-nums">{formatMoney(r.amount)}</td>
                    <td className="py-2 px-2">{r.source}</td>
                    <td className="py-2 px-2"><GenericStatusText status={r.status} variant="adaptive" /></td>
                    <td className="py-2 px-2 font-mono text-[10px] m-muted">{formatDateTime(r.createdAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};

// ============================================================
// 4) Admin AI Intelligence Panel (Read-Only Executive Insights)
// ============================================================
export const AdminAiInsightsPanel: React.FC<{
  metrics: {
    totalOrders: number;
    activeOrders: number;
    completedOrders: number;
    cancelledOrders: number;
    pendingTopups: number;
    pendingWithdrawals: number;
    pendingCaptains: number;
    pendingMerchants: number;
    pendingRefunds: number;
    pendingCancellations: number;
    openSupportChats: number;
    totalVolume: number;
    companyBalance: number;
    totalWalletsBalance: number;
    totalReserved: number;
    captainsOnline: number;
    totalMerchants: number;
  };
}> = ({ metrics }) => {
  const [question, setQuestion] = useState('أعطني ملخصاً تنفيذياً سريعاً لحالة المنصة الآن وأهم 3 إجراءات ذات أولوية.');
  const [answer, setAnswer] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const runAnalysis = async (customQ?: string) => {
    const q = (customQ ?? question).trim();
    if (!q) return;
    setBusy(true);
    setError('');
    try {
      const token = await auth.currentUser?.getIdToken();
      if (!token) throw new Error('يلزم تسجيل الدخول بحساب الإدارة.');
      const resp = await fetch('/api/ai/admin-insights', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ question: q, metrics }),
      });
      const data = (await resp.json().catch(() => ({}))) as { reply?: string; error?: string };
      if (!resp.ok || !data.reply) {
        throw new Error(data.error || 'تعذّر توليد التحليل.');
      }
      setAnswer(data.reply);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'حدث خطأ.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="m-card space-y-3 border border-[#D4AF37]/40">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Bot className="w-5 h-5 text-[#D4AF37]" />
          <h3 className="text-sm font-black">تحليل الإدارة الذكي (للقراءة والتوصيات فقط)</h3>
        </div>
        <span className="text-[10px] m-muted font-bold">مبني على الأرقام الحقيقية فقط</span>
      </div>
      <div className="flex flex-wrap gap-1.5">
        {[
          'ملخص تنفيذي لأهم الأولويات اليوم',
          'تحليل السيولة والمستحقات المحجوزة',
          'حالة الدعم والشكاوى والموافقات المعلقة',
        ].map((p) => (
          <button
            key={p}
            type="button"
            disabled={busy}
            onClick={() => {
              setQuestion(p);
              runAnalysis(p);
            }}
            className="m-chip text-[11px] py-1 px-2.5"
          >
            <Sparkles className="w-3 h-3 inline ml-1 text-[#D4AF37]" />
            {p}
          </button>
        ))}
      </div>
      <div className="flex gap-2">
        <input
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          className="m-input flex-1 text-xs"
          placeholder="اسأل المحلل الذكي عن أداء المنصة..."
        />
        <button
          type="button"
          disabled={busy || !question.trim()}
          onClick={() => runAnalysis()}
          className="px-4 h-10 rounded-xl gold-btn text-xs font-black shrink-0"
        >
          {busy ? 'تحليل...' : 'تحليل الآن'}
        </button>
      </div>
      {error && (
        <p className="text-xs text-rose-600 dark:text-rose-300 bg-rose-500/10 border border-rose-500/30 rounded-xl p-3">
          {error}
        </p>
      )}
      {answer && (
        <div className="m-surface-2 border rounded-xl p-3.5 text-xs leading-relaxed whitespace-pre-wrap">
          {answer}
        </div>
      )}
    </div>
  );
};
