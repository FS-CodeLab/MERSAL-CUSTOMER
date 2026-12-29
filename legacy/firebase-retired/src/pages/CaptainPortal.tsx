import React, { useEffect, useMemo, useState } from 'react';
import { collection, limit, onSnapshot, query, where } from 'firebase/firestore';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  ArrowLeft,
  ArrowRight,
  BarChart3,
  BellRing,
  Camera,
  CheckCircle2,
  Clock,
  Headphones,
  Home,
  MapPin,
  Navigation,
  Phone,
  Power,
  ShieldCheck,
  Truck,
  User,
  Wallet as WalletIcon,
  X,
  XCircle,
} from 'lucide-react';
import { db, extractFriendlyError } from '../lib/firebase';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { compressImageToDataUrl, isValidPalestinianPhone } from '../lib/imageUtils';
import { formatDateTime, formatMoney, ONBOARDING_STATUS_LABELS } from '../lib/pricing';
import {
  acceptDispatchOffer,
  createSupportTicket,
  rejectDispatchOffer,
  saveAgreementAcceptance,
  submitCaptainApplication,
  toggleCaptainAvailability,
  transitionOrderStatus,
  updateOwnProfile,
} from '../services/mersalService';
import { CaptainApplication, DispatchOffer, Order, OrderStatus, UserPermissionsDoc } from '../types';
import { MobileAppShell, MobileNavItem } from '../components/MobileAppShell';
import { MobileWalletView } from '../components/MobileWalletView';
import { GenericStatusText, OrderStatusText } from '../components/StatusText';
import { OrderTimelineModal } from '../components/OrderTimelineModal';
import { SignatureCanvas } from '../components/SignatureCanvas';
import {
  CaptainInstantCallModal,
  markInstantCallShown,
  wasInstantCallShown,
} from '../components/CaptainInstantCallModal';
import { getRoleOperationalCheck } from '../lib/permissions';
import { fetchUserPermissions, logDeniedPermissionAttempt } from '../services/v12toV16Service';

type CaptainTab = 'home' | 'offers' | 'trips' | 'stats' | 'wallet' | 'profile' | 'support';

const ONBOARDING_STAGES = [
  { key: 'pending_review', label: 'مراجعة البيانات' },
  { key: 'documents_required', label: 'استكمال مستندات' },
  { key: 'pending_registration_fee', label: 'رسوم التسجيل' },
  { key: 'approved', label: 'معتمد ومفعّل' },
];

