import React, { useEffect, useMemo, useState } from 'react';
import { collection, doc, limit, onSnapshot, query, updateDoc, where } from 'firebase/firestore';
import {
  ArrowLeft,
  ArrowRight,
  Camera,
  Check,
  CheckCircle2,
  ChefHat,
  Clock,
  Copy,
  Edit3,
  Headphones,
  Home,
  Package,
  Plus,
  Power,
  Search,
  Send,
  Settings,
  Store,
  Trash2,
  UtensilsCrossed,
  Wallet as WalletIcon,
  X,
  XCircle,
} from 'lucide-react';
import { db, extractFriendlyError } from '../lib/firebase';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { compressImageToDataUrl, isValidPalestinianPhone } from '../lib/imageUtils';
import {
  calculateDeliveryPrice,
  calculateOrderSettlementBreakdown,
  formatDateTime,
  formatMoney,
  makeId,
  MERCHANT_PREP_LABELS,
  ONBOARDING_STATUS_LABELS,
} from '../lib/pricing';
import {
  createDeliveryOrder,
  createSupportTicket,
  deleteMerchantProduct,
  merchantUpdatePrepStatus,
  saveAgreementAcceptance,
  saveMerchantProduct,
  settleOrderAtomically,
  submitMerchantApplication,
} from '../services/mersalService';
import {
  Merchant,
  MerchantApplication,
  MerchantPrepStatus,
  MerchantProduct,
  Order,
  UserPermissionsDoc,
} from '../types';
import { MobileAppShell, MobileNavItem } from '../components/MobileAppShell';
import { MobileWalletView } from '../components/MobileWalletView';
import { GenericStatusText, OrderStatusText } from '../components/StatusText';
import { OrderTimelineModal } from '../components/OrderTimelineModal';
import { SignatureCanvas } from '../components/SignatureCanvas';
import { getRoleOperationalCheck } from '../lib/permissions';
import { fetchUserPermissions, logDeniedPermissionAttempt } from '../services/v12toV16Service';

type MerchantTab = 'home' | 'orders' | 'menu' | 'wallet' | 'settings' | 'support';

const ONBOARDING_STAGES = [
  { key: 'pending_review', label: 'مراجعة البيانات' },
  { key: 'documents_required', label: 'استكمال مستندات' },
  { key: 'pending_registration_fee', label: 'رسوم التسجيل' },
  { key: 'approved', label: 'معتمد ومفعّل' },
];

