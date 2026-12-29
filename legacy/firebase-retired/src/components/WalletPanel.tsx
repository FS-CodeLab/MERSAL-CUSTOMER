import React, { useEffect, useState } from 'react';
import { collection, limit, onSnapshot, query, where } from 'firebase/firestore';
import { ArrowDownLeft, ArrowUpRight, Send, Wallet as WalletIcon } from 'lucide-react';
import { db, extractFriendlyError } from '../lib/firebase';
import { formatDateTime, formatMoney, makeId, WALLET_TX_LABELS } from '../lib/pricing';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import {
  createTopupRequest,
  createWithdrawalRequest,
  lookupRecipientByPhone,
  transferBetweenWallets,
} from '../services/mersalService';
import { TopupRequest, WalletTransaction, WithdrawalRequest } from '../types';
import { GenericStatusText } from './StatusText';

export const WalletPanel: React.FC = () => {
  const { profile, wallet, authReady, settings } = useAuth();
  const { showToast, confirmAction } = useToast();

  const [subTab, setSubTab] = useState<'ledger' | 'topup' | 'withdraw' | 'transfer'>('ledger');
  const [txs, setTxs] = useState<WalletTransaction[]>([]);
  const [topups, setTopups] = useState<TopupRequest[]>([]);
  const [withdrawals, setWithdrawals] = useState<WithdrawalRequest[]>([]);
  const [busy, setBusy] = useState(false);

  // Top-up form
  const [topAmount, setTopAmount] = useState('');
  const [topMethod, setTopMethod] = useState<'bank_transfer' | 'jawwal_pay' | 'palpay' | 'cash'>('bank_transfer');
  const [topRef, setTopRef] = useState('');
  const [topNote, setTopNote] = useState('');

  // Withdraw form
  const [wdAmount, setWdAmount] = useState('');
  const [wdMethod, setWdMethod] = useState<'jawwal_pay' | 'palpay' | 'bank_transfer' | 'cash'>('jawwal_pay');
  const [wdDetails, setWdDetails] = useState('');

  // Transfer form
  const [trPhone, setTrPhone] = useState('');
  const [trAmount, setTrAmount] = useState('');
  const [trNote, setTrNote] = useState('');
  const [recipient, setRecipient] = useState<{ uid: string; displayName: string; phone: string } | null>(null);
  const [lookingUp, setLookingUp] = useState(false);

  const uid = profile?.uid;
  useEffect(() => {
    if (!authReady || !uid) return;

    const u1 = onSnapshot(
      query(collection(db, 'wallet_transactions'), where('ownerId', '==', uid), limit(60)),
      (snap) => {
        setTxs(
          snap.docs
            .map((d) => d.data() as WalletTransaction)
            .sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
        );
      },
    );
    const u2 = onSnapshot(
      query(collection(db, 'topup_requests'), where('userId', '==', uid), limit(30)),
      (snap) => {
        setTopups(
          snap.docs
            .map((d) => d.data() as TopupRequest)
            .sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
        );
      },
    );
    const u3 = onSnapshot(
      query(collection(db, 'withdrawal_requests'), where('userId', '==', uid), limit(30)),
      (snap) => {
        setWithdrawals(
          snap.docs
            .map((d) => d.data() as WithdrawalRequest)
            .sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
        );
      },
    );

    return () => {
      u1();
      u2();
      u3();
    };
  }, [authReady, uid]);

  const handleTopup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile) return;
    const amt = Number(topAmount);
    if (!amt || amt < 1) {
      showToast('أدخل مبلغ شحن صحيحاً (1 ₪ على الأقل).', 'error');
      return;
    }
    if (topRef.trim().length < 2) {
      showToast('يرجى إدخال الرقم المرجعي أو رقم الإيصال.', 'error');
      return;
    }
    setBusy(true);
    try {
      await createTopupRequest(profile, amt, topMethod, topRef, topNote);
      setTopAmount('');
      setTopRef('');
      setTopNote('');
      showToast('تم إرسال طلب الشحن بنجاح وبانتظار مراجعة الإدارة.', 'success');
    } catch (err) {
      showToast(extractFriendlyError(err), 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleWithdraw = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile || !wallet) return;
    const amt = Number(wdAmount);
    if (!amt || amt < 1) {
      showToast('أدخل مبلغ سحب صحيحاً.', 'error');
      return;
    }
    if (amt > wallet.balance) {
      showToast('الرصيد المتاح لا يكفي لطلب السحب.', 'error');
      return;
    }
    if (wdDetails.trim().length < 4) {
      showToast('يرجى إدخال تفاصيل حساب الاستلام بوضوح.', 'error');
      return;
    }
    setBusy(true);
    try {
      await createWithdrawalRequest(profile, amt, wdMethod, wdDetails);
      setWdAmount('');
      setWdDetails('');
      showToast('تم تسجيل طلب السحب وسيتم مراجعته من الإدارة المالية.', 'success');
    } catch (err) {
      showToast(extractFriendlyError(err), 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleLookup = async () => {
    if (trPhone.trim().length < 6) {
      showToast('أدخل رقم هاتف المستفيد للتحقق.', 'error');
      return;
    }
    setLookingUp(true);
    setRecipient(null);
    try {
      const found = await lookupRecipientByPhone(trPhone);
      if (!found) {
        showToast('لم يتم العثور على مستخدم مسجل بهذا الرقم.', 'error');
      } else if (found.uid === profile?.uid) {
        showToast('لا يمكنك التحويل إلى نفس حسابك.', 'error');
      } else {
        setRecipient(found);
        showToast(`تم التحقق من اسم المستفيد: ${found.displayName}`, 'success');
      }
    } finally {
      setLookingUp(false);
    }
  };

  const handleTransfer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile || !recipient) {
      showToast('يرجى التحقق من رقم هاتف المستفيد أولاً.', 'error');
      return;
    }
    const amt = Number(trAmount);
    if (!amt || amt <= 0) {
      showToast('أدخل مبلغاً صحيحاً أكبر من صفر.', 'error');
      return;
    }
    const confirmed = await confirmAction({
      title: 'تأكيد التحويل الداخلي',
      description: `هل تؤكد تحويل مبلغ ${formatMoney(amt)} إلى «${recipient.displayName}» (${recipient.phone})؟`,
      confirmText: 'تنفيذ التحويل',
    });
    if (!confirmed) return;

    setBusy(true);
    try {
      const refCode = await transferBetweenWallets({
        sender: profile,
        recipientUid: recipient.uid,
        recipientName: recipient.displayName,
        amount: amt,
        note: trNote,
        idempotencyKey: makeId('trf'),
      });
      setTrAmount('');
      setTrNote('');
      setTrPhone('');
      setRecipient(null);
      showToast(`تم التحويل بنجاح · المرجع: ${refCode}`, 'success');
    } catch (err) {
      showToast(extractFriendlyError(err), 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Wallet Summary */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="glass-surface rounded-2xl p-6">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>الرصيد المتاح</span>
            <WalletIcon className="w-4 h-4 text-[#DFC27E]" />
          </div>
          <p className="mt-3 text-3xl font-bold gold-gradient-text tabular-nums">
            {formatMoney(wallet?.balance ?? 0)}
          </p>
          <p className="mt-1.5 text-xs text-slate-400">عملة المحفظة · شيكل إسرائيلي (ILS)</p>
        </div>

        <div className="glass-surface-subtle rounded-2xl p-6">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>إجمالي الإيداعات</span>
            <ArrowDownLeft className="w-4 h-4 text-emerald-400" />
          </div>
          <p className="mt-3 text-2xl font-bold text-[#FAF8F3] tabular-nums">
            {formatMoney(wallet?.totalCredited ?? 0)}
          </p>
          <p className="mt-1.5 text-xs text-slate-400">شحن وتحويلات وأرباح</p>
        </div>

        <div className="glass-surface-subtle rounded-2xl p-6">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>إجمالي المسحوبات والمدفوعات</span>
            <ArrowUpRight className="w-4 h-4 text-rose-400" />
          </div>
          <p className="mt-3 text-2xl font-bold text-[#FAF8F3] tabular-nums">
            {formatMoney(wallet?.totalDebited ?? 0)}
          </p>
          <p className="mt-1.5 text-xs text-slate-400">سداد طلبات وتحويلات وسحوبات</p>
        </div>
      </div>

      {/* Sub Tabs */}
      <div className="flex flex-wrap items-center gap-1 p-1 bg-[#0B162C] border border-white/8 rounded-xl w-fit">
        {[
          { id: 'ledger', label: 'سجل الحركات' },
          { id: 'topup', label: 'شحن الرصيد' },
          { id: 'withdraw', label: 'سحب الرصيد' },
          { id: 'transfer', label: 'تحويل لمستخدم' },
        ].map((t) => (
          <button
            key={t.id}
            onClick={() => setSubTab(t.id as typeof subTab)}
            className={`px-4 py-2 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
              subTab === t.id
                ? 'bg-[#C8A252]/20 text-[#F2DDA6]'
                : 'text-slate-300 hover:text-white'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* Ledger View */}
      {subTab === 'ledger' && (
        <div className="glass-surface rounded-2xl overflow-hidden">
          <div className="px-6 py-4 border-b border-white/8 flex items-center justify-between">
            <h3 className="text-base font-bold">دفتر الحركات المالية</h3>
            <span className="text-xs text-slate-400 tabular-nums">{txs.length} حركة</span>
          </div>
          {txs.length === 0 ? (
            <div className="p-10 text-center text-sm text-slate-400">لا توجد حركات مالية مسجلة حتى الآن.</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="text-xs text-slate-400 border-b border-white/8 bg-[#070E1C]/40">
                  <tr>
                    <th className="px-5 py-3 text-right font-medium">المرجع</th>
                    <th className="px-5 py-3 text-right font-medium">النوع</th>
                    <th className="px-5 py-3 text-right font-medium">البيان</th>
                    <th className="px-5 py-3 text-left font-medium">المبلغ</th>
                    <th className="px-5 py-3 text-left font-medium">الرصيد بعد</th>
                    <th className="px-5 py-3 text-right font-medium">التاريخ</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/6">
                  {txs.map((tx) => {
                    const isCredit = ['topup', 'transfer_in', 'order_earning', 'company_commission', 'merchant_payout'].includes(tx.type);
                    return (
                      <tr key={tx.id} className="hover:bg-white/[0.02]">
                        <td className="px-5 py-3 font-mono text-xs text-slate-300 tabular-nums whitespace-nowrap">{tx.referenceCode}</td>
                        <td className="px-5 py-3 whitespace-nowrap">{WALLET_TX_LABELS[tx.type]}</td>
                        <td className="px-5 py-3 text-slate-300 max-w-xs truncate">{tx.description}</td>
                        <td className={`px-5 py-3 text-left font-mono font-semibold tabular-nums whitespace-nowrap ${isCredit ? 'text-emerald-400' : 'text-rose-400'}`}>
                          {isCredit ? '+' : '-'}{formatMoney(tx.amount)}
                        </td>
                        <td className="px-5 py-3 text-left font-mono text-xs text-slate-300 tabular-nums whitespace-nowrap">
                          {formatMoney(tx.balanceAfter)}
                        </td>
                        <td className="px-5 py-3 text-xs text-slate-400 whitespace-nowrap">{formatDateTime(tx.createdAt)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Top-up View */}
      {subTab === 'topup' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <form onSubmit={handleTopup} className="glass-surface rounded-2xl p-6 space-y-4">
            <h3 className="text-base font-bold">طلب شحن رصيد المحفظة</h3>
            <p className="text-xs text-slate-400 leading-relaxed">
              تتم معالجة الشحن يدوياً عبر التحقق الإداري من رقم المرجع أو الإيصال. بوابات الدفع الآلي ({settings.jawwalPayEnabled ? 'Jawwal Pay مفعّل' : 'Jawwal Pay بانتظار بيانات المزود'} · {settings.palPayEnabled ? 'PalPay مفعّل' : 'PalPay بانتظار بيانات المزود'}).
            </p>
            <div>
              <label className="block text-xs text-slate-300 mb-1.5">المبلغ (شيكل)</label>
              <input type="number" step="0.01" min="1" value={topAmount} onChange={(e) => setTopAmount(e.target.value)} className="field-input tabular-nums" placeholder="مثال: 100" required />
            </div>
            <div>
              <label className="block text-xs text-slate-300 mb-1.5">طريقة التحويل</label>
              <select value={topMethod} onChange={(e) => setTopMethod(e.target.value as typeof topMethod)} className="field-input">
                <option value="bank_transfer">تحويل بنكي (يدوي بمراجعة الإدارة)</option>
                <option value="jawwal_pay">Jawwal Pay (إيصال يدوي)</option>
                <option value="palpay">PalPay (إيصال يدوي)</option>
                <option value="cash">إيداع نقدي لدى مكتب مِرسال</option>
              </select>
            </div>
            <div>
              <label className="block text-xs text-slate-300 mb-1.5">رقم المرجع / الإيصال</label>
              <input value={topRef} onChange={(e) => setTopRef(e.target.value)} className="field-input font-mono" placeholder="أدخل رقم العملية المرجعي" required />
            </div>
            <div>
              <label className="block text-xs text-slate-300 mb-1.5">ملاحظات إضافية</label>
              <textarea value={topNote} onChange={(e) => setTopNote(e.target.value)} rows={2} className="field-input" placeholder="اسم المحوّل أو أي تفاصيل تساعد في التوثيق" />
            </div>
            <button disabled={busy} className="w-full gold-btn rounded-xl py-2.5 text-sm font-semibold disabled:opacity-50">
              {busy ? 'جارٍ الإرسال...' : 'إرسال طلب الشحن'}
            </button>
          </form>

          <div className="glass-surface-subtle rounded-2xl p-6">
            <h4 className="text-sm font-bold mb-4">طلبات الشحن السابقة</h4>
            {topups.length === 0 ? (
              <p className="text-sm text-slate-400">لا توجد طلبات شحن سابقة.</p>
            ) : (
              <div className="space-y-3">
                {topups.map((t) => (
                  <div key={t.id} className="border-b border-white/8 pb-3 last:border-0 flex items-center justify-between gap-3">
                    <div className="text-xs space-y-1">
                      <p className="font-semibold text-[#FAF8F3] tabular-nums">{formatMoney(t.amount)} · {t.referenceNumber}</p>
                      <p className="text-slate-400">{formatDateTime(t.createdAt)}</p>
                      {t.reviewNote && <p className="text-slate-300">ملاحظة: {t.reviewNote}</p>}
                    </div>
                    <GenericStatusText status={t.status} />
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Withdraw View */}
      {subTab === 'withdraw' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <form onSubmit={handleWithdraw} className="glass-surface rounded-2xl p-6 space-y-4">
            <h3 className="text-base font-bold">طلب سحب رصيد</h3>
            <div>
              <label className="block text-xs text-slate-300 mb-1.5">المبلغ المطلوب (شيكل)</label>
              <input type="number" step="0.01" min="1" value={wdAmount} onChange={(e) => setWdAmount(e.target.value)} className="field-input tabular-nums" placeholder="مثال: 50" required />
            </div>
            <div>
              <label className="block text-xs text-slate-300 mb-1.5">وسيلة الاستلام</label>
              <select value={wdMethod} onChange={(e) => setWdMethod(e.target.value as typeof wdMethod)} className="field-input">
                <option value="jawwal_pay">Jawwal Pay</option>
                <option value="palpay">PalPay</option>
                <option value="bank_transfer">تحويل بنكي</option>
                <option value="cash">استلام نقدي</option>
              </select>
            </div>
            <div>
              <label className="block text-xs text-slate-300 mb-1.5">بيانات الحساب / رقم المحفظة</label>
              <input value={wdDetails} onChange={(e) => setWdDetails(e.target.value)} className="field-input" placeholder="رقم الحساب أو رقم الهاتف المسجل لدى المزود" required />
            </div>
            <button disabled={busy} className="w-full gold-btn rounded-xl py-2.5 text-sm font-semibold disabled:opacity-50">
              {busy ? 'جارٍ الإرسال...' : 'تقديم طلب السحب'}
            </button>
          </form>

          <div className="glass-surface-subtle rounded-2xl p-6">
            <h4 className="text-sm font-bold mb-4">طلبات السحب السابقة</h4>
            {withdrawals.length === 0 ? (
              <p className="text-sm text-slate-400">لا توجد طلبات سحب سابقة.</p>
            ) : (
              <div className="space-y-3">
                {withdrawals.map((w) => (
                  <div key={w.id} className="border-b border-white/8 pb-3 last:border-0 flex items-center justify-between gap-3">
                    <div className="text-xs space-y-1">
                      <p className="font-semibold text-[#FAF8F3] tabular-nums">{formatMoney(w.amount)} · {w.accountDetails}</p>
                      <p className="text-slate-400">{formatDateTime(w.createdAt)}</p>
                    </div>
                    <GenericStatusText status={w.status} />
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Atomic Internal Transfer View */}
      {subTab === 'transfer' && (
        <form onSubmit={handleTransfer} className="glass-surface rounded-2xl p-6 max-w-xl space-y-4">
          <div className="flex items-center gap-2">
            <Send className="w-4 h-4 text-[#DFC27E]" />
            <h3 className="text-base font-bold">تحويل فوري لمحفظة مستخدم آخر</h3>
          </div>
          <p className="text-xs text-slate-400">
            يُشترط أن يكون المستفيد قد أضاف رقم هاتفه في ملفه الشخصي للتحقق من اسمه قبل تنفيذ التحويل الذري.
          </p>
          <div className="flex gap-2">
            <input
              value={trPhone}
              onChange={(e) => {
                setTrPhone(e.target.value);
                setRecipient(null);
              }}
              className="field-input font-mono flex-1"
              placeholder="رقم هاتف المستفيد (مثال: 059xxxxxxx)"
            />
            <button
              type="button"
              onClick={handleLookup}
              disabled={lookingUp}
              className="px-4 py-2 rounded-lg border border-[#C8A252]/40 text-xs font-medium text-[#EED9A4] hover:bg-[#C8A252]/10 whitespace-nowrap"
            >
              {lookingUp ? 'جارٍ البحث...' : 'تحقق من الاسم'}
            </button>
          </div>

          {recipient && (
            <div className="rounded-xl border border-emerald-400/25 bg-emerald-500/10 px-4 py-3 text-xs text-emerald-100">
              المستفيد المعتمد: <strong className="text-sm">{recipient.displayName}</strong> · <span className="font-mono">{recipient.phone}</span>
            </div>
          )}

          <div>
            <label className="block text-xs text-slate-300 mb-1.5">المبلغ (شيكل)</label>
            <input type="number" step="0.01" min="0.01" value={trAmount} onChange={(e) => setTrAmount(e.target.value)} className="field-input tabular-nums" placeholder="0.00" required />
          </div>
          <div>
            <label className="block text-xs text-slate-300 mb-1.5">ملاحظة / سبب التحويل</label>
            <input value={trNote} onChange={(e) => setTrNote(e.target.value)} className="field-input" placeholder="مثال: سداد مستحقات" />
          </div>
          <button
            disabled={busy || !recipient}
            className="w-full gold-btn rounded-xl py-2.5 text-sm font-semibold disabled:opacity-45"
          >
            {busy ? 'جارٍ تنفيذ التحويل...' : 'تأكيد وإرسال الحوالة'}
          </button>
        </form>
      )}
    </div>
  );
};