export const CaptainPortal: React.FC = () => {
  const { profile, wallet, zones, settings, authReady } = useAuth();
  const { showToast, confirmAction } = useToast();

  const [tab, setTab] = useState<CaptainTab>('home');
  const [tripsFilter, setTripsFilter] = useState<'active' | 'done' | 'cancelled'>('active');
  const [statsRange, setStatsRange] = useState<'7d' | '30d'>('7d');

  const [offers, setOffers] = useState<DispatchOffer[]>([]);
  const [orders, setOrders] = useState<Order[]>([]);
  const [myApps, setMyApps] = useState<CaptainApplication[]>([]);
  const [timelineOrder, setTimelineOrder] = useState<Order | null>(null);
  const [callOrder, setCallOrder] = useState<Order | null>(null);
  const [userPerms, setUserPerms] = useState<UserPermissionsDoc | null>(null);
  const [busy, setBusy] = useState(false);

  React.useEffect(() => {
    if (!profile?.uid) return;
    fetchUserPermissions(profile.uid).then(setUserPerms).catch(() => {});
  }, [profile?.uid]);

  // Auto-open Instant Customer Call Modal ONCE per accepted assignment (never reopens on refresh)
  React.useEffect(() => {
    const newlyAccepted = orders.find(
      (o) => o.status === 'accepted' && !wasInstantCallShown(o.id),
    );
    if (newlyAccepted && !callOrder) {
      markInstantCallShown(newlyAccepted.id);
      setCallOrder(newlyAccepted);
    }
  }, [orders, callOrder]);

  // Proof-of-delivery modal sheet
  const [podOrder, setPodOrder] = useState<Order | null>(null);
  const [podNote, setPodNote] = useState('');

  // Multi-step KYC onboarding wizard
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [appFullName, setAppFullName] = useState(profile?.fullName || '');
  const [appPhone, setAppPhone] = useState(profile?.phone || '');
  const [nationalId, setNationalId] = useState('');
  const [dateOfBirth, setDateOfBirth] = useState('');
  const [residenceAddress, setResidenceAddress] = useState('');
  const [personalPhotoUrl, setPersonalPhotoUrl] = useState('');

  const [vehicleType, setVehicleType] = useState('دراجة نارية');
  const [plateNumber, setPlateNumber] = useState('');
  const [vehiclePhotoUrl, setVehiclePhotoUrl] = useState('');
  const [drivingLicenseUrl, setDrivingLicenseUrl] = useState('');
  const [vehicleLicenseUrl, setVehicleLicenseUrl] = useState('');
  const [reqZones, setReqZones] = useState<string[]>(['rimal']);

  const [payoutMethod, setPayoutMethod] = useState('jawwal_pay');
  const [payoutAccount, setPayoutAccount] = useState('');
  const [payoutBeneficiary, setPayoutBeneficiary] = useState('');
  const [termsAccepted, setTermsAccepted] = useState(false);
  const [captainSignature, setCaptainSignature] = useState<string | null>(null);
  const [nowTick, setNowTick] = useState(() => Date.now());

  useEffect(() => {
    const id = window.setInterval(() => setNowTick(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  // Profile / Support
  const [fullName, setFullName] = useState(profile?.fullName || '');
  const [phone, setPhone] = useState(profile?.phone || '');
  const [ticketSubject, setTicketSubject] = useState('');
  const [ticketMsg, setTicketMsg] = useState('');

  const captainFee = settings.captainRegistrationFee ?? 100;

  useEffect(() => {
    if (profile) {
      setFullName(profile.fullName);
      setPhone(profile.phone || '');
      if (!appFullName) setAppFullName(profile.fullName);
      if (!appPhone && profile.phone) setAppPhone(profile.phone);
      if (!payoutBeneficiary) setPayoutBeneficiary(profile.fullName);
    }
  }, [profile]);

  const uid = profile?.uid;
  useEffect(() => {
    if (!authReady || !uid) return;
    const u1 = onSnapshot(
      query(collection(db, 'dispatch_offers'), where('captainId', '==', uid), limit(40)),
      (snap) => {
        setOffers(
          snap.docs
            .map((d) => d.data() as DispatchOffer)
            .sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
        );
      },
    );
    const u2 = onSnapshot(
      query(collection(db, 'orders'), where('captainId', '==', uid), limit(150)),
      (snap) => {
        setOrders(
          snap.docs
            .map((d) => d.data() as Order)
            .sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
        );
      },
    );
    const u3 = onSnapshot(
      query(collection(db, 'captain_applications'), where('userId', '==', uid), limit(10)),
      (snap) => {
        setMyApps(
          snap.docs
            .map((d) => d.data() as CaptainApplication)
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

  const pendingOffers = useMemo(() => offers.filter((o) => o.status === 'pending'), [offers]);
  const pastOffers = useMemo(() => offers.filter((o) => o.status !== 'pending'), [offers]);
  const activeTrips = useMemo(() => orders.filter((o) => !['completed', 'cancelled'].includes(o.status)), [orders]);
  const completedTrips = useMemo(() => orders.filter((o) => o.status === 'completed'), [orders]);
  const filteredTrips = useMemo(() => {
    return orders.filter((o) => {
      if (tripsFilter === 'active') return !['completed', 'cancelled'].includes(o.status);
      if (tripsFilter === 'done') return o.status === 'completed';
      return o.status === 'cancelled';
    });
  }, [orders, tripsFilter]);

  const earnings = useMemo(() => {
    const now = Date.now();
    const dayAgo = now - 24 * 3600 * 1000;
    const weekAgo = now - 7 * 24 * 3600 * 1000;
    const monthAgo = now - 30 * 24 * 3600 * 1000;
    let today = 0;
    let week = 0;
    let month = 0;
    let totalGross = 0;
    let totalNet = 0;
    let totalCommission = 0;
    let totalKm = 0;

    for (const o of completedTrips) {
      const t = new Date(o.updatedAt || o.createdAt).getTime();
      if (t >= dayAgo) today += o.captainShare;
      if (t >= weekAgo) week += o.captainShare;
      if (t >= monthAgo) month += o.captainShare;
      totalGross += o.totalPrice;
      totalNet += o.captainShare;
      totalCommission += o.companyShare;
      totalKm += o.distanceKm || 0;
    }

    const avgPerTrip = completedTrips.length > 0 ? totalNet / completedTrips.length : 0;
    const completionRate = orders.length > 0 ? Math.round((completedTrips.length / orders.length) * 100) : 0;

    return { today, week, month, totalGross, totalNet, totalCommission, totalKm, avgPerTrip, completionRate };
  }, [completedTrips, orders.length]);

  const chartData = useMemo(() => {
    const days = statsRange === '7d' ? 7 : 14;
    const buckets: Array<{ key: string; label: string; earnings: number; trips: number }> = [];
    const now = new Date();
    for (let i = days - 1; i >= 0; i--) {
      const d = new Date(now);
      d.setHours(0, 0, 0, 0);
      d.setDate(d.getDate() - i);
      const key = d.toISOString().slice(0, 10);
      const label = new Intl.DateTimeFormat('ar-EG', { day: 'numeric', month: 'short' }).format(d);
      buckets.push({ key, label, earnings: 0, trips: 0 });
    }
    const idxMap = new Map(buckets.map((b, i) => [b.key, i]));
    const cutoff = new Date(now);
    cutoff.setDate(cutoff.getDate() - (statsRange === '7d' ? 7 : 30));

    for (const o of completedTrips) {
      const dt = new Date(o.updatedAt || o.createdAt);
      if (statsRange === '30d' && dt >= cutoff) {
        const key = dt.toISOString().slice(0, 10);
        const existingIdx = idxMap.get(key);
        if (existingIdx !== undefined) {
          buckets[existingIdx].earnings = Number((buckets[existingIdx].earnings + o.captainShare).toFixed(2));
          buckets[existingIdx].trips += 1;
        }
      } else if (statsRange === '7d') {
        const key = dt.toISOString().slice(0, 10);
        const existingIdx = idxMap.get(key);
        if (existingIdx !== undefined) {
          buckets[existingIdx].earnings = Number((buckets[existingIdx].earnings + o.captainShare).toFixed(2));
          buckets[existingIdx].trips += 1;
        }
      }
    }
    return buckets;
  }, [completedTrips, statsRange]);

  const handleUploadImage = async (
    file: File | undefined,
    setter: (val: string) => void,
    label: string,
  ) => {
    if (!file) return;
    try {
      const dataUrl = await compressImageToDataUrl(file, 640, 0.65);
      if (dataUrl.length > 155000) {
        const tighter = await compressImageToDataUrl(file, 480, 0.5);
        if (tighter.length > 155000) {
          showToast(`حجم ${label} كبير بعد الضغط، اختر صورة أصغر.`, 'error');
          return;
        }
        setter(tighter);
      } else {
        setter(dataUrl);
      }
      showToast(`تم تجهيز ${label} بنجاح.`, 'success');
    } catch (err) {
      showToast(extractFriendlyError(err), 'error');
    }
  };

  const handleToggleAvailable = async () => {
    if (!profile) return;
    if (!profile.captainApproved) {
      showToast('يجب اعتماد حسابك من الإدارة أولاً قبل تفعيل استقبال الطلبات.', 'error');
      return;
    }
    try {
      await toggleCaptainAvailability(profile.uid, !profile.captainAvailable);
      showToast(
        !profile.captainAvailable ? 'أنت الآن متاح لاستقبال الطلبات.' : 'تم تحويل حالتك إلى غير متاح.',
        'success',
      );
    } catch (err) {
      showToast(extractFriendlyError(err), 'error');
    }
  };

  const handleAccept = async (offer: DispatchOffer) => {
    if (!profile) return;
    const check = getRoleOperationalCheck(profile, 'captain.orders.accept', {
      isSignedIn: true,
      userOverride: userPerms,
      offerCaptainId: offer.captainId,
    });
    if (!check.allowed) {
      await logDeniedPermissionAttempt(profile, 'captain.orders.accept');
      showToast(check.reasonAr || 'تعذر قبول هذا العرض على حسابك حالياً.', 'error');
      return;
    }
    setBusy(true);
    try {
      await acceptDispatchOffer(offer, profile);
      setTab('trips');
      setTripsFilter('active');
      showToast(`تم قبول الطلب ${offer.orderCode} بنجاح.`, 'success');
    } catch (err) {
      showToast(extractFriendlyError(err), 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleReject = async (offer: DispatchOffer) => {
    if (!profile) return;
    const check = getRoleOperationalCheck(profile, 'captain.orders.reject', {
      isSignedIn: true,
      userOverride: userPerms,
      offerCaptainId: offer.captainId,
    });
    if (!check.allowed) {
      await logDeniedPermissionAttempt(profile, 'captain.orders.reject');
      showToast(check.reasonAr || 'تعذر رفض هذا العرض على حسابك حالياً.', 'error');
      return;
    }
    setBusy(true);
    try {
      await rejectDispatchOffer(offer.id);
      showToast('تم رفض العرض.', 'info');
    } catch (err) {
      showToast(extractFriendlyError(err), 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleAdvanceStatus = async (order: Order, nextStatus: OrderStatus, noteOverride?: string) => {
    if (!profile) return;
    if (nextStatus === 'completed') {
      const ok = await confirmAction({
        title: `تأكيد إتمام وتسوية الطلب ${order.orderCode}`,
        description: `ستُضاف حصتك (${formatMoney(order.captainShare)}) إلى محفظتك مرة واحدة فقط وتُغلق الرحلة نهائياً.`,
        confirmText: 'تأكيد وإتمام التسوية',
      });
      if (!ok) return;
    }
    setBusy(true);
    try {
      await transitionOrderStatus({
        order,
        nextStatus,
        actor: profile,
        isAdmin: false,
        proofOfDeliveryNote: nextStatus === 'delivered' ? noteOverride || 'تم التسليم للمستلم بنجاح.' : undefined,
      });
      if (nextStatus === 'delivered') {
        setPodOrder(null);
        setPodNote('');
      }
      showToast('تم تحديث حالة الرحلة بنجاح.', 'success');
    } catch (err) {
      showToast(extractFriendlyError(err), 'error');
    } finally {
      setBusy(false);
    }
  };

  const goNextStep = () => {
    if (step === 1) {
      if (!appFullName.trim() || appFullName.trim().split(/\s+/).length < 2) {
        showToast('يرجى إدخال الاسم الرباعي الكامل.', 'error');
        return;
      }
      if (!isValidPalestinianPhone(appPhone)) {
        showToast('يرجى إدخال رقم هاتف فلسطيني صحيح يبدأ بـ 059 أو 056.', 'error');
        return;
      }
      if (nationalId.replace(/\D/g, '').length < 4) {
        showToast('يرجى إدخال رقم الهوية الفلسطينية.', 'error');
        return;
      }
      setStep(2);
    } else if (step === 2) {
      if (reqZones.length === 0) {
        showToast('يرجى اختيار منطقة عمل واحدة على الأقل داخل قطاع غزة.', 'error');
        return;
      }
      setStep(3);
    }
  };

  const handleSubmitApp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile) return;
    if (!isValidPalestinianPhone(appPhone)) {
      showToast('رقم الهاتف غير صالح (يجب أن يبدأ بـ 059 أو 056).', 'error');
      return;
    }
    if (!payoutAccount.trim() || !payoutBeneficiary.trim()) {
      showToast('يرجى إدخال بيانات استلام الأرباح بالكامل.', 'error');
      return;
    }
    if (!termsAccepted) {
      showToast('يجب الموافقة على اتفاقية عمل الكابتن قبل الإرسال.', 'error');
      return;
    }
    if (!captainSignature) {
      showToast('يرجى رسم توقيعك الإلكتروني داخل المربع المخصص.', 'error');
      return;
    }
    setBusy(true);
    try {
      await submitCaptainApplication(profile, {
        fullName: appFullName.trim(),
        phone: appPhone.trim(),
        nationalId: nationalId.trim(),
        dateOfBirth: dateOfBirth.trim(),
        residenceAddress: residenceAddress.trim(),
        personalPhotoUrl: personalPhotoUrl || undefined,
        vehicleType,
        plateNumber: plateNumber.trim(),
        vehiclePhotoUrl: vehiclePhotoUrl || undefined,
        drivingLicenseUrl: drivingLicenseUrl || undefined,
        vehicleLicenseUrl: vehicleLicenseUrl || undefined,
        nationalIdLast4: nationalId.replace(/\D/g, '').slice(-4),
        requestedZoneIds: reqZones,
        payoutMethod,
        payoutAccount: payoutAccount.trim(),
        payoutBeneficiary: payoutBeneficiary.trim(),
        registrationFeeAmount: captainFee,
        termsAccepted: true,
      });
      await saveAgreementAcceptance({
        profile,
        agreementType: 'captain_agreement',
        version: 'v1.0',
        signatureDataUrl: captainSignature,
      });
      setStep(1);
      setPlateNumber('');
      setNationalId('');
      setPersonalPhotoUrl('');
      setVehiclePhotoUrl('');
      setDrivingLicenseUrl('');
      setVehicleLicenseUrl('');
      setTermsAccepted(false);
      setCaptainSignature(null);
      showToast('تم إرسال طلب الانضمام وتوقيع الاتفاقية بنجاح للمراجعة.', 'success');
    } catch (err) {
      showToast(extractFriendlyError(err), 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile) return;
    setBusy(true);
    try {
      await updateOwnProfile(profile.uid, fullName, phone);
      showToast('تم تحديث بيانات الكابتن.', 'success');
    } catch (err) {
      showToast(extractFriendlyError(err), 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleSendTicket = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile || !ticketSubject.trim() || !ticketMsg.trim()) return;
    setBusy(true);
    try {
      await createSupportTicket(profile, ticketSubject, ticketMsg, 'captain');
      setTicketSubject('');
      setTicketMsg('');
      showToast('تم إرسال تذكرة الدعم بنجاح.', 'success');
    } catch (err) {
      showToast(extractFriendlyError(err), 'error');
    } finally {
      setBusy(false);
    }
  };

  const navItems: MobileNavItem[] = [
    { id: 'home', label: 'الرئيسية', icon: Home },
    { id: 'offers', label: 'العروض', icon: BellRing, badge: pendingOffers.length },
    { id: 'trips', label: 'رحلاتي', icon: Truck, badge: activeTrips.length },
    { id: 'stats', label: 'إحصائياتي', icon: BarChart3 },
    { id: 'wallet', label: 'المحفظة', icon: WalletIcon },
  ];

  const activeBottomTab = ['home', 'offers', 'trips', 'stats', 'wallet'].includes(tab) ? tab : 'home';

  const topCenterNode = profile?.captainApproved ? (
    <button
      onClick={handleToggleAvailable}
      className={`w-full h-10 px-3 rounded-xl border flex items-center justify-center gap-1.5 text-xs font-black transition-colors ${
        profile.captainAvailable
          ? 'bg-emerald-500/15 border-emerald-500/45 text-emerald-700 dark:text-emerald-300'
          : 'm-surface-2 m-muted'
      }`}
    >
      <Power className="w-3.5 h-3.5 shrink-0" />
      <span>{profile.captainAvailable ? 'متاح للطلبات الآن' : 'غير متاح حالياً'}</span>
    </button>
  ) : (
    <div className="w-full h-10 px-3 rounded-xl m-surface-2 border flex items-center justify-center gap-1.5 text-xs font-extrabold m-muted">
      <Clock className="w-3.5 h-3.5 text-[#D4AF37]" />
      <span>بانتظار اعتماد الكابتن</span>
    </div>
  );

  const renderUploadSlot = (
    label: string,
    value: string,
    setter: (v: string) => void,
    hint?: string,
  ) => (
    <label className="block rounded-xl border border-dashed border-[#D4AF37]/50 m-surface-2 p-3 cursor-pointer hover:border-[#D4AF37] transition-colors">
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          <p className="text-[11px] font-black">{label}</p>
          <p className="text-[10px] m-muted">{value ? 'تم إرفاق الصورة وضغطها' : hint || 'اضغط لرفع صورة (JPG/PNG)'}</p>
        </div>
        {value ? (
          <img src={value} alt={label} className="w-11 h-11 rounded-lg object-cover border border-[#D4AF37]" />
        ) : (
          <div className="w-10 h-10 rounded-lg m-surface border flex items-center justify-center shrink-0">
            <Camera className="w-4 h-4 text-[#D4AF37]" />
          </div>
        )}
      </div>
      <input
        type="file"
        accept="image/*"
        className="sr-only"
        onChange={(e) => handleUploadImage(e.target.files?.[0], setter, label)}
      />
    </label>
  );

  const latestApp = myApps[0];

  return (
    <MobileAppShell
      portalLabel="تطبيق الكابتن"
      topCenterNode={topCenterNode}
      topActionIcon={BellRing}
      topActionBadge={pendingOffers.length}
      topActionLabel="العروض الواردة"
      onTopAction={() => setTab('offers')}
      navItems={navItems}
      activeTab={activeBottomTab}
      onTabChange={(id) => setTab(id as CaptainTab)}
      drawerExtras={
        <>
          <button
            onClick={() => setTab('stats')}
            className="w-full flex items-center justify-between px-4.5 py-3.5 hover:bg-[var(--m-surface-2)]"
          >
            <span className="flex items-center gap-3">
              <BarChart3 className="w-4 h-4 text-[#D4AF37]" />
              إحصائيات الأرباح والرحلات
            </span>
          </button>
          <button
            onClick={() => setTab('profile')}
            className="w-full flex items-center justify-between px-4.5 py-3.5 hover:bg-[var(--m-surface-2)]"
          >
            <span className="flex items-center gap-3">
              <User className="w-4 h-4 text-[#D4AF37]" />
              بيانات حسابي
            </span>
          </button>
          <button
            onClick={() => setTab('support')}
            className="w-full flex items-center justify-between px-4.5 py-3.5 hover:bg-[var(--m-surface-2)]"
          >
            <span className="flex items-center gap-3">
              <Headphones className="w-4 h-4 text-[#D4AF37]" />
              الدعم التشغيلي
            </span>
          </button>
        </>
      }
    >
      {/* Onboarding view when captain is not approved yet */}
      {!profile?.captainApproved && tab !== 'wallet' && tab !== 'profile' && tab !== 'support' && tab !== 'stats' && (
        <div className="space-y-3.5">
          <div className="m-promo-banner">
            <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-white/12 text-[11px] font-extrabold text-[#F5DE8A]">
              <ShieldCheck className="w-3.5 h-3.5" />
              تفعيل كابتن مِرسال
            </div>
            <h2 className="mt-2.5 text-xl font-black">انضم لأسطول مِرسال</h2>
            <p className="mt-1 text-xs text-slate-200 leading-relaxed">
              رسوم التسجيل لمرة واحدة{' '}
              <span className="text-[#F5DE8A] font-black tabular-nums">{formatMoney(captainFee)}</span>{' '}
              وحصتك من كل طلب توصيل{' '}
              <span className="text-[#F5DE8A] font-black tabular-nums">{settings.captainSharePct}%</span>.
            </p>
          </div>

          {/* 8-State Latest Application Status Tracker */}
          {latestApp && (
            <div className="m-card space-y-2.5 border-[#D4AF37]/45">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-black">حالة طلب الانضمام الأخير</h3>
                <GenericStatusText status={latestApp.status} variant="adaptive" />
              </div>
              <div className="grid grid-cols-4 gap-1 text-center pt-1">
                {ONBOARDING_STAGES.map((st, idx) => {
                  const statusOrder: Record<string, number> = {
                    new: 0,
                    pending: 0,
                    pending_review: 0,
                    documents_required: 1,
                    pending_registration_fee: 2,
                    approved: 3,
                    active: 3,
                    suspended: -1,
                    rejected: -1,
                  };
                  const currentIdx = statusOrder[latestApp.status] ?? 0;
                  const active = currentIdx >= idx;
                  return (
                    <div key={st.key} className="space-y-1">
                      <div className={`h-1.5 rounded-full ${active ? 'bg-[#D4AF37]' : 'bg-slate-200 dark:bg-white/10'}`} />
                      <p className={`text-[9px] font-bold leading-tight ${active ? 'text-[#9F7C33] dark:text-[#F5DE8A]' : 'm-muted'}`}>
                        {st.label}
                      </p>
                    </div>
                  );
                })}
              </div>
              <div className="rounded-xl m-surface-2 px-3 py-2 text-[11px] flex items-center justify-between gap-2">
                <span className="font-bold">
                  {ONBOARDING_STATUS_LABELS[latestApp.status] || latestApp.status} · {latestApp.vehicleType}
                </span>
                <span className={`font-black ${latestApp.registrationFeePaid ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-600 dark:text-amber-300'}`}>
                  {latestApp.registrationFeePaid
                    ? 'الرسوم مدفوعة ✓'
                    : `رسوم ${formatMoney(latestApp.registrationFeeAmount ?? captainFee)} معلّقة`}
                </span>
              </div>
              {latestApp.reviewNote && (
                <p className="text-[11px] m-muted leading-relaxed">
                  ملاحظة الإدارة: <span className="font-bold text-[var(--m-text)]">{latestApp.reviewNote}</span>
                </p>
              )}
              <p className="text-[10px] m-muted">{formatDateTime(latestApp.updatedAt)}</p>
            </div>
          )}

          {/* 3-Step KYC Wizard */}
          <form onSubmit={handleSubmitApp} className="m-card space-y-3.5">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-black">تقديم طلب اعتماد جديد</h3>
              <span className="text-[11px] font-black text-[#9F7C33] dark:text-[#F5DE8A]">خطوة {step} من 3</span>
            </div>

            <div className="grid grid-cols-3 gap-1.5">
              {[
                { n: 1, label: 'البيانات الشخصية' },
                { n: 2, label: 'المركبة والمناطق' },
                { n: 3, label: 'المستحقات والإقرار' },
              ].map((s) => (
                <button
                  type="button"
                  key={s.n}
                  onClick={() => setStep(s.n as 1 | 2 | 3)}
                  className={`py-1.5 px-1 rounded-lg text-[10px] font-black border transition-colors ${
                    step === s.n
                      ? 'bg-[#0B192C] text-[#F5DE8A] border-[#D4AF37]'
                      : step > s.n
                        ? 'm-gold-soft border-[#D4AF37]/40 text-[#9F7C33] dark:text-[#F5DE8A]'
                        : 'm-surface-2 m-muted'
                  }`}
                >
                  {s.n}. {s.label}
                </button>
              ))}
            </div>

            {step === 1 && (
              <div className="space-y-2.5">
                <div>
                  <label className="block text-[11px] font-extrabold mb-1">الاسم الرباعي *</label>
                  <input value={appFullName} onChange={(e) => setAppFullName(e.target.value)} className="m-input" placeholder="مثال: أحمد محمد حسن خليل" required />
                </div>
                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-[11px] font-extrabold mb-1">رقم الهاتف (059/056) *</label>
                    <input value={appPhone} onChange={(e) => setAppPhone(e.target.value)} className="m-input font-mono" dir="ltr" placeholder="059xxxxxxx" required />
                  </div>
                  <div>
                    <label className="block text-[11px] font-extrabold mb-1">رقم الهوية *</label>
                    <input value={nationalId} onChange={(e) => setNationalId(e.target.value)} className="m-input font-mono" dir="ltr" placeholder="9 أرقام" required />
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-[11px] font-extrabold mb-1">تاريخ الميلاد</label>
                    <input type="date" value={dateOfBirth} onChange={(e) => setDateOfBirth(e.target.value)} className="m-input" />
                  </div>
                  <div>
                    <label className="block text-[11px] font-extrabold mb-1">منطقة السكن</label>
                    <input value={residenceAddress} onChange={(e) => setResidenceAddress(e.target.value)} className="m-input" placeholder="الحي / الشارع" />
                  </div>
                </div>
                {renderUploadSlot('الصورة الشخصية', personalPhotoUrl, setPersonalPhotoUrl, 'صورة واضحة للوجه')}
                <button
                  type="button"
                  onClick={goNextStep}
                  className="w-full h-11 rounded-xl gold-btn text-xs font-black inline-flex items-center justify-center gap-1.5"
                >
                  التالي: المركبة والمناطق
                  <ArrowLeft className="w-4 h-4" />
                </button>
              </div>
            )}

            {step === 2 && (
              <div className="space-y-2.5">
                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-[11px] font-extrabold mb-1">نوع المركبة *</label>
                    <select value={vehicleType} onChange={(e) => setVehicleType(e.target.value)} className="m-input">
                      <option value="دراجة نارية">دراجة نارية</option>
                      <option value="دراجة هوائية">دراجة هوائية</option>
                      <option value="توك توك">توك توك</option>
                      <option value="سيارة صغيرة">سيارة صغيرة</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-extrabold mb-1">رقم اللوحة</label>
                    <input value={plateNumber} onChange={(e) => setPlateNumber(e.target.value)} className="m-input font-mono" dir="ltr" placeholder="مثال: 1-2345" />
                  </div>
                </div>
                {renderUploadSlot('صورة المركبة', vehiclePhotoUrl, setVehiclePhotoUrl)}
                <div className="grid grid-cols-2 gap-2">
                  {renderUploadSlot('رخصة القيادة', drivingLicenseUrl, setDrivingLicenseUrl)}
                  {renderUploadSlot('رخصة المركبة', vehicleLicenseUrl, setVehicleLicenseUrl, 'عند الاقتضاء')}
                </div>
                <div>
                  <label className="block text-[11px] font-extrabold mb-1.5">مناطق العمل داخل قطاع غزة *</label>
                  <div className="flex flex-wrap gap-1.5">
                    {zones.map((z) => {
                      const selected = reqZones.includes(z.id);
                      return (
                        <button
                          type="button"
                          key={z.id}
                          onClick={() =>
                            setReqZones((prev) =>
                              selected ? prev.filter((id) => id !== z.id) : [...prev, z.id],
                            )
                          }
                          className={`m-chip text-[11px] ${selected ? 'm-chip-active' : ''}`}
                        >
                          {z.nameAr}
                        </button>
                      );
                    })}
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setStep(1)}
                    className="h-11 rounded-xl m-surface-2 border text-xs font-extrabold inline-flex items-center justify-center gap-1"
                  >
                    <ArrowRight className="w-4 h-4" />
                    السابق
                  </button>
                  <button
                    type="button"
                    onClick={goNextStep}
                    className="h-11 rounded-xl gold-btn text-xs font-black inline-flex items-center justify-center gap-1"
                  >
                    التالي: المستحقات
                    <ArrowLeft className="w-4 h-4" />
                  </button>
                </div>
              </div>
            )}

            {step === 3 && (
              <div className="space-y-2.5">
                <div>
                  <label className="block text-[11px] font-extrabold mb-1">طريقة استلام الأرباح *</label>
                  <select value={payoutMethod} onChange={(e) => setPayoutMethod(e.target.value)} className="m-input">
                    <option value="jawwal_pay">Jawwal Pay</option>
                    <option value="palpay">PalPay</option>
                    <option value="bank_transfer">تحويل بنكي (بنك فلسطين / محلي)</option>
                    <option value="cash">استلام نقدي من المكتب</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-extrabold mb-1">رقم المحفظة أو الحساب البنكي *</label>
                  <input value={payoutAccount} onChange={(e) => setPayoutAccount(e.target.value)} className="m-input font-mono" dir="ltr" placeholder="059xxxxxxx / IBAN" required />
                </div>
                <div>
                  <label className="block text-[11px] font-extrabold mb-1">اسم صاحب وسيلة الدفع *</label>
                  <input value={payoutBeneficiary} onChange={(e) => setPayoutBeneficiary(e.target.value)} className="m-input" placeholder="الاسم المطابق للمحفظة أو الحساب" required />
                </div>

                <div className="rounded-xl m-gold-soft border border-[#D4AF37]/45 p-3 text-[11px] leading-relaxed space-y-1">
                  <p className="font-black text-[#9F7C33] dark:text-[#F5DE8A]">
                    عهدة الفيست (CAPTAIN VEST DEPOSIT): {formatMoney(captainFee)} — مستردة بالكامل
                  </p>
                  <p className="m-muted">
                    هذا المبلغ <strong>عهدة تأمين مستردة</strong> مقابل الزي الرسمي والفيست، وليس إيراداً تلقائياً للشركة، ويُسترد عند إعادة العهدة بحالة سليمة.
                  </p>
                  <p className="font-bold text-amber-700 dark:text-amber-300">
                    مهلة زيارة مكتب مِرسال لتسليم المستندات واستلام الفيست: 14 يوماً من تاريخ تقديم الطلب.
                  </p>
                </div>

                <div className="rounded-xl border border-[var(--m-border)] m-surface-2 p-3 space-y-1.5">
                  <p className="text-xs font-black text-[#9F7C33] dark:text-[#F5DE8A]">
                    اتفاقية عمل الكابتن – تطبيق مرسال (mersal.ps) — الإصدار v1.0
                  </p>
                  <div className="max-h-36 overflow-y-auto text-[11px] leading-relaxed m-muted space-y-1.5 pl-1">
                    <p><strong>1.</strong> يعمل الكابتن كمقدّم خدمة توصيل مستقل عبر منصة مِرسال التابعة لشركة الركن لتكنولوجيا المعلومات.</p>
                    <p><strong>2.</strong> يلتزم الكابتن بالتحلّي بالأمانة والاحترام والحفاظ على سلامة الطلبات والالتزام بقوانين المرور والسلامة داخل قطاع غزة.</p>
                    <p><strong>3.</strong> تُحسب حصة الكابتن بواقع {settings.captainSharePct}% من أجرة التوصيل وتُضاف تلقائياً لمحفظته المستقلة بعد التسوية الآلية، بينما تحتفظ المنصة بنسبة {settings.companySharePct}%.</p>
                    <p><strong>4.</strong> يُحظر مشاركة بيانات العملاء أو أرقام هواتفهم أو عناوينهم خارج نطاق تنفيذ الطلب، ويُمنع فرض أي رسوم إضافية غير معتمدة بالتطبيق.</p>
                    <p><strong>5.</strong> يقرّ الكابتن بأن عهدة الفيست ({formatMoney(captainFee)}) هي تأمين مسترد منفصل ويحق له استرداده عند إنهاء العمل وتسليم الفيست بحالة سليمة.</p>
                    <p><strong>6.</strong> يلتزم الكابتن بزيارة مكتب مِرسال خلال 14 يوماً لتأكيد الهوية واستكمال التوثيق واستلام الفيست.</p>
                  </div>
                </div>

                <label className="flex items-start gap-2 text-[11px] font-bold cursor-pointer">
                  <input
                    type="checkbox"
                    checked={termsAccepted}
                    onChange={(e) => setTermsAccepted(e.target.checked)}
                    className="mt-0.5 accent-[#D4AF37]"
                  />
                  <span>قرأت وأوافق على كامل بنود «اتفاقية عمل الكابتن – تطبيق مرسال (mersal.ps)».</span>
                </label>

                <SignatureCanvas
                  label="التوقيع الإلكتروني للكابتن (بالأصبع أو الفأرة) *"
                  onChange={setCaptainSignature}
                />

                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setStep(2)}
                    className="h-11 rounded-xl m-surface-2 border text-xs font-extrabold inline-flex items-center justify-center gap-1"
                  >
                    <ArrowRight className="w-4 h-4" />
                    السابق
                  </button>
                  <button
                    disabled={busy}
                    className="h-11 rounded-xl gold-btn text-xs font-black disabled:opacity-50"
                  >
                    {busy ? 'جارٍ الإرسال...' : 'إرسال طلب الاعتماد'}
                  </button>
                </div>
              </div>
            )}
          </form>
        </div>
      )}

      {/* APPROVED CAPTAIN HOME */}
      {profile?.captainApproved && tab === 'home' && (
        <div className="space-y-3.5">
          {/* Royal Earnings Banner */}
          <div className="m-promo-banner space-y-3">
            <div className="flex items-start justify-between gap-2">
              <div>
                <p className="text-xs font-extrabold text-[#F5DE8A]">رصيد محفظة الكابتن المتاح</p>
                <p className="mt-1 text-3xl font-black text-[#F5DE8A] tabular-nums">{formatMoney(wallet?.balance ?? 0)}</p>
              </div>
              <span className="px-2.5 py-1 rounded-full bg-white/12 text-[11px] font-black text-[#F5DE8A] tabular-nums">
                حصتك {settings.captainSharePct}%
              </span>
            </div>

            <div className="grid grid-cols-3 gap-2 text-center">
              <div className="rounded-xl bg-white/10 py-2 px-1">
                <p className="text-[10px] text-slate-200 font-bold">اليوم</p>
                <p className="text-xs font-black text-emerald-300 tabular-nums mt-0.5">{formatMoney(earnings.today)}</p>
              </div>
              <div className="rounded-xl bg-white/10 py-2 px-1">
                <p className="text-[10px] text-slate-200 font-bold">الأسبوع</p>
                <p className="text-xs font-black text-white tabular-nums mt-0.5">{formatMoney(earnings.week)}</p>
              </div>
              <div className="rounded-xl bg-white/10 py-2 px-1">
                <p className="text-[10px] text-slate-200 font-bold">الشهر</p>
                <p className="text-xs font-black text-white tabular-nums mt-0.5">{formatMoney(earnings.month)}</p>
              </div>
            </div>
          </div>

          {/* Quick Actions */}
          <div className="grid grid-cols-3 gap-2">
            <button onClick={() => setTab('offers')} className="m-card text-center py-3 px-2 space-y-1">
              <BellRing className="w-4 h-4 text-[#D4AF37] mx-auto" />
              <p className="text-lg font-black tabular-nums leading-none">{pendingOffers.length}</p>
              <p className="text-[10px] font-bold m-muted">عروض معلقة</p>
            </button>
            <button onClick={() => setTab('trips')} className="m-card text-center py-3 px-2 space-y-1">
              <Truck className="w-4 h-4 text-[#D4AF37] mx-auto" />
              <p className="text-lg font-black tabular-nums leading-none">{activeTrips.length}</p>
              <p className="text-[10px] font-bold m-muted">رحلات نشطة</p>
            </button>
            <button onClick={() => setTab('stats')} className="m-card text-center py-3 px-2 space-y-1">
              <BarChart3 className="w-4 h-4 text-[#D4AF37] mx-auto" />
              <p className="text-lg font-black tabular-nums leading-none">{completedTrips.length}</p>
              <p className="text-[10px] font-bold m-muted">مكتملة</p>
            </button>
          </div>

          {/* Latest Pending Offer Preview */}
          {pendingOffers[0] && (
            <div className="m-card border-[#D4AF37]/60 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-black text-[#9F7C33] dark:text-[#F5DE8A] inline-flex items-center gap-1">
                  <BellRing className="w-3.5 h-3.5" />
                  عرض عاجل · {pendingOffers[0].orderCode}
                </span>
                <span className="font-mono text-sm font-black text-emerald-700 dark:text-emerald-400 tabular-nums">
                  {formatMoney(pendingOffers[0].captainShare)}
                </span>
              </div>
              <p className="text-xs font-bold leading-relaxed">
                من: {pendingOffers[0].pickupAddress} <br />
                إلى: {pendingOffers[0].dropoffAddress}
              </p>
              <div className="grid grid-cols-2 gap-2">
                <button
                  disabled={busy}
                  onClick={() => handleAccept(pendingOffers[0])}
                  className="h-10 rounded-xl gold-btn text-xs font-black"
                >
                  قبول الطلب
                </button>
                <button
                  disabled={busy}
                  onClick={() => handleReject(pendingOffers[0])}
                  className="h-10 rounded-xl m-surface-2 border text-xs font-extrabold"
                >
                  رفض
                </button>
              </div>
            </div>
          )}

          {/* Active Trip Preview */}
          {activeTrips[0] ? (
            <div className="m-card space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-black inline-flex items-center gap-1">
                  <Navigation className="w-3.5 h-3.5 text-[#D4AF37]" />
                  رحلتك النشطة · <span className="font-mono">{activeTrips[0].orderCode}</span>
                </span>
                <OrderStatusText status={activeTrips[0].status} variant="adaptive" className="text-[11px]" />
              </div>
              <p className="text-xs font-bold">{activeTrips[0].pickupAddress} ← {activeTrips[0].dropoffAddress}</p>
              <button
                onClick={() => {
                  setTab('trips');
                  setTripsFilter('active');
                }}
                className="w-full h-10 rounded-xl navy-btn text-xs font-black"
              >
                متابعة وتحديث الرحلة
              </button>
            </div>
          ) : (
            <div className="m-card text-center py-6 space-y-1.5">
              <MapPin className="w-7 h-7 mx-auto text-[#D4AF37]" />
              <p className="text-sm font-black">لا توجد رحلات نشطة الآن</p>
              <p className="text-xs m-muted">
                {profile.captainAvailable
                  ? 'أنت متاح الآن — ستصلك العروض الجديدة هنا فور توزيعها.'
                  : 'فعّل زر «متاح للطلبات الآن» بالأعلى لتستقبل عروض التوصيل.'}
              </p>
            </div>
          )}
        </div>
      )}

      {/* OFFERS SCREEN */}
      {profile?.captainApproved && tab === 'offers' && (
        <div className="space-y-3">
          <h2 className="text-base font-black px-0.5">عروض التوصيل الواردة</h2>

          {pendingOffers.length === 0 ? (
            <div className="m-card text-center py-10 space-y-2">
              <BellRing className="w-8 h-8 mx-auto text-[#D4AF37]" />
              <p className="text-xs font-bold m-muted">لا توجد عروض معلّقة حالياً.</p>
            </div>
          ) : (
            pendingOffers.map((off) => {
              const remSec = off.expiresAt
                ? Math.max(0, Math.floor((new Date(off.expiresAt).getTime() - nowTick) / 1000))
                : null;
              const maskedPickup = (off.pickupAddress || '').split('(')[0].slice(0, 28);
              const maskedDrop = `${off.zoneName} (العنوان التفصيلي ورقم العميل يظهران بعد القبول)`;
              return (
              <div key={off.id} className="m-card border-[#D4AF37]/50 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-xs font-black text-[#9F7C33] dark:text-[#F5DE8A]">
                    {off.orderCode}
                  </span>
                  <div className="flex items-center gap-2">
                    {remSec !== null && (
                      <span className={`px-2 py-0.5 rounded-full text-[10px] font-mono font-black ${remSec <= 15 ? 'bg-rose-500/20 text-rose-500' : 'bg-[#D4AF37]/15 text-[#9F7C33] dark:text-[#F5DE8A]'}`}>
                        {remSec > 0 ? `${remSec}ث متبقية` : 'منتهي'}
                      </span>
                    )}
                    <span className="text-[11px] font-bold m-muted">{off.zoneName}</span>
                  </div>
                </div>
                <p className="text-xs font-bold leading-relaxed">
                  الاستلام التقريبي: {maskedPickup || off.zoneName} <br />
                  التسليم: <span className="m-muted">{maskedDrop}</span>
                </p>
                <div className="flex items-center justify-between text-xs m-surface-2 rounded-xl px-3 py-2">
                  <span className="m-muted font-bold">ربحك الصافي ({settings.captainSharePct}%)</span>
                  <span className="font-mono font-black text-emerald-700 dark:text-emerald-400 tabular-nums">
                    {formatMoney(off.captainShare)}
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    disabled={busy}
                    onClick={() => handleAccept(off)}
                    className="h-11 rounded-xl gold-btn text-xs font-black inline-flex items-center justify-center gap-1"
                  >
                    <CheckCircle2 className="w-4 h-4" />
                    قبول الطلب
                  </button>
                  <button
                    disabled={busy}
                    onClick={() => handleReject(off)}
                    className="h-11 rounded-xl m-surface-2 border text-xs font-extrabold inline-flex items-center justify-center gap-1"
                  >
                    <XCircle className="w-4 h-4" />
                    رفض
                  </button>
                </div>
              </div>
              );
            })
          )}

          {pastOffers.length > 0 && (
            <div className="m-card space-y-2">
              <p className="text-xs font-black m-muted">سجل العروض السابقة</p>
              {pastOffers.slice(0, 10).map((off) => (
                <div key={off.id} className="flex items-center justify-between text-xs py-2 border-b border-[var(--m-border)] last:border-0">
                  <span className="font-mono font-bold">{off.orderCode} · {off.zoneName}</span>
                  <GenericStatusText status={off.status} variant="adaptive" />
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TRIPS SCREEN */}
      {profile?.captainApproved && tab === 'trips' && (
        <div className="space-y-3">
          <h2 className="text-base font-black px-0.5">رحلاتي</h2>
          <div className="flex gap-2">
            {[
              { id: 'active', label: 'جارية' },
              { id: 'done', label: 'مكتملة' },
              { id: 'cancelled', label: 'ملغاة' },
            ].map((f) => (
              <button
                key={f.id}
                onClick={() => setTripsFilter(f.id as typeof tripsFilter)}
                className={`m-chip flex-1 ${tripsFilter === f.id ? 'm-chip-active' : ''}`}
              >
                {f.label}
              </button>
            ))}
          </div>

          {filteredTrips.length === 0 ? (
            <div className="m-card text-center py-10 text-xs font-bold m-muted">
              لا توجد رحلات في هذا القسم.
            </div>
          ) : (
            filteredTrips.map((o) => (
              <div key={o.id} className="m-card space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-xs font-black text-[#9F7C33] dark:text-[#F5DE8A]">
                    {o.orderCode}
                  </span>
                  <OrderStatusText status={o.status} variant="adaptive" className="text-xs" />
                </div>

                <p className="text-xs font-bold leading-relaxed">
                  من: {o.pickupAddress} <br />
                  إلى: {o.dropoffAddress}
                </p>

                {o.description && <p className="text-[11px] m-muted">{o.description}</p>}

                <div className="flex items-center justify-between text-xs m-surface-2 rounded-xl px-3 py-2">
                  <span className="font-bold truncate">العميل: {o.citizenName}</span>
                  {o.citizenPhone && (
                    <a
                      href={`tel:${o.citizenPhone}`}
                      className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400 font-mono font-bold shrink-0"
                      dir="ltr"
                    >
                      <Phone className="w-3.5 h-3.5" />
                      {o.citizenPhone}
                    </a>
                  )}
                </div>

                <div className="flex items-center justify-between text-[11px] m-muted">
                  <span>{formatDateTime(o.createdAt)}</span>
                  <span className="font-mono font-black text-emerald-700 dark:text-emerald-400 tabular-nums">
                    حصتك: {formatMoney(o.captainShare)}
                  </span>
                </div>

                <div className="flex flex-wrap gap-2 pt-1">
                  {o.status === 'accepted' && (
                    <button
                      disabled={busy}
                      onClick={() => handleAdvanceStatus(o, 'picked_up')}
                      className="flex-1 h-10 rounded-xl navy-btn text-xs font-black"
                    >
                      تم الاستلام
                    </button>
                  )}
                  {o.status === 'picked_up' && (
                    <button
                      disabled={busy}
                      onClick={() => handleAdvanceStatus(o, 'on_the_way')}
                      className="flex-1 h-10 rounded-xl navy-btn text-xs font-black"
                    >
                      في الطريق للتسليم
                    </button>
                  )}
                  {(o.status === 'picked_up' || o.status === 'on_the_way') && (
                    <button
                      disabled={busy}
                      onClick={() => {
                        setPodOrder(o);
                        setPodNote('');
                      }}
                      className="flex-1 h-10 rounded-xl gold-btn text-xs font-black"
                    >
                      تأكيد التسليم
                    </button>
                  )}
                  {o.status === 'delivered' && (
                    <button
                      disabled={busy}
                      onClick={() => handleAdvanceStatus(o, 'completed')}
                      className="flex-1 h-10 rounded-xl bg-emerald-600 text-white text-xs font-black"
                    >
                      إتمام وتسوية الأرباح
                    </button>
                  )}
                  <button
                    onClick={() => setTimelineOrder(o)}
                    className="h-10 px-3.5 rounded-xl m-surface-2 border text-xs font-extrabold"
                  >
                    السجل
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* EARNINGS & TRIPS ANALYTICS SCREEN */}
      {tab === 'stats' && (
        <div className="space-y-3.5">
          <div className="flex items-center justify-between px-0.5">
            <h2 className="text-base font-black">إحصائيات الأرباح والرحلات</h2>
            <div className="flex gap-1">
              <button
                onClick={() => setStatsRange('7d')}
                className={`px-2.5 py-1 rounded-lg text-[10px] font-black border ${statsRange === '7d' ? 'bg-[#0B192C] text-[#F5DE8A] border-[#D4AF37]' : 'm-surface-2 m-muted'}`}
              >
                7 أيام
              </button>
              <button
                onClick={() => setStatsRange('30d')}
                className={`px-2.5 py-1 rounded-lg text-[10px] font-black border ${statsRange === '30d' ? 'bg-[#0B192C] text-[#F5DE8A] border-[#D4AF37]' : 'm-surface-2 m-muted'}`}
              >
                14 يوماً
              </button>
            </div>
          </div>

          {/* 3-Balance Snapshot */}
          <div className="m-promo-banner space-y-2.5">
            <p className="text-[11px] font-bold text-[#F5DE8A]">ملخص محفظة الكابتن</p>
            <div className="grid grid-cols-3 gap-2 text-center">
              <div className="rounded-xl bg-white/10 p-2">
                <p className="text-[10px] text-slate-200 font-bold">المتاح</p>
                <p className="text-xs font-black text-[#F5DE8A] tabular-nums mt-0.5">{formatMoney(wallet?.balance ?? 0)}</p>
              </div>
              <div className="rounded-xl bg-white/10 p-2">
                <p className="text-[10px] text-slate-200 font-bold">معلّق</p>
                <p className="text-xs font-black text-amber-300 tabular-nums mt-0.5">{formatMoney(wallet?.pendingBalance ?? 0)}</p>
              </div>
              <div className="rounded-xl bg-white/10 p-2">
                <p className="text-[10px] text-slate-200 font-bold">محجوز للسحب</p>
                <p className="text-xs font-black text-sky-300 tabular-nums mt-0.5">{formatMoney(wallet?.reservedBalance ?? 0)}</p>
              </div>
            </div>
          </div>

          {/* KPI Grid */}
          <div className="grid grid-cols-2 gap-2.5">
            <div className="m-card py-3">
              <p className="text-[10px] font-bold m-muted">أرباح اليوم</p>
              <p className="text-lg font-black text-emerald-700 dark:text-emerald-400 tabular-nums mt-0.5">{formatMoney(earnings.today)}</p>
            </div>
            <div className="m-card py-3">
              <p className="text-[10px] font-bold m-muted">أرباح الأسبوع</p>
              <p className="text-lg font-black tabular-nums mt-0.5">{formatMoney(earnings.week)}</p>
            </div>
            <div className="m-card py-3">
              <p className="text-[10px] font-bold m-muted">أرباح الشهر</p>
              <p className="text-lg font-black text-[#9F7C33] dark:text-[#F5DE8A] tabular-nums mt-0.5">{formatMoney(earnings.month)}</p>
            </div>
            <div className="m-card py-3">
              <p className="text-[10px] font-bold m-muted">نسبة الإنجاز</p>
              <p className="text-lg font-black tabular-nums mt-0.5">{earnings.completionRate}%</p>
              <p className="text-[10px] m-muted tabular-nums">{completedTrips.length} / {orders.length} رحلة</p>
            </div>
          </div>

          {/* Daily Earnings AreaChart */}
          <div className="m-card space-y-2">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-black">تطور الأرباح اليومية (₪)</h3>
              <span className="text-[10px] font-bold m-muted tabular-nums">المتوسط {formatMoney(earnings.avgPerTrip)}/رحلة</span>
            </div>
            <div className="h-44" dir="ltr">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={chartData}>
                  <defs>
                    <linearGradient id="capEarnGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#D4AF37" stopOpacity={0.45} />
                      <stop offset="95%" stopColor="#D4AF37" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid stroke="rgba(148,163,184,0.18)" vertical={false} />
                  <XAxis dataKey="label" stroke="#94a3b8" fontSize={10} />
                  <YAxis stroke="#94a3b8" fontSize={10} width={34} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#0B192C',
                      border: '1px solid rgba(212,175,55,0.45)',
                      borderRadius: 10,
                      color: '#FAF8F3',
                      fontSize: 12,
                    }}
                  />
                  <Area type="monotone" dataKey="earnings" name="الأرباح (₪)" stroke="#D4AF37" strokeWidth={2.5} fill="url(#capEarnGrad)" />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* Completed Trips BarChart */}
          <div className="m-card space-y-2">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-black">الرحلات المكتملة يومياً</h3>
              <span className="text-[10px] font-bold m-muted tabular-nums">{earnings.totalKm.toFixed(1)} كم إجمالي</span>
            </div>
            <div className="h-40" dir="ltr">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={chartData}>
                  <CartesianGrid stroke="rgba(148,163,184,0.18)" vertical={false} />
                  <XAxis dataKey="label" stroke="#94a3b8" fontSize={10} />
                  <YAxis stroke="#94a3b8" fontSize={10} width={28} allowDecimals={false} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#0B192C',
                      border: '1px solid rgba(212,175,55,0.45)',
                      borderRadius: 10,
                      color: '#FAF8F3',
                      fontSize: 12,
                    }}
                  />
                  <Bar dataKey="trips" name="رحلات مكتملة" fill="#0B192C" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* 80/20 Commission Split Card */}
          <div className="m-card space-y-2.5">
            <h3 className="text-xs font-black">توزيع العوائد ({settings.captainSharePct}% / {settings.companySharePct}%)</h3>
            <div className="h-2.5 rounded-full overflow-hidden flex bg-slate-200 dark:bg-white/10">
              <div className="bg-emerald-500 h-full" style={{ width: `${settings.captainSharePct}%` }} />
              <div className="bg-[#D4AF37] h-full" style={{ width: `${settings.companySharePct}%` }} />
            </div>
            <div className="grid grid-cols-3 gap-2 text-center text-[11px]">
              <div className="m-surface-2 rounded-xl p-2">
                <p className="m-muted font-bold">إجمالي التوصيل</p>
                <p className="font-black tabular-nums mt-0.5">{formatMoney(earnings.totalGross)}</p>
              </div>
              <div className="m-surface-2 rounded-xl p-2">
                <p className="text-emerald-700 dark:text-emerald-400 font-bold">حصتك ({settings.captainSharePct}%)</p>
                <p className="font-black text-emerald-700 dark:text-emerald-400 tabular-nums mt-0.5">{formatMoney(earnings.totalNet)}</p>
              </div>
              <div className="m-surface-2 rounded-xl p-2">
                <p className="text-[#9F7C33] dark:text-[#F5DE8A] font-bold">المنصة ({settings.companySharePct}%)</p>
                <p className="font-black text-[#9F7C33] dark:text-[#F5DE8A] tabular-nums mt-0.5">{formatMoney(earnings.totalCommission)}</p>
              </div>
            </div>
            <p className="text-[11px] m-muted leading-relaxed">
              تتم تسوية الأجور آلياً بعد تسليم الطلب، ويُحوَّل صافي {settings.captainSharePct}% مباشرة إلى رصيدك المتاح في محفظة الكابتن المستقلة.
            </p>
          </div>
        </div>
      )}

      {/* WALLET SCREEN */}
      {tab === 'wallet' && (
        <MobileWalletView
          preferredType="captain"
          roleHint="محفظة الكابتن المستقلة — منفصلة عن محفظتك الشخصية، تُضاف إليها أرباح الرحلات تلقائياً."
        />
      )}

      {/* PROFILE SCREEN */}
      {tab === 'profile' && (
        <form onSubmit={handleSaveProfile} className="space-y-3.5">
          <div className="flex items-center justify-between">
            <button type="button" onClick={() => setTab('home')} className="inline-flex items-center gap-1 text-xs font-extrabold m-muted">
              <ArrowRight className="w-4 h-4" /> رجوع
            </button>
            <h2 className="text-base font-black">بيانات حسابي</h2>
          </div>
          <div className="m-card space-y-3">
            <input value={fullName} onChange={(e) => setFullName(e.target.value)} required className="m-input" placeholder="الاسم الكامل" />
            <input value={phone} onChange={(e) => setPhone(e.target.value)} className="m-input font-mono" dir="ltr" placeholder="059xxxxxxx" />
            <button disabled={busy} className="w-full h-11 rounded-xl gold-btn text-sm font-black">
              {busy ? 'جارٍ الحفظ...' : 'حفظ التغييرات'}
            </button>
          </div>
        </form>
      )}

      {/* SUPPORT SCREEN */}
      {tab === 'support' && (
        <form onSubmit={handleSendTicket} className="space-y-3.5">
          <div className="flex items-center justify-between">
            <button type="button" onClick={() => setTab('home')} className="inline-flex items-center gap-1 text-xs font-extrabold m-muted">
              <ArrowRight className="w-4 h-4" /> رجوع
            </button>
            <h2 className="text-base font-black">الدعم التشغيلي</h2>
          </div>
          <div className="m-card space-y-3">
            <input value={ticketSubject} onChange={(e) => setTicketSubject(e.target.value)} required className="m-input" placeholder="عنوان المشكلة أو الملاحظة" />
            <textarea rows={4} value={ticketMsg} onChange={(e) => setTicketMsg(e.target.value)} required className="m-textarea" placeholder="اكتب التفاصيل ورقم الطلب إن وجد..." />
            <button disabled={busy} className="w-full h-11 rounded-xl gold-btn text-sm font-black">
              {busy ? 'جارٍ الإرسال...' : 'إرسال للإدارة'}
            </button>
          </div>
        </form>
      )}

      {/* Proof of Delivery Bottom Sheet */}
      {podOrder && (
        <div
          className="fixed inset-0 z-50 bg-[#07101D]/72 backdrop-blur-xs flex items-end justify-center"
          onClick={(e) => e.target === e.currentTarget && setPodOrder(null)}
        >
          <div className="w-full max-w-[500px] m-surface rounded-t-[24px] p-5 border-t-2 border-[#D4AF37] space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-black">تأكيد تسليم الطلب {podOrder.orderCode}</h3>
              <button onClick={() => setPodOrder(null)} className="w-9 h-9 rounded-xl m-surface-2 border flex items-center justify-center">
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs m-muted">أضف ملاحظة إثبات التسليم (مثال: استلمه العميل شخصياً وتم تحصيل المبلغ).</p>
            <textarea
              rows={3}
              value={podNote}
              onChange={(e) => setPodNote(e.target.value)}
              className="m-textarea"
              placeholder="تم التسليم باليد للمستلم..."
            />
            <button
              disabled={busy}
              onClick={() => handleAdvanceStatus(podOrder, 'delivered', podNote)}
              className="w-full h-12 rounded-xl gold-btn text-sm font-black"
            >
              {busy ? 'جارٍ التأكيد...' : 'تأكيد التسليم الآن'}
            </button>
          </div>
        </div>
      )}

      <OrderTimelineModal
        order={timelineOrder}
        onClose={() => setTimelineOrder(null)}
        adaptive
      />

      <CaptainInstantCallModal
        order={callOrder}
        captain={profile}
        onClose={() => setCallOrder(null)}
      />
    </MobileAppShell>
  );
};
