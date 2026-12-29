import React, { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { createUserWithEmailAndPassword, signInWithEmailAndPassword, updateProfile } from 'firebase/auth';
import { AlertTriangle, CheckCircle2, KeyRound, MapPin, Phone, ShieldCheck, Store, Truck, User } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { auth, extractFriendlyError } from '../lib/firebase';
import { formatMoney, normalizePalestinianPhoneClient, phoneToAuthEmail } from '../lib/pricing';
import { finalizePhoneCitizenRegistration, isPhoneBlocked } from '../services/mersalService';
import { MersalLogo } from '../components/MersalLogo';

type RoleChoice = 'citizen' | 'captain' | 'merchant' | 'admin';
type CitizenAuthTab = 'login' | 'register';

const HONEST_SMS_UNAVAILABLE =
  'خدمة إرسال رمز التحقق غير متاحة حالياً. يرجى المحاولة لاحقاً أو التواصل مع الإدارة.';

export const AuthPage: React.FC<{ mode?: 'login' | 'register' }> = ({ mode = 'login' }) => {
  const { signInWithGoogle, user, isAdmin, settings, zones, refreshProfile } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const initialRole = (searchParams.get('role') as RoleChoice) || 'citizen';

  const [selectedRole, setSelectedRole] = useState<RoleChoice>(
    ['citizen', 'captain', 'merchant', 'admin'].includes(initialRole) ? initialRole : 'citizen',
  );
  const [citizenTab, setCitizenTab] = useState<CitizenAuthTab>(mode === 'register' ? 'register' : 'login');
  const [busy, setBusy] = useState(false);

  // Phone-only citizen login state
  const [loginPhone, setLoginPhone] = useState('');
  const [loginPassword, setLoginPassword] = useState('');

  // Phone-only citizen registration state
  const [regStep, setRegStep] = useState<'phone' | 'otp' | 'details'>('phone');
  const [regPhone, setRegPhone] = useState('');
  const [otpCode, setOtpCode] = useState('');
  const [otpVerified, setOtpVerified] = useState(false);
  const [usedFallback, setUsedFallback] = useState(false);
  const [fallbackAvailable, setFallbackAvailable] = useState(false);
  const [smsNotice, setSmsNotice] = useState('');
  const [resendIn, setResendIn] = useState(0);

  const [fullName, setFullName] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [zoneId, setZoneId] = useState(zones[0]?.id || 'rimal');

  useEffect(() => {
    if (resendIn <= 0) return;
    const t = window.setInterval(() => setResendIn((v) => (v > 0 ? v - 1 : 0)), 1000);
    return () => window.clearInterval(t);
  }, [resendIn]);

  const roleConfig = useMemo(
    () => ({
      citizen: {
        title: 'بوابة المواطن والعملاء',
        badge: 'بدون بريد إلكتروني · مجاني',
        target: '/citizen',
        icon: User,
        desc: 'أنشئ حسابك برقم جوالك الفلسطيني (059 أو 056)، تصفح المطاعم والمتاجر، وثبّت موقعك على خريطة غزة الحقيقية.',
        items: [
          'تسجيل دخول برقم الهاتف الفلسطيني وكلمة المرور',
          'محفظة مواطن مستقلة للشحن والدفع الفوري',
          'تتبّع لحظي ودعم فني مباشر داخل التطبيق',
        ],
      },
      captain: {
        title: 'بوابة الكابتن والمناديب',
        badge: `عهدة الفيست ${formatMoney(settings.captainRegistrationFee ?? 100)} (مستردة)`,
        target: '/captain',
        icon: Truck,
        desc: 'سجّل بياناتك الشخصية ومركبتك ورخصة القيادة ووقّع اتفاقية الكابتن إلكترونياً لبدء استقبال الطلبات بحصة 80%.',
        items: [
          'محفظة مستقلة للأرباح والسحب والتحويل',
          'تحصيل 80% من أجرة التوصيل بعد التسوية الآلية',
          'يتطلب اعتماد الإدارة ومراجعة المكتب خلال 14 يوماً',
        ],
      },
      merchant: {
        title: 'بوابة المطاعم والمتاجر',
        badge: `رسوم التسجيل ${formatMoney(settings.merchantRegistrationFee ?? 50)} لمرة واحدة`,
        target: '/business',
        icon: Store,
        desc: 'أضف مطعمك أو متجرك وأدِر المنيو والأسعار واستقبل الطلبات واطلب المندوب الفوري بعمولة 5% واضحة.',
        items: [
          'محفظة مبيعات وتسويات مستقلة عن التوصيل',
          'اتفاقية مزود خدمة موقّعة إلكترونياً وكشوفات مالية',
          'يتطلب اعتماد الإدارة وتفعيل المنشأة',
        ],
      },
      admin: {
        title: 'دخول الإدارة المركزية',
        badge: 'صلاحيات مقيدة',
        target: '/admin',
        icon: ShieldCheck,
        desc: 'لوحة الرقابة التنفيذية والمالية لإدارة المحافظ والتسويات ومركز SMS والتوزيع الذكي وCustomer 360.',
        items: [
          'محصورة للمديرين المعتمدين ببريد موثّق',
          'رقابة كاملة على القيود المالية والتدقيق والعُهد',
          'إدارة المناطق والأسعار والتسجيل الذكي',
        ],
      },
    }),
    [settings.captainRegistrationFee, settings.merchantRegistrationFee],
  );

  const active = roleConfig[selectedRole];
  const ActiveIcon = active.icon;

  const handleGoogle = async () => {
    setBusy(true);
    try {
      await signInWithGoogle();
      showToast('تم تسجيل الدخول بنجاح — يتم تحويلك لبوابتك الخاصة.', 'success');
      navigate(active.target);
    } catch (err) {
      showToast(extractFriendlyError(err, 'تعذر إتمام تسجيل الدخول.'), 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleCitizenPhoneLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    const norm = normalizePalestinianPhoneClient(loginPhone);
    if (!norm) {
      showToast('يرجى إدخال رقم جوال فلسطيني صحيح يبدأ بـ 059 أو 056.', 'error');
      return;
    }
    if (loginPassword.length < 6) {
      showToast('كلمة المرور يجب أن لا تقل عن 6 خانات.', 'error');
      return;
    }
    setBusy(true);
    try {
      const email = phoneToAuthEmail(norm);
      await signInWithEmailAndPassword(auth, email, loginPassword);
      await refreshProfile();
      showToast('أهلاً بعودتك إلى مِرسال!', 'success');
      navigate('/citizen');
    } catch (err) {
      showToast(extractFriendlyError(err, 'رقم الهاتف أو كلمة المرور غير صحيحة.'), 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleRequestOtp = async () => {
    const norm = normalizePalestinianPhoneClient(regPhone);
    if (!norm) {
      showToast('يرجى إدخال رقم جوال فلسطيني صحيح (059 أو 056).', 'error');
      return;
    }
    setBusy(true);
    setSmsNotice('');
    setFallbackAvailable(false);
    try {
      const blocked = await isPhoneBlocked(norm);
      if (blocked) {
        showToast(`هذا الرقم محظور من استخدام المنصة: ${blocked.reason}`, 'error');
        return;
      }

      const res = await fetch('/api/sms/send-otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ phone: norm, purpose: 'citizen_register' }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data?.ok) {
        setRegPhone(norm);
        setRegStep('otp');
        setResendIn(Number(data.resendAfterSec) || 60);
        showToast('تم إرسال رمز التحقق إلى رقم جوالك.', 'success');
      } else {
        const msg = data?.messageAr || HONEST_SMS_UNAVAILABLE;
        setSmsNotice(msg);
        const allowFallback =
          settings.smartRegistrationFallbackEnabled !== false && Boolean(data?.fallbackAllowed);
        setFallbackAvailable(allowFallback);
        showToast(msg, 'error');
      }
    } catch {
      setSmsNotice(HONEST_SMS_UNAVAILABLE);
      setFallbackAvailable(settings.smartRegistrationFallbackEnabled !== false);
      showToast(HONEST_SMS_UNAVAILABLE, 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    const norm = normalizePalestinianPhoneClient(regPhone);
    if (!norm) return;
    if (otpCode.trim().length < 4) {
      showToast('أدخل رمز التحقق المرسل إلى هاتفك.', 'error');
      return;
    }
    setBusy(true);
    try {
      const res = await fetch('/api/sms/verify-otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ phone: norm, code: otpCode.trim(), purpose: 'citizen_register' }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.ok) {
        showToast(data?.messageAr || 'رمز التحقق غير صحيح أو منتهي الصلاحية.', 'error');
        return;
      }
      setOtpVerified(true);
      setUsedFallback(false);
      setRegStep('details');
      showToast('تم توثيق رقم هاتفك بنجاح — أكمل بيانات حسابك.', 'success');
    } catch {
      showToast('تعذر التحقق من الرمز حالياً. حاول مجدداً.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleContinueUnverified = () => {
    const norm = normalizePalestinianPhoneClient(regPhone);
    if (!norm) {
      showToast('أدخل رقم جوال فلسطيني صحيح أولاً.', 'error');
      return;
    }
    setRegPhone(norm);
    setOtpVerified(false);
    setUsedFallback(true);
    setRegStep('details');
    showToast('تم الانتقال للتسجيل الذكي المؤقت — ستظهر لك شارة «غير موثق» حتى توثيق الرقم.', 'info');
  };

  const handleCreateCitizenAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    const norm = normalizePalestinianPhoneClient(regPhone);
    if (!norm) {
      showToast('رقم الهاتف غير صالح.', 'error');
      return;
    }
    if (fullName.trim().length < 3) {
      showToast('يرجى إدخال الاسم الكامل.', 'error');
      return;
    }
    if (password.length < 6) {
      showToast('كلمة المرور يجب أن تكون 6 أحرف أو أرقام على الأقل.', 'error');
      return;
    }
    if (password !== confirmPassword) {
      showToast('تأكيد كلمة المرور غير مطابق.', 'error');
      return;
    }
    const selZone = zones.find((z) => z.id === zoneId) || zones[0];
    setBusy(true);
    try {
      const blocked = await isPhoneBlocked(norm);
      if (blocked) {
        showToast(`هذا الرقم محظور من استخدام المنصة: ${blocked.reason}`, 'error');
        return;
      }
      const email = phoneToAuthEmail(norm);
      const cred = await createUserWithEmailAndPassword(auth, email, password);
      await updateProfile(cred.user, { displayName: fullName.trim() });
      await finalizePhoneCitizenRegistration({
        uid: cred.user.uid,
        email,
        fullName: fullName.trim(),
        phone: norm,
        phoneVerified: otpVerified,
        verificationStatus: otpVerified ? 'verified' : 'unverified',
        verificationMethod: otpVerified ? 'otp_sms' : 'fallback_unverified',
        zoneId: selZone?.id || 'rimal',
        zoneName: selZone?.nameAr || 'الرمال',
      });
      await refreshProfile();
      showToast(
        otpVerified
          ? 'تم إنشاء حساب المواطن وتوثيق رقمك بنجاح!'
          : 'تم إنشاء حسابك بحالة «غير موثق» — يمكنك توثيق رقمك لاحقاً من داخل التطبيق.',
        otpVerified ? 'success' : 'info',
      );
      navigate('/citizen');
    } catch (err) {
      showToast(extractFriendlyError(err, 'تعذر إنشاء الحساب (ربما الرقم مسجّل مسبقاً).'), 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#081122] text-[#FAF8F3] flex items-center justify-center p-4 sm:p-6" dir="rtl">
      <div className="glass-surface w-full max-w-2xl rounded-3xl p-6 sm:p-8 space-y-6">
        <div className="flex items-center justify-between gap-4 border-b border-white/10 pb-4">
          <Link to="/" className="flex items-center gap-3">
            <MersalLogo className="w-12 h-12 rounded-2xl border-2 border-[#D4AF37]" />
            <div>
              <p className="font-display text-2xl font-black gold-gradient-text leading-none">مِرسال</p>
              <p className="text-[11px] text-slate-300 mt-1">
                {mode === 'login' ? 'تسجيل الدخول المخصّص لكل بوابة' : 'إنشاء حساب جديد حسب نوع النشاط'}
              </p>
            </div>
          </Link>
          <span className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#D4AF37]/15 border border-[#D4AF37]/35 text-[11px] font-bold text-[#F5DE8A]">
            <ShieldCheck className="w-3.5 h-3.5" />
            تسجيل موحّد وآمن
          </span>
        </div>

        {/* Role Selector Tabs */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          {(
            [
              { id: 'citizen', label: 'المواطن', icon: User },
              { id: 'captain', label: 'الكابتن', icon: Truck },
              { id: 'merchant', label: 'المطعم / التاجر', icon: Store },
              { id: 'admin', label: 'الإدارة', icon: ShieldCheck },
            ] as const
          ).map((r) => {
            const Icon = r.icon;
            const isSel = selectedRole === r.id;
            return (
              <button
                key={r.id}
                type="button"
                onClick={() => setSelectedRole(r.id)}
                className={`p-3 rounded-2xl border text-center flex flex-col items-center gap-1.5 transition-all ${
                  isSel
                    ? 'bg-gradient-to-br from-[#F5DE8A] via-[#D4AF37] to-[#B58D24] text-[#0B192C] border-[#F5DE8A] font-black shadow-lg'
                    : 'bg-[#0B162C]/70 border-white/10 text-slate-300 hover:border-[#D4AF37]/40 font-bold'
                }`}
              >
                <Icon className="w-4.5 h-4.5" />
                <span className="text-xs whitespace-nowrap">{r.label}</span>
              </button>
            );
          })}
        </div>

        {/* Dedicated Role Details Card */}
        <div className="rounded-2xl border border-[#D4AF37]/30 bg-[#0B162C]/80 p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h1 className="text-lg font-black flex items-center gap-2">
              <ActiveIcon className="w-5 h-5 text-[#F5DE8A]" />
              {active.title}
            </h1>
            <span className="px-3 py-1 rounded-full bg-[#D4AF37]/15 text-[#F5DE8A] text-[11px] font-bold">
              {active.badge}
            </span>
          </div>
          <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">{active.desc}</p>
          <ul className="space-y-1.5 pt-1">
            {active.items.map((item) => (
              <li key={item} className="text-xs text-slate-200 flex items-center gap-2">
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                <span>{item}</span>
              </li>
            ))}
          </ul>
        </div>

        {user ? (
          <div className="space-y-3">
            <p className="text-xs text-emerald-300 font-bold">
              أنت مسجّل الدخول حالياً بـ{' '}
              <span className="font-mono">
                {user.email?.endsWith('@phone.mersal.ps') ? user.email.replace('@phone.mersal.ps', '') : user.email}
              </span>
            </p>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              <Link to="/citizen" className="text-center py-2.5 rounded-xl text-xs font-black bg-[#0B192C] border border-white/15 hover:border-[#D4AF37]">
                تطبيق المواطن
              </Link>
              <Link to="/captain" className="text-center py-2.5 rounded-xl text-xs font-black bg-[#0B192C] border border-white/15 hover:border-[#D4AF37]">
                تطبيق الكابتن
              </Link>
              <Link to="/business" className="text-center py-2.5 rounded-xl text-xs font-black bg-[#0B192C] border border-white/15 hover:border-[#D4AF37]">
                تطبيق المطعم
              </Link>
              {isAdmin && (
                <Link to="/admin" className="text-center gold-btn py-2.5 rounded-xl text-xs font-black">
                  لوحة الإدارة
                </Link>
              )}
            </div>
          </div>
        ) : selectedRole === 'citizen' ? (
          <div className="space-y-4">
            {/* Switch between Login / Register */}
            <div className="grid grid-cols-2 gap-2 p-1 rounded-2xl bg-[#0B162C]/80 border border-white/10">
              <button
                type="button"
                onClick={() => {
                  setCitizenTab('login');
                  setSmsNotice('');
                }}
                className={`py-2.5 rounded-xl text-xs font-black transition-all ${
                  citizenTab === 'login' ? 'gold-btn' : 'text-slate-300 hover:text-white'
                }`}
              >
                دخول برقم الهاتف
              </button>
              <button
                type="button"
                onClick={() => {
                  setCitizenTab('register');
                  setRegStep('phone');
                  setSmsNotice('');
                  setFallbackAvailable(false);
                }}
                className={`py-2.5 rounded-xl text-xs font-black transition-all ${
                  citizenTab === 'register' ? 'gold-btn' : 'text-slate-300 hover:text-white'
                }`}
              >
                إنشاء حساب جديد
              </button>
            </div>

            {citizenTab === 'login' ? (
              <form onSubmit={handleCitizenPhoneLogin} className="space-y-3">
                <div>
                  <label className="text-xs font-bold text-slate-300 mb-1 block">رقم الهاتف الفلسطيني (059 / 056)</label>
                  <div className="relative">
                    <Phone className="w-4 h-4 text-[#F5DE8A] absolute right-3.5 top-3.5" />
                    <input
                      type="tel"
                      inputMode="tel"
                      dir="ltr"
                      value={loginPhone}
                      onChange={(e) => setLoginPhone(e.target.value)}
                      placeholder="059XXXXXXX"
                      className="w-full h-11 rounded-xl bg-[#0B162C] border border-white/15 pr-10 pl-3 text-sm font-mono text-white focus:border-[#D4AF37] outline-none"
                      required
                    />
                  </div>
                </div>
                <div>
                  <label className="text-xs font-bold text-slate-300 mb-1 block">كلمة المرور</label>
                  <div className="relative">
                    <KeyRound className="w-4 h-4 text-[#F5DE8A] absolute right-3.5 top-3.5" />
                    <input
                      type="password"
                      value={loginPassword}
                      onChange={(e) => setLoginPassword(e.target.value)}
                      placeholder="••••••"
                      className="w-full h-11 rounded-xl bg-[#0B162C] border border-white/15 pr-10 pl-3 text-sm text-white focus:border-[#D4AF37] outline-none"
                      required
                    />
                  </div>
                </div>
                <button type="submit" disabled={busy} className="w-full gold-btn rounded-xl h-12 text-sm font-black disabled:opacity-50">
                  {busy ? 'جارٍ تسجيل الدخول...' : 'دخول إلى تطبيق المواطن'}
                </button>
              </form>
            ) : (
              <div className="space-y-3">
                {/* Step indicator */}
                <div className="flex items-center justify-between text-[11px] font-bold text-slate-400 px-1">
                  <span className={regStep === 'phone' ? 'text-[#F5DE8A]' : 'text-emerald-400'}>1. رقم الهاتف</span>
                  <span className={regStep === 'otp' ? 'text-[#F5DE8A]' : regStep === 'details' ? 'text-emerald-400' : ''}>
                    2. رمز التحقق OTP
                  </span>
                  <span className={regStep === 'details' ? 'text-[#F5DE8A]' : ''}>3. البيانات والمنطقة</span>
                </div>

                {regStep === 'phone' && (
                  <div className="space-y-3">
                    <div>
                      <label className="text-xs font-bold text-slate-300 mb-1 block">
                        رقم الهاتف الفلسطيني (بدون بريد إلكتروني)
                      </label>
                      <div className="relative">
                        <Phone className="w-4 h-4 text-[#F5DE8A] absolute right-3.5 top-3.5" />
                        <input
                          type="tel"
                          inputMode="tel"
                          dir="ltr"
                          value={regPhone}
                          onChange={(e) => setRegPhone(e.target.value)}
                          placeholder="059XXXXXXX أو 056XXXXXXX"
                          className="w-full h-11 rounded-xl bg-[#0B162C] border border-white/15 pr-10 pl-3 text-sm font-mono text-white focus:border-[#D4AF37] outline-none"
                        />
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={handleRequestOtp}
                      disabled={busy}
                      className="w-full gold-btn rounded-xl h-12 text-sm font-black disabled:opacity-50"
                    >
                      {busy ? 'جارٍ إرسال رمز التحقق...' : 'إرسال رمز التحقق SMS'}
                    </button>

                    {smsNotice && (
                      <div className="rounded-xl border border-amber-400/40 bg-amber-500/10 p-3 space-y-2.5">
                        <p className="text-xs text-amber-200 flex items-start gap-2 leading-relaxed">
                          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-300" />
                          <span>{smsNotice}</span>
                        </p>
                        {fallbackAvailable && (
                          <button
                            type="button"
                            onClick={handleContinueUnverified}
                            className="w-full py-2.5 rounded-xl bg-amber-400/20 border border-amber-300/50 text-amber-100 text-xs font-black hover:bg-amber-400/30 transition-colors"
                          >
                            المتابعة كحساب غير موثق مؤقتاً
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                )}

                {regStep === 'otp' && (
                  <form onSubmit={handleVerifyOtp} className="space-y-3">
                    <p className="text-xs text-slate-300">
                      أدخل رمز التحقق المرسل برسالة SMS إلى الرقم <span className="font-mono text-[#F5DE8A]">{regPhone}</span>
                    </p>
                    <input
                      type="text"
                      inputMode="numeric"
                      dir="ltr"
                      maxLength={6}
                      value={otpCode}
                      onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, ''))}
                      placeholder="••••••"
                      className="w-full h-12 rounded-xl bg-[#0B162C] border border-white/15 px-4 text-center text-xl tracking-[0.4em] font-mono text-white focus:border-[#D4AF37] outline-none"
                      required
                    />
                    <button type="submit" disabled={busy} className="w-full gold-btn rounded-xl h-12 text-sm font-black disabled:opacity-50">
                      {busy ? 'جارٍ التحقق...' : 'تأكيد الرمز والمتابعة'}
                    </button>
                    <div className="flex items-center justify-between text-xs text-slate-400">
                      <button type="button" onClick={() => setRegStep('phone')} className="hover:text-white">
                        تعديل الرقم
                      </button>
                      <button
                        type="button"
                        disabled={resendIn > 0 || busy}
                        onClick={handleRequestOtp}
                        className="text-[#F5DE8A] disabled:opacity-40"
                      >
                        {resendIn > 0 ? `إعادة الإرسال بعد ${resendIn}ث` : 'إعادة إرسال الرمز'}
                      </button>
                    </div>
                  </form>
                )}

                {regStep === 'details' && (
                  <form onSubmit={handleCreateCitizenAccount} className="space-y-3">
                    <div
                      className={`rounded-xl px-3 py-2 text-xs font-bold flex items-center gap-2 border ${
                        otpVerified
                          ? 'bg-emerald-500/10 border-emerald-400/35 text-emerald-300'
                          : 'bg-amber-500/10 border-amber-400/35 text-amber-200'
                      }`}
                    >
                      {otpVerified ? (
                        <>
                          <CheckCircle2 className="w-4 h-4 shrink-0" />
                          <span>تم توثيق الرقم {regPhone} عبر OTP</span>
                        </>
                      ) : (
                        <>
                          <AlertTriangle className="w-4 h-4 shrink-0" />
                          <span>
                            {usedFallback
                              ? `حساب مؤقت غير موثق للرقم ${regPhone} — يمكنك توثيق الرقم لاحقاً.`
                              : `الرقم ${regPhone}`}
                          </span>
                        </>
                      )}
                    </div>

                    <div>
                      <label className="text-xs font-bold text-slate-300 mb-1 block">الاسم الكامل</label>
                      <input
                        type="text"
                        value={fullName}
                        onChange={(e) => setFullName(e.target.value)}
                        placeholder="أدخل اسمك الكامل"
                        className="w-full h-11 rounded-xl bg-[#0B162C] border border-white/15 px-3 text-sm text-white focus:border-[#D4AF37] outline-none"
                        required
                      />
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <div>
                        <label className="text-xs font-bold text-slate-300 mb-1 block">كلمة المرور</label>
                        <input
                          type="password"
                          value={password}
                          onChange={(e) => setPassword(e.target.value)}
                          placeholder="6 خانات فأكثر"
                          className="w-full h-11 rounded-xl bg-[#0B162C] border border-white/15 px-3 text-sm text-white focus:border-[#D4AF37] outline-none"
                          required
                        />
                      </div>
                      <div>
                        <label className="text-xs font-bold text-slate-300 mb-1 block">تأكيد كلمة المرور</label>
                        <input
                          type="password"
                          value={confirmPassword}
                          onChange={(e) => setConfirmPassword(e.target.value)}
                          placeholder="أعد إدخال كلمة المرور"
                          className="w-full h-11 rounded-xl bg-[#0B162C] border border-white/15 px-3 text-sm text-white focus:border-[#D4AF37] outline-none"
                          required
                        />
                      </div>
                    </div>

                    <div>
                      <label className="text-xs font-bold text-slate-300 mb-1 flex items-center gap-1.5">
                        <MapPin className="w-3.5 h-3.5 text-[#F5DE8A]" />
                        منطقتك في غزة
                      </label>
                      <select
                        value={zoneId}
                        onChange={(e) => setZoneId(e.target.value)}
                        className="w-full h-11 rounded-xl bg-[#0B162C] border border-white/15 px-3 text-sm text-white focus:border-[#D4AF37] outline-none"
                      >
                        {zones.map((z) => (
                          <option key={z.id} value={z.id}>
                            {z.nameAr} ({z.isActive ? 'متاحة' : 'متوقفة مؤقتاً'})
                          </option>
                        ))}
                      </select>
                    </div>

                    <button type="submit" disabled={busy} className="w-full gold-btn rounded-xl h-12 text-sm font-black disabled:opacity-50">
                      {busy ? 'جارٍ إنشاء حسابك...' : 'إنشاء حساب المواطن والدخول'}
                    </button>
                  </form>
                )}
              </div>
            )}

            <div className="relative flex items-center py-1">
              <div className="flex-grow border-t border-white/10" />
              <span className="shrink mx-3 text-[10px] font-bold text-slate-400">أو الدخول السريع</span>
              <div className="flex-grow border-t border-white/10" />
            </div>

            <button
              type="button"
              onClick={handleGoogle}
              disabled={busy}
              className="w-full rounded-xl h-11 text-xs font-bold bg-[#0B162C] border border-white/15 hover:border-[#D4AF37]/50 text-slate-200 disabled:opacity-50"
            >
              المتابعة بحساب Google (للحسابات السابقة أو السريعة)
            </button>
          </div>
        ) : (
          <div className="space-y-3">
            <button
              onClick={handleGoogle}
              disabled={busy}
              className="w-full gold-btn rounded-xl h-12 text-sm font-black disabled:opacity-50"
            >
              {busy
                ? 'جارٍ التحقق والدخول...'
                : `المتابعة بحساب Google إلى ${selectedRole === 'captain' ? 'بوابة الكابتن' : selectedRole === 'merchant' ? 'بوابة المطعم والتاجر' : 'لوحة الإدارة'}`}
            </button>
            <p className="text-[11px] text-slate-400 text-center leading-relaxed">
              بعد الدخول، إذا اخترت الكابتن أو المطعم ستنتقل مباشرة لاستكمال نموذج التسجيل متعدد الخطوات والمستندات المطلوبة وتوقيع الاتفاقية إلكترونياً (لا يُمنح أي دور تشغيلي أو إداري إلا بعد اعتماد الإدارة).
            </p>
          </div>
        )}

        <div className="pt-4 border-t border-white/10 flex items-center justify-between text-xs text-slate-400">
          <Link to="/" className="hover:text-[#FAF8F3]">العودة للرئيسية</Link>
          <div className="flex gap-4">
            <Link to="/support" className="hover:text-[#FAF8F3]">الدعم الفني</Link>
            <Link to="/privacy" className="hover:text-[#FAF8F3]">الخصوصية</Link>
            <Link to="/terms" className="hover:text-[#FAF8F3]">الشروط</Link>
          </div>
        </div>
      </div>
    </div>
  );
};
