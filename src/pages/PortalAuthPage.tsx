import React, { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  Bike,
  Eye,
  EyeOff,
  Lock,
  Phone,
  Shield,
  ShieldCheck,
  Store,
  User,
} from 'lucide-react';
import { signInWithPhoneAndPassword, registerCitizenWithPhone, sendCitizenLoginOtp, verifyCitizenLoginOtp } from '../services/supabaseAuth';
import { normalizePalestinianPhoneClient } from '../lib/pricing';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { submitCaptainApplication as submitSupabaseCaptainApplication, submitMerchantApplication as submitSupabaseMerchantApplication } from '../services/supabasePortalData';
import { MersalLogo } from '../components/MersalLogo';
import { PWAInstallButton } from '../components/PWAInstallButton';

export type PortalKind = 'customer' | 'captain' | 'merchant' | 'admin';

interface PortalAuthPageProps {
  portal: PortalKind;
  mode: 'login' | 'register';
}

const PORTAL_META: Record<
  PortalKind,
  {
    title: string;
    subtitle: string;
    badge: string;
    dashboardPath: string;
    loginPath: string;
    registerPath?: string;
    accentClass: string;
    darkShell: boolean;
  }
> = {
  customer: {
    title: 'أهلاً بك في مِرسال',
    subtitle: 'أدخل رقم جوالك الفلسطيني، وسنرسل لك رمز تحقق آمنًا لمتابعة طلباتك ومحفظتك.',
    badge: 'بوابة المواطن المستقل',
    dashboardPath: '/customer/dashboard',
    loginPath: '/customer/login',
    registerPath: '/customer/register',
    accentClass: 'm-orange-btn',
    darkShell: false,
  },
  captain: {
    title: 'أهلاً كابتن مِرسال',
    subtitle: 'بوابة الكباتن المستقلة لاستلام الطلبات وإدارة الأرباح والمحفظة.',
    badge: 'بوابة الكباتن — مستقل',
    dashboardPath: '/captain/dashboard',
    loginPath: '/captain/login',
    registerPath: '/captain/register',
    accentClass: 'm-orange-btn',
    darkShell: true,
  },
  merchant: {
    title: 'بوابة شركاء مِرسال',
    subtitle: 'إدارة المطعم أو المتجر والمنتجات والطلبات والتسويات المالية.',
    badge: 'المطعم أو المتجر',
    dashboardPath: '/merchant/dashboard',
    loginPath: '/merchant/login',
    registerPath: '/merchant/register',
    accentClass: 'm-orange-btn',
    darkShell: false,
  },
  admin: {
    title: 'مركز إدارة مِرسال',
    subtitle: 'دخول رسمي مخصص لإدارة المنصة المعتمدة فقط.',
    badge: 'MERSAL COMMAND CENTER',
    dashboardPath: '/admin/dashboard',
    loginPath: '/admin/login',
    accentClass: 'gold-btn',
    darkShell: true,
  },
};

