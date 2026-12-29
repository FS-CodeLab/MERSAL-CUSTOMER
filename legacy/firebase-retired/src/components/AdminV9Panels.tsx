import React, { useCallback, useEffect, useState } from 'react';
import {
  CheckCircle2,
  Eye,
  MessageSquare,
  RefreshCw,
  Send,
  ShieldCheck,
  Sliders,
  Wallet as WalletIcon,
  X,
} from 'lucide-react';
import { auth, extractFriendlyError } from '../lib/firebase';
import { useToast } from '../context/ToastContext';
import { formatDateTime, formatMoney } from '../lib/pricing';
import {
  adminSaveSettings,
  adminToggleBanPhone,
  adminUnbanPhone,
  fetchVestDeposits,
  recordCaptainVestDeposit,
  refundCaptainVestDeposit,
} from '../services/mersalService';
import {
  AdminStaffRole,
  CaptainApplication,
  DeliveryZone,
  DispatchMode,
  Order,
  PlatformSettings,
  Profile,
  SupportTicket,
  VestDepositRecord,
  Wallet,
} from '../types';
import { doc, updateDoc } from 'firebase/firestore';
import { db } from '../lib/firebase';
import { GenericStatusText, OrderStatusText } from './StatusText';

async function getAdminAuthHeaders(): Promise<Record<string, string>> {
  const token = await auth.currentUser?.getIdToken();
  return token ? { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' } : { 'Content-Type': 'application/json' };
}

interface SmsStatusData {
  configured: boolean;
  provider?: string;
  sender?: string;
  baseUrl?: string;
  balance?: string | number | null;
  statusCode?: number | null;
  messageAr?: string;
  senders?: string[];
}

interface SmsLogEntry {
  id: string;
  toMasked: string;
  purpose: string;
  status: 'sent' | 'failed';
  providerCode?: number;
  errorClass?: string;
  createdAt: string;
}

export const SmsAndOtpCenterPanel: React.FC = () => {
  const { showToast } = useToast();
  const [status, setStatus] = useState<SmsStatusData | null>(null);
  const [logs, setLogs] = useState<SmsLogEntry[]>([]);
  const [loading, setLoading] = useState(false);
  const [testPhone, setTestPhone] = useState('');
  const [testBusy, setTestBusy] = useState(false);

  const loadSms = useCallback(async () => {
    setLoading(true);
    try {
      const headers = await getAdminAuthHeaders();
      const [sRes, lRes] = await Promise.all([
        fetch('/api/admin/sms/status', { headers }),
        fetch('/api/admin/sms/logs', { headers }),
      ]);
      const sJson = await sRes.json().catch(() => null);
      const lJson = await lRes.json().catch(() => null);
      if (sRes.ok && sJson) setStatus(sJson);
      else setStatus({ configured: false, messageAr: sJson?.messageAr || 'تعذر الاتصال ببوابة SMS الخلفية.' });
      if (lRes.ok && Array.isArray(lJson?.logs)) setLogs(lJson.logs);
    } catch {
      setStatus({ configured: false, messageAr: 'تعذر جلب حالة TweetSMS من الخادم.' });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadSms();
  }, [loadSms]);

  const handleSendTest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!testPhone.trim()) return;
    setTestBusy(true);
    try {
      const headers = await getAdminAuthHeaders();
      const res = await fetch('/api/admin/sms/test', {
        method: 'POST',
        headers,
        body: JSON.stringify({ phone: testPhone.trim() }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data?.ok) {
        showToast('تم إرسال رسالة الاختبار بنجاح.', 'success');
        setTestPhone('');
      } else {
        showToast(data?.messageAr || 'خدمة إرسال SMS غير متاحة حالياً.', 'error');
      }
      await loadSms();
    } catch {
      showToast('تعذر إرسال رسالة الاختبار.', 'error');
    } finally {
      setTestBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="m-card space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-base font-black flex items-center gap-2">
              <MessageSquare className="w-4 h-4 text-[#D4AF37]" />
              SMS &amp; OTP CENTER — بوابة TweetSMS
            </h3>
            <p className="text-xs m-muted mt-0.5">
              يُمنع تخزين أو عرض أي رموز OTP أو مفاتيح API في الواجهة أو السجلات.
            </p>
          </div>
          <button
            type="button"
            onClick={loadSms}
            disabled={loading}
            className="h-9 px-3 rounded-xl m-surface-2 border text-xs font-black inline-flex items-center gap-1.5"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            تحديث الحالة
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 text-xs">
          <div className="m-surface-2 rounded-xl p-3">
            <p className="m-muted font-bold">الحالة التشغيلية</p>
            <p className={`font-black mt-1 ${status?.configured ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-600 dark:text-amber-300'}`}>
              {status?.configured ? 'متصل وجاهز' : 'بانتظار بيانات الربط'}
            </p>
          </div>
          <div className="m-surface-2 rounded-xl p-3">
            <p className="m-muted font-bold">الرصيد المتاح</p>
            <p className="font-mono font-black mt-1">{status?.balance ?? '—'}</p>
          </div>
          <div className="m-surface-2 rounded-xl p-3">
            <p className="m-muted font-bold">اسم المرسل</p>
            <p className="font-mono font-black mt-1">{status?.sender || '—'}</p>
          </div>
          <div className="m-surface-2 rounded-xl p-3">
            <p className="m-muted font-bold">عنوان API</p>
            <p className="font-mono text-[10px] font-bold mt-1 truncate" dir="ltr">{status?.baseUrl || 'https://tweetsms.ps/api.php'}</p>
          </div>
        </div>

        {status?.messageAr && (
          <p className="text-xs rounded-xl bg-amber-500/10 border border-amber-400/35 px-3 py-2 text-amber-700 dark:text-amber-200">
            {status.messageAr}
          </p>
        )}

        <form onSubmit={handleSendTest} className="flex flex-wrap gap-2 items-center pt-1">
          <input
            value={testPhone}
            onChange={(e) => setTestPhone(e.target.value)}
            dir="ltr"
            placeholder="059XXXXXXX لإرسال رسالة اختبار"
            className="m-input h-10 w-64 font-mono"
            required
          />
          <button
            type="submit"
            disabled={testBusy}
            className="h-10 px-4 rounded-xl gold-btn text-xs font-black inline-flex items-center gap-1.5 disabled:opacity-50"
          >
            <Send className="w-3.5 h-3.5" />
            {testBusy ? 'جارٍ الإرسال...' : 'إرسال SMS اختباري'}
          </button>
        </form>
      </div>

      <div className="m-card p-0 overflow-hidden">
        <div className="px-4 py-3 border-b border-[var(--m-border)] font-black text-xs">
          سجل الإرسال المنقّح (بدون رموز OTP) — {logs.length} سجل
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="m-surface-2 border-b border-[var(--m-border)] font-black">
              <tr>
                <th className="px-4 py-2.5 text-right">الوقت</th>
                <th className="px-4 py-2.5 text-right">الرقم (مقنّع)</th>
                <th className="px-4 py-2.5 text-right">الغرض</th>
                <th className="px-4 py-2.5 text-right">الحالة</th>
                <th className="px-4 py-2.5 text-right">التفاصيل</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--m-border)]">
              {logs.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-4 py-6 text-center m-muted">لا توجد محاولات إرسال مسجّلة في هذه الجلسة بعد.</td>
                </tr>
              ) : (
                logs.map((l) => (
                  <tr key={l.id}>
                    <td className="px-4 py-2.5 font-mono text-[11px]">{formatDateTime(l.createdAt)}</td>
                    <td className="px-4 py-2.5 font-mono" dir="ltr">{l.toMasked}</td>
                    <td className="px-4 py-2.5">{l.purpose}</td>
                    <td className="px-4 py-2.5">
                      <span className={l.status === 'sent' ? 'text-emerald-600 font-black' : 'text-rose-500 font-black'}>
                        {l.status === 'sent' ? 'مُرسَل' : 'فشل'}
                      </span>
                    </td>
                    <td className="px-4 py-2.5 font-mono text-[11px] m-muted">{l.errorClass || l.providerCode || '999'}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};

export const SmartRegistrationControlPanel: React.FC<{
  settingsDraft: PlatformSettings;
  setSettingsDraft: React.Dispatch<React.SetStateAction<PlatformSettings>>;
  profiles: Profile[];
  refreshPublicConfig: () => Promise<void>;
  onOpen360: (p: Profile) => void;
}> = ({ settingsDraft, setSettingsDraft, profiles, refreshPublicConfig, onOpen360 }) => {
  const { showToast } = useToast();
  const [busy, setBusy] = useState(false);

  const citizens = profiles.filter((p) => p.role === 'citizen');
  const unverified = citizens.filter((p) => p.verificationStatus === 'unverified');
  const verified = citizens.filter((p) => p.phoneVerified || p.verificationStatus === 'verified');

  const saveToggle = async (patch: Partial<PlatformSettings>) => {
    setBusy(true);
    try {
      const next = { ...settingsDraft, ...patch };
      setSettingsDraft(next);
      await adminSaveSettings(next);
      await refreshPublicConfig();
      showToast('تم تحديث إعدادات التسجيل الذكي.', 'success');
    } catch (err) {
      showToast(extractFriendlyError(err), 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="m-card space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-base font-black">SMART REGISTRATION CONTROL — التسجيل الذكي</h3>
        <div className="flex gap-2 text-[11px] font-black">
          <span className="px-2.5 py-1 rounded-full bg-emerald-500/15 text-emerald-600 dark:text-emerald-400">
            موثّقون: {verified.length}
          </span>
          <span className="px-2.5 py-1 rounded-full bg-amber-500/15 text-amber-600 dark:text-amber-300">
            غير موثّقين: {unverified.length}
          </span>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
        <label className="m-surface-2 rounded-xl p-3 flex items-center justify-between gap-3 cursor-pointer">
          <div>
            <p className="font-black">تفعيل التسجيل المؤقت عند تعطل SMS</p>
            <p className="text-[11px] m-muted mt-0.5">يسمح للمواطن بالدخول بحالة «غير موثق» إذا توقف مزود SMS.</p>
          </div>
          <input
            type="checkbox"
            disabled={busy}
            checked={settingsDraft.smartRegistrationFallbackEnabled !== false}
            onChange={(e) => saveToggle({ smartRegistrationFallbackEnabled: e.target.checked })}
            className="w-4 h-4 accent-[#D4AF37]"
          />
        </label>
        <label className="m-surface-2 rounded-xl p-3 flex items-center justify-between gap-3 cursor-pointer">
          <div>
            <p className="font-black">السماح بالطلبات للحسابات غير الموثقة</p>
            <p className="text-[11px] m-muted mt-0.5">يُنصح بإبقائه متوقفاً لتأمين الطلبات حتى يتم توثيق OTP.</p>
          </div>
          <input
            type="checkbox"
            disabled={busy}
            checked={Boolean(settingsDraft.allowUnverifiedOrders)}
            onChange={(e) => saveToggle({ allowUnverifiedOrders: e.target.checked })}
            className="w-4 h-4 accent-[#D4AF37]"
          />
        </label>
      </div>

      {unverified.length > 0 && (
        <div className="space-y-1.5 pt-2 border-t border-[var(--m-border)]">
          <p className="text-xs font-black m-muted">حسابات بانتظار توثيق الهاتف ({unverified.length})</p>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
            {unverified.slice(0, 8).map((u) => (
              <div key={u.uid} className="m-surface-2 rounded-xl p-2.5 flex items-center justify-between text-xs">
                <div>
                  <p className="font-black">{u.fullName}</p>
                  <p className="font-mono text-[10px] m-muted" dir="ltr">{u.phone || '—'} · {u.zoneName || 'غزة'}</p>
                </div>
                <button type="button" onClick={() => onOpen360(u)} className="px-2.5 h-7 rounded-lg gold-btn text-[10px] font-black">
                  360°
                </button>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};

export const SmartDispatchControlPanel: React.FC<{
  settingsDraft: PlatformSettings;
  setSettingsDraft: React.Dispatch<React.SetStateAction<PlatformSettings>>;
  zones: DeliveryZone[];
  refreshPublicConfig: () => Promise<void>;
}> = ({ settingsDraft, setSettingsDraft, zones, refreshPublicConfig }) => {
  const { showToast } = useToast();
  const [busy, setBusy] = useState(false);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await adminSaveSettings(settingsDraft);
      await refreshPublicConfig();
      showToast('تم حفظ إعدادات التوزيع الذكي بنجاح.', 'success');
    } catch (err) {
      showToast(extractFriendlyError(err), 'error');
    } finally {
      setBusy(false);
    }
  };

  const modes: Array<{ id: DispatchMode; label: string }> = [
    { id: 'smart', label: 'توزيع ذكي (المطابق للمنطقة ثم التوسع)' },
    { id: 'progressive', label: 'توزيع تدريجي على دفعات' },
    { id: 'zone_only', label: 'كباتن نفس المنطقة فقط' },
    { id: 'limited_count', label: 'عدد محدود من الكباتن' },
    { id: 'all_available', label: 'جميع الكباتن المتاحين' },
    { id: 'manual', label: 'توزيع يدوي بالكامل' },
  ];

  return (
    <div className="space-y-4">
      <form onSubmit={handleSave} className="m-card space-y-4">
        <h3 className="text-base font-black flex items-center gap-2">
          <Sliders className="w-4 h-4 text-[#D4AF37]" />
          SMART DISPATCH CONTROL CENTER
        </h3>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
          <div>
            <label className="font-bold block mb-1">نمط التوزيع الافتراضي</label>
            <select
              value={settingsDraft.dispatchDefaultMode || 'smart'}
              onChange={(e) => setSettingsDraft((s) => ({ ...s, dispatchDefaultMode: e.target.value as Exclude<DispatchMode, 'unassigned'> }))}
              className="m-input"
            >
              {modes.map((m) => (
                <option key={m.id} value={m.id}>{m.label}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="font-bold block mb-1">مهلة القبول (ثانية)</label>
            <input
              type="number"
              min={15}
              max={600}
              value={settingsDraft.dispatchAcceptTimeoutSec ?? 90}
              onChange={(e) => setSettingsDraft((s) => ({ ...s, dispatchAcceptTimeoutSec: Number(e.target.value) || 90 }))}
              className="m-input font-mono"
            />
          </div>
          <div>
            <label className="font-bold block mb-1">تأخير الدفعة التالية (ثانية)</label>
            <input
              type="number"
              min={5}
              max={300}
              value={settingsDraft.dispatchBatchDelaySec ?? 30}
              onChange={(e) => setSettingsDraft((s) => ({ ...s, dispatchBatchDelaySec: Number(e.target.value) || 30 }))}
              className="m-input font-mono"
            />
          </div>
          <div>
            <label className="font-bold block mb-1">أقصى عدد جولات</label>
            <input
              type="number"
              min={1}
              max={10}
              value={settingsDraft.dispatchMaxRounds ?? 3}
              onChange={(e) => setSettingsDraft((s) => ({ ...s, dispatchMaxRounds: Number(e.target.value) || 3 }))}
              className="m-input font-mono"
            />
          </div>
          <div>
            <label className="font-bold block mb-1">عدد الكباتن بكل دفعة</label>
            <input
              type="number"
              min={1}
              max={50}
              value={settingsDraft.dispatchMaxCaptains ?? 5}
              onChange={(e) => setSettingsDraft((s) => ({ ...s, dispatchMaxCaptains: Number(e.target.value) || 5 }))}
              className="m-input font-mono"
            />
          </div>
        </div>
        <button disabled={busy} className="h-10 px-5 rounded-xl gold-btn text-xs font-black disabled:opacity-50">
          {busy ? 'جارٍ الحفظ...' : 'حفظ إعدادات التوزيع الذكي'}
        </button>
      </form>

      <div className="m-card space-y-2.5">
        <h4 className="text-sm font-black">حالة تغطية مناطق غزة ({zones.length} منطقة)</h4>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2 text-xs">
          {zones.map((z) => (
            <div key={z.id} className="m-surface-2 rounded-xl p-2.5 border border-[var(--m-border)]">
              <p className="font-black truncate">{z.nameAr}</p>
              <p className={`text-[10px] font-bold mt-0.5 ${z.isActive ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-500'}`}>
                {z.isActive ? `نشطة · ${formatMoney(z.baseFee)}` : 'متوقفة'}
              </p>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};

export const VestCustodyAndReconciliationPanel: React.FC<{
  captainApps: CaptainApplication[];
  wallets: Wallet[];
  orders: Order[];
  settingsDraft: PlatformSettings;
  setSettingsDraft: React.Dispatch<React.SetStateAction<PlatformSettings>>;
  onRefresh: () => Promise<void>;
  refreshPublicConfig: () => Promise<void>;
}> = ({ captainApps, wallets, orders, settingsDraft, setSettingsDraft, onRefresh, refreshPublicConfig }) => {
  const { showToast, confirmAction } = useToast();
  const [deposits, setDeposits] = useState<VestDepositRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [busyId, setBusyId] = useState('');

  const loadDeposits = useCallback(async () => {
    setLoading(true);
    try {
      setDeposits(await fetchVestDeposits());
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadDeposits();
  }, [loadDeposits]);

  const totalHeldCustody = deposits
    .filter((d) => d.paymentStatus === 'paid')
    .reduce((s, d) => s + d.amount, 0);
  const totalRefundedCustody = deposits
    .filter((d) => d.paymentStatus === 'refunded')
    .reduce((s, d) => s + d.amount, 0);

  const companyWallet = wallets.find((w) => w.id === 'company');
  const merchantBalances = wallets.filter((w) => w.walletType === 'merchant').reduce((s, w) => s + w.balance, 0);
  const captainBalances = wallets.filter((w) => w.walletType === 'captain').reduce((s, w) => s + w.balance, 0);
  const citizenBalances = wallets.filter((w) => w.walletType === 'citizen').reduce((s, w) => s + w.balance, 0);
  const unsettledDelivered = orders.filter((o) => o.status === 'delivered' && !o.settled).length;

  const handleTogglePayoutsPaused = async () => {
    const nextPaused = !settingsDraft.payoutsPaused;
    try {
      const next = { ...settingsDraft, payoutsPaused: nextPaused };
      setSettingsDraft(next);
      await adminSaveSettings(next);
      await refreshPublicConfig();
      showToast(nextPaused ? 'تم إيقاف طلبات السحب مؤقتاً.' : 'تم استئناف طلبات السحب.', 'info');
    } catch (err) {
      showToast(extractFriendlyError(err), 'error');
    }
  };

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3 text-xs">
        <div className="m-card">
          <p className="m-muted font-bold">عهدة الفيست المحتجزة (مستردة)</p>
          <p className="text-lg font-black text-amber-600 dark:text-amber-300 tabular-nums mt-1">{formatMoney(totalHeldCustody)}</p>
        </div>
        <div className="m-card">
          <p className="m-muted font-bold">عُهد مُستردة للكباتن</p>
          <p className="text-lg font-black text-emerald-600 dark:text-emerald-400 tabular-nums mt-1">{formatMoney(totalRefundedCustody)}</p>
        </div>
        <div className="m-card">
          <p className="m-muted font-bold">إيراد محفظة الشركة</p>
          <p className="text-lg font-black tabular-nums mt-1">{formatMoney(companyWallet?.balance ?? 0)}</p>
        </div>
        <div className="m-card">
          <p className="m-muted font-bold">التزامات المحافظ (مواطن/كابتن/تاجر)</p>
          <p className="text-lg font-black tabular-nums mt-1">{formatMoney(citizenBalances + captainBalances + merchantBalances)}</p>
        </div>
        <div className="m-card">
          <p className="m-muted font-bold">طلبات مُسلّمة غير مسوّاة</p>
          <p className={`text-lg font-black tabular-nums mt-1 ${unsettledDelivered > 0 ? 'text-rose-500' : 'text-emerald-600'}`}>
            {unsettledDelivered}
          </p>
        </div>
      </div>

      <div className="m-card flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-sm font-black">مراقبة السحوبات المركزية</p>
          <p className="text-[11px] m-muted">الحد الأدنى للسحب حالياً: {formatMoney(settingsDraft.minWithdrawalAmount ?? 100)} (الكابتن والتاجر فقط — المواطن ممنوع من السحب).</p>
        </div>
        <button
          type="button"
          onClick={handleTogglePayoutsPaused}
          className={`h-9 px-4 rounded-xl text-xs font-black ${settingsDraft.payoutsPaused ? 'bg-emerald-600 text-white' : 'bg-rose-600 text-white'}`}
        >
          {settingsDraft.payoutsPaused ? 'استئناف السحوبات' : 'إيقاف السحوبات مؤقتاً'}
        </button>
      </div>

      <div className="m-card space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-black">دفتر عُهد الفيست (CAPTAIN VEST DEPOSIT) — منفصل عن الإيرادات</h3>
          <button type="button" onClick={loadDeposits} disabled={loading} className="text-xs font-bold text-[#9F7C33] dark:text-[#F5DE8A]">
            تحديث
          </button>
        </div>
        <div className="space-y-2">
          {captainApps.map((app) => {
            const existing = deposits.find((d) => d.captainUserId === app.userId);
            return (
              <div key={app.id} className="m-surface-2 rounded-xl p-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                <div>
                  <p className="font-black">{app.fullName} · <span className="font-mono" dir="ltr">{app.phone}</span></p>
                  <p className="text-[11px] m-muted">
                    حالة العهدة: {existing?.paymentStatus === 'paid' ? `مدفوعة ومحتجزة (${formatMoney(existing.amount)})` : existing?.paymentStatus === 'refunded' ? 'مُستردة للكابتن' : 'لم تُسجّل بعد'}
                  </p>
                </div>
                <div className="flex gap-2">
                  {!existing && (
                    <button
                      type="button"
                      disabled={busyId === app.id}
                      onClick={async () => {
                        const ok = await confirmAction({
                          title: `تسجيل عهدة الفيست — ${app.fullName}`,
                          description: `سيتم قيد ${formatMoney(settingsDraft.captainRegistrationFee ?? 100)} كعهدة مستردة منفصلة (CAPTAIN VEST DEPOSIT) وليس كإيراد تلقائي للشركة.`,
                          confirmText: 'تسجيل العهدة',
                        });
                        if (!ok) return;
                        setBusyId(app.id);
                        try {
                          await recordCaptainVestDeposit({
                            captainApp: app,
                            amount: settingsDraft.captainRegistrationFee ?? 100,
                            paymentMethod: 'cash',
                            referenceCode: '',
                            vestReceived: true,
                          });
                          showToast('تم تسجيل عهدة الفيست المستردة بنجاح.', 'success');
                          await Promise.all([loadDeposits(), onRefresh()]);
                        } catch (err) {
                          showToast(extractFriendlyError(err), 'error');
                        } finally {
                          setBusyId('');
                        }
                      }}
                      className="px-3 h-8 rounded-lg gold-btn text-[11px] font-black"
                    >
                      تسجيل عهدة {formatMoney(settingsDraft.captainRegistrationFee ?? 100)}
                    </button>
                  )}
                  {existing?.paymentStatus === 'paid' && (
                    <button
                      type="button"
                      disabled={busyId === app.id}
                      onClick={async () => {
                        const ok = await confirmAction({
                          title: `استرداد عهدة الفيست — ${app.fullName}`,
                          description: 'تأكد من استلام الفيست بحالة سليمة قبل تأكيد الاسترداد.',
                          confirmText: 'تأكيد الاسترداد',
                        });
                        if (!ok) return;
                        setBusyId(app.id);
                        try {
                          await refundCaptainVestDeposit({
                            captainAppId: app.id,
                            captainUserId: app.userId,
                            note: 'تم استلام الفيست ورد العهدة للكابتن.',
                          });
                          showToast('تم تسجيل استرداد العهدة بنجاح.', 'success');
                          await Promise.all([loadDeposits(), onRefresh()]);
                        } catch (err) {
                          showToast(extractFriendlyError(err), 'error');
                        } finally {
                          setBusyId('');
                        }
                      }}
                      className="px-3 h-8 rounded-lg bg-emerald-600 text-white text-[11px] font-black"
                    >
                      استرداد العهدة
                    </button>
                  )}
                </div>
              </div>
            );
          })}
          {captainApps.length === 0 && <p className="text-xs m-muted text-center py-4">لا توجد طلبات كباتن حالياً.</p>}
        </div>
      </div>
    </div>
  );
};

export const Customer360Modal: React.FC<{
  customer: Profile | null;
  wallets: Wallet[];
  orders: Order[];
  tickets: SupportTicket[];
  onClose: () => void;
  onRefresh: () => Promise<void>;
}> = ({ customer, wallets, orders, tickets, onClose, onRefresh }) => {
  const { showToast } = useToast();
  if (!customer) return null;

  const userWallet = wallets.find((w) => w.ownerId === customer.uid && w.walletType === (customer.role === 'admin' ? 'citizen' : customer.role)) || wallets.find((w) => w.id === customer.uid);
  const userOrders = orders.filter((o) => o.citizenId === customer.uid || o.captainId === customer.uid);
  const userTickets = tickets.filter((t) => t.userId === customer.uid);
  const totalSpent = userOrders.filter((o) => o.status === 'delivered').reduce((s, o) => s + o.totalPrice, 0);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-xs" dir="rtl">
      <div className="m-card w-full max-w-2xl max-h-[88vh] overflow-y-auto space-y-4 border-2 border-[#D4AF37]">
        <div className="flex items-start justify-between border-b border-[var(--m-border)] pb-3">
          <div>
            <h3 className="text-base font-black flex items-center gap-2">
              <Eye className="w-4 h-4 text-[#D4AF37]" />
              MERSAL CUSTOMER 360 — {customer.fullName}
            </h3>
            <p className="text-[11px] font-mono m-muted mt-0.5" dir="ltr">
              {customer.phone || '—'} · {customer.role} · {customer.zoneName || 'غزة'}
            </p>
          </div>
          <button type="button" onClick={onClose} className="w-8 h-8 rounded-lg m-surface-2 flex items-center justify-center">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
          <div className="m-surface-2 rounded-xl p-2.5">
            <p className="m-muted font-bold">التوثيق</p>
            <p className={`font-black mt-0.5 ${customer.verificationStatus === 'unverified' ? 'text-amber-500' : 'text-emerald-600'}`}>
              {customer.verificationStatus === 'unverified' ? 'غير موثق' : 'موثق'}
            </p>
          </div>
          <div className="m-surface-2 rounded-xl p-2.5">
            <p className="m-muted font-bold">الرصيد (عرض فقط)</p>
            <p className="font-black tabular-nums mt-0.5 flex items-center gap-1">
              <WalletIcon className="w-3.5 h-3.5 text-[#D4AF37]" />
              {formatMoney(userWallet?.balance ?? 0)}
            </p>
          </div>
          <div className="m-surface-2 rounded-xl p-2.5">
            <p className="m-muted font-bold">الطلبات</p>
            <p className="font-black tabular-nums mt-0.5">{userOrders.length}</p>
          </div>
          <div className="m-surface-2 rounded-xl p-2.5">
            <p className="m-muted font-bold">قيمة التوصيل المنجزة</p>
            <p className="font-black tabular-nums mt-0.5">{formatMoney(totalSpent)}</p>
          </div>
        </div>

        <div className="flex flex-wrap gap-2 text-xs">
          {customer.phone && !customer.isBanned && (
            <button
              type="button"
              onClick={async () => {
                await adminToggleBanPhone(customer.phone, 'تعليق من لوحة Customer 360', true, undefined, customer.uid);
                showToast('تم حظر الحساب والرقم.', 'success');
                await onRefresh();
                onClose();
              }}
              className="px-3 h-8 rounded-lg bg-rose-600 text-white font-black"
            >
              تعليق / حظر
            </button>
          )}
          {customer.phone && customer.isBanned && (
            <button
              type="button"
              onClick={async () => {
                await adminUnbanPhone(customer.phone, customer.uid);
                showToast('تم فك الحظر عن الحساب.', 'success');
                await onRefresh();
                onClose();
              }}
              className="px-3 h-8 rounded-lg bg-emerald-600 text-white font-black"
            >
              إعادة تفعيل / فك الحظر
            </button>
          )}
          <span className="inline-flex items-center px-2.5 h-8 rounded-lg m-surface-2 font-bold">
            الحالة: <GenericStatusText status={customer.isBanned ? 'suspended' : customer.status} variant="adaptive" />
          </span>
        </div>

        <div className="space-y-2">
          <h4 className="text-xs font-black">آخر الطلبات ({userOrders.length})</h4>
          {userOrders.slice(0, 8).map((o) => (
            <div key={o.id} className="m-surface-2 rounded-xl p-2.5 flex items-center justify-between text-xs">
              <div>
                <p className="font-mono font-black">{o.orderCode} · {o.zoneName}</p>
                <p className="text-[10px] m-muted">{formatDateTime(o.createdAt)}</p>
              </div>
              <div className="text-left">
                <p className="font-black tabular-nums">{formatMoney(o.totalPrice)}</p>
                <OrderStatusText status={o.status} variant="adaptive" />
              </div>
            </div>
          ))}
          {userOrders.length === 0 && <p className="text-xs m-muted">لا توجد طلبات مسجلة.</p>}
        </div>

        {userTickets.length > 0 && (
          <div className="space-y-2">
            <h4 className="text-xs font-black">تذاكر الدعم ({userTickets.length})</h4>
            {userTickets.slice(0, 5).map((t) => (
              <div key={t.id} className="m-surface-2 rounded-xl p-2.5 text-xs">
                <p className="font-black">{t.subject}</p>
                <p className="text-[11px] m-muted mt-0.5">{t.message}</p>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

const STAFF_ROLES: Array<{ id: AdminStaffRole; label: string }> = [
  { id: 'super_admin', label: 'المدير الأعلى (Super Admin)' },
  { id: 'admin', label: 'مدير عام (Admin)' },
  { id: 'finance_admin', label: 'مدير مالي (Finance)' },
  { id: 'operations_admin', label: 'مدير عمليات (Operations)' },
  { id: 'registration_reviewer', label: 'مراجع تسجيل (Registration)' },
  { id: 'customer_support', label: 'دعم العملاء (Support)' },
  { id: 'viewer', label: 'مراقب عرض فقط (Viewer)' },
];

export const LegalAboutAndRolesPanel: React.FC<{
  settingsDraft: PlatformSettings;
  setSettingsDraft: React.Dispatch<React.SetStateAction<PlatformSettings>>;
  profiles: Profile[];
  refreshPublicConfig: () => Promise<void>;
  onRefresh: () => Promise<void>;
}> = ({ settingsDraft, setSettingsDraft, profiles, refreshPublicConfig, onRefresh }) => {
  const { showToast } = useToast();
  const [busy, setBusy] = useState(false);

  const admins = profiles.filter((p) => p.role === 'admin');

  const handleSaveLegal = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await adminSaveSettings(settingsDraft);
      await refreshPublicConfig();
      showToast('تم حفظ بيانات الشركة والهوية القانونية بنجاح.', 'success');
    } catch (err) {
      showToast(extractFriendlyError(err), 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      <form onSubmit={handleSaveLegal} className="m-card space-y-3">
        <h3 className="text-base font-black flex items-center gap-2">
          <ShieldCheck className="w-4 h-4 text-[#D4AF37]" />
          عن مِرسال والبيانات القانونية الرسمية
        </h3>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
          <div>
            <label className="font-bold block mb-1">اسم الشركة المالكة</label>
            <input
              value={settingsDraft.companyLegalName || 'شركة الركن لتكنولوجيا المعلومات'}
              onChange={(e) => setSettingsDraft((s) => ({ ...s, companyLegalName: e.target.value }))}
              className="m-input"
            />
          </div>
          <div>
            <label className="font-bold block mb-1">الموقع الرسمي</label>
            <input
              dir="ltr"
              value={settingsDraft.officialWebsite || ''}
              onChange={(e) => setSettingsDraft((s) => ({ ...s, officialWebsite: e.target.value }))}
              placeholder="https://mersal.ps"
              className="m-input font-mono"
            />
          </div>
          <div className="md:col-span-2">
            <label className="font-bold block mb-1">العنوان الرسمي</label>
            <input
              value={settingsDraft.officialAddress || ''}
              onChange={(e) => setSettingsDraft((s) => ({ ...s, officialAddress: e.target.value }))}
              placeholder="أدخل عنوان المكتب الرسمي في غزة"
              className="m-input"
            />
          </div>
          <div>
            <label className="font-bold block mb-1">هاتف الدعم الرسمي (بدون قيم افتراضية وهمية)</label>
            <input
              dir="ltr"
              value={settingsDraft.supportPhone || ''}
              onChange={(e) => setSettingsDraft((s) => ({ ...s, supportPhone: e.target.value }))}
              className="m-input font-mono"
            />
          </div>
          <div>
            <label className="font-bold block mb-1">البريد الإلكتروني الرسمي</label>
            <input
              dir="ltr"
              value={settingsDraft.supportEmail || ''}
              onChange={(e) => setSettingsDraft((s) => ({ ...s, supportEmail: e.target.value }))}
              className="m-input font-mono"
            />
          </div>
        </div>
        <button disabled={busy} className="h-10 px-5 rounded-xl gold-btn text-xs font-black disabled:opacity-50 inline-flex items-center gap-1.5">
          <CheckCircle2 className="w-3.5 h-3.5" />
          حفظ البيانات الرسمية
        </button>
      </form>

      <div className="m-card space-y-3">
        <h3 className="text-sm font-black">صلاحيات وأدوار فريق الإدارة ({admins.length})</h3>
        <div className="space-y-2">
          {admins.map((adm) => (
            <div key={adm.uid} className="m-surface-2 rounded-xl p-3 flex flex-wrap items-center justify-between gap-2 text-xs">
              <div>
                <p className="font-black">{adm.fullName}</p>
                <p className="font-mono text-[10px] m-muted">{adm.email}</p>
              </div>
              <select
                value={adm.staffRole || 'super_admin'}
                onChange={async (e) => {
                  try {
                    await updateDoc(doc(db, 'profiles', adm.uid), {
                      staffRole: e.target.value as AdminStaffRole,
                      updatedAt: new Date().toISOString(),
                    });
                    showToast('تم تحديث دور عضو الإدارة.', 'success');
                    await onRefresh();
                  } catch (err) {
                    showToast(extractFriendlyError(err), 'error');
                  }
                }}
                className="m-input h-8 text-xs w-56"
              >
                {STAFF_ROLES.map((r) => (
                  <option key={r.id} value={r.id}>{r.label}</option>
                ))}
              </select>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
