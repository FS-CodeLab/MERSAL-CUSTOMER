import React, { useMemo, useState, useEffect } from 'react';
import { collection, limit, onSnapshot, query, where } from 'firebase/firestore';
import {
  ArrowDownLeft,
  ArrowUpRight,
  Ban,
  Copy,
  Download,
  Landmark,
  Lock,
  Printer,
  QrCode,
  Search,
  Send,
  ShieldCheck,
  Upload,
  X,
} from 'lucide-react';
import { db, extractFriendlyError } from '../lib/firebase';
import {
  exportToCsv,
  formatDateTime,
  formatMoney,
  makeId,
  normalizeReceiptReference,
  WALLET_TX_LABELS,
} from '../lib/pricing';
import { compressImageToDataUrl } from '../lib/imageUtils';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import {
  cancelOwnWithdrawal,
  createTopupRequest,
  createWithdrawalRequest,
  lookupRecipientByPhone,
  transferBetweenWallets,
} from '../services/mersalService';
import { checkPaymentReferenceAvailability } from '../services/v12toV16Service';
import { ManualPaymentMethod, TopupRequest, Wallet, WalletTransaction, WithdrawalRequest } from '../types';
import { GenericStatusText } from './StatusText';
import { ReceiptQrScanner } from './ReceiptQrScanner';

import { MersalLogo } from './MersalLogo';

const WALLET_TYPE_BADGE: Record<Wallet['walletType'], string> = {
  citizen: 'محفظة شخصية',
  captain: 'محفظة كابتن',
  merchant: 'محفظة مطعم / متجر',
  company: 'محفظة الشركة',
};

const RECEIPT_STATUS_AR: Record<string, { label: string; cls: string }> = {
  new: { label: 'جديد', cls: 'text-slate-600 dark:text-slate-300 bg-slate-500/12' },
  verifying: { label: 'قيد التحقق', cls: 'text-sky-700 dark:text-sky-300 bg-sky-500/12' },
  verified: { label: 'تم التحقق', cls: 'text-emerald-700 dark:text-emerald-300 bg-emerald-500/12' },
  pending: { label: 'قيد المراجعة', cls: 'text-amber-700 dark:text-amber-300 bg-amber-500/12' },
  pending_review: { label: 'قيد المراجعة', cls: 'text-amber-700 dark:text-amber-300 bg-amber-500/12' },
  approved: { label: 'معتمد', cls: 'text-emerald-700 dark:text-emerald-300 bg-emerald-500/12' },
  rejected: { label: 'مرفوض', cls: 'text-rose-700 dark:text-rose-300 bg-rose-500/12' },
  duplicate: { label: 'مستخدم مسبقاً', cls: 'text-rose-700 dark:text-rose-300 bg-rose-500/15' },
  cancelled: { label: 'ملغي', cls: 'text-slate-600 dark:text-slate-300 bg-slate-500/12' },
};