export const PortalAuthPage: React.FC<PortalAuthPageProps> = ({ portal, mode }) => {
  const navigate = useNavigate();
  const { zones } = useAuth();
  const { showToast } = useToast();
  const meta = PORTAL_META[portal];
  const isAdminPortal = portal === 'admin';
  const effectiveMode: 'login' | 'register' = isAdminPortal ? 'login' : mode;

  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [otpSent, setOtpSent] = useState(false);
  const [otpCode, setOtpCode] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPw, setShowPw] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failedAttempts, setFailedAttempts] = useState(0);
  const [lockUntil, setLockUntil] = useState(0);

  // Registration shared
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [zoneId, setZoneId] = useState('rimal');
  const [address, setAddress] = useState('');
  const [agreed, setAgreed] = useState(false);

  // Captain-specific
  const [vehicleType, setVehicleType] = useState('دراجة نارية');
  const [plateNumber, setPlateNumber] = useState('');

  // Merchant-specific
  const [businessName, setBusinessName] = useState('');
  const [businessType, setBusinessType] = useState<'restaurant' | 'store' | 'service'>('restaurant');


  const activeZones = useMemo(() => zones.filter((z) => z.isActive), [zones]);
  const selectedZone = activeZones.find((z) => z.id === zoneId) || activeZones[0];

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (Date.now() < lockUntil) {
      const sec = Math.ceil((lockUntil - Date.now()) / 1000);
      showToast(`تم تقييد المحاولات مؤقتاً. يرجى الانتظار ${sec} ثانية.`, 'error');
      return;
    }
    if (!identifier.trim()) {
      showToast('يرجى إدخال رقم الجوال الفلسطيني.', 'error');
      return;
    }
    if (portal !== 'customer' && !password) {
      showToast('يرجى إدخال كلمة المرور.', 'error');
      return;
    }
    if (portal === 'customer' && otpSent && !/^\\d{6}$/.test(otpCode.trim())) {
      showToast('أدخل رمز التحقق المكوّن من 6 أرقام.', 'error');
      return;
    }
    setBusy(true);
    try {
      if (portal === 'customer') {
        if (!otpSent) {
          await sendCitizenLoginOtp(identifier);
          setOtpSent(true);
          showToast('أرسلنا رمز التحقق إلى رقم جوالك. أدخله لإكمال الدخول.', 'success');
          return;
        }
        await verifyCitizenLoginOtp(identifier, otpCode);
      } else {
        await signInWithPhoneAndPassword(identifier, password);
      }
      setFailedAttempts(0);
      showToast('تم تسجيل الدخول بنجاح.', 'success');
      navigate(meta.dashboardPath, { replace: true });
    } catch (err) {
      const nextFails = failedAttempts + 1;
      setFailedAttempts(nextFails);
      if (nextFails >= 5) setLockUntil(Date.now() + 30_000);
      showToast(err instanceof Error ? err.message : 'تعذّر تسجيل الدخول. تحقق من البيانات وحاول مجددًا.', 'error');
    } finally { setBusy(false); }
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isAdminPortal) return;
    const normPhone = normalizePalestinianPhoneClient(phone);
    if (!normPhone) { showToast('يرجى إدخال رقم جوال فلسطيني صحيح يبدأ بـ 059 أو 056.', 'error'); return; }
    if (fullName.trim().length < 3) { showToast('يرجى إدخال الاسم الكامل (3 أحرف على الأقل).', 'error'); return; }
    if (password.length < 8) { showToast('كلمة المرور يجب ألا تقل عن 8 خانات.', 'error'); return; }
    if (password !== confirmPassword) { showToast('تأكيد كلمة المرور غير متطابق.', 'error'); return; }
    if (!agreed) { showToast('يجب الموافقة على الشروط والاتفاقية قبل إنشاء الحساب.', 'error'); return; }
    if (portal === 'merchant' && businessName.trim().length < 2) { showToast('أدخل اسم المطعم أو المتجر.', 'error'); return; }
    setBusy(true);
    try {
      const data = await registerCitizenWithPhone(normPhone, password, fullName.trim());
      const uid = data.user?.id;
      if (!uid) throw new Error('لم يتم إنشاء هوية الحساب في Supabase.');
      if (!data.session) throw new Error('تم إنشاء الحساب، لكن تأكيد رقم الهاتف مفعّل في Supabase. عطّل Phone confirmations إذا كنت تعتمد الدخول برقم الجوال وكلمة المرور دون OTP، ثم سجّل الدخول.');
      if (portal === 'captain') {
        await submitSupabaseCaptainApplication({ fullName: fullName.trim(), phone: normPhone,
          vehicleType, plateNumber: plateNumber.trim(), zoneIds: selectedZone ? [selectedZone.id] : [] });
      } else if (portal === 'merchant') {
        await submitSupabaseMerchantApplication({ businessName: businessName.trim(), businessType,
          phone: normPhone, zoneId: selectedZone?.id || 'rimal', address: address.trim() || 'غزة',
          description: businessType === 'restaurant' ? 'مطعم مسجل عبر بوابة شركاء مِرسال' : 'نشاط مسجل عبر بوابة شركاء مِرسال' });
      }
      showToast(portal === 'customer' ? 'تم إنشاء حساب المواطن في Supabase.' : 'تم إرسال طلب الانضمام إلى الإدارة للمراجعة.', 'success');
      navigate(portal === 'customer' ? '/customer/dashboard' : '/customer/dashboard', { replace: true });
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'تعذّر إكمال التسجيل في Supabase.', 'error');
    } finally { setBusy(false); }
  };

  const Icon =
    portal === 'captain' ? Bike : portal === 'merchant' ? Store : portal === 'admin' ? Shield : User;

  return (
    <div
      dir="rtl"
      className={`min-h-screen flex flex-col items-center justify-center px-4 py-8 ${
        meta.darkShell
          ? 'bg-gradient-to-b from-[#070E1C] via-[#0B192C] to-[#081122] text-[#FAF8F3]'
          : 'bg-gradient-to-b from-[#FFF3E5] via-[#FFF9F3] to-[#FFFFFF] text-[#0F172A]'
      }`}
    >
      <div className="w-full max-w-md space-y-5">
        {!isAdminPortal && (
          <Link
            to="/"
            className={`inline-flex items-center gap-1.5 text-xs font-bold ${
              meta.darkShell ? 'text-slate-200 hover:text-white' : 'text-slate-700 hover:text-[#9a3412]'
            }`}
          >
            <ArrowRight className="w-4 h-4" />
            العودة للرئيسية
          </Link>
        )}

        {/* Header */}
        <div className="text-center space-y-2.5">
          <div className="relative inline-flex items-center justify-center">
            <MersalLogo
              className={`w-16 h-16 rounded-2xl shadow-xl ${
                meta.darkShell ? 'border-2 border-[#D4AF37]' : 'border-2 border-[#c2410c]/40'
              }`}
            />
          </div>
          <div
            className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-black ${
              meta.darkShell
                ? 'bg-[#D4AF37]/15 text-[#F5DE8A] border border-[#D4AF37]/30'
                : 'bg-[#fff1ea] text-[#9a3412] border border-[#c2410c]/25'
            }`}
          >
            <Icon className="w-3.5 h-3.5" />
            {meta.badge}
          </div>
          <div className="flex justify-center pt-1">
            <PWAInstallButton className="!text-[#8f3a12] !border-[#c2410c]/25 !bg-[#fff1e8]" />
          </div>
          <h1 className="text-2xl font-black">{meta.title}</h1>
          <p className={`text-xs leading-relaxed ${meta.darkShell ? 'text-slate-200' : 'text-slate-600'}`}>
            {meta.subtitle}
          </p>
        </div>

        {/* Auth Card */}
        <div
          className={`rounded-3xl p-6 space-y-4 shadow-xl ${
            meta.darkShell
              ? 'bg-[#11243f]/95 border border-[#D4AF37]/35 backdrop-blur-md'
              : 'bg-white border border-slate-200'
          }`}
        >
          {/* Mode Tabs (only for non-admin portals — zero cross-portal switching!) */}
          {!isAdminPortal && meta.registerPath && (
            <div
              className={`grid grid-cols-2 p-1 rounded-2xl ${
                meta.darkShell ? 'bg-white/8' : 'bg-[#f4ece6]'
              }`}
            >
              <Link
                to={meta.loginPath}
                className={`py-2.5 text-center rounded-xl text-xs font-black transition ${
                  effectiveMode === 'login'
                    ? meta.darkShell
                      ? 'bg-[#c2410c] text-white'
                      : 'bg-white text-[#9a3412] shadow-xs'
                    : meta.darkShell
                      ? 'text-slate-200'
                      : 'text-slate-700'
                }`}
              >
                تسجيل الدخول
              </Link>
              <Link
                to={meta.registerPath}
                className={`py-2.5 text-center rounded-xl text-xs font-black transition ${
                  effectiveMode === 'register'
                    ? meta.darkShell
                      ? 'bg-[#c2410c] text-white'
                      : 'bg-white text-[#9a3412] shadow-xs'
                    : meta.darkShell
                      ? 'text-slate-200'
                      : 'text-slate-700'
                }`}
              >
                إنشاء حساب جديد
              </Link>
            </div>
          )}

          {effectiveMode === 'login' ? (
            <form onSubmit={handleLogin} className="space-y-3.5">
              <div>
                <label className="block text-xs font-bold mb-1.5">رقم الجوال الفلسطيني</label>
                <div className="relative">
                  <Phone className="w-4 h-4 absolute right-3.5 top-1/2 -translate-y-1/2 opacity-55" />
                  <input
                    type="tel"
                    inputMode="numeric"
                    autoComplete="tel"
                    dir="ltr"
                    value={identifier}
                    onChange={(e) => { setIdentifier(e.target.value.replace(/[^0-9+]/g, '')); setOtpSent(false); setOtpCode(''); }}
                    placeholder="059 123 4567"
                    className={meta.darkShell ? 'field-input pr-10 font-mono' : 'm-input pr-10 font-mono bg-[#FFF9F3]'}
                    required
                  />
                </div>
                <p className="mt-1.5 text-[10px] leading-5 opacity-65">أدخل رقمًا يبدأ بـ 059 أو 056. لا تحتاج إلى بريد إلكتروني.</p>
              </div>

              {portal === 'customer' ? (
                otpSent ? (
                  <div>
                    <label className="block text-xs font-bold mb-1.5">رمز التحقق المرسل برسالة SMS</label>
                    <input
                      type="text"
                      inputMode="numeric"
                      autoComplete="one-time-code"
                      dir="ltr"
                      maxLength={6}
                      value={otpCode}
                      onChange={(e) => setOtpCode(e.target.value.replace(/\\D/g, '').slice(0, 6))}
                      placeholder="••••••"
                      className={`${meta.darkShell ? 'field-input' : 'm-input bg-[#FFF9F3]'} text-center tracking-[0.5em] font-mono text-lg`}
                      required
                    />
                    <button type="button" onClick={() => { setOtpSent(false); setOtpCode(''); }} className="mt-2 text-xs font-bold text-[#9a3412] underline">
                      تغيير رقم الجوال
                    </button>
                  </div>
                ) : (
                  <div className="rounded-xl border border-[#c2410c]/15 bg-[#fff7f1] px-3 py-2.5 text-xs leading-6 text-[#7c2d12]">
                    سيتم إرسال رمز تحقق لمرة واحدة إلى جوالك عبر رسالة SMS.
                  </div>
                )
              ) : (
                <div>
                  <label className="block text-xs font-bold mb-1.5">كلمة المرور</label>
                  <div className="relative">
                    <Lock className="w-4 h-4 absolute right-3.5 top-1/2 -translate-y-1/2 opacity-55" />
                    <input
                      type={showPw ? 'text' : 'password'}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="أدخل كلمة المرور"
                      className={meta.darkShell ? 'field-input pr-10 pl-10' : 'm-input pr-10 pl-10 bg-[#FFF9F3]'}
                      required
                    />
                    <button type="button" onClick={() => setShowPw((v) => !v)} className="absolute left-3 top-1/2 -translate-y-1/2 opacity-60 hover:opacity-100" aria-label="إظهار أو إخفاء كلمة المرور">
                      {showPw ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>
              )}

              <button type="submit" disabled={busy} className={`w-full h-12 rounded-2xl text-sm font-black ${meta.accentClass} disabled:opacity-60`}>
                {busy ? 'جارٍ الإرسال والتحقق...' : portal === 'customer' ? (otpSent ? 'تأكيد الرمز والدخول' : 'إرسال رمز التحقق') : 'تسجيل الدخول'}
              </button>

              {isAdminPortal && (
                <div className="flex items-center justify-center gap-1.5 text-[11px] text-slate-400 pt-1">
                  <ShieldCheck className="w-3.5 h-3.5 text-[#D4AF37]" />
                  <span>جلسة محمية ولا يوجد تسجيل عام لحسابات الإدارة.</span>
                </div>
              )}
            </form>
          ) : (
            <form onSubmit={handleRegister} className="space-y-3">
              <div>
                <label className="block text-xs font-bold mb-1">الاسم الكامل</label>
                <input
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  className={meta.darkShell ? 'field-input' : 'm-input bg-[#FFF9F3]'}
                  placeholder="الاسم الثلاثي أو الرباعي"
                  required
                />
              </div>

              <div>
                <label className="block text-xs font-bold mb-1">رقم الجوال الفلسطيني (فريد لا يتكرر)</label>
                <input
                  dir="ltr"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  className={`${meta.darkShell ? 'field-input' : 'm-input bg-[#FFF9F3]'} font-mono`}
                  placeholder="059xxxxxxx"
                  required
                />
                <p className="mt-1 text-[10px] opacity-65">التسجيل والدخول برقم الجوال وكلمة المرور عبر Supabase.</p>
              </div>

              {portal === 'captain' && (
                <>
                  <div className="grid grid-cols-2 gap-2.5">
                    <div>
                      <label className="block text-xs font-bold mb-1">نوع المركبة</label>
                      <select
                        value={vehicleType}
                        onChange={(e) => setVehicleType(e.target.value)}
                        className="field-input"
                      >
                        <option value="دراجة نارية">دراجة نارية</option>
                        <option value="سيارة صغيرة">سيارة صغيرة</option>
                        <option value="دراجة هوائية">دراجة هوائية</option>
                        <option value="توك توك">توك توك</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-bold mb-1">رقم اللوحة</label>
                      <input
                        dir="ltr"
                        value={plateNumber}
                        onChange={(e) => setPlateNumber(e.target.value)}
                        className="field-input font-mono"
                        placeholder="اختياري"
                      />
                    </div>
                  </div>
                </>
              )}

              {portal === 'merchant' && (
                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-xs font-bold mb-1">اسم المطعم أو المتجر</label>
                    <input
                      value={businessName}
                      onChange={(e) => setBusinessName(e.target.value)}
                      className="m-input bg-[#FFF9F3]"
                      placeholder="مثال: مطعم الشيف"
                      required
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold mb-1">النشاط</label>
                    <select
                      value={businessType}
                      onChange={(e) => setBusinessType(e.target.value as 'restaurant' | 'store' | 'service')}
                      className="m-input bg-[#FFF9F3]"
                    >
                      <option value="restaurant">مطعم / مأكولات</option>
                      <option value="store">متجر / تموين</option>
                      <option value="service">خدمات</option>
                    </select>
                  </div>
                </div>
              )}

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-xs font-bold mb-1">المنطقة</label>
                  <select
                    value={zoneId}
                    onChange={(e) => setZoneId(e.target.value)}
                    className={meta.darkShell ? 'field-input' : 'm-input bg-[#FFF9F3]'}
                  >
                    {activeZones.map((z) => (
                      <option key={z.id} value={z.id}>
                        {z.nameAr}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold mb-1">العنوان التفصيلي</label>
                  <input
                    value={address}
                    onChange={(e) => setAddress(e.target.value)}
                    className={meta.darkShell ? 'field-input' : 'm-input bg-[#FFF9F3]'}
                    placeholder="الحي / الشارع"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-xs font-bold mb-1">كلمة المرور</label>
                  <input
                    type="password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className={meta.darkShell ? 'field-input' : 'm-input bg-[#FFF9F3]'}
                    required
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold mb-1">تأكيد كلمة المرور</label>
                  <input
                    type="password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    className={meta.darkShell ? 'field-input' : 'm-input bg-[#FFF9F3]'}
                    required
                  />
                </div>
              </div>



              <label className="flex items-start gap-2 text-[11px] leading-relaxed cursor-pointer pt-1">
                <input
                  type="checkbox"
                  checked={agreed}
                  onChange={(e) => setAgreed(e.target.checked)}
                  className="mt-1 accent-[#c2410c]"
                />
                <span>
                  أوافق على{' '}
                  <Link
                    to="/terms"
                    className={`underline font-bold ${meta.darkShell ? 'text-[#fdba74]' : 'text-[#9a3412]'}`}
                  >
                    الشروط والأحكام
                  </Link>{' '}
                  و{' '}
                  <Link
                    to="/privacy"
                    className={`underline font-bold ${meta.darkShell ? 'text-[#fdba74]' : 'text-[#9a3412]'}`}
                  >
                    سياسة الخصوصية
                  </Link>{' '}
                  الخاصة بمنصة مِرسال للنقليات والخدمات اللوجستية.
                </span>
              </label>

              <button
                type="submit"
                disabled={busy}
                className={`w-full h-12 rounded-2xl text-sm font-black ${meta.accentClass} disabled:opacity-60`}
              >
                {busy ? 'جارٍ إنشاء الحساب...' : 'إنشاء الحساب'}
              </button>
            </form>
          )}
        </div>

        <p className="text-center text-[10px] opacity-60">
          شركة الركن لتكنولوجيا المعلومات · مِرسال… طريقك الأسرع للوصول.
        </p>
      </div>
    </div>
  );
};
