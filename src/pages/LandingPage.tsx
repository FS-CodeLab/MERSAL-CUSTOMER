import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, Calculator, MapPin, Truck, Store, Users } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { calculateDeliveryPrice, formatMoney } from '../lib/pricing';
import { PWAInstallButton } from '../components/PWAInstallButton';
import { MersalLogo } from '../components/MersalLogo';

export const LandingPage: React.FC = () => {
  const { zones, settings, user } = useAuth();
  const [selectedZoneId, setSelectedZoneId] = useState('rimal');
  const [distanceKm, setDistanceKm] = useState(5);

  const activeZones = useMemo(() => zones.filter((z) => z.isActive), [zones]);
  const currentZone = activeZones.find((z) => z.id === selectedZoneId) || activeZones[0];
  const estimate = useMemo(
    () => calculateDeliveryPrice(currentZone, distanceKm, settings),
    [currentZone, distanceKm, settings],
  );

  return (
    <div className="min-h-screen bg-[#081122] text-[#FAF8F3]" dir="rtl">
      {/* Strict 3-Zone Top Bar Contract */}
      <header className="sticky top-0 z-40 h-20 border-b border-white/8 bg-[#081122]/85 backdrop-blur-md">
        <div className="max-w-[1320px] h-full mx-auto px-5 sm:px-8 flex items-center justify-between gap-8">
          <Link to="/" className="flex items-center gap-2.5 whitespace-nowrap shrink-0">
            <MersalLogo className="w-10 h-10 rounded-xl border border-[#D4AF37]" />
            <span className="font-display text-2xl font-extrabold tracking-tight gold-gradient-text">
              مِرسال
            </span>
          </Link>

          <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-slate-300">
            <a href="#services" className="hover:text-[#FAF8F3] transition-colors whitespace-nowrap shrink-0">الخدمات</a>
            <a href="#pricing" className="hover:text-[#FAF8F3] transition-colors whitespace-nowrap shrink-0">حاسبة الأسعار</a>
            <a href="#zones" className="hover:text-[#FAF8F3] transition-colors whitespace-nowrap shrink-0">المناطق</a>
            <a href="#portals" className="hover:text-[#FAF8F3] transition-colors whitespace-nowrap shrink-0">البوابات</a>
          </nav>

          <div className="flex items-center gap-3 shrink-0">
            <Link
              to={user ? '/citizen' : '/login'}
              className="gold-btn px-5 py-2.5 rounded-lg text-sm font-semibold whitespace-nowrap shrink-0"
            >
              {user ? 'دخول المنصة' : 'ابدأ الآن'}
            </Link>
          </div>
        </div>
      </header>

      {/* Hero Section */}
      <section className="relative overflow-hidden border-b border-white/8">
        <div className="absolute inset-0">
          <img
            src="/src/assets/images/mersal_hero_logistics_1798200978410.jpg"
            alt="أسطول مِرسال للنقليات والخدمات اللوجستية"
            referrerPolicy="no-referrer"
            className="w-full h-full object-cover opacity-35"
          />
          <div className="absolute inset-0 bg-gradient-to-l from-[#081122] via-[#081122]/85 to-[#081122]/55" />
        </div>

        <div className="relative max-w-[1320px] mx-auto px-5 sm:px-8 py-20 lg:py-28">
          <div className="max-w-2xl">
            <p className="text-sm text-[#DFC27E] font-medium tracking-wide">
              مِرسال للنقليات والخدمات اللوجستية · محافظة غزة
            </p>
            <h1 className="mt-4 font-display text-4xl sm:text-5xl lg:text-6xl font-extrabold leading-[1.18] text-[#FAF8F3]">
              مِرسال… طريقك الأسرع للوصول.
            </h1>
            <p className="mt-5 text-base sm:text-lg text-slate-300 leading-relaxed max-w-xl">
              منصة تشغيل لوجستية متكاملة تربط المواطنين والكباتن والتجار بلوحة تحكم مركزية، مع تتبّع لحظي للطلبات، توزيع ذكي، ومحافظ مالية محكومة بتسويات دقيقة.
            </p>
            <div className="mt-8 flex flex-wrap items-center gap-4">
              <Link
                to="/citizen"
                className="gold-btn px-7 py-3.5 rounded-xl text-sm font-bold inline-flex items-center gap-2 whitespace-nowrap"
              >
                اطلب توصيل الآن
                <ArrowLeft className="w-4 h-4" />
              </Link>
              <Link
                to="/captain"
                className="px-6 py-3.5 rounded-xl text-sm font-medium border border-white/20 text-[#FAF8F3] hover:bg-white/5 transition-colors whitespace-nowrap"
              >
                انضم ككابتن
              </Link>
              <PWAInstallButton />
            </div>
          </div>

          {/* 4-column baseline figures row below hero copy */}
          <div className="mt-16 grid grid-cols-2 lg:grid-cols-4 gap-4 max-w-4xl">
            <div className="glass-surface-subtle rounded-xl p-5">
              <p className="text-xs text-slate-400">نطاق التغطية</p>
              <p className="mt-1.5 text-2xl font-bold text-[#FAF8F3] tabular-nums">{activeZones.length} منطقة</p>
            </div>
            <div className="glass-surface-subtle rounded-xl p-5">
              <p className="text-xs text-slate-400">الحد الأدنى للتوصيل</p>
              <p className="mt-1.5 text-2xl font-bold text-[#DFC27E] tabular-nums">{formatMoney(settings.minDeliveryFee)}</p>
            </div>
            <div className="glass-surface-subtle rounded-xl p-5">
              <p className="text-xs text-slate-400">المسافة المشمولة</p>
              <p className="mt-1.5 text-2xl font-bold text-[#FAF8F3] tabular-nums">{settings.includedKm} كم</p>
            </div>
            <div className="glass-surface-subtle rounded-xl p-5">
              <p className="text-xs text-slate-400">حصة الكابتن</p>
              <p className="mt-1.5 text-2xl font-bold text-emerald-400 tabular-nums">{settings.captainSharePct}%</p>
            </div>
          </div>
        </div>
      </section>

      {/* Capabilities / Editorial Bento */}
      <section id="services" className="max-w-[1320px] mx-auto px-5 sm:px-8 py-20">
        <div className="max-w-xl">
          <p className="text-xs text-[#DFC27E] font-medium">خدمات المنصة</p>
          <h2 className="mt-2 font-display text-3xl font-bold">بنية تشغيلية مصممة لسرعة الحركة ودقة الحسابات</h2>
        </div>

        <div className="mt-10 grid grid-cols-1 lg:grid-cols-3 gap-6 items-stretch">
          <div className="glass-surface rounded-2xl overflow-hidden flex flex-col">
            <div className="aspect-[4/3] overflow-hidden bg-[#0F1F3D]">
              <img
                src="/src/assets/images/mersal_express_courier_1798200979719.jpg"
                alt="توصيل الطلبات السريعة"
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
            </div>
            <div className="p-6 flex-1">
              <h3 className="text-lg font-bold">01. التوصيل الشخصي والفوري</h3>
              <p className="mt-2 text-sm text-slate-300 leading-relaxed">
                أرسل الطرود والمستندات والطلبات اليومية مع تسعير شفاف قبل التأكيد وتحديث لحظي لكل مرحلة من الاستلام وحتى التسليم.
              </p>
            </div>
          </div>

          <div className="glass-surface rounded-2xl overflow-hidden flex flex-col">
            <div className="aspect-[4/3] overflow-hidden bg-[#0F1F3D]">
              <img
                src="/src/assets/images/mersal_merchant_hub_1798200978689.jpg"
                alt="حلول التجار والمطاعم"
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
            </div>
            <div className="p-6 flex-1">
              <h3 className="text-lg font-bold">02. تشغيل المطاعم والمتاجر</h3>
              <p className="mt-2 text-sm text-slate-300 leading-relaxed">
                بوابة مستقلة لإدارة المنتجات، استقبال الطلبات، طلب المندوب بضغطة واحدة، ومتابعة العمولات والمحفظة والتقارير المالية.
              </p>
            </div>
          </div>

          <div className="glass-surface rounded-2xl overflow-hidden flex flex-col">
            <div className="aspect-[4/3] overflow-hidden bg-[#0F1F3D]">
              <img
                src="/src/assets/images/mersal_command_center_1798200979921.jpg"
                alt="مركز التحكم والتوزيع الذكي"
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
            </div>
            <div className="p-6 flex-1">
              <h3 className="text-lg font-bold">03. التوزيع الذكي والتسويات</h3>
              <p className="mt-2 text-sm text-slate-300 leading-relaxed">
                إرسال العروض لجميع الكباتن أو لعدد محدد أو لمنطقة معينة أو يدوياً، مع منع إسناد الطلب مرتين وتسوية مالية وحيدة لكل رحلة.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Interactive Live Price Calculator */}
      <section id="pricing" className="border-y border-white/8 bg-[#0B162C]/70 py-20">
        <div className="max-w-[1320px] mx-auto px-5 sm:px-8 grid grid-cols-1 lg:grid-cols-2 gap-10 items-center">
          <div>
            <p className="text-xs text-[#DFC27E] font-medium">محرك التسعير المرن</p>
            <h2 className="mt-2 font-display text-3xl font-bold">احسب تكلفة توصيلك قبل تأكيد الطلب</h2>
            <p className="mt-3 text-sm text-slate-300 leading-relaxed">
              تُحسب التعرفة تلقائياً وفق إعدادات المنطقة والمسافة الفعلية من لوحة الإدارة دون أي قيم ثابتة مخفية.
            </p>
            <div className="mt-6 space-y-2.5 text-sm text-slate-300">
              <p>الحد الأدنى الأساسي: <span className="text-[#FAF8F3] font-semibold tabular-nums">{formatMoney(settings.minDeliveryFee)}</span></p>
              <p>المسافة المشمولة: <span className="text-[#FAF8F3] font-semibold tabular-nums">{settings.includedKm} كم</span></p>
              <p>سعر الكيلومتر الإضافي: <span className="text-[#FAF8F3] font-semibold tabular-nums">{formatMoney(settings.extraKmRate)}</span></p>
              <p>توزيع الإيراد: <span className="text-emerald-400 font-semibold tabular-nums">{settings.captainSharePct}% للكابتن</span> · <span className="text-[#DFC27E] font-semibold tabular-nums">{settings.companySharePct}% للمنصة</span></p>
            </div>
          </div>

          <div className="glass-surface rounded-2xl p-7 space-y-5">
            <div className="flex items-center gap-2 text-sm font-bold text-[#FAF8F3]">
              <Calculator className="w-4 h-4 text-[#DFC27E]" />
              تقدير السعر الفوري
            </div>

            <div>
              <label className="block text-xs text-slate-300 mb-1.5">اختر المنطقة</label>
              <select
                value={currentZone?.id || ''}
                onChange={(e) => setSelectedZoneId(e.target.value)}
                className="field-input"
              >
                {activeZones.map((z) => (
                  <option key={z.id} value={z.id}>
                    {z.nameAr} — أساسي {formatMoney(z.baseFee)}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <div className="flex justify-between text-xs text-slate-300 mb-1.5">
                <span>المسافة المقدّرة</span>
                <span className="font-mono font-semibold text-[#DFC27E] tabular-nums">{distanceKm} كم</span>
              </div>
              <input
                type="range"
                min="1"
                max="25"
                step="0.5"
                value={distanceKm}
                onChange={(e) => setDistanceKm(Number(e.target.value))}
                className="w-full accent-[#C8A252]"
              />
            </div>

            <div className="border-t border-white/10 pt-4 space-y-2 text-sm">
              <div className="flex justify-between text-slate-300">
                <span>الرسوم الأساسية</span>
                <span className="tabular-nums font-mono">{formatMoney(estimate.baseFee)}</span>
              </div>
              <div className="flex justify-between text-slate-300">
                <span>مسافة إضافية ({estimate.extraKm} كم)</span>
                <span className="tabular-nums font-mono">{formatMoney(estimate.extraDistanceFee)}</span>
              </div>
              <div className="flex justify-between text-lg font-bold pt-2 border-t border-white/10">
                <span>الإجمالي التقديري</span>
                <span className="gold-gradient-text tabular-nums font-mono">{formatMoney(estimate.totalPrice)}</span>
              </div>
            </div>

            <Link to="/citizen" className="block w-full text-center gold-btn rounded-xl py-3 text-sm font-bold">
              تابع لإنشاء الطلب
            </Link>
          </div>
        </div>
      </section>

      {/* Supported Gaza Zones */}
      <section id="zones" className="max-w-[1320px] mx-auto px-5 sm:px-8 py-20">
        <div className="max-w-xl">
          <p className="text-xs text-[#DFC27E] font-medium">المناطق المخدومة داخل محافظة غزة</p>
          <h2 className="mt-2 font-display text-3xl font-bold">تغطية تشغيلية منظمة قابلة للتوسعة</h2>
        </div>

        <div className="mt-8 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3.5">
          {zones.map((z) => (
            <div key={z.id} className="glass-surface-subtle rounded-xl p-4">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-sm text-[#FAF8F3]">{z.nameAr}</span>
                <MapPin className={`w-3.5 h-3.5 ${z.isActive ? 'text-[#DFC27E]' : 'text-slate-600'}`} />
              </div>
              <p className="mt-1.5 text-xs text-slate-400 tabular-nums">
                {z.isActive ? `يبدأ من ${formatMoney(z.baseFee)}` : 'متوقفة مؤقتاً'}
              </p>
            </div>
          ))}
        </div>
      </section>

      {/* Three Public Isolated Portals (PDF p.1 inspired — no public admin signup/link) */}
      <section id="portals" className="border-t border-white/8 bg-[#0B162C]/60 py-20">
        <div className="max-w-[1320px] mx-auto px-5 sm:px-8">
          <div className="max-w-xl">
            <p className="text-xs text-[#DFC27E] font-medium">اختر نوع الحساب المناسب لك</p>
            <h2 className="mt-2 font-display text-3xl font-bold">بوابات مِرسال المستقلة — مرتبطة بقاعدة بيانات واحدة</h2>
          </div>

          <div className="mt-10 grid grid-cols-1 md:grid-cols-3 gap-5">
            <Link
              to="/customer/register"
              className="m-orange-card flex flex-col justify-between min-h-[210px] transition hover:scale-[1.01]"
            >
              <div>
                <div className="w-12 h-12 rounded-2xl bg-white/20 flex items-center justify-center">
                  <Users className="w-6 h-6 text-white" />
                </div>
                <h3 className="mt-4 text-xl font-black">مواطن مستقل</h3>
                <p className="mt-2 text-sm text-white/90 leading-relaxed">
                  أنشئ حسابك برقم جوالك واطلب توصيلك وتابع الطلب لحظة بلحظة مع محفظة خاصة.
                </p>
              </div>
              <span className="mt-5 text-xs font-black text-white inline-flex items-center gap-1.5">
                دخول أو تسجيل المواطن
                <ArrowLeft className="w-4 h-4" />
              </span>
            </Link>

            <Link
              to="/merchant/register"
              className="m-orange-card flex flex-col justify-between min-h-[210px] transition hover:scale-[1.01]"
            >
              <div>
                <div className="w-12 h-12 rounded-2xl bg-white/20 flex items-center justify-center">
                  <Store className="w-6 h-6 text-white" />
                </div>
                <h3 className="mt-4 text-xl font-black">المطعم أو المتجر</h3>
                <p className="mt-2 text-sm text-white/90 leading-relaxed">
                  أضف منتجاتك وأصنافك واستقبل الطلبات واطلب كابتن فوراً مع محفظة وتسويات مستقلة.
                </p>
              </div>
              <span className="mt-5 text-xs font-black text-white inline-flex items-center gap-1.5">
                دخول بوابة الشركاء
                <ArrowLeft className="w-4 h-4" />
              </span>
            </Link>

            <Link
              to="/captain/register"
              className="glass-surface rounded-[22px] p-[18px] border border-[#D4AF37]/45 hover:border-[#FF7900]/70 transition-colors flex flex-col justify-between min-h-[210px]"
            >
              <div>
                <div className="w-12 h-12 rounded-2xl bg-[#D4AF37]/15 flex items-center justify-center">
                  <Truck className="w-6 h-6 text-[#F5DE8A]" />
                </div>
                <h3 className="mt-4 text-xl font-black text-[#FAF8F3]">كابتن مِرسال مستقل</h3>
                <p className="mt-2 text-sm text-slate-300 leading-relaxed">
                  استلم عروض التوصيل ورسوم الأرباح ومحفظتك المستقلة مع تحكم كامل في ساعات عملك.
                </p>
              </div>
              <span className="mt-5 text-xs font-black text-[#F5DE8A] inline-flex items-center gap-1.5">
                دخول أو تقديم طلب كابتن
                <ArrowLeft className="w-4 h-4" />
              </span>
            </Link>
          </div>
        </div>
      </section>

      {/* Quiet Footer */}
      <footer className="border-t border-white/8 bg-[#070E1C] py-12">
        <div className="max-w-[1320px] mx-auto px-5 sm:px-8 flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
          <div>
            <p className="font-display text-xl font-extrabold gold-gradient-text">مِرسال</p>
            <p className="mt-1 text-xs text-slate-400">
              {settings.tagline || 'مِرسال… طريقك الأسرع للوصول.'}
            </p>
            {(settings.supportEmail || settings.supportPhone) && (
              <p className="mt-2 text-xs text-slate-400 font-mono">
                {[settings.supportPhone, settings.supportEmail].filter(Boolean).join(' · ')}
              </p>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-6 text-xs text-slate-400">
            <Link to="/support" className="hover:text-[#FAF8F3]">الدعم والشكاوى</Link>
            <Link to="/privacy" className="hover:text-[#FAF8F3]">سياسة الخصوصية</Link>
            <Link to="/terms" className="hover:text-[#FAF8F3]">الشروط والأحكام</Link>
            <Link to="/login" className="hover:text-[#FAF8F3]">تسجيل الدخول</Link>
          </div>
        </div>
      </footer>
    </div>
  );
};