export const MerchantPortal: React.FC = () => {
  const { profile, wallet, zones, settings, authReady } = useAuth();
  const { showToast, confirmAction } = useToast();

  const [tab, setTab] = useState<MerchantTab>('home');
  const [ordersFilter, setOrdersFilter] = useState<'active' | 'done' | 'cancelled'>('active');
  const [menuCat, setMenuCat] = useState('الكل');
  const [menuSearch, setMenuSearch] = useState('');

  const [merchant, setMerchant] = useState<Merchant | null>(null);
  const [myApps, setMyApps] = useState<MerchantApplication[]>([]);
  const [products, setProducts] = useState<MerchantProduct[]>([]);
  const [orders, setOrders] = useState<Order[]>([]);
  const [userPerms, setUserPerms] = useState<UserPermissionsDoc | null>(null);

  React.useEffect(() => {
    if (!profile?.uid) return;
    fetchUserPermissions(profile.uid).then(setUserPerms).catch(() => {});
  }, [profile?.uid]);
  const [timelineOrder, setTimelineOrder] = useState<Order | null>(null);
  const [busy, setBusy] = useState(false);

  // 3-step Merchant registration wizard
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [ownerFullName, setOwnerFullName] = useState(profile?.fullName || '');
  const [ownerEmail, setOwnerEmail] = useState(profile?.email || '');
  const [bizName, setBizName] = useState('');
  const [bizType, setBizType] = useState<'restaurant' | 'store' | 'service'>('restaurant');
  const [bizPhone, setBizPhone] = useState(profile?.phone || '');
  const [altPhone, setAltPhone] = useState('');
  const [governorate, setGovernorate] = useState('غزة');
  const [bizZone, setBizZone] = useState(zones[0]?.id || 'rimal');
  const [bizAddress, setBizAddress] = useState('');
  const [bizDesc, setBizDesc] = useState('');

  const [logoUrl, setLogoUrl] = useState('');
  const [coverUrl, setCoverUrl] = useState('');
  const [licenseUrl, setLicenseUrl] = useState('');
  const [ownerIdUrl, setOwnerIdUrl] = useState('');
  const [workingHours, setWorkingHours] = useState('09:00 - 23:00');
  const [workingDays, setWorkingDays] = useState('السبت - الخميس');
  const [deliveryZoneIds, setDeliveryZoneIds] = useState<string[]>(['rimal']);
  const [minOrderAmount, setMinOrderAmount] = useState('15');

  const [payoutMethod, setPayoutMethod] = useState('jawwal_pay');
  const [payoutAccount, setPayoutAccount] = useState('');
  const [payoutBeneficiary, setPayoutBeneficiary] = useState('');
  const [agreementAccepted, setAgreementAccepted] = useState(false);
  const [merchantSignature, setMerchantSignature] = useState<string | null>(null);
  const [settlementRange, setSettlementRange] = useState<'daily' | 'weekly' | 'monthly'>('weekly');

  // Store settings edit form
  const [editName, setEditName] = useState('');
  const [editPhone, setEditPhone] = useState('');
  const [editAddress, setEditAddress] = useState('');
  const [editDesc, setEditDesc] = useState('');
  const [editHours, setEditHours] = useState('');
  const [editMinOrder, setEditMinOrder] = useState('0');

  // Add / Edit Product Bottom Sheet
  const [productModalOpen, setProductModalOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState<MerchantProduct | null>(null);
  const [prodName, setProdName] = useState('');
  const [prodCat, setProdCat] = useState('الوجبات الرئيسية');
  const [prodPrice, setProdPrice] = useState('');
  const [prodOriginalPrice, setProdOriginalPrice] = useState('');
  const [prodPrepTime, setProdPrepTime] = useState('20');
  const [prodDesc, setProdDesc] = useState('');
  const [prodImageUrl, setProdImageUrl] = useState('');
  const [prodAvailable, setProdAvailable] = useState(true);

  // Inline quick price edit
  const [inlinePriceId, setInlinePriceId] = useState<string | null>(null);
  const [inlinePriceVal, setInlinePriceVal] = useState('');

  // Reject Order Reason Bottom Sheet
  const [rejectTarget, setRejectTarget] = useState<Order | null>(null);
  const [rejectReason, setRejectReason] = useState('');

  // Dispatch Courier Bottom Sheet
  const [dispatchOpen, setDispatchOpen] = useState(false);
  const [custDropoff, setCustDropoff] = useState('');
  const [custDist, setCustDist] = useState(4);
  const [custNotes, setCustNotes] = useState('');

  // Support ticket
  const [ticketSubject, setTicketSubject] = useState('');
  const [ticketMsg, setTicketMsg] = useState('');

  const merchantFee = settings.merchantRegistrationFee ?? 50;

  useEffect(() => {
    if (profile) {
      if (!ownerFullName) setOwnerFullName(profile.fullName);
      if (!ownerEmail) setOwnerEmail(profile.email);
      if (!bizPhone && profile.phone) setBizPhone(profile.phone);
      if (!payoutBeneficiary) setPayoutBeneficiary(profile.fullName);
    }
  }, [profile]);

  const uid = profile?.uid;
  useEffect(() => {
    if (!authReady || !uid) return;
    const u1 = onSnapshot(doc(db, 'merchants', uid), (snap) => {
      if (snap.exists()) {
        const m = snap.data() as Merchant;
        setMerchant(m);
        setEditName(m.name);
        setEditPhone(m.phone);
        setEditAddress(m.address);
        setEditDesc(m.description || '');
        setEditHours(m.workingHours || '');
        setEditMinOrder(String(m.minOrderAmount ?? 0));
      } else {
        setMerchant(null);
      }
    });
    const u2 = onSnapshot(
      query(collection(db, 'merchant_applications'), where('userId', '==', uid), limit(10)),
      (snap) => {
        setMyApps(
          snap.docs
            .map((d) => d.data() as MerchantApplication)
            .sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
        );
      },
    );
    const u3 = onSnapshot(
      query(collection(db, 'merchants', uid, 'products'), limit(100)),
      (snap) => setProducts(snap.docs.map((d) => d.data() as MerchantProduct)),
      () => {},
    );
    const u4 = onSnapshot(
      query(collection(db, 'orders'), where('merchantId', '==', uid), limit(80)),
      (snap) =>
        setOrders(
          snap.docs
            .map((d) => d.data() as Order)
            .sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
        ),
      () => {},
    );
    return () => {
      u1();
      u2();
      u3();
      u4();
    };
  }, [authReady, uid]);

  const activeOrders = useMemo(() => orders.filter((o) => !['completed', 'cancelled'].includes(o.status)), [orders]);
  const filteredOrders = useMemo(() => {
    return orders.filter((o) => {
      if (ordersFilter === 'active') return !['completed', 'cancelled'].includes(o.status);
      if (ordersFilter === 'done') return o.status === 'completed';
      return o.status === 'cancelled';
    });
  }, [orders, ordersFilter]);

  const menuCategories = useMemo(() => {
    const set = new Set<string>(['الكل']);
    products.forEach((p) => {
      if (p.category) set.add(p.category);
    });
    return Array.from(set);
  }, [products]);

  const filteredProducts = useMemo(() => {
    const q = menuSearch.trim().toLowerCase();
    return products.filter((p) => {
      if (menuCat !== 'الكل' && p.category !== menuCat) return false;
      if (q && !p.name.toLowerCase().includes(q) && !(p.description || '').toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [products, menuCat, menuSearch]);

  const merchantZone = useMemo(
    () => zones.find((z) => z.id === merchant?.zoneId) || zones[0],
    [zones, merchant],
  );
  const dispatchEstimate = useMemo(
    () => calculateDeliveryPrice(merchantZone, custDist, settings),
    [merchantZone, custDist, settings],
  );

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

  const handleToggleStoreOpen = async () => {
    if (!merchant) return;
    try {
      await updateDoc(doc(db, 'merchants', merchant.id), {
        isActive: !merchant.isActive,
        updatedAt: new Date().toISOString(),
      });
      showToast(
        !merchant.isActive ? 'تم فتح المتجر واستقبال الطلبات.' : 'تم إغلاق المتجر مؤقتاً.',
        'success',
      );
    } catch (err) {
      showToast(extractFriendlyError(err), 'error');
    }
  };

  const handleSaveStoreInfo = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!merchant) return;
    setBusy(true);
    try {
      await updateDoc(doc(db, 'merchants', merchant.id), {
        name: editName.trim(),
        phone: editPhone.trim(),
        address: editAddress.trim(),
        description: editDesc.trim(),
        workingHours: editHours.trim(),
        minOrderAmount: Number(editMinOrder) || 0,
        updatedAt: new Date().toISOString(),
      });
      showToast('تم حفظ بيانات المنشأة بنجاح.', 'success');
    } catch (err) {
      showToast(extractFriendlyError(err), 'error');
    } finally {
      setBusy(false);
    }
  };

  const goNextStep = () => {
    if (step === 1) {
      if (!bizName.trim() || !bizAddress.trim()) {
        showToast('يرجى إدخال اسم المنشأة والعنوان التفصيلي.', 'error');
        return;
      }
      if (!isValidPalestinianPhone(bizPhone)) {
        showToast('يرجى إدخال رقم هاتف فلسطيني صحيح يبدأ بـ 059 أو 056.', 'error');
        return;
      }
      setStep(2);
    } else if (step === 2) {
      if (deliveryZoneIds.length === 0) {
        showToast('يرجى تحديد منطقة توصيل واحدة على الأقل.', 'error');
        return;
      }
      setStep(3);
    }
  };

  const handleSubmitApp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile) return;
    if (!payoutAccount.trim() || !payoutBeneficiary.trim()) {
      showToast('يرجى إدخال بيانات استلام المستحقات.', 'error');
      return;
    }
    if (!agreementAccepted) {
      showToast('يرجى الموافقة على اتفاقية الشراكة قبل إرسال الطلب.', 'error');
      return;
    }
    setBusy(true);
    try {
      await submitMerchantApplication(profile, {
        ownerFullName: ownerFullName.trim(),
        ownerEmail: ownerEmail.trim(),
        businessName: bizName.trim(),
        businessType: bizType,
        phone: bizPhone.trim(),
        altPhone: altPhone.trim() || undefined,
        governorate,
        zoneId: bizZone,
        address: bizAddress.trim(),
        description: bizDesc.trim(),
        logoUrl: logoUrl || undefined,
        coverUrl: coverUrl || undefined,
        licenseUrl: licenseUrl || undefined,
        ownerIdUrl: ownerIdUrl || undefined,
        workingHours: workingHours.trim(),
        workingDays: workingDays.trim(),
        deliveryZoneIds,
        minOrderAmount: Number(minOrderAmount) || 0,
        payoutMethod,
        payoutAccount: payoutAccount.trim(),
        payoutBeneficiary: payoutBeneficiary.trim(),
        registrationFeeAmount: merchantFee,
        agreementAccepted: true,
      });
      if (merchantSignature) {
        await saveAgreementAcceptance({
          profile,
          agreementType: 'merchant_agreement',
          version: 'v1.0',
          signatureDataUrl: merchantSignature,
        });
      }
      setStep(1);
      setBizName('');
      setBizAddress('');
      setBizDesc('');
      setLogoUrl('');
      setCoverUrl('');
      setLicenseUrl('');
      setOwnerIdUrl('');
      setAgreementAccepted(false);
      setMerchantSignature(null);
      showToast('تم إرسال طلب اعتماد المنشأة وتوقيع الاتفاقية بنجاح.', 'success');
    } catch (err) {
      showToast(extractFriendlyError(err), 'error');
    } finally {
      setBusy(false);
    }
  };

  const openAddProduct = () => {
    setEditingProduct(null);
    setProdName('');
    setProdCat(bizType === 'restaurant' ? 'الوجبات الرئيسية' : 'أصناف عامة');
    setProdPrice('');
    setProdOriginalPrice('');
    setProdPrepTime('20');
    setProdDesc('');
    setProdImageUrl('');
    setProdAvailable(true);
    setProductModalOpen(true);
  };

  const openEditProduct = (p: MerchantProduct) => {
    setEditingProduct(p);
    setProdName(p.name);
    setProdCat(p.category || 'عام');
    setProdPrice(String(p.price));
    setProdOriginalPrice(p.originalPrice ? String(p.originalPrice) : '');
    setProdPrepTime(String(p.prepTimeMin ?? 20));
    setProdDesc(p.description || '');
    setProdImageUrl(p.imageUrl || '');
    setProdAvailable(p.isAvailable);
    setProductModalOpen(true);
  };

  const handleSaveProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!merchant) return;
    const priceNum = Number(prodPrice);
    const origNum = prodOriginalPrice.trim() ? Number(prodOriginalPrice) : undefined;
    if (!prodName.trim() || !priceNum || priceNum <= 0) {
      showToast('أدخل اسم الصنف والسعر بشكل صحيح.', 'error');
      return;
    }
    setBusy(true);
    try {
      await saveMerchantProduct(merchant.id, {
        id: editingProduct ? editingProduct.id : makeId('prd'),
        merchantId: merchant.id,
        name: prodName.trim(),
        category: prodCat.trim() || 'عام',
        price: priceNum,
        ...(origNum && origNum > priceNum ? { originalPrice: origNum } : {}),
        prepTimeMin: Math.max(0, Number(prodPrepTime) || 0),
        description: prodDesc.trim(),
        ...(prodImageUrl ? { imageUrl: prodImageUrl } : {}),
        isAvailable: prodAvailable,
        createdAt: editingProduct ? editingProduct.createdAt : new Date().toISOString(),
      });
      setProductModalOpen(false);
      setEditingProduct(null);
      showToast(editingProduct ? 'تم تحديث بيانات الصنف بنجاح.' : 'تم إضافة الصنف بنجاح.', 'success');
    } catch (err) {
      showToast(extractFriendlyError(err), 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleToggleProductAvail = async (p: MerchantProduct) => {
    if (!merchant) return;
    try {
      await saveMerchantProduct(merchant.id, { ...p, isAvailable: !p.isAvailable });
      showToast(p.isAvailable ? 'تم إيقاف الصنف مؤقتاً.' : 'تم تفعيل الصنف.', 'info');
    } catch (err) {
      showToast(extractFriendlyError(err), 'error');
    }
  };

  const handleDeleteProduct = async (p: MerchantProduct) => {
    if (!merchant) return;
    const ok = await confirmAction({
      title: `حذف الصنف "${p.name}"`,
      description: 'سيتم حذف هذا الصنف من القائمة نهائياً.',
      confirmText: 'حذف',
      danger: true,
    });
    if (!ok) return;
    try {
      await deleteMerchantProduct(merchant.id, p.id);
      showToast('تم حذف الصنف.', 'success');
    } catch (err) {
      showToast(extractFriendlyError(err), 'error');
    }
  };

  const handleDuplicateProduct = async (p: MerchantProduct) => {
    if (!merchant) return;
    setBusy(true);
    try {
      await saveMerchantProduct(merchant.id, {
        ...p,
        id: makeId('prd'),
        name: `${p.name} (نسخة)`,
        createdAt: new Date().toISOString(),
      });
      showToast('تم نسخ الصنف بنجاح — يمكنك تعديل اسمه أو سعره الآن.', 'success');
    } catch (err) {
      showToast(extractFriendlyError(err), 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleInlinePriceSave = async (p: MerchantProduct) => {
    if (!merchant) return;
    const num = Number(inlinePriceVal);
    if (!num || num <= 0) {
      showToast('أدخل سعراً صحيحاً.', 'error');
      return;
    }
    try {
      await saveMerchantProduct(merchant.id, { ...p, price: num });
      setInlinePriceId(null);
      showToast(`تم تحديث سعر "${p.name}" إلى ${formatMoney(num)}`, 'success');
    } catch (err) {
      showToast(extractFriendlyError(err), 'error');
    }
  };

  const handleBulkAvailability = async (makeAvailable: boolean) => {
    if (!merchant || filteredProducts.length === 0) return;
    setBusy(true);
    try {
      await Promise.all(
        filteredProducts
          .filter((p) => p.isAvailable !== makeAvailable)
          .map((p) => saveMerchantProduct(merchant.id, { ...p, isAvailable: makeAvailable })),
      );
      showToast(makeAvailable ? 'تم تفعيل جميع الأصناف الظاهرة.' : 'تم إيقاف جميع الأصناف الظاهرة.', 'success');
    } catch (err) {
      showToast(extractFriendlyError(err), 'error');
    } finally {
      setBusy(false);
    }
  };

  const handlePrepStatus = async (order: Order, status: MerchantPrepStatus, reason?: string) => {
    if (profile) {
      const permKey = status === 'accepted' ? 'merchant.orders.accept' : status === 'rejected' ? 'merchant.orders.reject' : null;
      if (permKey) {
        const check = getRoleOperationalCheck(profile, permKey, {
          isSignedIn: true,
          userOverride: userPerms,
          merchantOwnerId: merchant?.ownerId || null,
        });
        if (!check.allowed) {
          await logDeniedPermissionAttempt(profile, permKey);
          showToast(check.reasonAr || 'تعذر تنفيذ هذا الإجراء على الطلب حالياً.', 'error');
          return;
        }
      }
    }
    setBusy(true);
    try {
      await merchantUpdatePrepStatus(order, status, reason);
      if (status === 'rejected') {
        setRejectTarget(null);
        setRejectReason('');
      }
      showToast(`تم تحديث حالة تجهيز الطلب إلى: ${MERCHANT_PREP_LABELS[status]}`, 'success');
    } catch (err) {
      showToast(extractFriendlyError(err), 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleDispatchCourier = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile || !merchant || !merchantZone) return;
    if (!custDropoff.trim()) {
      showToast('يرجى إدخال عنوان العميل.', 'error');
      return;
    }
    setBusy(true);
    try {
      const ord = await createDeliveryOrder({
        profile,
        zone: merchantZone,
        settings,
        orderType: 'merchant_dispatch',
        pickupAddress: `${merchant.name} — ${merchant.address}`,
        dropoffAddress: custDropoff,
        distanceKm: custDist,
        description: custNotes || `طلب توصيل صادر من منشأة ${merchant.name}`,
        paymentMethod: 'cash',
        merchantId: merchant.id,
        merchantName: merchant.name,
      });
      setCustDropoff('');
      setCustNotes('');
      setDispatchOpen(false);
      setTab('orders');
      setOrdersFilter('active');
      showToast(`تم طلب المندوب بنجاح · ${ord.orderCode}`, 'success');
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
      await createSupportTicket(profile, ticketSubject, ticketMsg, 'merchant');
      setTicketSubject('');
      setTicketMsg('');
      showToast('تم إرسال الرسالة إلى فريق الدعم.', 'success');
    } catch (err) {
      showToast(extractFriendlyError(err), 'error');
    } finally {
      setBusy(false);
    }
  };

  const renderUploadSlot = (label: string, value: string, setter: (v: string) => void) => (
    <label className="block rounded-xl border border-dashed border-[#D4AF37]/50 m-surface-2 p-2.5 cursor-pointer hover:border-[#D4AF37] transition-colors">
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          <p className="text-[11px] font-black truncate">{label}</p>
          <p className="text-[10px] m-muted">{value ? 'تم الرفع ✓' : 'رفع صورة'}</p>
        </div>
        {value ? (
          <img src={value} alt={label} className="w-10 h-10 rounded-lg object-cover border border-[#D4AF37] shrink-0" />
        ) : (
          <div className="w-9 h-9 rounded-lg m-surface border flex items-center justify-center shrink-0">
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

  const navItems: MobileNavItem[] = [
    { id: 'home', label: 'الرئيسية', icon: Home },
    { id: 'orders', label: 'الطلبات', icon: Package, badge: activeOrders.length },
    { id: 'menu', label: 'المنيو', icon: UtensilsCrossed },
    { id: 'wallet', label: 'المحفظة', icon: WalletIcon },
  ];

  const activeBottomTab = ['home', 'orders', 'menu', 'wallet'].includes(tab) ? tab : 'home';

  const topCenterNode = merchant?.isApproved ? (
    <button
      onClick={handleToggleStoreOpen}
      className={`w-full h-10 px-3 rounded-xl border flex items-center justify-center gap-1.5 text-xs font-black transition-colors ${
        merchant.isActive
          ? 'bg-emerald-500/15 border-emerald-500/45 text-emerald-700 dark:text-emerald-300'
          : 'bg-rose-500/10 border-rose-500/40 text-rose-600 dark:text-rose-400'
      }`}
    >
      <Power className="w-3.5 h-3.5 shrink-0" />
      <span className="truncate">{merchant.isActive ? 'المتجر مفتوح الآن' : 'المتجر مغلق مؤقتاً'}</span>
    </button>
  ) : (
    <div className="w-full h-10 px-3 rounded-xl m-surface-2 border flex items-center justify-center gap-1.5 text-xs font-extrabold m-muted">
      <Clock className="w-3.5 h-3.5 text-[#D4AF37]" />
      <span>اعتماد المنشأة</span>
    </div>
  );

  const latestApp = myApps[0];

  return (
    <MobileAppShell
      portalLabel="تطبيق المطعم والتاجر"
      topCenterNode={topCenterNode}
      topActionIcon={Package}
      topActionBadge={activeOrders.length}
      topActionLabel="الطلبات النشطة"
      onTopAction={() => setTab('orders')}
      navItems={navItems}
      activeTab={activeBottomTab}
      onTabChange={(id) => setTab(id as MerchantTab)}
      drawerExtras={
        <>
          {merchant?.isApproved && (
            <button
              onClick={() => setTab('settings')}
              className="w-full flex items-center justify-between px-4.5 py-3.5 hover:bg-[var(--m-surface-2)]"
            >
              <span className="flex items-center gap-3">
                <Settings className="w-4 h-4 text-[#D4AF37]" />
                إعدادات المنشأة
              </span>
            </button>
          )}
          <button
            onClick={() => setTab('support')}
            className="w-full flex items-center justify-between px-4.5 py-3.5 hover:bg-[var(--m-surface-2)]"
          >
            <span className="flex items-center gap-3">
              <Headphones className="w-4 h-4 text-[#D4AF37]" />
              الدعم الفني للتجار
            </span>
          </button>
        </>
      }
    >
      {/* Onboarding view when merchant is not yet approved */}
      {!merchant?.isApproved && tab !== 'wallet' && tab !== 'support' && (
        <div className="space-y-3.5">
          <div className="m-promo-banner">
            <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-white/12 text-[11px] font-extrabold text-[#F5DE8A]">
              <Store className="w-3.5 h-3.5" />
              شراكة المطاعم والمتاجر
            </div>
            <h2 className="mt-2.5 text-xl font-black">سجّل منشأتك في مِرسال</h2>
            <p className="mt-1 text-xs text-slate-200 leading-relaxed">
              رسوم تسجيل المنشأة لمرة واحدة{' '}
              <span className="text-[#F5DE8A] font-black tabular-nums">{formatMoney(merchantFee)}</span>{' '}
              مع محفظة مستقلة وإدارة كاملة للمنيو وطلبات التجهيز.
            </p>
          </div>

          {latestApp && (
            <div className="m-card space-y-2.5 border-[#D4AF37]/45">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-black">حالة طلب اعتماد {latestApp.businessName}</h3>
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
                <span className="font-bold">{ONBOARDING_STATUS_LABELS[latestApp.status] || latestApp.status}</span>
                <span className={`font-black ${latestApp.registrationFeePaid ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-600 dark:text-amber-300'}`}>
                  {latestApp.registrationFeePaid
                    ? 'الرسوم مدفوعة ✓'
                    : `رسوم ${formatMoney(latestApp.registrationFeeAmount ?? merchantFee)} معلّقة`}
                </span>
              </div>
              {latestApp.reviewNote && (
                <p className="text-[11px] m-muted">
                  ملاحظة الإدارة: <span className="font-bold text-[var(--m-text)]">{latestApp.reviewNote}</span>
                </p>
              )}
            </div>
          )}

          {/* 3-step Wizard */}
          <form onSubmit={handleSubmitApp} className="m-card space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-black">طلب اعتماد منشأة جديدة</h3>
              <span className="text-[11px] font-black text-[#9F7C33] dark:text-[#F5DE8A]">خطوة {step} من 3</span>
            </div>

            <div className="grid grid-cols-3 gap-1.5">
              {[
                { n: 1, label: 'المنشأة والمالك' },
                { n: 2, label: 'الهوية والدوام' },
                { n: 3, label: 'المستحقات والاتفاقية' },
              ].map((s) => (
                <button
                  type="button"
                  key={s.n}
                  onClick={() => setStep(s.n as 1 | 2 | 3)}
                  className={`py-1.5 px-1 rounded-lg text-[10px] font-black border ${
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
                <input value={ownerFullName} onChange={(e) => setOwnerFullName(e.target.value)} className="m-input" placeholder="اسم المالك الكامل" required />
                <input value={bizName} onChange={(e) => setBizName(e.target.value)} required className="m-input" placeholder="اسم المطعم أو المتجر *" />
                <div className="grid grid-cols-2 gap-2.5">
                  <select value={bizType} onChange={(e) => setBizType(e.target.value as typeof bizType)} className="m-input">
                    <option value="restaurant">مطعم</option>
                    <option value="store">متجر / مخبز</option>
                    <option value="service">خدمات / قهوة</option>
                  </select>
                  <select value={bizZone} onChange={(e) => setBizZone(e.target.value)} className="m-input">
                    {zones.map((z) => (
                      <option key={z.id} value={z.id}>{z.nameAr}</option>
                    ))}
                  </select>
                </div>
                <div className="grid grid-cols-2 gap-2.5">
                  <input value={bizPhone} onChange={(e) => setBizPhone(e.target.value)} required className="m-input font-mono" dir="ltr" placeholder="059xxxxxxx *" />
                  <input value={altPhone} onChange={(e) => setAltPhone(e.target.value)} className="m-input font-mono" dir="ltr" placeholder="هاتف إضافي" />
                </div>
                <div className="grid grid-cols-2 gap-2.5">
                  <input value={governorate} onChange={(e) => setGovernorate(e.target.value)} className="m-input" placeholder="المحافظة" />
                  <input value={ownerEmail} onChange={(e) => setOwnerEmail(e.target.value)} className="m-input" dir="ltr" placeholder="البريد الإلكتروني" />
                </div>
                <input value={bizAddress} onChange={(e) => setBizAddress(e.target.value)} required className="m-input" placeholder="العنوان التفصيلي *" />
                <textarea rows={2} value={bizDesc} onChange={(e) => setBizDesc(e.target.value)} className="m-textarea" placeholder="وصف مختصر للأصناف أو الخدمات..." />
                <button type="button" onClick={goNextStep} className="w-full h-11 rounded-xl gold-btn text-xs font-black inline-flex items-center justify-center gap-1.5">
                  التالي: الهوية البصرية والدوام
                  <ArrowLeft className="w-4 h-4" />
                </button>
              </div>
            )}

            {step === 2 && (
              <div className="space-y-2.5">
                <div className="grid grid-cols-2 gap-2">
                  {renderUploadSlot('شعار المنشأة', logoUrl, setLogoUrl)}
                  {renderUploadSlot('صورة الغلاف', coverUrl, setCoverUrl)}
                  {renderUploadSlot('ترخيص المنشأة', licenseUrl, setLicenseUrl)}
                  {renderUploadSlot('هوية المالك', ownerIdUrl, setOwnerIdUrl)}
                </div>
                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-[11px] font-extrabold mb-1">أوقات العمل</label>
                    <input value={workingHours} onChange={(e) => setWorkingHours(e.target.value)} className="m-input text-xs" placeholder="09:00 - 23:00" />
                  </div>
                  <div>
                    <label className="block text-[11px] font-extrabold mb-1">أيام العمل</label>
                    <input value={workingDays} onChange={(e) => setWorkingDays(e.target.value)} className="m-input text-xs" placeholder="السبت - الخميس" />
                  </div>
                </div>
                <div>
                  <label className="block text-[11px] font-extrabold mb-1">الحد الأدنى للطلب (₪)</label>
                  <input type="number" min="0" value={minOrderAmount} onChange={(e) => setMinOrderAmount(e.target.value)} className="m-input tabular-nums" />
                </div>
                <div>
                  <label className="block text-[11px] font-extrabold mb-1.5">مناطق التوصيل المخدومة *</label>
                  <div className="flex flex-wrap gap-1.5">
                    {zones.map((z) => {
                      const selected = deliveryZoneIds.includes(z.id);
                      return (
                        <button
                          type="button"
                          key={z.id}
                          onClick={() =>
                            setDeliveryZoneIds((prev) =>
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
                  <button type="button" onClick={() => setStep(1)} className="h-11 rounded-xl m-surface-2 border text-xs font-extrabold inline-flex items-center justify-center gap-1">
                    <ArrowRight className="w-4 h-4" />
                    السابق
                  </button>
                  <button type="button" onClick={goNextStep} className="h-11 rounded-xl gold-btn text-xs font-black inline-flex items-center justify-center gap-1">
                    التالي: المستحقات
                    <ArrowLeft className="w-4 h-4" />
                  </button>
                </div>
              </div>
            )}

            {step === 3 && (
              <div className="space-y-2.5">
                <select value={payoutMethod} onChange={(e) => setPayoutMethod(e.target.value)} className="m-input">
                  <option value="jawwal_pay">Jawwal Pay</option>
                  <option value="palpay">PalPay</option>
                  <option value="bank_transfer">تحويل بنكي</option>
                  <option value="cash">نقدي من الإدارة</option>
                </select>
                <input value={payoutAccount} onChange={(e) => setPayoutAccount(e.target.value)} className="m-input font-mono" dir="ltr" placeholder="رقم المحفظة أو الحساب البنكي *" required />
                <input value={payoutBeneficiary} onChange={(e) => setPayoutBeneficiary(e.target.value)} className="m-input" placeholder="اسم صاحب وسيلة الدفع *" required />

                <div className="rounded-xl m-gold-soft border border-[#D4AF37]/45 p-3 text-[11px] leading-relaxed">
                  <p className="font-black text-[#9F7C33] dark:text-[#F5DE8A]">
                    رسوم تسجيل المنشأة لمرة واحدة: {formatMoney(merchantFee)}
                  </p>
                  <p className="m-muted mt-0.5">
                    يُحصّل الرسم مرة واحدة فقط بعد موافقة الإدارة ولا يتكرر. عمولة المنصة من مبيعات المنتجات: {settings.merchantCommissionPct ?? 5}%.
                  </p>
                </div>

                <div className="rounded-xl border border-[var(--m-border)] m-surface-2 p-3 space-y-1.5">
                  <p className="text-xs font-black text-[#9F7C33] dark:text-[#F5DE8A]">
                    اتفاقية مزود الخدمة – تطبيق مرسال — الإصدار v1.0
                  </p>
                  <div className="max-h-36 overflow-y-auto text-[11px] leading-relaxed m-muted space-y-1.5 pl-1">
                    <p><strong>1.</strong> تُنظم هذه الاتفاقية العلاقة التشغيلية والمالية بين المنشأة ومنصة مِرسال (شركة الركن لتكنولوجيا المعلومات).</p>
                    <p><strong>2.</strong> تلتزم المنشأة بجودة الأصناف ومطابقة الأسعار الفعلية للأسعار المعروضة في المنيو والجاهزية خلال الوقت المحدد.</p>
                    <p><strong>3.</strong> تُخصم عمولة منصة مِرسال بواقع {settings.merchantCommissionPct ?? 5}% من إجمالي قيمة المنتجات لكل طلب مُسلَّم، ويُحوَّل صافي المستحقات ({100 - (settings.merchantCommissionPct ?? 5)}%) لمحفظة التاجر المستقلة.</p>
                    <p><strong>4.</strong> رسوم التوصيل مستقلة عن قيمة المنتجات وتُسوّى بين الكابتن ({settings.captainSharePct}%) والمنصة ({settings.companySharePct}%).</p>
                    <p><strong>5.</strong> يحق للتاجر طلب سحب رصيده المتاح (بحد أدنى {formatMoney(settings.minWithdrawalAmount ?? 100)}) وفق آلية المراجعة المالية المعتمدة.</p>
                  </div>
                </div>

                <label className="flex items-start gap-2 text-[11px] font-bold cursor-pointer">
                  <input type="checkbox" checked={agreementAccepted} onChange={(e) => setAgreementAccepted(e.target.checked)} className="mt-0.5 accent-[#D4AF37]" />
                  <span>قرأت وأوافق على كامل بنود «اتفاقية مزود الخدمة – تطبيق مرسال».</span>
                </label>

                <SignatureCanvas
                  label="التوقيع الإلكتروني لصاحب المنشأة *"
                  onChange={setMerchantSignature}
                />

                <div className="grid grid-cols-2 gap-2">
                  <button type="button" onClick={() => setStep(2)} className="h-11 rounded-xl m-surface-2 border text-xs font-extrabold inline-flex items-center justify-center gap-1">
                    <ArrowRight className="w-4 h-4" />
                    السابق
                  </button>
                  <button disabled={busy || !merchantSignature} className="h-11 rounded-xl gold-btn text-xs font-black disabled:opacity-50">
                    {busy ? 'جارٍ الإرسال...' : 'إرسال طلب الاعتماد'}
                  </button>
                </div>
              </div>
            )}
          </form>
        </div>
      )}

      {/* APPROVED MERCHANT HOME */}
      {merchant?.isApproved && tab === 'home' && (
        <div className="space-y-3.5">
          <div className="m-promo-banner space-y-2">
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2.5 min-w-0">
                {merchant.logoUrl && (
                  <img src={merchant.logoUrl} alt={merchant.name} className="w-11 h-11 rounded-xl object-cover border border-[#D4AF37] shrink-0" />
                )}
                <div className="min-w-0">
                  <span className="text-[11px] font-extrabold text-[#F5DE8A] block truncate">
                    {merchant.businessType === 'restaurant' ? 'مطعم معتمد' : merchant.businessType === 'store' ? 'متجر معتمد' : 'منشأة خدمات'} · {merchant.zoneName}
                  </span>
                  <h1 className="text-xl font-black truncate">{merchant.name}</h1>
                </div>
              </div>
              <span className="px-2.5 py-0.5 rounded-full bg-white/12 text-[10px] font-black text-[#F5DE8A] tabular-nums shrink-0">
                عمولة {merchant.commissionPct}%
              </span>
            </div>
            <p className="text-xs text-slate-200">{merchant.address}{merchant.workingHours ? ` · ${merchant.workingHours}` : ''}</p>
          </div>

          {/* 3 KPIs */}
          <div className="grid grid-cols-3 gap-2">
            <div className="m-card text-center py-3 px-2">
              <p className="text-[10px] font-bold m-muted">الطلبات</p>
              <p className="text-lg font-black tabular-nums mt-0.5">{orders.length}</p>
            </div>
            <div className="m-card text-center py-3 px-2">
              <p className="text-[10px] font-bold m-muted">الأصناف</p>
              <p className="text-lg font-black tabular-nums mt-0.5">{products.length}</p>
            </div>
            <div className="m-card text-center py-3 px-2">
              <p className="text-[10px] font-bold m-muted">المحفظة</p>
              <p className="text-sm font-black text-[#9F7C33] dark:text-[#F5DE8A] tabular-nums mt-1">
                {formatMoney(wallet?.balance ?? 0)}
              </p>
            </div>
          </div>

          {/* Instant Courier Dispatch CTA */}
          <button
            onClick={() => setDispatchOpen(true)}
            className="w-full h-13 rounded-2xl gold-btn text-sm font-black inline-flex items-center justify-center gap-2 shadow-lg"
          >
            <Send className="w-4.5 h-4.5" />
            طلب مندوب توصيل فوري
          </button>

          {/* Active Orders Snapshot */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between px-0.5">
              <h3 className="text-sm font-black">أحدث الطلبات الجارية</h3>
              <button onClick={() => setTab('orders')} className="text-[11px] font-black text-[#9F7C33] dark:text-[#F5DE8A]">
                عرض الكل
              </button>
            </div>
            {activeOrders.length === 0 ? (
              <div className="m-card text-center py-7 space-y-1.5">
                <Package className="w-7 h-7 mx-auto text-[#D4AF37]" />
                <p className="text-xs font-bold m-muted">لا توجد طلبات نشطة حالياً.</p>
              </div>
            ) : (
              activeOrders.slice(0, 3).map((o) => (
                <div key={o.id} className="m-card space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-xs font-black text-[#9F7C33] dark:text-[#F5DE8A]">{o.orderCode}</span>
                    <OrderStatusText status={o.status} variant="adaptive" className="text-xs" />
                  </div>
                  <p className="text-xs font-bold truncate">إلى: {o.dropoffAddress}</p>
                  <div className="flex items-center justify-between text-[11px] m-muted">
                    <span>{o.captainName ? `الكابتن: ${o.captainName}` : 'جارٍ البحث عن كابتن...'}</span>
                    {o.merchantPrepStatus && <GenericStatusText status={o.merchantPrepStatus} variant="adaptive" />}
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* ORDERS SCREEN WITH PREP STATUS CONTROLS */}
      {merchant?.isApproved && tab === 'orders' && (
        <div className="space-y-3">
          <div className="flex items-center justify-between px-0.5">
            <h2 className="text-base font-black">طلبات المنشأة والتجهيز</h2>
            <button
              onClick={() => setDispatchOpen(true)}
              className="h-9 px-3 rounded-xl gold-btn text-xs font-black inline-flex items-center gap-1"
            >
              <Plus className="w-3.5 h-3.5" />
              مندوب
            </button>
          </div>

          <div className="flex gap-2">
            {[
              { id: 'active', label: 'جارية' },
              { id: 'done', label: 'مكتملة' },
              { id: 'cancelled', label: 'ملغاة' },
            ].map((f) => (
              <button
                key={f.id}
                onClick={() => setOrdersFilter(f.id as typeof ordersFilter)}
                className={`m-chip flex-1 ${ordersFilter === f.id ? 'm-chip-active' : ''}`}
              >
                {f.label}
              </button>
            ))}
          </div>

          {filteredOrders.length === 0 ? (
            <div className="m-card text-center py-10 text-xs font-bold m-muted">
              لا توجد طلبات في هذا القسم.
            </div>
          ) : (
            filteredOrders.map((o) => {
              const prep = o.merchantPrepStatus || 'pending';
              const canPrep = !['completed', 'cancelled'].includes(o.status);
              return (
                <div key={o.id} className="m-card space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-xs font-black text-[#9F7C33] dark:text-[#F5DE8A]">
                      {o.orderCode}
                    </span>
                    <OrderStatusText status={o.status} variant="adaptive" className="text-xs" />
                  </div>

                  <div className="flex items-center justify-between text-[11px] rounded-xl m-surface-2 px-3 py-1.5">
                    <span className="font-bold inline-flex items-center gap-1">
                      <ChefHat className="w-3.5 h-3.5 text-[#D4AF37]" />
                      حالة التجهيز:
                    </span>
                    <GenericStatusText status={prep} variant="adaptive" />
                  </div>

                  <p className="text-xs font-bold">إلى: {o.dropoffAddress}</p>
                  {o.description && <p className="text-[11px] m-muted leading-relaxed">{o.description}</p>}
                  {o.merchantRejectReason && (
                    <p className="text-[11px] text-rose-600 dark:text-rose-400 font-bold">
                      سبب رفض التجهيز: {o.merchantRejectReason}
                    </p>
                  )}

                  <div className="flex items-center justify-between text-[11px] m-muted pt-1 border-t border-[var(--m-border)]">
                    <span>{formatDateTime(o.createdAt)}</span>
                    <span className="font-mono font-black text-[#0F172A] dark:text-[#F5DE8A] tabular-nums">
                      {formatMoney(o.totalPrice)}
                    </span>
                  </div>

                  {o.captainName && (
                    <p className="text-[11px] font-bold text-emerald-700 dark:text-emerald-400">
                      الكابتن: {o.captainName} {o.captainPhone ? `· ${o.captainPhone}` : ''}
                    </p>
                  )}

                  {/* Restaurant Order Prep Workflow Buttons */}
                  {canPrep && prep !== 'rejected' && (
                    <div className="grid grid-cols-2 gap-1.5 pt-1">
                      {prep === 'pending' && (
                        <button
                          disabled={busy}
                          onClick={() => handlePrepStatus(o, 'accepted')}
                          className="h-9 rounded-xl bg-emerald-600 text-white text-[11px] font-black inline-flex items-center justify-center gap-1"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          قبول الطلب
                        </button>
                      )}
                      {(prep === 'pending' || prep === 'accepted') && (
                        <button
                          disabled={busy}
                          onClick={() => handlePrepStatus(o, 'preparing')}
                          className="h-9 rounded-xl navy-btn text-[11px] font-black inline-flex items-center justify-center gap-1"
                        >
                          <ChefHat className="w-3.5 h-3.5" />
                          قيد التجهيز
                        </button>
                      )}
                      {prep !== 'ready' && (
                        <button
                          disabled={busy}
                          onClick={() => handlePrepStatus(o, 'ready')}
                          className="h-9 rounded-xl gold-btn text-[11px] font-black inline-flex items-center justify-center gap-1"
                        >
                          <Package className="w-3.5 h-3.5" />
                          جاهز للاستلام
                        </button>
                      )}
                      <button
                        disabled={busy}
                        onClick={() => {
                          setRejectTarget(o);
                          setRejectReason('');
                        }}
                        className="h-9 rounded-xl bg-rose-500/10 text-rose-600 dark:text-rose-400 border border-rose-500/30 text-[11px] font-black inline-flex items-center justify-center gap-1"
                      >
                        <XCircle className="w-3.5 h-3.5" />
                        رفض مع سبب
                      </button>
                    </div>
                  )}

                  <button
                    onClick={() => setTimelineOrder(o)}
                    className="w-full h-9 rounded-xl m-surface-2 border text-xs font-extrabold"
                  >
                    عرض سجل الحالات
                  </button>
                </div>
              );
            })
          )}
        </div>
      )}

      {/* ENHANCED MENU / PRODUCTS CRUD SCREEN */}
      {merchant?.isApproved && tab === 'menu' && (
        <div className="space-y-3">
          <div className="flex items-center justify-between px-0.5">
            <div>
              <h2 className="text-base font-black">إدارة المنتجات والأصناف والأسعار</h2>
              <p className="text-[11px] m-muted tabular-nums">
                {products.length} صنف · {menuCategories.length - 1} تصنيف
              </p>
            </div>
            <button
              onClick={openAddProduct}
              className="h-9 px-3.5 rounded-xl gold-btn text-xs font-black inline-flex items-center gap-1"
            >
              <Plus className="w-3.5 h-3.5" />
              إضافة صنف
            </button>
          </div>

          {/* Menu KPI Summary Strip */}
          <div className="grid grid-cols-4 gap-1.5 text-center">
            <div className="m-card p-2">
              <p className="text-sm font-black tabular-nums">{products.length}</p>
              <p className="text-[9px] font-bold m-muted">الكل</p>
            </div>
            <div className="m-card p-2">
              <p className="text-sm font-black text-emerald-600 dark:text-emerald-400 tabular-nums">
                {products.filter((p) => p.isAvailable).length}
              </p>
              <p className="text-[9px] font-bold m-muted">متاح</p>
            </div>
            <div className="m-card p-2">
              <p className="text-sm font-black text-rose-500 tabular-nums">
                {products.filter((p) => !p.isAvailable).length}
              </p>
              <p className="text-[9px] font-bold m-muted">موقوف</p>
            </div>
            <div className="m-card p-2">
              <p className="text-sm font-black text-[#9F7C33] dark:text-[#F5DE8A] tabular-nums">
                {products.filter((p) => p.originalPrice && p.originalPrice > p.price).length}
              </p>
              <p className="text-[9px] font-bold m-muted">عروض</p>
            </div>
          </div>

          <div className="relative">
            <Search className="w-4 h-4 m-muted absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              value={menuSearch}
              onChange={(e) => setMenuSearch(e.target.value)}
              className="m-input pr-10"
              placeholder="ابحث في الأصناف والمنتجات..."
            />
          </div>

          <div className="flex items-center justify-between gap-2">
            <div className="flex gap-1.5 overflow-x-auto pb-1 flex-1">
              {menuCategories.map((c) => (
                <button
                  key={c}
                  onClick={() => setMenuCat(c)}
                  className={`m-chip ${menuCat === c ? 'm-chip-active' : ''}`}
                >
                  {c}
                </button>
              ))}
            </div>
          </div>

          {filteredProducts.length > 1 && (
            <div className="flex gap-2">
              <button
                type="button"
                disabled={busy}
                onClick={() => handleBulkAvailability(true)}
                className="flex-1 h-8 rounded-lg bg-emerald-500/12 text-emerald-700 dark:text-emerald-300 border border-emerald-500/25 text-[10px] font-black"
              >
                تفعيل الكل الظاهر
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => handleBulkAvailability(false)}
                className="flex-1 h-8 rounded-lg bg-rose-500/10 text-rose-600 dark:text-rose-400 border border-rose-500/25 text-[10px] font-black"
              >
                إيقاف الكل الظاهر
              </button>
            </div>
          )}

          {filteredProducts.length === 0 ? (
            <div className="m-card text-center py-10 space-y-2">
              <UtensilsCrossed className="w-8 h-8 mx-auto text-[#D4AF37]" />
              <p className="text-xs font-bold m-muted">
                {products.length === 0 ? 'لم تُضف أصنافاً بعد.' : 'لا توجد أصناف مطابقة للبحث.'}
              </p>
              <button onClick={openAddProduct} className="px-4 h-10 rounded-xl gold-btn text-xs font-black">
                أضف صنفاً جديداً
              </button>
            </div>
          ) : (
            filteredProducts.map((p) => {
              const hasOffer = Boolean(p.originalPrice && p.originalPrice > p.price);
              const discountPct = hasOffer && p.originalPrice
                ? Math.round(((p.originalPrice - p.price) / p.originalPrice) * 100)
                : 0;
              return (
                <div key={p.id} className="m-card flex items-start justify-between gap-3">
                  <div className="flex items-start gap-2.5 min-w-0 flex-1">
                    {p.imageUrl ? (
                      <img src={p.imageUrl} alt={p.name} className="w-15 h-15 rounded-xl object-cover border border-[#D4AF37]/40 shrink-0" />
                    ) : (
                      <div className="w-15 h-15 rounded-xl m-surface-2 border flex items-center justify-center shrink-0">
                        <UtensilsCrossed className="w-5 h-5 text-[#D4AF37]" />
                      </div>
                    )}
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <p className="text-sm font-black truncate">{p.name}</p>
                        <span
                          className={`text-[10px] font-black px-2 py-0.5 rounded-full ${
                            p.isAvailable
                              ? 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-400'
                              : 'bg-rose-500/12 text-rose-600 dark:text-rose-400'
                          }`}
                        >
                          {p.isAvailable ? 'متاح' : 'موقوف'}
                        </span>
                        {discountPct > 0 && (
                          <span className="text-[10px] font-black px-1.5 py-0.5 rounded-full bg-amber-500/15 text-[#9F7C33] dark:text-[#F5DE8A] tabular-nums">
                            -{discountPct}%
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] m-muted">
                        {p.category}{p.prepTimeMin ? ` · ${p.prepTimeMin} دقيقة` : ''}
                      </p>
                      {p.description && <p className="text-[11px] m-muted line-clamp-1 mt-0.5">{p.description}</p>}

                      {/* Quick Inline Price Editor */}
                      {inlinePriceId === p.id ? (
                        <div className="flex items-center gap-1.5 mt-1.5">
                          <input
                            type="number"
                            step="0.01"
                            min="0.5"
                            value={inlinePriceVal}
                            onChange={(e) => setInlinePriceVal(e.target.value)}
                            className="m-input h-8 w-24 text-xs tabular-nums"
                            autoFocus
                          />
                          <button
                            type="button"
                            onClick={() => handleInlinePriceSave(p)}
                            className="h-8 px-2 rounded-lg bg-emerald-600 text-white text-[10px] font-black inline-flex items-center gap-0.5"
                          >
                            <Check className="w-3 h-3" /> حفظ
                          </button>
                          <button
                            type="button"
                            onClick={() => setInlinePriceId(null)}
                            className="h-8 px-2 rounded-lg m-surface-2 border text-[10px] font-black"
                          >
                            إلغاء
                          </button>
                        </div>
                      ) : (
                        <div className="flex items-center gap-2 mt-1">
                          <button
                            type="button"
                            onClick={() => {
                              setInlinePriceId(p.id);
                              setInlinePriceVal(String(p.price));
                            }}
                            title="تعديل سريع للسعر"
                            className="text-sm font-black text-[#9F7C33] dark:text-[#F5DE8A] tabular-nums hover:underline"
                          >
                            {formatMoney(p.price)}
                          </button>
                          {hasOffer && p.originalPrice && (
                            <p className="text-xs line-through m-muted tabular-nums">
                              {formatMoney(p.originalPrice)}
                            </p>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                  <div className="flex flex-col gap-1 shrink-0">
                    <button
                      onClick={() => openEditProduct(p)}
                      className="h-7 px-2.5 rounded-lg m-gold-soft border border-[#D4AF37]/40 text-[#9F7C33] dark:text-[#F5DE8A] text-[10px] font-extrabold inline-flex items-center justify-center gap-1"
                    >
                      <Edit3 className="w-3 h-3" />
                      تعديل
                    </button>
                    <button
                      onClick={() => handleDuplicateProduct(p)}
                      className="h-7 px-2.5 rounded-lg m-surface-2 border text-[10px] font-extrabold inline-flex items-center justify-center gap-1"
                    >
                      <Copy className="w-3 h-3" />
                      نسخ
                    </button>
                    <button
                      onClick={() => handleToggleProductAvail(p)}
                      className="h-7 px-2.5 rounded-lg m-surface-2 border text-[10px] font-extrabold"
                    >
                      {p.isAvailable ? 'إيقاف' : 'تفعيل'}
                    </button>
                    <button
                      onClick={() => handleDeleteProduct(p)}
                      className="h-7 px-2.5 rounded-lg bg-rose-500/10 text-rose-600 dark:text-rose-400 text-[10px] font-extrabold inline-flex items-center justify-center gap-1"
                    >
                      <Trash2 className="w-3 h-3" />
                      حذف
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      )}

      {/* WALLET & SETTLEMENTS SCREEN */}
      {tab === 'wallet' && (() => {
        const commPct = settings.merchantCommissionPct ?? 5;
        const rangeDays = settlementRange === 'daily' ? 1 : settlementRange === 'weekly' ? 7 : 30;
        const cutoff = Date.now() - rangeDays * 24 * 60 * 60 * 1000;
        const deliveredOrders = orders.filter((o) => o.status === 'delivered');
        const rangeOrders = deliveredOrders.filter((o) => new Date(o.createdAt).getTime() >= cutoff);
        const calcBreak = (o: Order) =>
          calculateOrderSettlementBreakdown({
            productsSubtotal: o.productsSubtotal ?? 0,
            deliveryFee: o.deliveryFee ?? o.totalPrice,
            merchantCommissionPct: o.merchantCommissionPct ?? commPct,
            captainSharePct: o.captainSharePct ?? settings.captainSharePct,
          });
        const totalSales = rangeOrders.reduce((s, o) => s + calcBreak(o).productsSubtotal, 0);
        const totalComm = rangeOrders.reduce((s, o) => s + calcBreak(o).companyFromMerchant, 0);
        const totalNet = rangeOrders.reduce((s, o) => s + calcBreak(o).merchantNet, 0);
        const pendingOrders = deliveredOrders.filter((o) => !o.settled && (o.productsSubtotal ?? 0) > 0);

        const exportStatementCsv = () => {
          const headers = ['رقم الطلب', 'التاريخ', 'قيمة المنتجات', `عمولة المنصة ${commPct}%`, 'صافي التاجر', 'حالة التسوية'];
          const rows = rangeOrders.map((o) => {
            const b = calcBreak(o);
            return [o.orderCode, o.createdAt.slice(0, 10), b.productsSubtotal, b.companyFromMerchant, b.merchantNet, o.settled ? 'مسوّى' : 'معلّق'];
          });
          const csv = '\uFEFF' + [headers, ...rows].map((r) => r.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(',')).join('\n');
          const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
          const url = URL.createObjectURL(blob);
          const a = document.createElement('a');
          a.href = url;
          a.download = `mersal-merchant-statement-${settlementRange}-${new Date().toISOString().slice(0, 10)}.csv`;
          a.click();
          URL.revokeObjectURL(url);
        };

        return (
          <div className="space-y-3.5">
            <div className="m-card space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-black">كشف التسويات المالية (عمولة {commPct}%)</h3>
                <div className="flex items-center gap-1">
                  {(['daily', 'weekly', 'monthly'] as const).map((r) => (
                    <button
                      key={r}
                      type="button"
                      onClick={() => setSettlementRange(r)}
                      className={`m-chip text-[10px] py-1 px-2.5 ${settlementRange === r ? 'm-chip-active' : ''}`}
                    >
                      {r === 'daily' ? 'يومي' : r === 'weekly' ? 'أسبوعي' : 'شهري'}
                    </button>
                  ))}
                </div>
              </div>
              <div className="grid grid-cols-3 gap-2 text-center text-[11px]">
                <div className="m-surface-2 rounded-xl p-2">
                  <p className="m-muted font-bold">المبيعات</p>
                  <p className="font-black tabular-nums mt-0.5">{formatMoney(totalSales)}</p>
                </div>
                <div className="m-surface-2 rounded-xl p-2">
                  <p className="text-rose-500 font-bold">عمولة {commPct}%</p>
                  <p className="font-black text-rose-500 tabular-nums mt-0.5">{formatMoney(totalComm)}</p>
                </div>
                <div className="m-surface-2 rounded-xl p-2">
                  <p className="text-emerald-600 dark:text-emerald-400 font-bold">صافي مستحق</p>
                  <p className="font-black text-emerald-600 dark:text-emerald-400 tabular-nums mt-0.5">{formatMoney(totalNet)}</p>
                </div>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                <span className="m-muted font-bold">
                  مسوّى: {deliveredOrders.filter((o) => o.settled).length} · معلّق: {pendingOrders.length}
                </span>
                <button type="button" onClick={exportStatementCsv} className="px-3 h-8 rounded-lg m-surface-2 border text-[11px] font-black">
                  تصدير كشف CSV
                </button>
              </div>
              {pendingOrders.length > 0 && (
                <div className="space-y-1.5 pt-1 border-t border-[var(--m-border)]">
                  {pendingOrders.slice(0, 5).map((o) => (
                    <div key={o.id} className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-mono font-bold">{o.orderCode} · {formatMoney(calcBreak(o).merchantNet)}</span>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={async () => {
                          if (!profile) return;
                          setBusy(true);
                          try {
                            await settleOrderAtomically(o.id, profile);
                            showToast(`تمت تسوية الطلب ${o.orderCode} وإضافة صافي المستحقات لمحفظتك.`, 'success');
                          } catch (err) {
                            showToast(extractFriendlyError(err), 'error');
                          } finally {
                            setBusy(false);
                          }
                        }}
                        className="px-2.5 h-7 rounded-lg gold-btn text-[10px] font-black disabled:opacity-50"
                      >
                        تنفيذ التسوية الآن
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <MobileWalletView
              preferredType="merchant"
              roleHint="محفظة المنشأة المستقلة — منفصلة عن محفظتك الشخصية، لمتابعة التسويات المالية وسحب الأرباح."
            />
          </div>
        );
      })()}

      {/* STORE SETTINGS SCREEN */}
      {merchant?.isApproved && tab === 'settings' && (
        <form onSubmit={handleSaveStoreInfo} className="space-y-3.5">
          <div className="flex items-center justify-between">
            <button type="button" onClick={() => setTab('home')} className="inline-flex items-center gap-1 text-xs font-extrabold m-muted">
              <ArrowRight className="w-4 h-4" /> رجوع
            </button>
            <h2 className="text-base font-black">إعدادات المنشأة</h2>
          </div>
          <div className="m-card space-y-3">
            <div>
              <label className="block text-[11px] font-extrabold mb-1">اسم المنشأة</label>
              <input value={editName} onChange={(e) => setEditName(e.target.value)} required className="m-input" />
            </div>
            <div>
              <label className="block text-[11px] font-extrabold mb-1">رقم التواصل</label>
              <input value={editPhone} onChange={(e) => setEditPhone(e.target.value)} required className="m-input font-mono" dir="ltr" />
            </div>
            <div>
              <label className="block text-[11px] font-extrabold mb-1">العنوان</label>
              <input value={editAddress} onChange={(e) => setEditAddress(e.target.value)} required className="m-input" />
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="block text-[11px] font-extrabold mb-1">أوقات العمل</label>
                <input value={editHours} onChange={(e) => setEditHours(e.target.value)} className="m-input text-xs" placeholder="09:00 - 23:00" />
              </div>
              <div>
                <label className="block text-[11px] font-extrabold mb-1">الحد الأدنى (₪)</label>
                <input type="number" min="0" value={editMinOrder} onChange={(e) => setEditMinOrder(e.target.value)} className="m-input tabular-nums" />
              </div>
            </div>
            <div>
              <label className="block text-[11px] font-extrabold mb-1">وصف المنشأة</label>
              <textarea rows={3} value={editDesc} onChange={(e) => setEditDesc(e.target.value)} className="m-textarea" />
            </div>
            <button disabled={busy} className="w-full h-11 rounded-xl gold-btn text-sm font-black">
              {busy ? 'جارٍ الحفظ...' : 'حفظ التعديلات'}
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
            <h2 className="text-base font-black">الدعم الفني للتجار</h2>
          </div>
          <div className="m-card space-y-3">
            <input value={ticketSubject} onChange={(e) => setTicketSubject(e.target.value)} required className="m-input" placeholder="موضوع الرسالة" />
            <textarea rows={4} value={ticketMsg} onChange={(e) => setTicketMsg(e.target.value)} required className="m-textarea" placeholder="اكتب تفاصيل استفسارك..." />
            <button disabled={busy} className="w-full h-11 rounded-xl gold-btn text-sm font-black">
              {busy ? 'جارٍ الإرسال...' : 'إرسال للإدارة'}
            </button>
          </div>
        </form>
      )}

      {/* Add / Edit Product Bottom Sheet */}
      {productModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-[#07101D]/72 backdrop-blur-xs flex items-end justify-center"
          onClick={(e) => e.target === e.currentTarget && setProductModalOpen(false)}
        >
          <form
            onSubmit={handleSaveProduct}
            className="w-full max-w-[500px] m-surface rounded-t-[24px] p-5 border-t-2 border-[#D4AF37] space-y-3 max-h-[90vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-black">{editingProduct ? 'تعديل بيانات الصنف' : 'إضافة صنف جديد'}</h3>
              <button type="button" onClick={() => setProductModalOpen(false)} className="w-9 h-9 rounded-xl m-surface-2 border flex items-center justify-center">
                <X className="w-4 h-4" />
              </button>
            </div>

            {renderUploadSlot('صورة الصنف (اختياري)', prodImageUrl, setProdImageUrl)}
            {prodImageUrl && (
              <button type="button" onClick={() => setProdImageUrl('')} className="text-[11px] font-bold text-rose-500">
                إزالة الصورة
              </button>
            )}

            <input value={prodName} onChange={(e) => setProdName(e.target.value)} required className="m-input" placeholder="اسم الصنف أو الوجبة *" />
            <div className="grid grid-cols-2 gap-2.5">
              <input value={prodCat} onChange={(e) => setProdCat(e.target.value)} className="m-input" placeholder="التصنيف" />
              <input type="number" min="0" value={prodPrepTime} onChange={(e) => setProdPrepTime(e.target.value)} className="m-input tabular-nums" placeholder="وقت التحضير (دقيقة)" />
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="block text-[10px] font-extrabold mb-1">السعر الحالي (₪) *</label>
                <input type="number" step="0.01" min="0.5" value={prodPrice} onChange={(e) => setProdPrice(e.target.value)} required className="m-input tabular-nums" placeholder="25.00" />
              </div>
              <div>
                <label className="block text-[10px] font-extrabold mb-1">السعر قبل العرض (اختياري)</label>
                <input type="number" step="0.01" min="0" value={prodOriginalPrice} onChange={(e) => setProdOriginalPrice(e.target.value)} className="m-input tabular-nums" placeholder="32.00" />
              </div>
            </div>
            <textarea rows={2} value={prodDesc} onChange={(e) => setProdDesc(e.target.value)} className="m-textarea" placeholder="وصف مختصر للمكونات أو الحجم..." />
            <label className="flex items-center gap-2 text-xs font-bold cursor-pointer">
              <input type="checkbox" checked={prodAvailable} onChange={(e) => setProdAvailable(e.target.checked)} className="accent-[#D4AF37]" />
              الصنف متاح للطلب حالياً
            </label>
            <button disabled={busy} className="w-full h-12 rounded-xl gold-btn text-sm font-black">
              {busy ? 'جارٍ الحفظ...' : editingProduct ? 'حفظ التعديلات' : 'إضافة الصنف إلى المنيو'}
            </button>
          </form>
        </div>
      )}

      {/* Reject Order Prep Reason Bottom Sheet */}
      {rejectTarget && (
        <div
          className="fixed inset-0 z-50 bg-[#07101D]/72 backdrop-blur-xs flex items-end justify-center"
          onClick={(e) => e.target === e.currentTarget && setRejectTarget(null)}
        >
          <div className="w-full max-w-[500px] m-surface rounded-t-[24px] p-5 border-t-2 border-rose-500 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-black text-rose-600 dark:text-rose-400">رفض تجهيز الطلب {rejectTarget.orderCode}</h3>
              <button onClick={() => setRejectTarget(null)} className="w-9 h-9 rounded-xl m-surface-2 border flex items-center justify-center">
                <X className="w-4 h-4" />
              </button>
            </div>
            <textarea
              rows={3}
              value={rejectReason}
              onChange={(e) => setRejectReason(e.target.value)}
              className="m-textarea"
              placeholder="اكتب سبب الرفض بوضوح (مثال: نفاد الصنف أو ضغط عمل مؤقت)..."
            />
            <button
              disabled={busy || !rejectReason.trim()}
              onClick={() => handlePrepStatus(rejectTarget, 'rejected', rejectReason)}
              className="w-full h-11 rounded-xl bg-rose-600 text-white text-sm font-black disabled:opacity-50"
            >
              تأكيد الرفض وإرسال السبب
            </button>
          </div>
        </div>
      )}

      {/* Dispatch Courier Bottom Sheet */}
      {dispatchOpen && (
        <div
          className="fixed inset-0 z-50 bg-[#07101D]/72 backdrop-blur-xs flex items-end justify-center"
          onClick={(e) => e.target === e.currentTarget && setDispatchOpen(false)}
        >
          <form
            onSubmit={handleDispatchCourier}
            className="w-full max-w-[500px] m-surface rounded-t-[24px] p-5 border-t-2 border-[#D4AF37] space-y-3"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-black">طلب مندوب توصيل فوري</h3>
              <button type="button" onClick={() => setDispatchOpen(false)} className="w-9 h-9 rounded-xl m-surface-2 border flex items-center justify-center">
                <X className="w-4 h-4" />
              </button>
            </div>
            <input value={custDropoff} onChange={(e) => setCustDropoff(e.target.value)} required className="m-input" placeholder="عنوان العميل النهائي" />
            <div>
              <div className="flex justify-between text-[11px] font-extrabold mb-1">
                <span>المسافة التقريبية</span>
                <span className="font-mono text-[#9F7C33] dark:text-[#F5DE8A] tabular-nums">{custDist} كم</span>
              </div>
              <input type="range" min="1" max="20" step="0.5" value={custDist} onChange={(e) => setCustDist(Number(e.target.value))} className="w-full accent-[#D4AF37]" />
            </div>
            <input value={custNotes} onChange={(e) => setCustNotes(e.target.value)} className="m-input" placeholder="تفاصيل الطلب / رقم العميل" />
            <div className="m-gold-soft border border-[#D4AF37]/40 rounded-xl px-3 py-2.5 flex items-center justify-between text-xs font-black">
              <span>رسوم التوصيل المقدرة</span>
              <span className="font-mono tabular-nums">{formatMoney(dispatchEstimate.totalPrice)}</span>
            </div>
            <button disabled={busy} className="w-full h-12 rounded-xl gold-btn text-sm font-black">
              {busy ? 'جارٍ الطلب...' : 'إرسال طلب المندوب الآن'}
            </button>
          </form>
        </div>
      )}

      <OrderTimelineModal
        order={timelineOrder}
        onClose={() => setTimelineOrder(null)}
        adaptive
      />
    </MobileAppShell>
  );
};
