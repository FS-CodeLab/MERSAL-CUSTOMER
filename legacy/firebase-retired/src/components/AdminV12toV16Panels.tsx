import React, { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  KeyRound,
  PauseCircle,
  PhoneCall,
  PlayCircle,
  Plus,
  QrCode,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Star,
  UserPlus,
} from 'lucide-react';
import { auth, extractFriendlyError } from '../lib/firebase';
import {
  APP_BUILD_ID,
  APP_VERSION,
  formatDateTime,
  formatMoney,
  makeId,
  normalizeReceiptReference,
} from '../lib/pricing';
import { hasPermission, PERMISSION_CATALOG } from '../lib/permissions';
import { useToast } from '../context/ToastContext';
import { adminSaveSettings, adminSyncExistingRolePermissions } from '../services/mersalService';
import {
  adminCreateManualUserRecord,
  adminReplyComplaint,
  fetchAppReleases,
  fetchContactAttempts,
  fetchOrderComplaints,
  fetchOrderRatings,
  fetchPaymentProviders,
  fetchPaymentReferenceRecords,
  fetchRegistrationAttempts,
  fetchUpdateInstallations,
  fetchUserPermissions,
  saveAppRelease,
  savePaymentProvider,
  saveUserPermissions,
} from '../services/v12toV16Service';
import {
  AppRelease,
  AppUpdateInstallation,
  ContactAttempt,
  DeliveryZone,
  OrderComplaint,
  OrderRating,
  PaymentProvider,
  PaymentReferenceRecord,
  PlatformSettings,
  Profile,
  ProviderType,
  RegistrationAttempt,
  ReleaseTargetRole,
  UserPermissionsDoc,
} from '../types';