export const MobileWalletView: React.FC<{
  roleHint?: string;
  preferredType?: 'citizen' | 'captain' | 'merchant';
  hideWithdraw?: boolean;
  autoOpenTopup?: boolean;
  onTopupOpened?: () => void;
  focusTransfer?: boolean;
  onTransferFocused?: () => void;
}> = ({ roleHint, preferredType, hideWithdraw, autoOpenTopup, onTopupOpened, focusTransfer, onTransferFocused }) => {
  const { profile, wallet: defaultWallet, settings, authReady } = useAuth();
  const { showToast, confirmAction } = useToast();

  // Single-wallet policy: strictly ONE independent wallet per user account (NO switcher bar).
  const [accountWallets, setAccountWallets] = useState<Wallet[]>([]);
  const [txs, setTxs] = useState<WalletTransaction[]>([]);
  const [topups, setTopups] = useState<TopupRequest[]>([]);
  const [withdrawals, setWithdrawals] = useState<WithdrawalRequest[]>([]);
  const [txFilter, setTxFilter] = useState<'all' | 'credit' | 'debit' | 'transfer' | 'reversal'>('all');
  const [txSearch, setTxSearch] = useState('');
  const [txDateFrom, setTxDateFrom] = useState('');
  const [txDateTo, setTxDateTo] = useState('');
  const [busy, setBusy] = useState(false);

  // Modals
  const [topupModal, setTopupModal] = useState(false);
  const [withdrawModal, setWithdrawModal] = useState(false);

  // Topup 3-step wizard form
  const [topupStep, setTopupStep] = useState<1 | 2 | 3>(1);
  const [qrOpen, setQrOpen] = useState(false);
  const [refCheckState, setRefCheckState] = useState<'idle' | 'checking' | 'ok' | 'duplicate'>('idle');
  const [qrScannedNote, setQrScannedNote] = useState(false);
  const [manualMethods, setManualMethods] = useState<ManualPaymentMethod[]>([]);
  const [selectedManualMethodId, setSelectedManualMethodId] = useState('');
  const [topAmt, setTopAmt] = useState('100');
  const [topMethod, setTopMethod] = useState<'bank_transfer' | 'jawwal_pay' | 'palpay' | 'cash'>('bank_transfer');
  const [topRef, setTopRef] = useState('');
  const [topNote, setTopNote] = useState('');
  const [receiptPreview, setReceiptPreview] = useState('');

  // Withdraw form
  const [wdAmt, setWdAmt] = useState('');
  const [wdMethod, setWdMethod] = useState<'jawwal_pay' | 'palpay' | 'bank_transfer' | 'cash'>('jawwal_pay');
  const [wdDetails, setWdDetails] = useState('');

  // P2P Transfer
  const [p2pPhone, setP2pPhone] = useState('');
  const [p2pAmt, setP2pAmt] = useState('');
  const [p2pRecipient, setP2pRecipient] = useState<{ uid: string; displayName: string; phone: string } | null>(null);
  const [lookingUp, setLookingUp] = useState(false);

  const uid = profile?.uid;
  useEffect(() => {
    if (!authReady) return;
    const uMethods = onSnapshot(
      query(collection(db, 'manual_payment_methods'), limit(50)),
      (snap) => {
        const active = snap.docs
          .map((d) => d.data() as ManualPaymentMethod)
          .filter((m) => m.isActive)
          .sort((a, b) => a.sortOrder - b.sortOrder);
        setManualMethods(active);
        setSelectedManualMethodId((prev) =>
          active.some((m) => m.id === prev) ? prev : active[0]?.id || '',
        );
      },
      () => {},
    );
    return () => uMethods();
  }, [authReady]);

  useEffect(() => {
    if (autoOpenTopup) {
      setTopupStep(1);
      setTopupModal(true);
      onTopupOpened?.();
    }
  }, [autoOpenTopup, onTopupOpened]);

  useEffect(() => {
    if (focusTransfer) {
      const el = document.getElementById('mersal-p2p-transfer-card');
      el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      onTransferFocused?.();
    }
  }, [focusTransfer, onTransferFocused]);

  useEffect(() => {
    if (!authReady || !uid) return;
    const uWallets = onSnapshot(
      query(collection(db, 'wallets'), where('ownerId', '==', uid), limit(10)),
      (snap) => {
        const list = snap.docs
          .map((d) => d.data() as Wallet)
          .filter((w) => w.walletType !== 'company');
        setAccountWallets(list);
      },
      () => {},
    );
    const u1 = onSnapshot(
      query(collection(db, 'wallet_transactions'), where('ownerId', '==', uid), limit(150)),
      (snap) => setTxs(snap.docs.map((d) => d.data() as WalletTransaction).sort((a, b) => b.createdAt.localeCompare(a.createdAt))),
      () => {},
    );
    const u2 = onSnapshot(
      query(collection(db, 'topup_requests'), where('userId', '==', uid), limit(30)),
      (snap) => setTopups(snap.docs.map((d) => d.data() as TopupRequest).sort((a, b) => b.createdAt.localeCompare(a.createdAt))),
      () => {},
    );
    const u3 = onSnapshot(
      query(collection(db, 'withdrawal_requests'), where('userId', '==', uid), limit(30)),
      (snap) => setWithdrawals(snap.docs.map((d) => d.data() as WithdrawalRequest).sort((a, b) => b.createdAt.localeCompare(a.createdAt))),
      () => {},
    );
    return () => {
      uWallets();
      u1();
      u2();
      u3();
    };
  }, [authReady, uid]);

  // Resolve strictly ONE single wallet for the user account (preserve any legacy funds without displaying a multi-wallet bar)
  const wallet = useMemo(() => {
    if (accountWallets.length === 0) return defaultWallet;
    const primary = accountWallets.find((w) => w.id === uid);
    if (primary && (primary.balance > 0 || primary.totalCredited > 0 || accountWallets.length === 1)) {
      return primary;
    }
    if (preferredType) {
      const typed = accountWallets.find((w) => w.walletType === preferredType && w.balance > 0);
      if (typed) return typed;
    }
    const highest = [...accountWallets].sort((a, b) => (b.balance || 0) - (a.balance || 0))[0];
    return primary || highest || defaultWallet;
  }, [accountWallets, uid, preferredType, defaultWallet]);

  // V8 STRICT RULE: Citizens must NEVER see any withdraw button, modal, or withdrawal option
  const isWithdrawHidden = Boolean(hideWithdraw) || profile?.role === 'citizen';

  const walletScopedTxs = useMemo(() => {
    if (!wallet) return txs;
    return txs.filter((t) => t.walletId === wallet.id);
  }, [txs, wallet]);

  const totalTransfersAmount = useMemo(() => {
    return walletScopedTxs
      .filter((t) => t.type === 'transfer_in' || t.type === 'transfer_out')
      .reduce((sum, t) => sum + (Number(t.amount) || 0), 0);
  }, [walletScopedTxs]);

  const activeManualMethod = useMemo(
    () => manualMethods.find((m) => m.id === selectedManualMethodId) || manualMethods[0] || null,
    [manualMethods, selectedManualMethodId],
  );

  const filteredTxs = useMemo(() => {
    const q = txSearch.trim().toLowerCase();
    const fromMs = txDateFrom ? new Date(`${txDateFrom}T00:00:00`).getTime() : null;
    const toMs = txDateTo ? new Date(`${txDateTo}T23:59:59`).getTime() : null;

    return walletScopedTxs.filter((t) => {
      const isCredit = t.entrySide
        ? t.entrySide === 'credit'
        : ['topup', 'transfer_in', 'order_earning', 'company_commission', 'merchant_payout', 'refund', 'release'].includes(t.type);
      if (txFilter === 'credit' && !isCredit) return false;
      if (txFilter === 'debit' && isCredit) return false;
      if (txFilter === 'transfer' && t.type !== 'transfer_in' && t.type !== 'transfer_out') return false;
      if (txFilter === 'reversal' && t.type !== 'reversal') return false;
      if (q) {
        const hay = `${t.referenceCode || ''} ${t.description || ''} ${WALLET_TX_LABELS[t.type] || t.type}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      if (fromMs !== null || toMs !== null) {
        const tMs = new Date(t.createdAt).getTime();
        if (fromMs !== null && tMs < fromMs) return false;
        if (toMs !== null && tMs > toMs) return false;
      }
      return true;
    });
  }, [walletScopedTxs, txFilter, txSearch, txDateFrom, txDateTo]);

  const handleReceiptPick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const compressed = await compressImageToDataUrl(file, 560, 0.62);
      setReceiptPreview(compressed);
      const m = file.name.match(/REF[-_A-Z0-9]+/i);
      if (m && !topRef) {
        setTopRef(m[0].toUpperCase());
      } else if (!topRef) {
        setTopRef(`REF-${file.size}-${Date.now().toString().slice(-4)}`);
      }
      setRefCheckState('idle');
    } catch (err) {
      showToast(extractFriendlyError(err), 'error');
    }
  };

  const resolveTopupProvider = (): TopupRequest['paymentMethod'] => {
    if (activeManualMethod) {
      const p = activeManualMethod.providerOrBank.toLowerCase();
      if (p.includes('jawwal')) return 'jawwal_pay';
      if (p.includes('palpay')) return 'palpay';
      if (p.includes('نقد') || p.includes('cash')) return 'cash';
      return 'bank_transfer';
    }
    return topMethod;
  };

  const verifyRefUniqueLive = async (raw: string) => {
    const clean = normalizeReceiptReference(raw);
    if (clean.length < 3) {
      setRefCheckState('idle');
      return;
    }
    setRefCheckState('checking');
    const res = await checkPaymentReferenceAvailability(resolveTopupProvider(), clean);
    setRefCheckState(res.available ? 'ok' : 'duplicate');
  };

  const submitTopup = async () => {
    if (!profile) return;
    if (settings.topupsEnabled === false) {
      showToast('استقبال طلبات الشحن موقوف مؤقتاً من الإدارة.', 'error');
      return;
    }
    const amt = Number(topAmt);
    if (!amt || amt <= 0) {
      showToast('أدخل مبلغاً صحيحاً.', 'error');
      return;
    }
    if (activeManualMethod) {
      if (amt < activeManualMethod.minAmount || amt > activeManualMethod.maxAmount) {
        showToast(
          `المبلغ المسموح لهذه الوسيلة بين ${formatMoney(activeManualMethod.minAmount)} و ${formatMoney(activeManualMethod.maxAmount)}.`,
          'error',
        );
        return;
      }
    }
    const cleanRef = normalizeReceiptReference(topRef);
    if (cleanRef.length < 3) {
      showToast('يرجى إدخال الرقم المرجعي أو مسح الوصل بالكاميرا.', 'error');
      return;
    }
    if (topups.some((r) => normalizeReceiptReference(r.referenceNumber) === cleanRef) || refCheckState === 'duplicate') {
      showToast('هذا الرقم المرجعي مسجل مسبقاً ولا يمكن تكراره نهائياً.', 'error');
      return;
    }

    const mappedProvider = resolveTopupProvider();

    const fullNote = activeManualMethod
      ? `[${activeManualMethod.name}] ${topNote.trim()}`
      : topNote.trim();

    setBusy(true);
    try {
      await createTopupRequest(profile, amt, mappedProvider, cleanRef, fullNote, receiptPreview || undefined, wallet?.id);
      setTopupModal(false);
      setTopupStep(1);
      setRefCheckState('idle');
      setQrScannedNote(false);
      setTopRef('');
      setTopNote('');
      setReceiptPreview('');
      showToast('تم إرسال طلب الشحن وحجز الرقم المرجعي بحالة «قيد المراجعة» حتى اعتماد الإدارة المالية.', 'success');
    } catch (err) {
      showToast(extractFriendlyError(err), 'error');
    } finally {
      setBusy(false);
    }
  };

  const submitWithdraw = async () => {
    if (!profile || !wallet || isWithdrawHidden) return;
    if (settings.payoutsPaused) {
      showToast('تم إيقاف طلبات السحب مؤقتاً من الإدارة المالية.', 'error');
      return;
    }
    if (wallet.isSuspended) {
      showToast('المحفظة موقوفة مؤقتاً ولا يمكن السحب منها.', 'error');
      return;
    }
    const minW = settings.minWithdrawalAmount ?? 100;
    const maxW = settings.maxWithdrawalAmount ?? 50000;
    const amt = Number(wdAmt);
    if (!amt || amt < minW || amt > maxW) {
      showToast(`مبلغ السحب يجب أن يكون بين ${formatMoney(minW)} و ${formatMoney(maxW)}.`, 'error');
      return;
    }
    if (amt > wallet.balance) {
      showToast('الرصيد المتاح للسحب غير كافٍ.', 'error');
      return;
    }
    if (wdDetails.trim().length < 4) {
      showToast('أدخل بيانات الحساب أو رقم المحفظة.', 'error');
      return;
    }
    setBusy(true);
    try {
      await createWithdrawalRequest(profile, amt, wdMethod, wdDetails, settings.withdrawalFeeAmount ?? 0, wallet.id);
      setWithdrawModal(false);
      setWdAmt('');
      setWdDetails('');
      showToast('تم إنشاء طلب السحب وحجز المبلغ من الرصيد المتاح لحين الصرف.', 'success');
    } catch (err) {
      showToast(extractFriendlyError(err), 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleCancelWithdrawal = async (w: WithdrawalRequest) => {
    if (!profile) return;
    const ok = await confirmAction({
      title: 'إلغاء طلب السحب',
      description: `سيتم إلغاء الطلب وإعادة مبلغ ${formatMoney(w.amount)} المحجوز إلى رصيدك المتاح فوراً.`,
      confirmText: 'تأكيد الإلغاء',
      danger: true,
    });
    if (!ok) return;
    setBusy(true);
    try {
      await cancelOwnWithdrawal(w, profile);
      showToast('تم إلغاء السحب وفك حجز المبلغ بنجاح.', 'success');
    } catch (err) {
      showToast(extractFriendlyError(err), 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleLookup = async () => {
    if (p2pPhone.trim().length < 6) {
      showToast('أدخل رقم جوال المستلم.', 'error');
      return;
    }
    setLookingUp(true);
    setP2pRecipient(null);
    try {
      const found = await lookupRecipientByPhone(p2pPhone);
      if (!found || found.uid === profile?.uid) {
        showToast('رقم الجوال غير مسجل في مرسال أو يخص حسابك.', 'error');
      } else {
        setP2pRecipient(found);
        showToast(`تم التحقق من المستلم: ${found.displayName}`, 'success');
      }
    } finally {
      setLookingUp(false);
    }
  };

  const handleSendP2P = async () => {
    if (!profile || !p2pRecipient) {
      showToast('تحقق من رقم المستلم أولاً.', 'error');
      return;
    }
    if (settings.transfersEnabled === false) {
      showToast('التحويلات الداخلية موقوفة مؤقتاً من الإدارة.', 'error');
      return;
    }
    if (wallet?.isSuspended) {
      showToast('محفظتك موقوفة مؤقتاً.', 'error');
      return;
    }
    const amt = Number(p2pAmt);
    if (!amt || amt <= 0) {
      showToast('أدخل مبلغاً صحيحاً.', 'error');
      return;
    }
    const ok = await confirmAction({
      title: 'تأكيد التحويل الفوري',
      description: `تحويل ${formatMoney(amt)} إلى ${p2pRecipient.displayName} (${p2pRecipient.phone}) ضمن عملية ذرية مزدوجة القيد؟`,
      confirmText: 'تنفيذ التحويل',
    });
    if (!ok) return;
    setBusy(true);
    try {
      const refCode = await transferBetweenWallets({
        sender: profile,
        senderWalletId: wallet?.id,
        recipientUid: p2pRecipient.uid,
        recipientName: p2pRecipient.displayName,
        amount: amt,
        note: `تحويل عبر الجوال من ${wallet?.ownerName || profile.fullName}`,
        idempotencyKey: makeId('p2p'),
      });
      setP2pAmt('');
      setP2pPhone('');
      setP2pRecipient(null);
      showToast(`تم التحويل بنجاح · المرجع ${refCode}`, 'success');
    } catch (err) {
      showToast(extractFriendlyError(err), 'error');
    } finally {
      setBusy(false);
    }
  };

  const exportStatement = () => {
    exportToCsv(
      `mersal-wallet-${wallet?.id || profile?.uid || 'user'}.csv`,
      ['المرجع', 'المحفظة', 'النوع', 'الجانب', 'المبلغ', 'الرصيد قبل', 'الرصيد بعد', 'الوصف', 'التاريخ'],
      walletScopedTxs.map((t) => [
        t.referenceCode,
        t.walletId,
        WALLET_TX_LABELS[t.type] || t.type,
        t.entrySide || '',
        t.amount,
        t.balanceBefore,
        t.balanceAfter,
        t.description,
        t.createdAt,
      ]),
    );
    showToast('تم تصدير كشف الحساب CSV.', 'success');
  };

  return (
    <div className="space-y-3.5">
      {wallet?.isSuspended && (
        <div className="rounded-2xl border border-rose-500/50 bg-rose-500/10 p-3.5 flex items-center gap-2.5 text-xs text-rose-700 dark:text-rose-300 font-bold">
          <Ban className="w-5 h-5 shrink-0" />
          <span>المحفظة موقوفة مؤقتاً: {wallet.suspendReason || 'يرجى مراجعة الإدارة المالية.'}</span>
        </div>
      )}

      {/* Print-Only Official MERSAL Statement Header */}
      <div className="hidden print:block border-b-2 border-[#0B192C] pb-3 mb-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <MersalLogo className="w-10 h-10 rounded-xl" />
            <div>
              <h1 className="text-base font-black text-[#0B192C]">مِرسال للنقليات والخدمات اللوجستية — كشف حساب المحفظة</h1>
              <p className="text-[11px] text-slate-600">
                صاحب الحساب: {wallet?.ownerName || profile?.fullName || '—'} · رقم المحفظة: {wallet?.id || profile?.uid || '—'}
              </p>
            </div>
          </div>
          <p className="text-[10px] text-slate-500">{formatDateTime(new Date().toISOString())}</p>
        </div>
      </div>

      {/* Single Independent Account Wallet Hero Card (NO multi-wallet switcher bar) */}
      <div className="m-orange-card space-y-3.5">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="px-2.5 py-0.5 rounded-full bg-white/20 text-[10px] font-black text-white inline-flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-emerald-300 shadow-[0_0_6px_#6ee7b7]" />
                {wallet?.isSuspended ? 'موقوفة' : 'مفعّلة'}
              </span>
              <span className="text-[11px] font-black text-white/95">
                {wallet ? WALLET_TYPE_BADGE[wallet.walletType] : 'محفظتي الخاصة'}
              </span>
            </div>
            <p className="mt-1.5 text-xs font-extrabold text-white/95 truncate">
              {wallet?.ownerName || profile?.fullName || 'حساب مِرسال'}
            </p>
            <p className="mt-1.5 text-[11px] text-white/85 font-bold">الرصيد المتاح الحالي</p>
            <p className="text-4xl font-black text-white tabular-nums tracking-tight">
              {formatMoney(wallet?.balance ?? 0)}
            </p>
            <p className="text-[10px] font-mono text-white/80 mt-1 truncate" dir="ltr">
              ID: {wallet?.id || profile?.uid || '—'} · ILS
            </p>
          </div>
          <div className="flex flex-col gap-1.5 shrink-0 print:hidden">
            <button
              type="button"
              onClick={exportStatement}
              className="px-2.5 py-1.5 rounded-xl bg-white/18 hover:bg-white/28 border border-white/30 text-[10px] font-black text-white inline-flex items-center justify-center gap-1 transition-colors"
            >
              <Download className="w-3 h-3" />
              كشف CSV
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="px-2.5 py-1.5 rounded-xl bg-black/20 hover:bg-black/30 border border-white/25 text-[10px] font-black text-white inline-flex items-center justify-center gap-1 transition-colors"
            >
              <Printer className="w-3 h-3" />
              طباعة PDF
            </button>
          </div>
        </div>

        <div className={`grid ${isWithdrawHidden ? 'grid-cols-1' : 'grid-cols-2'} gap-2 text-[11px] font-bold`}>
          {!isWithdrawHidden && (
            <div className="rounded-xl bg-black/18 px-3 py-2 flex items-center justify-between">
              <span className="text-white/90 inline-flex items-center gap-1">
                <Lock className="w-3 h-3 text-amber-200" />
                الرصيد المحجوز
              </span>
              <span className="font-mono text-amber-100 tabular-nums">{formatMoney(wallet?.reservedBalance ?? 0)}</span>
            </div>
          )}
          <div className="rounded-xl bg-black/18 px-3 py-2 flex items-center justify-between">
            <span className="text-white/90">قيد التسوية (معلّق)</span>
            <span className="font-mono text-white tabular-nums">{formatMoney(wallet?.pendingBalance ?? 0)}</span>
          </div>
        </div>

        <div className="flex items-center gap-1.5 rounded-xl bg-black/24 px-3 py-2 text-[11px] font-bold text-white/95 border border-white/15">
          <Lock className="w-3.5 h-3.5 text-amber-200 shrink-0" />
          <span>محفظة واحدة خاصة بحسابك فقط — معزولة تماماً ولا يمكن لأي مستخدم آخر الاطلاع عليها.</span>
        </div>

        {roleHint && <p className="text-[11px] text-white/95 leading-relaxed">{roleHint}</p>}
      </div>

      {/* In / Out / Transfers KPI Row */}
      <div className="grid grid-cols-3 gap-2">
        <div className="m-card py-2.5 px-3">
          <div className="flex items-center justify-between gap-1">
            <p className="text-[10px] font-bold m-muted truncate">الإيداعات</p>
            <ArrowDownLeft className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
          </div>
          <p className="text-xs sm:text-sm font-black tabular-nums font-mono text-emerald-600 dark:text-emerald-400 mt-1">
            {formatMoney(wallet?.totalCredited ?? 0)}
          </p>
        </div>
        <div className="m-card py-2.5 px-3">
          <div className="flex items-center justify-between gap-1">
            <p className="text-[10px] font-bold m-muted truncate">المصروفات</p>
            <ArrowUpRight className="w-3.5 h-3.5 text-rose-500 shrink-0" />
          </div>
          <p className="text-xs sm:text-sm font-black tabular-nums font-mono text-rose-600 dark:text-rose-400 mt-1">
            {formatMoney(wallet?.totalDebited ?? 0)}
          </p>
        </div>
        <div className="m-card py-2.5 px-3">
          <div className="flex items-center justify-between gap-1">
            <p className="text-[10px] font-bold m-muted truncate">التحويلات</p>
            <Send className="w-3.5 h-3.5 text-[#B48A2C] dark:text-[#F5DE8A] shrink-0" />
          </div>
          <p className="text-xs sm:text-sm font-black tabular-nums font-mono mt-1">
            {formatMoney(totalTransfersAmount)}
          </p>
        </div>
      </div>

      {/* Primary Actions (Withdraw NEVER rendered for Citizens) */}
      <div className={`grid ${isWithdrawHidden ? 'grid-cols-1' : 'grid-cols-2'} gap-2.5`}>
        <button
          onClick={() => {
            setTopupStep(1);
            setTopupModal(true);
          }}
          className="h-12 rounded-2xl m-orange-btn text-xs font-black inline-flex items-center justify-center gap-1.5"
        >
          <Upload className="w-4 h-4" />
          إيداع / شحن المحفظة
        </button>
        {!isWithdrawHidden && (
          <button
            onClick={() => setWithdrawModal(true)}
            className="h-12 rounded-2xl navy-btn text-xs font-black inline-flex items-center justify-center gap-1.5"
          >
            <Landmark className="w-4 h-4" />
            سحب رصيد
          </button>
        )}
      </div>

      {/* P2P Phone Transfer */}
      <div id="mersal-p2p-transfer-card" className="m-card space-y-2.5 print:hidden">
        <p className="text-sm font-black inline-flex items-center gap-1.5">
          <Send className="w-4 h-4 text-[#D4AF37]" />
          تحويل داخلي موثّق (برقم الجوال)
        </p>
        <div className="flex gap-2">
          <input
            value={p2pPhone}
            onChange={(e) => { setP2pPhone(e.target.value); setP2pRecipient(null); }}
            className="m-input font-mono flex-1"
            dir="ltr"
            placeholder="059xxxxxxx"
          />
          <button
            type="button"
            onClick={handleLookup}
            disabled={lookingUp}
            className="px-3.5 rounded-xl navy-btn text-xs font-black whitespace-nowrap"
          >
            {lookingUp ? 'بحث...' : 'تحقق'}
          </button>
        </div>
        {p2pRecipient && (
          <p className="text-xs font-bold text-emerald-700 dark:text-emerald-300 bg-emerald-500/10 rounded-xl px-3 py-2">
            المستفيد المؤكّد: {p2pRecipient.displayName} ({p2pRecipient.phone})
          </p>
        )}
        <input
          type="number"
          step="0.01"
          min="0.01"
          value={p2pAmt}
          onChange={(e) => setP2pAmt(e.target.value)}
          className="m-input tabular-nums"
          placeholder="المبلغ (₪)"
        />
        <button
          onClick={handleSendP2P}
          disabled={busy || !p2pRecipient}
          className="w-full h-11 rounded-xl navy-btn text-xs font-black disabled:opacity-45"
        >
          تأكيد التحويل الفوري (قيد مزدوج)
        </button>
      </div>

      {/* Requests & Double-Entry Ledger */}
      <div className="m-card space-y-3">
        <p className="text-sm font-black">طلبات الشحن والسحب وكشف الأستاذ</p>

        {topups.length > 0 && (
          <div className="space-y-1.5">
            <p className="text-[11px] font-bold m-muted">طلبات الشحن اليدوي والإيصالات</p>
            {topups.slice(0, 8).map((r) => {
              const st = RECEIPT_STATUS_AR[r.status] || { label: r.status, cls: 'text-slate-600 bg-slate-500/10' };
              return (
                <div key={r.id} className="flex items-center justify-between gap-2 text-xs py-2 border-b border-[var(--m-border)]">
                  <div className="min-w-0">
                    <span className="font-bold tabular-nums">{formatMoney(r.amount)} · <span className="font-mono" dir="ltr">{r.referenceNumber}</span></span>
                    <p className="text-[10px] m-muted">{formatDateTime(r.createdAt)}{r.reviewNote ? ` · ${r.reviewNote}` : ''}</p>
                  </div>
                  <span className={`px-2 py-0.5 rounded-lg text-[10px] font-black shrink-0 ${st.cls}`}>{st.label}</span>
                </div>
              );
            })}
          </div>
        )}

        {!isWithdrawHidden && withdrawals.length > 0 && (
          <div className="space-y-1.5">
            <p className="text-[11px] font-bold m-muted">طلبات السحب (مع حجز المبلغ)</p>
            {withdrawals.slice(0, 8).map((w) => (
              <div key={w.id} className="flex items-center justify-between gap-2 text-xs py-2 border-b border-[var(--m-border)]">
                <div className="min-w-0">
                  <p className="font-bold tabular-nums truncate">{formatMoney(w.amount)} · {w.payoutMethod}</p>
                  <p className="text-[10px] m-muted truncate">{w.accountDetails}{w.payoutReference ? ` · مرجع: ${w.payoutReference}` : ''}</p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <GenericStatusText status={w.status} variant="adaptive" />
                  {['pending', 'requested'].includes(w.status) && (
                    <button
                      onClick={() => handleCancelWithdrawal(w)}
                      className="text-[10px] font-black text-rose-500 underline"
                    >
                      إلغاء
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}

        <div className="space-y-2.5 pt-1">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 print:hidden">
            <div className="relative sm:col-span-1">
              <Search className="w-3.5 h-3.5 m-muted absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                value={txSearch}
                onChange={(e) => setTxSearch(e.target.value)}
                className="m-input pr-8 h-9 text-xs"
                placeholder="بحث بالمرجع أو الوصف..."
              />
            </div>
            <input
              type="date"
              value={txDateFrom}
              onChange={(e) => setTxDateFrom(e.target.value)}
              className="m-input h-9 text-xs"
              aria-label="من تاريخ"
            />
            <input
              type="date"
              value={txDateTo}
              onChange={(e) => setTxDateTo(e.target.value)}
              className="m-input h-9 text-xs"
              aria-label="إلى تاريخ"
            />
          </div>
          <div className="flex gap-1.5 overflow-x-auto pb-1 print:hidden">
            {[
              { id: 'all', label: 'الكل' },
              { id: 'credit', label: 'وارد' },
              { id: 'debit', label: 'صادر' },
              { id: 'transfer', label: 'تحويلات' },
              { id: 'reversal', label: 'عكسي' },
            ].map((f) => (
              <button
                key={f.id}
                onClick={() => setTxFilter(f.id as typeof txFilter)}
                className={`m-chip text-[11px] py-1 px-2.5 ${txFilter === f.id ? 'm-chip-active' : ''}`}
              >
                {f.label}
              </button>
            ))}
          </div>

          {filteredTxs.length === 0 ? (
            <p className="text-xs m-muted py-3 text-center">لا توجد حركات مالية مطابقة.</p>
          ) : (
            filteredTxs.slice(0, 30).map((t) => {
              const isCredit = t.entrySide
                ? t.entrySide === 'credit'
                : ['topup', 'transfer_in', 'order_earning', 'company_commission', 'merchant_payout', 'refund', 'release'].includes(t.type);
              return (
                <div key={t.id} className="flex items-center justify-between gap-2 text-xs py-2 border-b border-[var(--m-border)] last:border-0">
                  <div className="min-w-0">
                    <p className="font-bold truncate">{WALLET_TX_LABELS[t.type] || t.type} — {t.description}</p>
                    <p className="text-[10px] m-muted font-mono">
                      {t.referenceCode} · {formatDateTime(t.createdAt)}
                      {t.reversalOfTxId ? ' · قيد عكسي' : ''}
                    </p>
                  </div>
                  <span className={`font-mono font-black tabular-nums whitespace-nowrap ${isCredit ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-500'}`}>
                    {isCredit ? '+' : '-'}{formatMoney(t.amount)}
                  </span>
                </div>
              );
            })
          )}
        </div>
      </div>

      {/* 3-Step Topup Wizard Modal (PDF p.7 / p.9 / p.2 / p.3) */}
      {topupModal && (
        <div className="fixed inset-0 z-50 bg-[#07101D]/72 backdrop-blur-xs flex items-end justify-center" onClick={(e) => e.target === e.currentTarget && setTopupModal(false)}>
          <div className="w-full max-w-[500px] m-surface rounded-t-[26px] p-5 border-t-2 border-[#c2410c] space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between">
              <strong className="text-base font-black">شحن محفظة مِرسال</strong>
              <button onClick={() => setTopupModal(false)} className="w-9 h-9 rounded-xl m-surface-2 border flex items-center justify-center"><X className="w-4 h-4" /></button>
            </div>

            {/* 3-Step Indicator */}
            <div className="grid grid-cols-3 gap-2 text-[11px] font-black">
              {[
                { step: 1, label: '1. المبلغ' },
                { step: 2, label: '2. الطريقة' },
                { step: 3, label: '3. الإرسال' },
              ].map((s) => (
                <button
                  key={s.step}
                  type="button"
                  onClick={() => setTopupStep(s.step as 1 | 2 | 3)}
                  className={`py-2 rounded-xl border transition ${
                    topupStep === s.step
                      ? 'bg-[#c2410c] text-white border-[#c2410c]'
                      : topupStep > s.step
                        ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/40'
                        : 'm-surface-2 m-muted border-[var(--m-border)]'
                  }`}
                >
                  {s.label}
                </button>
              ))}
            </div>

            {topupStep === 1 && (
              <div className="space-y-3">
                <p className="text-xs font-extrabold">اختر مبلغ الشحن (₪)</p>
                <div className="grid grid-cols-4 gap-2">
                  {['10', '20', '50', '100'].map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setTopAmt(preset)}
                      className={`py-3 rounded-2xl border text-sm font-black tabular-nums transition ${
                        topAmt === preset
                          ? 'bg-[#c2410c] text-white border-[#c2410c] shadow-md'
                          : 'm-surface-2 border-[var(--m-border)] hover:border-[#c2410c]'
                      }`}
                    >
                      {preset} ₪
                    </button>
                  ))}
                </div>
                <div>
                  <label className="block text-[11px] font-bold m-muted mb-1">أو أدخل مبلغاً مخصصاً (₪)</label>
                  <input
                    type="number"
                    step="0.01"
                    min="1"
                    value={topAmt}
                    onChange={(e) => setTopAmt(e.target.value)}
                    className="m-input text-base tabular-nums font-black"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => {
                    if (!Number(topAmt) || Number(topAmt) <= 0) {
                      showToast('أدخل مبلغاً صحيحاً للمتابعة.', 'error');
                      return;
                    }
                    setTopupStep(2);
                  }}
                  className="w-full h-12 rounded-2xl m-orange-btn text-sm font-black"
                >
                  متابعة لاختيار الطريقة ({formatMoney(Number(topAmt) || 0)})
                </button>
              </div>
            )}

            {topupStep === 2 && (
              <div className="space-y-3">
                {manualMethods.length > 0 ? (
                  <div className="space-y-2.5">
                    <label className="block text-xs font-extrabold">اختر وسيلة التحويل المعتمدة من الإدارة</label>
                    <div className="grid grid-cols-1 gap-2">
                      {manualMethods.map((m) => (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() => setSelectedManualMethodId(m.id)}
                          className={`text-right rounded-2xl border p-3 transition ${
                            activeManualMethod?.id === m.id
                              ? 'border-[#c2410c] bg-[var(--m-orange-soft)]'
                              : 'border-[var(--m-border)] m-surface-2'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-black">{m.name}</span>
                            <span className="text-[10px] font-bold m-muted">{m.providerOrBank}</span>
                          </div>
                          <p className="text-[11px] m-muted mt-0.5">
                            الحد المسموح: {formatMoney(m.minAmount)} – {formatMoney(m.maxAmount)}
                          </p>
                        </button>
                      ))}
                    </div>
                    {activeManualMethod && (
                      <div className="rounded-2xl bg-[#0B192C] text-[#FAF8F3] p-3.5 space-y-2 border border-[#D4AF37]/40 text-xs">
                        <div className="flex items-center justify-between gap-2">
                          <div>
                            <p className="text-[10px] text-[#F5DE8A] font-bold">اسم المستفيد</p>
                            <p className="font-black">{activeManualMethod.beneficiaryName}</p>
                          </div>
                          {activeManualMethod.logoUrl && (
                            <img src={activeManualMethod.logoUrl} alt={activeManualMethod.name} className="w-9 h-9 rounded-lg object-cover border border-[#D4AF37]/40" />
                          )}
                        </div>
                        <div className="flex items-center justify-between gap-2 bg-white/10 rounded-lg px-2.5 py-2">
                          <div className="min-w-0">
                            <p className="text-[10px] text-slate-300">رقم الحساب / المحفظة</p>
                            <p className="font-mono font-black text-[#F5DE8A] truncate" dir="ltr">
                              {activeManualMethod.accountNumber}
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              navigator.clipboard?.writeText(activeManualMethod.accountNumber).catch(() => {});
                              showToast('تم نسخ رقم الحساب بنجاح.', 'success');
                            }}
                            className="px-2.5 py-1.5 rounded-lg bg-[#D4AF37] text-[#081122] text-[10px] font-black inline-flex items-center gap-1 shrink-0"
                          >
                            <Copy className="w-3 h-3" /> نسخ
                          </button>
                        </div>
                        {activeManualMethod.instructions && (
                          <p className="text-[11px] text-slate-200 leading-relaxed whitespace-pre-wrap">
                            {activeManualMethod.instructions}
                          </p>
                        )}
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="space-y-2">
                    <p className="text-[11px] text-amber-700 dark:text-amber-300 bg-amber-500/10 border border-amber-500/30 rounded-xl p-3 leading-relaxed">
                      بوابة الدفع الفوري (Jawwal Pay API) بانتظار اعتماد مفاتيح التاجر الرسمية؛ يمكنك حالياً التحويل وإرفاق إيصال الدفع لمراجعة الإدارة المالية.
                    </p>
                    <label className="block text-xs font-extrabold mb-1">وسيلة التحويل</label>
                    <select value={topMethod} onChange={(e) => setTopMethod(e.target.value as typeof topMethod)} className="m-input">
                      <option value="bank_transfer">بنك فلسطين / تحويل بنكي</option>
                      <option value="jawwal_pay">Jawwal Pay (إيصال يدوي)</option>
                      <option value="palpay">PalPay (إيصال يدوي)</option>
                      <option value="cash">إيداع نقدي لدى مكتب مرسال</option>
                    </select>
                  </div>
                )}

                <div className="flex gap-2">
                  <button type="button" onClick={() => setTopupStep(1)} className="px-4 h-11 rounded-2xl border border-[var(--m-border)] text-xs font-bold">
                    رجوع
                  </button>
                  <button type="button" onClick={() => setTopupStep(3)} className="flex-1 h-11 rounded-2xl m-orange-btn text-xs font-black">
                    متابعة لإرفاق الإيصال والرقم المرجعي
                  </button>
                </div>
              </div>
            )}

            {topupStep === 3 && (
              <div className="space-y-3">
                <div className="rounded-2xl m-surface-2 border p-3 flex items-center justify-between text-xs">
                  <span>المبلغ: <strong className="font-mono text-[var(--m-orange-text)]">{formatMoney(Number(topAmt) || 0)}</strong></span>
                  <button type="button" onClick={() => setTopupStep(1)} className="text-[11px] font-bold text-[var(--m-orange-text)] underline">تعديل</button>
                </div>

                <div>
                  <label className="block text-xs font-extrabold mb-1">الرقم المرجعي للوصل (يحافظ على الأصفار البادئة)</label>
                  <div className="flex gap-1.5">
                    <input
                      value={topRef}
                      onChange={(e) => {
                        setTopRef(e.target.value);
                        setRefCheckState('idle');
                        setQrScannedNote(false);
                      }}
                      onBlur={() => verifyRefUniqueLive(topRef)}
                      className="m-input font-mono flex-1 min-w-0"
                      dir="ltr"
                      placeholder="000123456"
                    />
                    <button
                      type="button"
                      onClick={() => verifyRefUniqueLive(topRef)}
                      disabled={refCheckState === 'checking' || topRef.trim().length < 3}
                      className="px-3 rounded-xl navy-btn text-[11px] font-black inline-flex items-center gap-1 whitespace-nowrap disabled:opacity-50"
                    >
                      <ShieldCheck className="w-3.5 h-3.5" />
                      تحقق
                    </button>
                    <button
                      type="button"
                      onClick={() => setQrOpen(true)}
                      className="px-3 rounded-xl bg-[#0F223D] text-[#F5DE8A] text-[11px] font-black inline-flex items-center gap-1 whitespace-nowrap"
                    >
                      <QrCode className="w-4 h-4" />
                      QR
                    </button>
                  </div>
                  <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                    {refCheckState === 'idle' && (
                      <span className="px-2 py-0.5 rounded-lg text-[10px] font-black bg-slate-500/12 text-slate-600 dark:text-slate-300">
                        الحالة: جديد
                      </span>
                    )}
                    {refCheckState === 'checking' && (
                      <span className="px-2 py-0.5 rounded-lg text-[10px] font-black bg-sky-500/12 text-sky-700 dark:text-sky-300">
                        الحالة: قيد التحقق...
                      </span>
                    )}
                    {refCheckState === 'ok' && (
                      <span className="px-2 py-0.5 rounded-lg text-[10px] font-black bg-emerald-500/12 text-emerald-700 dark:text-emerald-300">
                        الحالة: تم التحقق — الرقم متاح وغير مكرر
                      </span>
                    )}
                    {refCheckState === 'duplicate' && (
                      <span className="px-2 py-0.5 rounded-lg text-[10px] font-black bg-rose-500/15 text-rose-700 dark:text-rose-300">
                        الحالة: مستخدم مسبقاً — مرفوض لمنع التكرار
                      </span>
                    )}
                  </div>
                  {qrScannedNote && (
                    <p className="text-[10px] text-amber-700 dark:text-amber-300 mt-1 leading-relaxed">
                      تمت قراءة الرمز بنجاح. مسح QR لا يعتمد الرصيد تلقائياً — يُرسل الطلب للمراجعة المالية اليدوية.
                    </p>
                  )}
                </div>

                <div>
                  <label className="block text-xs font-extrabold mb-1">صورة الإيصال (تُضغط وتُرسل لمراجعة الإدارة)</label>
                  <input type="file" accept="image/*" onChange={handleReceiptPick} className="m-input pt-2 text-xs" />
                </div>
                {receiptPreview && (
                  <div className="m-gold-soft border border-dashed border-[#D4AF37] rounded-xl p-2">
                    <img src={receiptPreview} alt="معاينة الإيصال" className="w-full max-h-36 object-cover rounded-lg" />
                  </div>
                )}

                <input value={topNote} onChange={(e) => setTopNote(e.target.value)} className="m-input" placeholder="ملاحظة إضافية (اسم المحوّل)" />

                <div className="flex gap-2">
                  <button type="button" onClick={() => setTopupStep(2)} className="px-4 h-12 rounded-2xl border border-[var(--m-border)] text-xs font-bold">
                    رجوع
                  </button>
                  <button
                    disabled={busy || refCheckState === 'duplicate'}
                    onClick={submitTopup}
                    className="flex-1 h-12 rounded-2xl m-orange-btn text-sm font-black disabled:opacity-50"
                  >
                    {busy ? 'جارٍ الإرسال والتحقق...' : `إرسال طلب الإيداع (${formatMoney(Number(topAmt) || 0)})`}
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      <ReceiptQrScanner
        open={qrOpen}
        onClose={() => setQrOpen(false)}
        onDetected={(normRef) => {
          setTopRef(normRef);
          setQrScannedNote(true);
          verifyRefUniqueLive(normRef);
          showToast(`تمت قراءة الرقم المرجعي: ${normRef} (قيد التحقق ولن يُعتمد قبل المراجعة المالية)`, 'success');
        }}
      />

      {/* Withdraw Sheet Modal (NEVER rendered for Citizens) */}
      {!isWithdrawHidden && withdrawModal && (
        <div className="fixed inset-0 z-50 bg-[#07101D]/72 backdrop-blur-xs flex items-end justify-center" onClick={(e) => e.target === e.currentTarget && setWithdrawModal(false)}>
          <div className="w-full max-w-[500px] m-surface rounded-t-[24px] p-5 border-t-2 border-[#D4AF37] space-y-3">
            <div className="flex items-center justify-between">
              <strong className="text-base font-black">طلب سحب رصيد</strong>
              <button onClick={() => setWithdrawModal(false)} className="w-9 h-9 rounded-xl m-surface-2 border flex items-center justify-center"><X className="w-4 h-4" /></button>
            </div>
            <p className="text-[11px] m-muted leading-relaxed">
              الحد الأدنى للسحب: {formatMoney(settings.minWithdrawalAmount ?? 100)} · الأقصى: {formatMoney(settings.maxWithdrawalAmount ?? 5000)}. سيُحجز المبلغ فوراً من رصيدك المتاح ويُعاد تلقائياً في حال الرفض أو الإلغاء.
            </p>
            <input type="number" step="0.01" min="1" value={wdAmt} onChange={(e) => setWdAmt(e.target.value)} className="m-input tabular-nums" placeholder="المبلغ المطلوب (₪)" />
            <select value={wdMethod} onChange={(e) => setWdMethod(e.target.value as typeof wdMethod)} className="m-input">
              <option value="jawwal_pay">Jawwal Pay</option>
              <option value="palpay">PalPay</option>
              <option value="bank_transfer">بنك فلسطين / تحويل بنكي</option>
              <option value="cash">استلام نقدي</option>
            </select>
            <input value={wdDetails} onChange={(e) => setWdDetails(e.target.value)} className="m-input" placeholder="رقم المحفظة / الحساب واسم المستفيد" />
            <button disabled={busy} onClick={submitWithdraw} className="w-full h-12 rounded-xl gold-btn text-sm font-black">
              {busy ? 'جارٍ الحجز والإرسال...' : 'تأكيد وحجز مبلغ السحب'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