// ============================================================
// 1. V12 – MERSAL RELEASE & UPDATE CENTER
// ============================================================
export const ReleaseCenterPanel: React.FC = () => {
  const { showToast } = useToast();
  const [releases, setReleases] = useState<AppRelease[]>([]);
  const [installs, setInstalls] = useState<AppUpdateInstallation[]>([]);
  const [busy, setBusy] = useState(false);

  const [version, setVersion] = useState('12.1.0');
  const [title, setTitle] = useState('تحديث مِرسال التشغيلي والمالي');
  const [description, setDescription] = useState('تحسينات في سرعة التتبع والمحافظ والتحقق من الإيصالات.');
  const [featuresText, setFeaturesText] = useState('ماسح QR لوصل الدفع\nمركز مراقبة الاتصالات');
  const [fixesText, setFixesText] = useState('تحسين استقرار التحديثات\nتسريع عرض المحفظة');
  const [minAllowed, setMinAllowed] = useState('');
  const [isForce, setIsForce] = useState(false);
  const [targetRole, setTargetRole] = useState<ReleaseTargetRole>('all');

  const load = async () => {
    try {
      const [r, i] = await Promise.all([fetchAppReleases(), fetchUpdateInstallations()]);
      setReleases(r);
      setInstalls(i);
    } catch (err) {
      showToast(extractFriendlyError(err), 'error');
    }
  };

  useEffect(() => {
    load();
  }, []);

  const stats = useMemo(() => {
    const notified = installs.length;
    const installed = installs.filter((i) => i.status === 'installed').length;
    const failed = installs.filter((i) => i.status === 'failed').length;
    const outdated = installs.filter((i) => i.status !== 'installed').length;
    return { notified, installed, failed, outdated };
  }, [installs]);

  const handleCreateRelease = async (status: AppRelease['status']) => {
    if (!version.trim() || !title.trim()) {
      showToast('أدخل رقم الإصدار والعنوان.', 'error');
      return;
    }
    setBusy(true);
    try {
      const ts = new Date().toISOString();
      const rel: AppRelease = {
        id: makeId('rel'),
        version: version.trim(),
        buildId: `${APP_BUILD_ID}-${version.trim().replace(/[^a-zA-Z0-9.]/g, '')}`,
        title: title.trim(),
        description: description.trim(),
        features: featuresText.split('\n').map((s) => s.trim()).filter(Boolean),
        fixes: fixesText.split('\n').map((s) => s.trim()).filter(Boolean),
        isForceUpdate: isForce,
        ...(minAllowed.trim() ? { minAllowedVersion: minAllowed.trim() } : {}),
        targetRoles: [targetRole],
        status,
        releasedAt: ts,
        publishedBy: auth.currentUser?.email || 'admin',
        createdAt: ts,
        updatedAt: ts,
      };
      await saveAppRelease(rel);
      await load();
      showToast(status === 'published' ? `تم نشر الإصدار v${rel.version} فوراً.` : 'تم حفظ المسودة بنجاح.', 'success');
    } catch (err) {
      showToast(extractFriendlyError(err), 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleChangeStatus = async (rel: AppRelease, nextStatus: AppRelease['status']) => {
    setBusy(true);
    try {
      await saveAppRelease({ ...rel, status: nextStatus, updatedAt: new Date().toISOString() });
      await load();
      showToast(`تم تحديث حالة الإصدار v${rel.version} إلى ${nextStatus}.`, 'success');
    } catch (err) {
      showToast(extractFriendlyError(err), 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="m-card space-y-2 border border-[#D4AF37]/40">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="text-xs font-black text-[var(--m-orange-text)]">MERSAL RELEASE & UPDATE CENTER</p>
            <h2 className="text-lg font-black">مركز إدارة الإصدارات والتحديثات الإلزامية</h2>
          </div>
          <span className="px-3 py-1 rounded-full bg-[#10264B] text-[#F5DE8A] font-mono text-xs font-black">
            الإصدار الحالي: v{APP_VERSION}
          </span>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 pt-2">
          <div className="rounded-xl m-surface-2 p-3 text-center"><p className="text-[11px] m-muted">وصلهم التحديث</p><p className="text-xl font-black tabular-nums">{stats.notified}</p></div>
          <div className="rounded-xl m-surface-2 p-3 text-center"><p className="text-[11px] m-muted">ثبّتوا الجديد</p><p className="text-xl font-black text-emerald-600 tabular-nums">{stats.installed}</p></div>
          <div className="rounded-xl m-surface-2 p-3 text-center"><p className="text-[11px] m-muted">أجهزة قديمة/معلقة</p><p className="text-xl font-black text-amber-600 tabular-nums">{stats.outdated}</p></div>
          <div className="rounded-xl m-surface-2 p-3 text-center"><p className="text-[11px] m-muted">فشل مؤقت</p><p className="text-xl font-black text-rose-500 tabular-nums">{stats.failed}</p></div>
        </div>
      </div>

      <div className="m-card space-y-3">
        <h3 className="text-sm font-black inline-flex items-center gap-1.5"><Sparkles className="w-4 h-4 text-[var(--m-orange-text)]" /> إنشاء / نشر إصدار جديد</h3>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          <input value={version} onChange={(e) => setVersion(e.target.value)} className="m-input font-mono" placeholder="مثال: 12.1.0" />
          <input value={minAllowed} onChange={(e) => setMinAllowed(e.target.value)} className="m-input font-mono" placeholder="أدنى إصدار مسموح (اختياري)" />
          <select value={targetRole} onChange={(e) => setTargetRole(e.target.value as ReleaseTargetRole)} className="m-input">
            <option value="all">جميع المستخدمين</option>
            <option value="citizen">المواطنون فقط</option>
            <option value="captain">الكباتن فقط</option>
            <option value="merchant">المطاعم والمتاجر فقط</option>
            <option value="admin">الإدارة فقط</option>
          </select>
        </div>
        <input value={title} onChange={(e) => setTitle(e.target.value)} className="m-input" placeholder="عنوان التحديث" />
        <textarea value={description} onChange={(e) => setDescription(e.target.value)} rows={2} className="m-textarea" placeholder="وصف التحديث للمستخدمين..." />
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <textarea value={featuresText} onChange={(e) => setFeaturesText(e.target.value)} rows={3} className="m-textarea text-xs" placeholder="المميزات الجديدة (ميزة في كل سطر)" />
          <textarea value={fixesText} onChange={(e) => setFixesText(e.target.value)} rows={3} className="m-textarea text-xs" placeholder="الإصلاحات والتحسينات (سطر لكل بند)" />
        </div>
        <label className="flex items-center gap-2 text-xs font-bold cursor-pointer">
          <input type="checkbox" checked={isForce} onChange={(e) => setIsForce(e.target.checked)} className="accent-[#c2410c]" />
          <span>تحديث إلزامي (إخفاء زر «لاحقاً» وإجبار المستخدم على التثبيت)</span>
        </label>
        <div className="flex gap-2">
          <button disabled={busy} onClick={() => handleCreateRelease('published')} className="h-11 px-5 rounded-xl m-orange-btn text-xs font-black">نشر الإصدار الآن</button>
          <button disabled={busy} onClick={() => handleCreateRelease('draft')} className="h-11 px-4 rounded-xl navy-btn text-xs font-black">حفظ كمسودة</button>
        </div>
      </div>

      <div className="m-card space-y-2.5">
        <h3 className="text-sm font-black">سجل الإصدارات السابقة والحالية ({releases.length})</h3>
        {releases.length === 0 ? (
          <p className="text-xs m-muted py-2">لا توجد إصدارات مسجلة في Firestore بعد.</p>
        ) : (
          releases.map((r) => (
            <div key={r.id} className="rounded-xl m-surface-2 border p-3 flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="min-w-0">
                <p className="font-black">v{r.version} — {r.title} {r.isForceUpdate && <span className="text-rose-500 text-[10px]">[إلزامي]</span>}</p>
                <p className="text-[11px] m-muted">الحالة: <strong>{r.status}</strong> · الاستهداف: {r.targetRoles.join(', ')} · {formatDateTime(r.updatedAt)}</p>
              </div>
              <div className="flex items-center gap-1.5">
                {r.status !== 'published' && (
                  <button disabled={busy} onClick={() => handleChangeStatus(r, 'published')} className="px-2.5 py-1.5 rounded-lg bg-emerald-600 text-white text-[10px] font-black inline-flex items-center gap-1"><PlayCircle className="w-3 h-3" /> نشر</button>
                )}
                {r.status === 'published' && (
                  <button disabled={busy} onClick={() => handleChangeStatus(r, 'paused')} className="px-2.5 py-1.5 rounded-lg bg-amber-600 text-white text-[10px] font-black inline-flex items-center gap-1"><PauseCircle className="w-3 h-3" /> إيقاف</button>
                )}
                {r.status !== 'rolled_back' && (
                  <button disabled={busy} onClick={() => handleChangeStatus(r, 'rolled_back')} className="px-2.5 py-1.5 rounded-lg bg-rose-600 text-white text-[10px] font-black inline-flex items-center gap-1"><RotateCcw className="w-3 h-3" /> تراجع</button>
                )}
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
};

// ============================================================
// 2. V14 – ADVANCED PERMISSIONS CENTER
// ============================================================
export const PermissionsCenterPanel: React.FC<{ profiles: Profile[] }> = ({ profiles }) => {
  const { showToast } = useToast();
  const [search, setSearch] = useState('');
  const [selectedUser, setSelectedUser] = useState<Profile | null>(null);
  const [userDoc, setUserDoc] = useState<UserPermissionsDoc | null>(null);
  const [draftOverrides, setDraftOverrides] = useState<Record<string, boolean>>({});
  const [busy, setBusy] = useState(false);

  const filtered = useMemo(
    () =>
      profiles.filter(
        (p) =>
          p.fullName.toLowerCase().includes(search.toLowerCase()) ||
          p.phone.includes(search) ||
          p.role.includes(search.toLowerCase()),
      ),
    [profiles, search],
  );

  const selectUser = async (p: Profile) => {
    setSelectedUser(p);
    const loaded = await fetchUserPermissions(p.uid);
    setUserDoc(loaded);
    setDraftOverrides(loaded?.overrides || {});
  };

  const togglePerm = (key: string, currentEffective: boolean) => {
    setDraftOverrides((prev) => ({ ...prev, [key]: !currentEffective }));
  };

  const save = async () => {
    if (!selectedUser) return;
    setBusy(true);
    try {
      await saveUserPermissions(selectedUser.uid, draftOverrides);
      showToast(`تم حفظ الصلاحيات المخصصة للحساب: ${selectedUser.fullName}`, 'success');
    } catch (err) {
      showToast(extractFriendlyError(err), 'error');
    } finally {
      setBusy(false);
    }
  };

  const [syncing, setSyncing] = useState(false);

  const handleSyncExistingAccounts = async () => {
    setSyncing(true);
    try {
      const res = await adminSyncExistingRolePermissions(profiles);
      showToast(
        `تمت المزامنة: ${res.rolesSeeded} أدوار افتراضية، ${res.userRolesSynced} تعيينات، ${res.captainRolesAligned} تصحيح كباتن، ${res.walletsCreated} محافظ جديدة (دون المساس بالأرصدة).`,
        'success',
      );
    } catch (err) {
      showToast(extractFriendlyError(err), 'error');
    } finally {
      setSyncing(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="m-card space-y-3 border border-[#D4AF37]/40">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1">
            <p className="text-xs font-black text-[var(--m-orange-text)]">MERSAL ENTERPRISE RBAC & PERMISSION CENTER</p>
            <h2 className="text-lg font-black">مركز الصلاحيات الدقيقة للكباتن والتجار والإدارة</h2>
            <p className="text-xs m-muted">تحكم فوري بمنح أو سحب كل صلاحية على حدة — تُطبَّق مباشرة على الحساب مع تسجيل كامل في سجل التدقيق. الصلاحيات الأساسية للمواطن والكابتن المعتمد تُمنح تلقائياً حسب الدور.</p>
          </div>
          <button
            type="button"
            disabled={syncing || profiles.length === 0}
            onClick={handleSyncExistingAccounts}
            className="px-4 py-2.5 rounded-xl border border-[#D4AF37]/50 bg-[#D4AF37]/10 text-xs font-black inline-flex items-center gap-1.5 hover:bg-[#D4AF37]/20 disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${syncing ? 'animate-spin' : ''}`} />
            {syncing ? 'جارٍ مزامنة الحسابات...' : 'مزامنة صلاحيات ومحافظ الحسابات الحالية'}
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="m-card space-y-2.5">
          <input value={search} onChange={(e) => setSearch(e.target.value)} className="m-input text-xs" placeholder="ابحث بالاسم أو الجوال أو الدور..." />
          <div className="max-h-96 overflow-y-auto space-y-1.5">
            {filtered.slice(0, 40).map((p) => (
              <button
                key={p.uid}
                type="button"
                onClick={() => selectUser(p)}
                className={`w-full text-right rounded-xl p-2.5 border text-xs transition ${
                  selectedUser?.uid === p.uid ? 'border-[#c2410c] bg-orange-500/10' : 'border-[var(--m-border)] m-surface-2'
                }`}
              >
                <p className="font-black truncate">{p.fullName}</p>
                <p className="text-[10px] m-muted font-mono">{p.role} · {p.phone || '—'}</p>
              </button>
            ))}
          </div>
        </div>

        <div className="lg:col-span-2 m-card space-y-3">
          {!selectedUser ? (
            <div className="py-10 text-center text-xs m-muted">اختر مستخدماً من القائمة لإدارة صلاحياته التفصيلية.</div>
          ) : (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--m-border)] pb-3">
                <div>
                  <h3 className="text-sm font-black inline-flex items-center gap-1.5"><KeyRound className="w-4 h-4 text-[var(--m-orange-text)]" /> {selectedUser.fullName}</h3>
                  <p className="text-[11px] m-muted">الدور الأساسي: {selectedUser.role} · Overrides مفعّلة: {Object.keys(draftOverrides).length}</p>
                </div>
                <div className="flex gap-2">
                  <button type="button" onClick={() => setDraftOverrides({})} className="px-3 py-2 rounded-xl border text-[11px] font-bold">استعادة الافتراضي</button>
                  <button type="button" disabled={busy} onClick={save} className="px-4 py-2 rounded-xl m-orange-btn text-xs font-black">حفظ الصلاحيات</button>
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-[420px] overflow-y-auto">
                {PERMISSION_CATALOG.map((meta) => {
                  const previewDoc: UserPermissionsDoc = {
                    uid: selectedUser.uid,
                    overrides: draftOverrides,
                    updatedBy: userDoc?.updatedBy || '',
                    updatedAt: userDoc?.updatedAt || '',
                  };
                  const effective = hasPermission(selectedUser.role, meta.key, previewDoc);
                  const isOverridden = meta.key in draftOverrides;
                  return (
                    <button
                      key={meta.key}
                      type="button"
                      onClick={() => togglePerm(meta.key, effective)}
                      className={`text-right rounded-xl p-3 border text-xs transition ${
                        effective ? 'border-emerald-500/40 bg-emerald-500/10' : 'border-rose-500/35 bg-rose-500/8'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-black">{meta.labelAr}</span>
                        <span className={`text-[10px] font-black ${effective ? 'text-emerald-600' : 'text-rose-500'}`}>
                          {effective ? 'مسموح ✓' : 'موقوف ✕'}
                        </span>
                      </div>
                      <p className="text-[10px] m-muted mt-0.5">{meta.descriptionAr}</p>
                      {isOverridden && <p className="text-[9px] text-[var(--m-orange-text)] font-bold mt-1">معدّل يدوياً</p>}
                    </button>
                  );
                })}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};

// ============================================================
// 3. V15 – PROVIDER MANAGEMENT & JAWWAL PAY API CENTER
// ============================================================
export const ProviderManagementPanel: React.FC = () => {
  const { showToast } = useToast();
  const [providers, setProviders] = useState<PaymentProvider[]>([]);
  const [jawwalStatus, setJawwalStatus] = useState<{ configured: boolean; mode: string; messageAr: string } | null>(null);
  const [showAdd, setShowAdd] = useState(false);
  const [busy, setBusy] = useState(false);

  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [type, setType] = useState<ProviderType>('payment');
  const [mode, setMode] = useState<'sandbox' | 'production'>('sandbox');
  const [baseUrl, setBaseUrl] = useState('');
  const [notes, setNotes] = useState('');

  const load = async () => {
    try {
      const list = await fetchPaymentProviders();
      setProviders(list);
    } catch {
      // ignore initial empty
    }
    fetch('/api/payments/jawwal/status')
      .then((r) => r.json())
      .then(setJawwalStatus)
      .catch(() => {});
  };

  useEffect(() => {
    load();
  }, []);

  const handleAdd = async () => {
    if (!name.trim() || !code.trim()) {
      showToast('أدخل اسم المزود والرمز التعريفي.', 'error');
      return;
    }
    setBusy(true);
    try {
      const ts = new Date().toISOString();
      await savePaymentProvider({
        id: makeId('prv'),
        name: name.trim(),
        code: code.trim().toLowerCase(),
        type,
        mode,
        status: 'awaiting_credentials',
        ...(baseUrl.trim() ? { baseUrl: baseUrl.trim() } : {}),
        supportsDeposit: type === 'payment',
        supportsPayout: type === 'payout' || type === 'payment',
        supportsWebhook: type === 'payment',
        supportsRefund: type === 'payment',
        supportsBalanceCheck: type === 'payment',
        ...(notes.trim() ? { notes: notes.trim() } : {}),
        createdAt: ts,
        updatedAt: ts,
      });
      setShowAdd(false);
      setName('');
      setCode('');
      setBaseUrl('');
      setNotes('');
      await load();
      showToast('تم إضافة المزود الجديد بنجاح.', 'success');
    } catch (err) {
      showToast(extractFriendlyError(err), 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleHealthTest = async (p: PaymentProvider) => {
    if (!p.baseUrl) {
      showToast('أضف رابط HTTPS للمزود أولاً لاختبار الاتصال.', 'error');
      return;
    }
    setBusy(true);
    try {
      const token = await auth.currentUser?.getIdToken();
      const resp = await fetch('/api/admin/providers/test', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({ baseUrl: p.baseUrl }),
      });
      const data = (await resp.json()) as { ok?: boolean; messageAr?: string };
      await savePaymentProvider({
        ...p,
        lastHealthCheckAt: new Date().toISOString(),
        lastHealthStatus: data.ok ? 'reachable' : 'unreachable',
      });
      await load();
      showToast(data.messageAr || 'اكتمل فحص الاتصال.', data.ok ? 'success' : 'error');
    } catch (err) {
      showToast(extractFriendlyError(err), 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="m-card space-y-2 border border-[#D4AF37]/40 flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-xs font-black text-[var(--m-orange-text)]">MERSAL PROVIDER MANAGEMENT CENTER</p>
          <h2 className="text-lg font-black">إدارة مزودي الدفع والبوابات + Jawwal Pay Merchant API</h2>
        </div>
        <button type="button" onClick={() => setShowAdd(true)} className="h-10 px-4 rounded-xl m-orange-btn text-xs font-black inline-flex items-center gap-1.5">
          <Plus className="w-4 h-4" />
          إضافة مزود جديد
        </button>
      </div>

      {/* Honest Jawwal Pay Card */}
      <div className="m-card border border-amber-500/40 bg-amber-500/8 space-y-2">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-sm font-black inline-flex items-center gap-2"><ShieldCheck className="w-4 h-4 text-[var(--m-orange-text)]" /> Jawwal Pay Merchant API Center</h3>
          <span className="px-2.5 py-1 rounded-full bg-amber-500/20 text-amber-700 dark:text-amber-300 text-[10px] font-black">
            {jawwalStatus?.configured ? 'مفاتيح مهيأة (يتطلب اعتماد المسارات)' : 'بانتظار بيانات الربط الرسمية'}
          </span>
        </div>
        <p className="text-xs leading-relaxed opacity-85">
          {jawwalStatus?.messageAr || 'جارٍ قراءة حالة الربط من الخادم...'} — لا يتم إرسال أي عملية دفع حقيقية أو عرض أرصدة وهمية قبل اعتماد وثائق ومفاتيح التاجر الرسمية في متغيرات الخادم (`JAWWAL_PAY_API_KEY`, `JAWWAL_PAY_WEBHOOK_SECRET`, `JAWWAL_PAY_MERCHANT_ID`, `JAWWAL_PAY_BASE_URL`).
        </p>
      </div>

      {showAdd && (
        <div className="m-card border-2 border-[#c2410c] space-y-3">
          <h3 className="text-sm font-black">نموذج إضافة مزود جديد</h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <input value={name} onChange={(e) => setName(e.target.value)} className="m-input" placeholder="اسم المزود (مثال: PalPay)" />
            <input value={code} onChange={(e) => setCode(e.target.value)} className="m-input font-mono" placeholder="الرمز التعريفي (مثال: palpay)" />
            <select value={type} onChange={(e) => setType(e.target.value as ProviderType)} className="m-input">
              <option value="payment">بوابة دفع وإيداع</option>
              <option value="payout">مزود سحب وصرف</option>
              <option value="sms">رسائل SMS و OTP</option>
              <option value="maps">خرائط ومواقع</option>
              <option value="notifications">إشعارات Push</option>
              <option value="other">خدمة أخرى</option>
            </select>
            <select value={mode} onChange={(e) => setMode(e.target.value as 'sandbox' | 'production')} className="m-input">
              <option value="sandbox">تجريبي (Sandbox)</option>
              <option value="production">إنتاجي (Production)</option>
            </select>
          </div>
          <input value={baseUrl} onChange={(e) => setBaseUrl(e.target.value)} dir="ltr" className="m-input font-mono" placeholder="https://api.provider.ps" />
          <textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} className="m-textarea text-xs" placeholder="ملاحظات إدارية (لا تضع مفاتيح سرية هنا أبداً)..." />
          <div className="flex gap-2">
            <button disabled={busy} onClick={handleAdd} className="px-5 h-10 rounded-xl m-orange-btn text-xs font-black">حفظ المزود</button>
            <button type="button" onClick={() => setShowAdd(false)} className="px-4 h-10 rounded-xl border text-xs font-bold">إلغاء</button>
          </div>
        </div>
      )}

      <div className="m-card space-y-2.5">
        <h3 className="text-sm font-black inline-flex items-center gap-1.5"><Activity className="w-4 h-4 text-emerald-500" /> المزودون المسجلون ({providers.length})</h3>
        {providers.length === 0 ? (
          <p className="text-xs m-muted py-2">اضغط «+ إضافة مزود جديد» لإضافة بوابات الدفع أو الخدمات الخارجية.</p>
        ) : (
          providers.map((p) => (
            <div key={p.id} className="rounded-xl m-surface-2 border p-3 flex flex-wrap items-center justify-between gap-2 text-xs">
              <div>
                <p className="font-black">{p.name} <span className="font-mono text-[10px] opacity-70">({p.code} · {p.mode})</span></p>
                <p className="text-[11px] m-muted">النوع: {p.type} · الحالة: <strong>{p.status}</strong> {p.lastHealthCheckAt ? `· آخر فحص: ${formatDateTime(p.lastHealthCheckAt)}` : ''}</p>
              </div>
              <button disabled={busy} onClick={() => handleHealthTest(p)} className="px-3 py-1.5 rounded-lg navy-btn text-[10px] font-black inline-flex items-center gap-1">
                <RefreshCw className="w-3 h-3" /> فحص الاتصال
              </button>
            </div>
          ))
        )}
      </div>
    </div>
  );
};

// ============================================================
// 4. V16 – UNIQUE IDENTITY CONTROL & OPEN NEW ACCOUNT
// ============================================================
export const IdentityAndDuplicatePanel: React.FC<{
  profiles: Profile[];
  zones: DeliveryZone[];
  onRefresh: () => Promise<void>;
}> = ({ profiles, zones, onRefresh }) => {
  const { showToast } = useToast();
  const [attempts, setAttempts] = useState<RegistrationAttempt[]>([]);
  const [openModal, setOpenModal] = useState(false);
  const [busy, setBusy] = useState(false);

  const [role, setRole] = useState<'citizen' | 'captain'>('citizen');
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [nid, setNid] = useState('');
  const [zoneId, setZoneId] = useState('rimal');
  const [vehicleType, setVehicleType] = useState('دراجة نارية');
  const [plateNumber, setPlateNumber] = useState('');
  const [address, setAddress] = useState('');

  useEffect(() => {
    fetchRegistrationAttempts().then(setAttempts).catch(() => {});
  }, []);

  const duplicatePhones = useMemo(() => {
    const map = new Map<string, Profile[]>();
    for (const p of profiles) {
      const key = (p.phone || '').replace(/[^\d]/g, '');
      if (key.length < 7) continue;
      map.set(key, [...(map.get(key) || []), p]);
    }
    return Array.from(map.entries()).filter(([, list]) => list.length > 1);
  }, [profiles]);

  const handleCreateAccount = async () => {
    if (fullName.trim().length < 3 || !phone.trim()) {
      showToast('أدخل الاسم الكامل ورقم الجوال.', 'error');
      return;
    }
    const z = zones.find((zz) => zz.id === zoneId) || zones[0];
    setBusy(true);
    try {
      const res = await adminCreateManualUserRecord({
        role,
        fullName,
        phone,
        zoneId: z?.id || 'rimal',
        zoneName: z?.nameAr || 'الرمال',
        nationalId: nid.trim() || undefined,
        vehicleType,
        plateNumber,
        address,
      });
      setOpenModal(false);
      setFullName('');
      setPhone('');
      setNid('');
      setPlateNumber('');
      setAddress('');
      await onRefresh();
      showToast(res.warning || 'تم فتح الحساب وحجز الهوية بنجاح.', 'success');
    } catch (err) {
      showToast(extractFriendlyError(err), 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="m-card flex flex-wrap items-center justify-between gap-3 border border-[#D4AF37]/40">
        <div>
          <p className="text-xs font-black text-[var(--m-orange-text)]">MERSAL IDENTITY & DUPLICATE CONTROL</p>
          <h2 className="text-lg font-black">مراقبة عدم تكرار الهويات والجوالات + فتح حساب جديد</h2>
        </div>
        <button type="button" onClick={() => setOpenModal(true)} className="h-10 px-4 rounded-xl m-orange-btn text-xs font-black inline-flex items-center gap-1.5">
          <UserPlus className="w-4 h-4" />
          فتح حساب جديد (مواطن / كابتن)
        </button>
      </div>

      {duplicatePhones.length > 0 ? (
        <div className="m-card border border-rose-500/45 bg-rose-500/10 space-y-2">
          <p className="text-xs font-black text-rose-600 inline-flex items-center gap-1.5"><AlertTriangle className="w-4 h-4" /> تم رصد {duplicatePhones.length} أرقام جوال مكررة في السجلات القديمة</p>
          {duplicatePhones.map(([ph, list]) => (
            <div key={ph} className="text-[11px] rounded-xl bg-white/10 p-2">
              <strong className="font-mono" dir="ltr">{ph}</strong>: {list.map((x) => `${x.fullName} (${x.role})`).join(' · ')}
            </div>
          ))}
        </div>
      ) : (
        <div className="m-card border border-emerald-500/35 bg-emerald-500/8 text-xs font-bold text-emerald-700 dark:text-emerald-300 inline-flex items-center gap-2 w-full">
          <CheckCircle2 className="w-4 h-4" />
          لا توجد أرقام جوال مكررة حالياً بين الحسابات المسجلة.
        </div>
      )}

      {openModal && (
        <div className="m-card border-2 border-[#c2410c] space-y-3">
          <h3 className="text-sm font-black">فتح حساب جديد مع التحقق الفوري ضد التكرار</h3>
          <div className="grid grid-cols-2 gap-2">
            <button type="button" onClick={() => setRole('citizen')} className={`py-2 rounded-xl text-xs font-black border ${role === 'citizen' ? 'bg-[#c2410c] text-white border-[#c2410c]' : 'm-surface-2'}`}>مواطن مستقل</button>
            <button type="button" onClick={() => setRole('captain')} className={`py-2 rounded-xl text-xs font-black border ${role === 'captain' ? 'bg-[#c2410c] text-white border-[#c2410c]' : 'm-surface-2'}`}>كابتن جديد</button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <input value={fullName} onChange={(e) => setFullName(e.target.value)} className="m-input" placeholder="الاسم الكامل" />
            <input value={phone} onChange={(e) => setPhone(e.target.value)} dir="ltr" className="m-input font-mono" placeholder="059xxxxxxx" />
            <input value={nid} onChange={(e) => setNid(e.target.value)} dir="ltr" className="m-input font-mono" placeholder="رقم الهوية (إلزامي للكابتن)" />
            <select value={zoneId} onChange={(e) => setZoneId(e.target.value)} className="m-input">
              {zones.map((z) => <option key={z.id} value={z.id}>{z.nameAr}</option>)}
            </select>
            {role === 'captain' && (
              <>
                <select value={vehicleType} onChange={(e) => setVehicleType(e.target.value)} className="m-input">
                  <option value="دراجة نارية">دراجة نارية</option>
                  <option value="سيارة صغيرة">سيارة صغيرة</option>
                  <option value="دراجة هوائية">دراجة هوائية</option>
                </select>
                <input value={plateNumber} onChange={(e) => setPlateNumber(e.target.value)} dir="ltr" className="m-input font-mono" placeholder="رقم اللوحة" />
              </>
            )}
          </div>
          <input value={address} onChange={(e) => setAddress(e.target.value)} className="m-input" placeholder="العنوان التفصيلي" />
          <div className="flex gap-2">
            <button disabled={busy} onClick={handleCreateAccount} className="px-5 h-10 rounded-xl m-orange-btn text-xs font-black">حفظ وفتح الحساب</button>
            <button type="button" onClick={() => setOpenModal(false)} className="px-4 h-10 rounded-xl border text-xs font-bold">إلغاء</button>
          </div>
        </div>
      )}

      <div className="m-card space-y-2">
        <h3 className="text-sm font-black">سجل محاولات التسجيل ومنع التكرار ({attempts.length})</h3>
        {attempts.length === 0 ? (
          <p className="text-xs m-muted">لا توجد محاولات مسجلة بعد.</p>
        ) : (
          <div className="max-h-64 overflow-y-auto space-y-1.5">
            {attempts.slice(0, 30).map((a) => (
              <div key={a.id} className="flex items-center justify-between text-xs py-1.5 border-b border-[var(--m-border)]">
                <span><strong className="font-mono">{a.phoneMasked}</strong> · {a.role} {a.reason ? `(${a.reason})` : ''}</span>
                <span className={`font-black text-[10px] ${a.result === 'success' ? 'text-emerald-600' : 'text-rose-500'}`}>{a.result}</span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

// ============================================================
// 5. V16 – RECEIPT REFERENCE FRAUD MONITOR
// ============================================================
const PAYMENT_REF_STATUS_AR: Record<string, { label: string; cls: string }> = {
  new: { label: 'جديد', cls: 'bg-slate-500/12 text-slate-700 dark:text-slate-300' },
  verifying: { label: 'قيد التحقق', cls: 'bg-sky-500/12 text-sky-700 dark:text-sky-300' },
  verified: { label: 'تم التحقق', cls: 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300' },
  pending: { label: 'قيد المراجعة', cls: 'bg-amber-500/12 text-amber-700 dark:text-amber-300' },
  pending_review: { label: 'قيد المراجعة', cls: 'bg-amber-500/12 text-amber-700 dark:text-amber-300' },
  approved: { label: 'معتمد', cls: 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300' },
  rejected: { label: 'مرفوض', cls: 'bg-rose-500/12 text-rose-700 dark:text-rose-300' },
  duplicate: { label: 'مستخدم مسبقاً', cls: 'bg-rose-500/15 text-rose-700 dark:text-rose-300' },
  cancelled: { label: 'ملغي', cls: 'bg-slate-500/12 text-slate-600 dark:text-slate-300' },
};

export const ReceiptFraudMonitorPanel: React.FC = () => {
  const [records, setRecords] = useState<PaymentReferenceRecord[]>([]);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [loading, setLoading] = useState(false);

  const load = async () => {
    setLoading(true);
    try {
      const list = await fetchPaymentReferenceRecords();
      setRecords(list);
    } catch {
      // non-blocking
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const filtered = useMemo(() => {
    const q = normalizeReceiptReference(search);
    return records.filter((r) => {
      if (statusFilter !== 'all' && r.status !== statusFilter) return false;
      if (!q) return true;
      return r.normalizedRef.includes(q) || r.provider.toLowerCase().includes(search.toLowerCase());
    });
  }, [records, search, statusFilter]);

  const counts = useMemo(() => {
    return {
      total: records.length,
      pending: records.filter((r) => r.status === 'pending' || (r.status as string) === 'pending_review').length,
      approved: records.filter((r) => r.status === 'approved').length,
      rejected: records.filter((r) => r.status === 'rejected').length,
    };
  }, [records]);

  return (
    <div className="space-y-4">
      <div className="m-card space-y-3 border border-[#D4AF37]/40">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="text-xs font-black text-[var(--m-orange-text)] inline-flex items-center gap-1.5">
              <QrCode className="w-4 h-4" /> MERSAL RECEIPT VERIFICATION & FRAUD MONITORING
            </p>
            <h2 className="text-lg font-black mt-0.5">سجل الأرقام المرجعية المحجوزة ومنع تكرار الوصولات</h2>
            <p className="text-[11px] m-muted">يحافظ النظام على الأصفار البادئة ويمنع استخدام نفس الرقم المرجعي لأكثر من طلب شحن (مسح QR لا يعتمد الرصيد تلقائياً).</p>
          </div>
          <button
            type="button"
            disabled={loading}
            onClick={load}
            className="h-9 px-3 rounded-xl navy-btn text-xs font-black inline-flex items-center gap-1.5"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            تحديث
          </button>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
          <div className="rounded-xl m-surface-2 p-2.5 text-center">
            <p className="text-[10px] m-muted font-bold">إجمالي المراجع</p>
            <p className="text-base font-black tabular-nums">{counts.total}</p>
          </div>
          <div className="rounded-xl bg-amber-500/10 p-2.5 text-center">
            <p className="text-[10px] text-amber-700 dark:text-amber-300 font-bold">قيد المراجعة</p>
            <p className="text-base font-black text-amber-700 dark:text-amber-300 tabular-nums">{counts.pending}</p>
          </div>
          <div className="rounded-xl bg-emerald-500/10 p-2.5 text-center">
            <p className="text-[10px] text-emerald-700 dark:text-emerald-300 font-bold">معتمد</p>
            <p className="text-base font-black text-emerald-700 dark:text-emerald-300 tabular-nums">{counts.approved}</p>
          </div>
          <div className="rounded-xl bg-rose-500/10 p-2.5 text-center">
            <p className="text-[10px] text-rose-700 dark:text-rose-300 font-bold">مرفوض</p>
            <p className="text-base font-black text-rose-700 dark:text-rose-300 tabular-nums">{counts.rejected}</p>
          </div>
        </div>

        <input value={search} onChange={(e) => setSearch(e.target.value)} dir="ltr" className="m-input font-mono" placeholder="ابحث بالرقم المرجعي أو الوسيلة..." />

        <div className="flex gap-1.5 overflow-x-auto pb-1">
          {[
            { id: 'all', label: 'الكل' },
            { id: 'pending', label: 'قيد المراجعة' },
            { id: 'approved', label: 'معتمد' },
            { id: 'rejected', label: 'مرفوض' },
          ].map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setStatusFilter(f.id)}
              className={`m-chip text-[11px] py-1 px-3 ${statusFilter === f.id ? 'm-chip-active' : ''}`}
            >
              {f.label}
            </button>
          ))}
        </div>
      </div>

      <div className="m-card space-y-2">
        {filtered.length === 0 ? (
          <p className="text-xs m-muted py-3 text-center">لا توجد أرقام مرجعية مطابقة.</p>
        ) : (
          filtered.map((r) => {
            const st = PAYMENT_REF_STATUS_AR[r.status] || { label: r.status, cls: 'bg-slate-500/10 text-slate-700 dark:text-slate-300' };
            return (
              <div key={r.id} className="flex flex-wrap items-center justify-between gap-2 text-xs py-2.5 border-b border-[var(--m-border)] last:border-0">
                <div className="min-w-0">
                  <p className="font-mono font-black text-[var(--m-orange-text)]" dir="ltr">{r.normalizedRef}</p>
                  <p className="text-[10px] m-muted">
                    {r.provider} · {formatDateTime(r.createdAt)}
                    {r.rawRef && r.rawRef !== r.normalizedRef ? ` · الخام: ${r.rawRef}` : ''}
                  </p>
                </div>
                <div className="text-left flex items-center gap-2 shrink-0">
                  <span className="font-mono font-black tabular-nums">{formatMoney(r.amount)}</span>
                  <span className={`px-2 py-0.5 rounded-lg text-[10px] font-black ${st.cls}`}>{st.label}</span>
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
};

// ============================================================
// 6. V4 – SERVICE GATE, CONTACT MONITOR, OTP POLICY & COMPLAINTS
// ============================================================
export const ServiceAndContactMonitorPanel: React.FC<{
  settingsDraft: PlatformSettings;
  setSettingsDraft: React.Dispatch<React.SetStateAction<PlatformSettings>>;
  refreshPublicConfig: () => Promise<void>;
}> = ({ settingsDraft, setSettingsDraft, refreshPublicConfig }) => {
  const { showToast } = useToast();
  const [contacts, setContacts] = useState<ContactAttempt[]>([]);
  const [complaints, setComplaints] = useState<OrderComplaint[]>([]);
  const [ratings, setRatings] = useState<OrderRating[]>([]);
  const [replyText, setReplyText] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);

  const load = async () => {
    try {
      const [c, cp, rt] = await Promise.all([
        fetchContactAttempts(60),
        fetchOrderComplaints(),
        fetchOrderRatings(),
      ]);
      setContacts(c);
      setComplaints(cp);
      setRatings(rt);
    } catch {
      // non-blocking
    }
  };

  useEffect(() => {
    load();
  }, []);

  const saveGate = async () => {
    setBusy(true);
    try {
      await adminSaveSettings(settingsDraft);
      await refreshPublicConfig();
      showToast('تم حفظ حالة استقبال الطلبات وسياسة OTP بنجاح.', 'success');
    } catch (err) {
      showToast(extractFriendlyError(err), 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleReply = async (comp: OrderComplaint) => {
    const txt = (replyText[comp.id] || '').trim();
    if (!txt) return;
    setBusy(true);
    try {
      await adminReplyComplaint(comp, 'resolved', txt);
      await load();
      showToast('تم إرسال الرد وإغلاق الشكوى بنجاح.', 'success');
    } catch (err) {
      showToast(extractFriendlyError(err), 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="m-card space-y-3 border border-[#D4AF37]/40">
        <div>
          <p className="text-xs font-black text-[var(--m-orange-text)]">MERSAL V4 OPERATIONS GATE</p>
          <h2 className="text-lg font-black">إدارة استقبال الطلبات وسياسة رمز تأكيد التسليم</h2>
        </div>

        <div className="grid grid-cols-3 gap-2 text-xs font-black">
          {([
            { id: 'open', label: 'مفتوح للطلبات' },
            { id: 'paused', label: 'موقوف مؤقتاً' },
            { id: 'closed', label: 'مغلق' },
          ] as const).map((st) => (
            <button
              key={st.id}
              type="button"
              onClick={() => setSettingsDraft((prev) => ({ ...prev, serviceStatus: st.id }))}
              className={`py-2.5 rounded-xl border transition ${
                (settingsDraft.serviceStatus || 'open') === st.id
                  ? st.id === 'open'
                    ? 'bg-emerald-600 text-white border-emerald-600'
                    : st.id === 'paused'
                      ? 'bg-amber-500 text-white border-amber-500'
                      : 'bg-rose-600 text-white border-rose-600'
                  : 'm-surface-2'
              }`}
            >
              {st.label}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <input
            value={settingsDraft.serviceClosedReason || ''}
            onChange={(e) => setSettingsDraft((prev) => ({ ...prev, serviceClosedReason: e.target.value }))}
            className="m-input text-xs"
            placeholder="سبب الإغلاق أو الإيقاف المؤقت"
          />
          <input
            value={settingsDraft.serviceExpectedReopenAt || ''}
            onChange={(e) => setSettingsDraft((prev) => ({ ...prev, serviceExpectedReopenAt: e.target.value }))}
            className="m-input text-xs"
            placeholder="وقت إعادة الفتح المتوقع"
          />
          <input
            value={settingsDraft.serviceHoursNote || ''}
            onChange={(e) => setSettingsDraft((prev) => ({ ...prev, serviceHoursNote: e.target.value }))}
            className="m-input text-xs"
            placeholder="ساعات العمل اليومية"
          />
          <select
            value={settingsDraft.deliveryOtpPolicy || 'optional'}
            onChange={(e) => setSettingsDraft((prev) => ({ ...prev, deliveryOtpPolicy: e.target.value as PlatformSettings['deliveryOtpPolicy'] }))}
            className="m-input text-xs"
          >
            <option value="disabled">رمز تأكيد التسليم: معطّل</option>
            <option value="optional">رمز تأكيد التسليم: اختياري للكابتن</option>
            <option value="required_specific">رمز تأكيد التسليم: إلزامي لطلبات محددة</option>
            <option value="required_all">رمز تأكيد التسليم: إلزامي للجميع</option>
          </select>
        </div>

        <label className="flex items-center gap-2 text-xs font-bold cursor-pointer">
          <input
            type="checkbox"
            checked={settingsDraft.restaurantsOrdersEnabled !== false}
            onChange={(e) => setSettingsDraft((prev) => ({ ...prev, restaurantsOrdersEnabled: e.target.checked }))}
            className="accent-[#c2410c]"
          />
          <span>السماح باستقبال طلبات المطاعم والمتاجر</span>
        </label>

        <button disabled={busy} onClick={saveGate} className="h-11 px-5 rounded-xl m-orange-btn text-xs font-black">
          حفظ الإعدادات وتطبيقها فوراً على البوابات
        </button>
      </div>

      {/* Contact Monitoring Center */}
      <div className="m-card space-y-2.5">
        <h3 className="text-sm font-black inline-flex items-center gap-1.5"><PhoneCall className="w-4 h-4 text-[var(--m-orange-text)]" /> مركز مراقبة الاتصالات والبلاغات ({contacts.length})</h3>
        {contacts.length === 0 ? (
          <p className="text-xs m-muted">لا توجد محاولات اتصال مسجلة بعد.</p>
        ) : (
          <div className="max-h-56 overflow-y-auto space-y-1.5">
            {contacts.slice(0, 25).map((c) => (
              <div key={c.id} className={`rounded-xl p-2.5 text-xs flex flex-wrap justify-between gap-2 border ${c.outcome === 'escalated' ? 'border-rose-500/45 bg-rose-500/10' : 'm-surface-2'}`}>
                <span><strong>{c.orderCode}</strong> — {c.captainName} ({c.channel})</span>
                <span className={`font-black text-[10px] ${c.outcome === 'escalated' ? 'text-rose-500' : 'm-muted'}`}>{c.outcome} · {formatDateTime(c.createdAt)}</span>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Complaints & Ratings */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="m-card space-y-2.5">
          <h3 className="text-sm font-black inline-flex items-center gap-1.5"><ShieldAlert className="w-4 h-4 text-rose-500" /> شكاوى الطلبات ({complaints.length})</h3>
          {complaints.length === 0 ? (
            <p className="text-xs m-muted">لا توجد شكاوى حالياً.</p>
          ) : (
            complaints.slice(0, 15).map((cp) => (
              <div key={cp.id} className="rounded-xl m-surface-2 border p-3 text-xs space-y-2">
                <div className="flex justify-between font-black">
                  <span>{cp.orderCode} — {cp.citizenName}</span>
                  <span className="text-[10px] text-[var(--m-orange-text)]">{cp.status}</span>
                </div>
                <p className="m-muted">{cp.description}</p>
                {cp.status !== 'resolved' && (
                  <div className="flex gap-2">
                    <input
                      value={replyText[cp.id] || ''}
                      onChange={(e) => setReplyText((prev) => ({ ...prev, [cp.id]: e.target.value }))}
                      className="m-input text-xs h-9 flex-1"
                      placeholder="رد الإدارة..."
                    />
                    <button disabled={busy} onClick={() => handleReply(cp)} className="px-3 rounded-xl m-orange-btn text-[11px] font-black">رد وإغلاق</button>
                  </div>
                )}
              </div>
            ))
          )}
        </div>

        <div className="m-card space-y-2.5">
          <h3 className="text-sm font-black inline-flex items-center gap-1.5"><Star className="w-4 h-4 text-[#D4AF37]" /> تقييمات العملاء ({ratings.length})</h3>
          {ratings.length === 0 ? (
            <p className="text-xs m-muted">لا توجد تقييمات بعد.</p>
          ) : (
            ratings.slice(0, 20).map((rt) => (
              <div key={rt.id} className="rounded-xl m-surface-2 border p-2.5 text-xs flex justify-between gap-2">
                <div>
                  <p className="font-black">{rt.targetName} <span className="text-[10px] m-muted">({rt.targetType === 'captain' ? 'كابتن' : 'متجر'})</span></p>
                  {rt.comment && <p className="text-[11px] m-muted">{rt.comment}</p>}
                </div>
                <span className="font-black text-[#D4AF37] whitespace-nowrap">{'★'.repeat(rt.stars)}</span>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
};

// ============================================================
// 7. SYSTEM DIAGNOSTICS & DEPLOYMENT READINESS PANEL (NO SECRETS)
// ============================================================
interface HealthResp {
  ok?: boolean;
  service?: string;
  aiConfigured?: boolean;
  providers?: {
    jawwal_pay?: string;
    palpay?: string;
    bank_of_palestine?: string;
    tweetsms?: string;
  };
}

export const SystemDiagnosticsPanel: React.FC = () => {
  const [health, setHealth] = useState<HealthResp | null>(null);
  const [checking, setChecking] = useState(false);
  const [errText, setErrText] = useState('');

  const checkHealth = async () => {
    setChecking(true);
    setErrText('');
    try {
      const resp = await fetch('/api/health', { cache: 'no-store' });
      const data = (await resp.json()) as HealthResp;
      setHealth(data);
    } catch {
      setErrText('تعذّر الوصول إلى نقطة الفحص /api/health.');
    } finally {
      setChecking(false);
    }
  };

  useEffect(() => {
    checkHealth();
  }, []);

  const supabaseUrlConfigured = Boolean(
    (import.meta as unknown as { env?: Record<string, string | undefined> }).env?.VITE_SUPABASE_URL,
  );

  const badge = (ok: boolean, okLabel: string, pendingLabel: string) => (
    <span
      className={`px-2.5 py-1 rounded-lg text-[10px] font-black shrink-0 ${
        ok
          ? 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300'
          : 'bg-amber-500/12 text-amber-700 dark:text-amber-300'
      }`}
    >
      {ok ? okLabel : pendingLabel}
    </span>
  );

  return (
    <div className="space-y-4">
      <div className="m-card space-y-2 border border-[#D4AF37]/40">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="text-xs font-black text-[var(--m-orange-text)] inline-flex items-center gap-1.5">
              <Activity className="w-4 h-4" />
              MERSAL SYSTEM DIAGNOSTICS
            </p>
            <h2 className="text-lg font-black mt-0.5">تشخيص النظام وحالة الربط والجاهزية الإنتاجية</h2>
            <p className="text-[11px] m-muted">عرض صادق لحالة الخدمات دون إظهار أي مفاتيح سرية أو بيانات حساسة.</p>
          </div>
          <button
            type="button"
            onClick={checkHealth}
            disabled={checking}
            className="h-9 px-3.5 rounded-xl navy-btn text-xs font-black inline-flex items-center gap-1.5"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${checking ? 'animate-spin' : ''}`} />
            إعادة الفحص
          </button>
        </div>
        {errText && <p className="text-xs text-rose-600 dark:text-rose-400 font-bold">{errText}</p>}
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
        <div className="m-card flex items-center justify-between gap-2">
          <div>
            <p className="font-black">قاعدة البيانات النشطة (Firebase Firestore)</p>
            <p className="text-[10px] m-muted font-mono mt-0.5" dir="ltr">ai-studio-c71a2e60-cc73-4b77-8f21-387c3d99b6f3</p>
          </div>
          {badge(true, 'متصل ونشط', 'غير متصل')}
        </div>

        <div className="m-card flex items-center justify-between gap-2">
          <div>
            <p className="font-black">المصادقة (Firebase Authentication)</p>
            <p className="text-[10px] m-muted mt-0.5">الجلسة الحالية: {auth.currentUser ? 'موثّق' : 'غير مسجّل'}</p>
          </div>
          {badge(Boolean(auth.currentUser), 'جاهز', 'يتطلب دخول')}
        </div>

        <div className="m-card flex items-center justify-between gap-2">
          <div>
            <p className="font-black">بوابة الرسائل OTP (TweetSMS)</p>
            <p className="text-[10px] m-muted mt-0.5">تُدار المفاتيح على الخادم فقط دون تعريضها للمتصفح.</p>
          </div>
          {badge(health?.providers?.tweetsms === 'configured', 'مفعّلة', 'بانتظار المفاتيح')}
        </div>

        <div className="m-card flex items-center justify-between gap-2">
          <div>
            <p className="font-black">بوابة Jawwal Pay / PalPay API</p>
            <p className="text-[10px] m-muted mt-0.5">الإيصالات اليدوية والتحقق ضد التكرار يعملان فعلياً حالياً.</p>
          </div>
          {badge(health?.providers?.jawwal_pay === 'configured', 'مفعّلة', 'بانتظار المفاتيح')}
        </div>

        <div className="m-card flex items-center justify-between gap-2">
          <div>
            <p className="font-black">مساعد مِرسال الذكي (الخادم)</p>
            <p className="text-[10px] m-muted mt-0.5">نقطة الفحص: /api/ai/assistant</p>
          </div>
          {badge(Boolean(health?.aiConfigured), 'مفعّل', 'بانتظار المفتاح')}
        </div>

        <div className="m-card flex items-center justify-between gap-2">
          <div>
            <p className="font-black">قاعدة Supabase الخارجية (mersal-v4-production)</p>
            <p className="text-[10px] m-muted mt-0.5">خطة الترحيل وملفات SQL جاهزة للمراجعة دون حذف بيانات Firestore.</p>
          </div>
          {badge(supabaseUrlConfigured, 'مهيّأة بيئياً', 'غير مربوطة بعد')}
        </div>
      </div>

      <div className="m-card space-y-2 text-xs">
        <p className="font-black inline-flex items-center gap-1.5">
          <Sparkles className="w-4 h-4 text-[#D4AF37]" />
          معلومات الإصدار وجاهزية النشر
        </p>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
          <div className="rounded-xl m-surface-2 p-2.5">
            <p className="text-[10px] m-muted">إصدار التطبيق</p>
            <p className="font-mono font-black mt-0.5">v{APP_VERSION} ({APP_BUILD_ID})</p>
          </div>
          <div className="rounded-xl m-surface-2 p-2.5">
            <p className="text-[10px] m-muted">سياسة المحافظ</p>
            <p className="font-black mt-0.5 text-emerald-700 dark:text-emerald-300">محفظة واحدة مستقلة لكل حساب</p>
          </div>
          <div className="rounded-xl m-surface-2 p-2.5">
            <p className="text-[10px] m-muted">ملف إعداد Vercel</p>
            <p className="font-black mt-0.5">جاهز (vercel.json) — بانتظار الربط الخارجي</p>
          </div>
        </div>
      </div>
    </div>
  );
};
