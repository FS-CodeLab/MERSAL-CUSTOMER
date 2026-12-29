import React, { useEffect, useMemo, useState } from 'react';
import {
  collection,
  limit,
  onSnapshot,
  query,
  where,
} from 'firebase/firestore';
import {
  AlertTriangle,
  ArrowLeftRight,
  ArrowRight,
  Bell,
  Bot,
  ChevronLeft,
  Coffee,
  Copy,
  Headphones,
  History,
  Home,
  LayoutGrid,
  MapPin,
  MessageCircle,
  MessageSquare,
  Minus,
  Navigation,
  Package,
  Phone,
  Pill,
  Plus,
  Search,
  ShoppingBag,
  Sparkles,
  Store,
  Trash2,
  Upload,
  User,
  Utensils,
  Wallet as WalletIcon,
  X,
} from 'lucide-react';
import { db, extractFriendlyError } from '../lib/firebase';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import {
  calculateDeliveryPrice,
  formatDateTime,
  formatMoney,
  normalizePalestinianPhoneClient,
  ORDER_TYPE_LABELS,
  PAYMENT_METHOD_LABELS,
} from '../lib/pricing';
import {
  cancelOrderWithPolicy,
  createDeliveryOrder,
  createSupportTicket,
  FREE_CANCEL_STATUSES,
  requestOrderCancellation,
  updateOwnProfile,
  validateCouponByCode,
  verifyCitizenPhoneStatus,
} from '../services/mersalService';
import {
  Coupon,
  Merchant,
  MerchantProduct,
  Order,
  OrderType,
  PaymentMethod,
} from '../types';
import { MobileAppShell, MobileNavItem } from '../components/MobileAppShell';
import { MobileMapModal, SavedPinAddress } from '../components/MobileMapModal';
import { MobileWalletView } from '../components/MobileWalletView';
import { GenericStatusText, OrderStatusText } from '../components/StatusText';
import { OrderTimelineModal } from '../components/OrderTimelineModal';
import { LiveSupportChat } from '../components/LiveSupportChat';
import { MersalAiAssistant } from '../components/MersalAiAssistant';
import { PWAInstallButton } from '../components/PWAInstallButton';
import { RoyalSplashScreen } from '../components/RoyalSplashScreen';
import { ServiceStatusModal } from '../components/ServiceStatusModal';
import { V4OrderTrackingModal } from '../components/V4OrderTrackingModal';
import { googleEarthUrl, resolveZoneCoords } from '../lib/gazaGeo';

type CitizenTab = 'home' | 'orders' | 'wallet' | 'chat' | 'cart' | 'store' | 'parcel' | 'profile' | 'support';

interface CartItem {
  key: string;
  merchantId: string;
  merchantName: string;
  merchantZoneId: string;
  merchantAddress: string;
  productId: string;
  name: string;
  price: number;
  qty: number;
  note: string;
}

const CATEGORIES = [
  { id: 'all', label: 'الكل', icon: LayoutGrid },
  { id: 'restaurant', label: 'مطاعم', icon: Utensils },
  { id: 'store', label: 'متاجر ومخابز', icon: Store },
  { id: 'pharmacy', label: 'صيدليات', icon: Pill },
  { id: 'service', label: 'خدمات وقهوة', icon: Coffee },
  { id: 'parcel', label: 'توصيل خاص', icon: Package },
] as const;

export const CitizenPortal: React.FC = () => {
  const { profile, wallet, settings, zones, authReady } = useAuth();
  const { showToast, confirmAction } = useToast();

  const [tab, setTab] = useState<CitizenTab>('home');
  const [searchQuery, setSearchQuery] = useState('');
  const [catFilter, setCatFilter] = useState<string>('all');
  const [ordersFilter, setOrdersFilter] = useState<'active' | 'done' | 'cancelled'>('active');

  // Real Firestore data
  const [merchants, setMerchants] = useState<Merchant[]>([]);
  const [selectedMerchant, setSelectedMerchant] = useState<Merchant | null>(null);
  const [storeProducts, setStoreProducts] = useState<MerchantProduct[]>([]);
  const [loadingProducts, setLoadingProducts] = useState(false);
  const [orders, setOrders] = useState<Order[]>([]);
  const [timelineOrder, setTimelineOrder] = useState<Order | null>(null);
  const [trackingOrder, setTrackingOrder] = useState<Order | null>(null);
  const [serviceModalDismissed, setServiceModalDismissed] = useState(false);
  const [aiBotOpen, setAiBotOpen] = useState(false);
  const [autoOpenTopup, setAutoOpenTopup] = useState(false);
  const [focusTransfer, setFocusTransfer] = useState(false);

  // Map pin saved per user
  const pinStorageKey = profile?.uid ? `mersal_pin_${profile.uid}` : '';
  const [savedPin, setSavedPin] = useState<SavedPinAddress | null>(null);
  const [mapOpen, setMapOpen] = useState(false);

  // Cart state
  const [cart, setCart] = useState<CartItem[]>([]);
  const [productSheet, setProductSheet] = useState<MerchantProduct | null>(null);
  const [sheetQty, setSheetQty] = useState(1);
  const [sheetNote, setSheetNote] = useState('');

  // Checkout / Parcel state
  const activeZones = useMemo(() => zones.filter((z) => z.isActive), [zones]);
  const [zoneId, setZoneId] = useState(activeZones[0]?.id || 'rimal');
  const [orderType, setOrderType] = useState<OrderType>('parcel');
  const [pickupAddress, setPickupAddress] = useState('');
  const [dropoffAddress, setDropoffAddress] = useState('');
  const [distanceKm, setDistanceKm] = useState(5);
  const [description, setDescription] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('cash');
  const [couponInput, setCouponInput] = useState('');
  const [appliedCoupon, setAppliedCoupon] = useState<Coupon | null>(null);
  const [busy, setBusy] = useState(false);

  // Profile & support
  const [fullName, setFullName] = useState(profile?.fullName || '');
  const [phone, setPhone] = useState(profile?.phone || '');
  const [ticketSubject, setTicketSubject] = useState('');
  const [ticketMsg, setTicketMsg] = useState('');

  // Cancellation request modal (Stage 2+ orders)
  const [cancelReqOrder, setCancelReqOrder] = useState<Order | null>(null);
  const [cancelReqReason, setCancelReqReason] = useState('');
  const [unreadChatCount, setUnreadChatCount] = useState(0);

  // Welcome tour + inline OTP verify modal
  const [showWelcome, setShowWelcome] = useState(() => {
    try {
      return localStorage.getItem('mersal_citizen_tour_done') !== '1';
    } catch {
      return false;
    }
  });
  const [verifyOpen, setVerifyOpen] = useState(false);
  const [verifyPhone, setVerifyPhone] = useState('');
  const [verifyOtpSent, setVerifyOtpSent] = useState(false);
  const [verifyCode, setVerifyCode] = useState('');
  const [verifyBusy, setVerifyBusy] = useState(false);
  const [verifyNotice, setVerifyNotice] = useState('');

  const dismissWelcome = () => {
    setShowWelcome(false);
    try {
      localStorage.setItem('mersal_citizen_tour_done', '1');
    } catch {
      // Ignore storage error
    }
  };

  const handleSendCitizenVerifyOtp = async () => {
    const norm = normalizePalestinianPhoneClient(verifyPhone || profile?.phone || '');
    if (!norm) {
      showToast('أدخل رقم جوال فلسطيني صحيح (059 أو 056).', 'error');
      return;
    }
    setVerifyBusy(true);
    setVerifyNotice('');
    try {
      const res = await fetch('/api/sms/send-otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ phone: norm, purpose: 'verify_phone' }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data?.ok) {
        setVerifyPhone(norm);
        setVerifyOtpSent(true);
        showToast('تم إرسال رمز التحقق إلى هاتفك.', 'success');
      } else {
        setVerifyNotice(
          data?.messageAr ||
            'خدمة إرسال رمز التحقق غير متاحة حالياً. يرجى المحاولة لاحقاً أو التواصل مع الإدارة.',
        );
      }
    } catch {
      setVerifyNotice(
        'خدمة إرسال رمز التحقق غير متاحة حالياً. يرجى المحاولة لاحقاً أو التواصل مع الإدارة.',
      );
    } finally {
      setVerifyBusy(false);
    }
  };

  const handleConfirmCitizenVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile) return;
    const norm = normalizePalestinianPhoneClient(verifyPhone || profile.phone || '');
    if (!norm) return;
    setVerifyBusy(true);
    try {
      const res = await fetch('/api/sms/verify-otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ phone: norm, code: verifyCode.trim(), purpose: 'verify_phone' }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.ok) {
        showToast(data?.messageAr || 'رمز التحقق غير صحيح.', 'error');
        return;
      }
      await verifyCitizenPhoneStatus(profile.uid, norm, profile.zoneId, profile.zoneName);
      setVerifyOpen(false);
      setVerifyOtpSent(false);
      setVerifyCode('');
      showToast('تم توثيق رقم هاتفك بنجاح!', 'success');
    } catch (err) {
      showToast(extractFriendlyError(err), 'error');
    } finally {
      setVerifyBusy(false);
    }
  };

  useEffect(() => {
    if (profile) {
      setFullName(profile.fullName);
      setPhone(profile.phone || '');
    }
  }, [profile]);

  useEffect(() => {
    if (!pinStorageKey) return;
    try {
      const raw = localStorage.getItem(pinStorageKey);
      if (raw) {
        const parsed = JSON.parse(raw) as SavedPinAddress;
        setSavedPin(parsed);
      }
    } catch {
      // Ignore corrupt cached pin
    }
  }, [pinStorageKey]);

  const handleSavePin = (addr: SavedPinAddress) => {
    setSavedPin(addr);
    if (pinStorageKey) {
      try {
        localStorage.setItem(pinStorageKey, JSON.stringify(addr));
      } catch {
        // Ignore storage quota errors
      }
    }
    const label = `${addr.type}${addr.details ? ` — ${addr.details}` : ''} (${addr.lat}, ${addr.lng})`;
    if (!dropoffAddress) setDropoffAddress(label);
    if (typeof addr.distanceKm === 'number' && addr.distanceKm > 0) {
      setDistanceKm(Math.min(25, Math.max(0.5, addr.distanceKm)));
    }
  };

  // Subscribe to approved active merchants
  useEffect(() => {
    if (!authReady) return;
    const unsub = onSnapshot(
      query(collection(db, 'merchants'), limit(100)),
      (snap) => {
        const list = snap.docs
          .map((d) => d.data() as Merchant)
          .filter((m) => m.isApproved && m.isActive);
        setMerchants(list);
      },
      () => {},
    );
    return () => unsub();
  }, [authReady]);

  // Subscribe to citizen's orders
  const uid = profile?.uid;
  useEffect(() => {
    if (!authReady || !uid) return;
    const unsub = onSnapshot(
      query(collection(db, 'orders'), where('citizenId', '==', uid), limit(80)),
      (snap) => {
        setOrders(
          snap.docs
            .map((d) => d.data() as Order)
            .sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
        );
      },
    );
    const unsubChat = onSnapshot(
      query(collection(db, 'support_conversations'), where('userId', '==', uid), limit(30)),
      (snap) => {
        const unread = snap.docs.reduce((sum, d) => sum + Number((d.data() as { unreadByUser?: number }).unreadByUser || 0), 0);
        setUnreadChatCount(unread);
      },
      () => {},
    );
    return () => {
      unsub();
      unsubChat();
    };
  }, [authReady, uid]);

  // Load selected merchant's products
  useEffect(() => {
    if (!selectedMerchant) {
      setStoreProducts([]);
      return;
    }
    setLoadingProducts(true);
    const unsub = onSnapshot(
      query(collection(db, 'merchants', selectedMerchant.id, 'products'), limit(100)),
      (snap) => {
        setStoreProducts(
          snap.docs
            .map((d) => d.data() as MerchantProduct)
            .filter((p) => p.isAvailable),
        );
        setLoadingProducts(false);
      },
      () => setLoadingProducts(false),
    );
    return () => unsub();
  }, [selectedMerchant]);

  const currentZone = useMemo(
    () => activeZones.find((z) => z.id === zoneId) || activeZones[0],
    [activeZones, zoneId],
  );

  const checkoutZone = useMemo(() => {
    if (cart.length > 0) {
      const mZone = activeZones.find((z) => z.id === cart[0].merchantZoneId);
      if (mZone) return mZone;
    }
    return currentZone;
  }, [cart, activeZones, currentZone]);

  const discountForCalc = useMemo(() => {
    if (!appliedCoupon) return 0;
    const base = checkoutZone?.baseFee ?? settings.minDeliveryFee;
    return appliedCoupon.discountType === 'fixed'
      ? appliedCoupon.discountValue
      : (base * appliedCoupon.discountValue) / 100;
  }, [appliedCoupon, checkoutZone, settings.minDeliveryFee]);

  const estimate = useMemo(
    () => calculateDeliveryPrice(checkoutZone, distanceKm, settings, discountForCalc),
    [checkoutZone, distanceKm, settings, discountForCalc],
  );

  const cartItemsCount = useMemo(() => cart.reduce((sum, i) => sum + i.qty, 0), [cart]);
  const cartSubtotal = useMemo(() => cart.reduce((sum, i) => sum + i.price * i.qty, 0), [cart]);

  const filteredMerchants = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return merchants.filter((m) => {
      if (catFilter !== 'all' && catFilter !== 'parcel') {
        if (catFilter === 'pharmacy') {
          const text = `${m.name} ${m.description || ''}`.toLowerCase();
          if (!text.includes('صيدل') && !text.includes('دواء') && m.businessType !== 'service') return false;
        } else if (m.businessType !== catFilter) {
          return false;
        }
      }
      if (!q) return true;
      return `${m.name} ${m.description || ''} ${m.zoneName || ''} ${m.address}`.toLowerCase().includes(q);
    });
  }, [merchants, catFilter, searchQuery]);

  const filteredOrders = useMemo(() => {
    return orders.filter((o) => {
      if (ordersFilter === 'active') return !['completed', 'cancelled'].includes(o.status);
      if (ordersFilter === 'done') return o.status === 'completed';
      return o.status === 'cancelled';
    });
  }, [orders, ordersFilter]);

  const handleApplyCoupon = async () => {
    if (!couponInput.trim()) return;
    const found = await validateCouponByCode(couponInput);
    if (!found) {
      setAppliedCoupon(null);
      showToast('الكوبون غير صالح أو منتهي الصلاحية.', 'error');
    } else {
      setAppliedCoupon(found);
      showToast(`تم تطبيق كوبون الخصم ${found.code}`, 'success');
    }
  };

  const handleAddToCart = () => {
    if (!selectedMerchant || !productSheet) return;
    if (cart.length > 0 && cart[0].merchantId !== selectedMerchant.id) {
      showToast('السلّة تحتوي منتجات من متجر آخر — أفرغها أولاً لإضافة من هذا المتجر.', 'error');
      return;
    }
    const key = `${productSheet.id}_${sheetNote.trim()}`;
    setCart((prev) => {
      const idx = prev.findIndex((i) => i.key === key);
      if (idx >= 0) {
        const copy = [...prev];
        copy[idx] = { ...copy[idx], qty: copy[idx].qty + sheetQty };
        return copy;
      }
      return [
        ...prev,
        {
          key,
          merchantId: selectedMerchant.id,
          merchantName: selectedMerchant.name,
          merchantZoneId: selectedMerchant.zoneId,
          merchantAddress: selectedMerchant.address || selectedMerchant.zoneName || 'غزة',
          productId: productSheet.id,
          name: productSheet.name,
          price: productSheet.price,
          qty: sheetQty,
          note: sheetNote.trim(),
        },
      ];
    });
    setProductSheet(null);
    setSheetQty(1);
    setSheetNote('');
    showToast('تمت الإضافة إلى السلّة.', 'success');
  };

  const updateCartQty = (key: string, delta: number) => {
    setCart((prev) =>
      prev
        .map((i) => (i.key === key ? { ...i, qty: i.qty + delta } : i))
        .filter((i) => i.qty > 0),
    );
  };

  const handleCheckoutCart = async () => {
    if (!profile || !checkoutZone || cart.length === 0) return;
    if (!savedPin) {
      showToast('يرجى تثبيت موقع التوصيل على الخريطة أولاً.', 'error');
      setMapOpen(true);
      return;
    }
    if (paymentMethod === 'wallet' && (wallet?.balance ?? 0) < estimate.totalPrice) {
      showToast('رصيد المحفظة غير كافٍ لسداد رسوم التوصيل.', 'error');
      return;
    }
    const dropLabel = `${savedPin.type}${savedPin.details ? ` — ${savedPin.details}` : ''} (${savedPin.lat}, ${savedPin.lng})`;
    const itemsText = cart
      .map((i) => `${i.name} × ${i.qty}${i.note ? ` (${i.note})` : ''}`)
      .join(' | ');
    const fullDesc = `قيمة المنتجات: ${formatMoney(cartSubtotal)} | الأصناف: ${itemsText}`;

    const pickupPt = resolveZoneCoords(cart[0].merchantZoneId, cart[0].merchantAddress);
    const dropLatNum = Number(savedPin.lat);
    const dropLngNum = Number(savedPin.lng);

    setBusy(true);
    try {
      const created = await createDeliveryOrder({
        profile,
        zone: checkoutZone,
        settings,
        orderType: 'food',
        pickupAddress: `${cart[0].merchantName} — ${cart[0].merchantAddress}`,
        dropoffAddress: dropLabel,
        pickupLat: pickupPt.lat,
        pickupLng: pickupPt.lng,
        ...(!Number.isNaN(dropLatNum) && !Number.isNaN(dropLngNum)
          ? { dropoffLat: dropLatNum, dropoffLng: dropLngNum }
          : {}),
        distanceKm,
        description: fullDesc,
        paymentMethod,
        walletId: profile.uid,
        couponCode: appliedCoupon?.code,
        discountAmount: discountForCalc,
        merchantId: cart[0].merchantId,
        merchantName: cart[0].merchantName,
        productsSubtotal: cartSubtotal,
      });
      setCart([]);
      setAppliedCoupon(null);
      setCouponInput('');
      setTab('orders');
      setOrdersFilter('active');
      showToast(`تم إرسال طلبك بنجاح · رقم ${created.orderCode}`, 'success');
    } catch (err) {
      showToast(extractFriendlyError(err), 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleCreateParcelOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile || !currentZone) return;
    const finalDrop = dropoffAddress.trim() || (savedPin ? `${savedPin.type}${savedPin.details ? ` — ${savedPin.details}` : ''} (${savedPin.lat}, ${savedPin.lng})` : '');
    if (!pickupAddress.trim() || !finalDrop) {
      showToast('يرجى إدخال عنوان الاستلام وتثبيت أو إدخال عنوان التسليم.', 'error');
      return;
    }
    if (paymentMethod === 'wallet' && (wallet?.balance ?? 0) < estimate.totalPrice) {
      showToast('رصيد المحفظة غير كافٍ لسداد قيمة التوصيل.', 'error');
      return;
    }
    const pickupPt = resolveZoneCoords(currentZone.id, currentZone.nameAr);
    const dropLatNum = savedPin ? Number(savedPin.lat) : NaN;
    const dropLngNum = savedPin ? Number(savedPin.lng) : NaN;
    setBusy(true);
    try {
      const created = await createDeliveryOrder({
        profile,
        zone: currentZone,
        settings,
        orderType,
        pickupAddress,
        dropoffAddress: finalDrop,
        pickupLat: pickupPt.lat,
        pickupLng: pickupPt.lng,
        ...(!Number.isNaN(dropLatNum) && !Number.isNaN(dropLngNum)
          ? { dropoffLat: dropLatNum, dropoffLng: dropLngNum }
          : {}),
        distanceKm,
        description,
        paymentMethod,
        walletId: profile.uid,
        couponCode: appliedCoupon?.code,
        discountAmount: discountForCalc,
      });
      setPickupAddress('');
      setDescription('');
      setAppliedCoupon(null);
      setCouponInput('');
      setTab('orders');
      setOrdersFilter('active');
      showToast(`تم إنشاء الطلب بنجاح · ${created.orderCode}`, 'success');
    } catch (err) {
      showToast(extractFriendlyError(err), 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleCancelOrder = async (order: Order) => {
    if (!profile) return;
    const isWalletPaid = order.paymentMethod === 'wallet' && order.paymentStatus === 'paid';
    const ok = await confirmAction({
      title: `إلغاء الطلب ${order.orderCode} مجاناً`,
      description: isWalletPaid
        ? `سيُُلغى الطلب مجاناً وتُعاد قيمة ${formatMoney(order.totalPrice)} تلقائياً إلى محفظتك فوراً.`
        : 'هل أنت متأكد من إلغاء الطلب مجاناً قبل قبوله من الكابتن؟',
      confirmText: 'تأكيد الإلغاء المجاني',
      danger: true,
    });
    if (!ok) return;
    try {
      const res = await cancelOrderWithPolicy({
        order,
        actor: profile,
        reason: 'إلغاء مجاني من المواطن قبل قبول الطلب.',
      });
      showToast(
        res.refunded
          ? `تم إلغاء الطلب واسترداد ${formatMoney(res.refundAmount)} إلى محفظتك تلقائياً.`
          : 'تم إلغاء الطلب مجاناً بنجاح.',
        'success',
      );
    } catch (err) {
      showToast(extractFriendlyError(err), 'error');
    }
  };

  const handleSubmitCancelRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile || !cancelReqOrder) return;
    setBusy(true);
    try {
      await requestOrderCancellation({
        order: cancelReqOrder,
        actor: profile,
        reason: cancelReqReason,
      });
      setCancelReqOrder(null);
      setCancelReqReason('');
      showToast('تم إرسال طلب الإلغاء والمراجعة لإدارة مِرسال.', 'success');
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
      showToast('تم تحديث بيانات حسابك بنجاح.', 'success');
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
      await createSupportTicket(profile, ticketSubject, ticketMsg, 'order');
      setTicketSubject('');
      setTicketMsg('');
      showToast('تم إرسال رسالتك إلى فريق الدعم.', 'success');
    } catch (err) {
      showToast(extractFriendlyError(err), 'error');
    } finally {
      setBusy(false);
    }
  };

  const navItems: MobileNavItem[] = [
    { id: 'home', label: 'الرئيسية', icon: Home },
    { id: 'orders', label: 'طلباتي', icon: Package, badge: orders.filter((o) => !['completed', 'cancelled'].includes(o.status)).length },
    { id: 'wallet', label: 'المحفظة', icon: WalletIcon },
    { id: 'chat', label: 'المحادثات', icon: MessageSquare, badge: unreadChatCount },
    { id: 'profile', label: 'حسابي', icon: User },
  ];

  const activeBottomTab = ['home', 'orders', 'wallet', 'chat', 'profile'].includes(tab) ? tab : 'home';
  const whatsappDigits = (settings.supportWhatsapp || '').replace(/[^\d]/g, '');

  const topCenterNode = (
    <button
      onClick={() => setMapOpen(true)}
      className="w-full h-10 px-3 rounded-xl m-surface-2 border flex items-center justify-center gap-1.5 text-xs font-extrabold truncate hover:opacity-90"
    >
      <MapPin className="w-3.5 h-3.5 text-[#D4AF37] shrink-0" />
      <span className="truncate">
        {savedPin ? `التوصيل إلى: ${savedPin.type}` : 'ثبّت موقع التوصيل على الخريطة'}
      </span>
    </button>
  );

  return (
    <MobileAppShell
      portalLabel="تطبيق المواطن"
      topCenterNode={topCenterNode}
      topActionIcon={ShoppingBag}
      topActionBadge={cartItemsCount}
      topActionLabel="السلّة"
      onTopAction={() => setTab('cart')}
      navItems={navItems}
      activeTab={activeBottomTab}
      onTabChange={(id) => setTab(id as CitizenTab)}
      drawerExtras={
        <>
          <button
            onClick={() => setTab('parcel')}
            className="w-full flex items-center justify-between px-4.5 py-3.5 hover:bg-[var(--m-surface-2)]"
          >
            <span className="flex items-center gap-3">
              <Package className="w-4 h-4 text-[#D4AF37]" />
              طلب توصيل خاص / طرد
            </span>
            <ChevronLeft className="w-4 h-4 m-muted" />
          </button>
          <button
            onClick={() => setTab('profile')}
            className="w-full flex items-center justify-between px-4.5 py-3.5 hover:bg-[var(--m-surface-2)]"
          >
            <span className="flex items-center gap-3">
              <User className="w-4 h-4 text-[#D4AF37]" />
              بيانات حسابي
            </span>
            <ChevronLeft className="w-4 h-4 m-muted" />
          </button>
          <button
            onClick={() => setTab('support')}
            className="w-full flex items-center justify-between px-4.5 py-3.5 hover:bg-[var(--m-surface-2)]"
          >
            <span className="flex items-center gap-3">
              <Headphones className="w-4 h-4 text-[#D4AF37]" />
              الدعم والشكاوى
            </span>
            <ChevronLeft className="w-4 h-4 m-muted" />
          </button>
        </>
      }
    >
      {/* HOME SCREEN */}
      {tab === 'home' && (
        <div className="space-y-3.5">
          <div className="flex items-center justify-between gap-2 px-0.5">
            <div className="min-w-0">
              <p className="text-xs font-bold m-muted">أهلاً بك في مِرسال</p>
              <h1 className="text-lg font-black truncate">{profile?.fullName || 'مستخدم مِرسال'}</h1>
            </div>
            <button
              onClick={() => setTab('parcel')}
              className="px-3.5 h-9 rounded-xl gold-btn text-xs font-black inline-flex items-center gap-1.5 shrink-0"
            >
              <Package className="w-3.5 h-3.5" />
              طرد خاص
            </button>
          </div>

          {profile?.verificationStatus === 'unverified' && (
            <div className="m-card border-2 border-amber-400/50 bg-amber-500/10 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <AlertTriangle className="w-4 h-4 text-amber-500 shrink-0" />
                <p className="text-xs font-black text-amber-700 dark:text-amber-200">
                  غير موثق – تحقق الهاتف مطلوب لتأمين حسابك وطلباتك.
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setVerifyPhone(profile.phone || '');
                  setVerifyNotice('');
                  setVerifyOtpSent(false);
                  setVerifyOpen(true);
                }}
                className="px-3 h-8 rounded-xl gold-btn text-[11px] font-black shrink-0"
              >
                توثيق رقم الهاتف
              </button>
            </div>
          )}

          {showWelcome && (
            <div className="m-card border border-[#D4AF37]/40 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-black text-[#9F7C33] dark:text-[#F5DE8A] flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5" /> جولة سريعة في تطبيق مِرسال
                </p>
                <button type="button" onClick={dismissWelcome} className="text-[11px] m-muted font-bold hover:underline">
                  إخفاء
                </button>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px] font-bold">
                <div className="rounded-xl m-surface-2 p-2">1. اطلب طعام أو طرد خاص</div>
                <div className="rounded-xl m-surface-2 p-2">2. ثبّت موقعك على خريطة غزة</div>
                <div className="rounded-xl m-surface-2 p-2">3. محفظة مواطن للدفع الفوري</div>
                <div className="rounded-xl m-surface-2 p-2">4. محادثة دعم مباشر لحظية</div>
              </div>
              <div className="flex items-center justify-between gap-2">
                <PWAInstallButton />
                <button type="button" onClick={dismissWelcome} className="px-3 h-8 rounded-xl navy-btn text-[11px] font-black">
                  فهمت، ابدأ الآن
                </button>
              </div>
            </div>
          )}

          {/* Royal Promo Banner */}
          <div className="m-promo-banner">
            <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-white/12 text-[11px] font-extrabold text-[#F5DE8A]">
              <Sparkles className="w-3 h-3" />
              عرض مِرسال الترحيبي
            </div>
            <h2 className="mt-2.5 text-xl font-black leading-snug">
              توصيل سريع داخل غزة يبدأ من{' '}
              <span className="text-[#F5DE8A] tabular-nums">{formatMoney(settings.minDeliveryFee)}</span>
            </h2>
            <p className="mt-1 text-xs text-slate-200 leading-relaxed">
              اختر من المتاجر والمطاعم المعتمدة أو اطلب مندوباً فورياً لنقل الطرود والمستندات.
            </p>
            <div className="mt-3 flex items-center gap-2">
              <button
                onClick={() => {
                  navigator.clipboard?.writeText('MERSAL50').catch(() => {});
                  setCouponInput('MERSAL50');
                  showToast('تم نسخ الكود الترويجي MERSAL50 — يمكنك تجربته عند توفره.', 'info');
                }}
                className="px-3 py-1.5 rounded-xl bg-white/12 border border-[#D4AF37]/50 text-[#F5DE8A] text-[11px] font-black inline-flex items-center gap-1.5"
              >
                <Copy className="w-3 h-3" />
                نسخ كود MERSAL50
              </button>
              <button
                onClick={() => setMapOpen(true)}
                className="px-3 py-1.5 rounded-xl bg-[#D4AF37] text-[#0B192C] text-[11px] font-black inline-flex items-center gap-1"
              >
                <MapPin className="w-3 h-3" />
                {savedPin ? 'تعديل الموقع' : 'ثبّت موقعك'}
              </button>
            </div>
          </div>

          {/* Standalone Quick Services Grid (Clean, Non-Overlapping, V8-Compliant: No Citizen Withdraw) */}
          <div className="space-y-2">
            <div className="flex items-center justify-between px-0.5">
              <h3 className="text-sm font-black">خدمات مِرسال السريعة</h3>
              <span className="text-[11px] font-bold m-muted">وصول مباشر</span>
            </div>
            <div className="grid grid-cols-3 sm:grid-cols-4 gap-2">
              {[
                {
                  id: 'new_order',
                  label: 'طلب جديد',
                  icon: Plus,
                  tone: 'bg-[#c2410c] text-white border-[#c2410c]',
                  onClick: () => setTab('parcel'),
                },
                {
                  id: 'track',
                  label: 'تتبّع الطلب',
                  icon: Navigation,
                  tone: 'm-surface border-[#D4AF37]/45',
                  onClick: () => {
                    const active = orders.find((o) => !['completed', 'cancelled'].includes(o.status));
                    if (active) setTrackingOrder(active);
                    else {
                      setOrdersFilter('active');
                      setTab('orders');
                    }
                  },
                },
                {
                  id: 'bot',
                  label: 'مساعد مِرسال',
                  icon: Bot,
                  tone: 'bg-[#0F223D] text-[#F5DE8A] border-[#D4AF37]/50',
                  onClick: () => setAiBotOpen(true),
                },
                {
                  id: 'admin_chat',
                  label: 'محادثة الإدارة',
                  icon: MessageSquare,
                  tone: 'm-surface border-[var(--m-border)]',
                  onClick: () => setTab('chat'),
                },
                {
                  id: 'past_orders',
                  label: 'طلباتي السابقة',
                  icon: History,
                  tone: 'm-surface border-[var(--m-border)]',
                  onClick: () => {
                    setOrdersFilter('done');
                    setTab('orders');
                  },
                },
                {
                  id: 'wallet',
                  label: 'محفظتي',
                  icon: WalletIcon,
                  tone: 'm-surface border-[var(--m-border)]',
                  onClick: () => setTab('wallet'),
                },
                {
                  id: 'deposit',
                  label: 'الإيداع والشحن',
                  icon: Upload,
                  tone: 'm-surface border-emerald-500/35',
                  onClick: () => {
                    setAutoOpenTopup(true);
                    setTab('wallet');
                  },
                },
                {
                  id: 'transfer',
                  label: 'التحويل الداخلي',
                  icon: ArrowLeftRight,
                  tone: 'm-surface border-[var(--m-border)]',
                  onClick: () => {
                    setFocusTransfer(true);
                    setTab('wallet');
                  },
                },
                {
                  id: 'profile',
                  label: 'الملف الشخصي',
                  icon: User,
                  tone: 'm-surface border-[var(--m-border)]',
                  onClick: () => setTab('profile'),
                },
                {
                  id: 'support',
                  label: 'الدعم والمساعدة',
                  icon: Headphones,
                  tone: 'm-surface border-[var(--m-border)]',
                  onClick: () => setTab('support'),
                },
                {
                  id: 'notifications',
                  label: 'الإشعارات',
                  icon: Bell,
                  tone: 'm-surface border-[var(--m-border)]',
                  onClick: () => {
                    setOrdersFilter('active');
                    setTab('orders');
                  },
                },
              ].map((svc) => {
                const Icon = svc.icon;
                return (
                  <button
                    key={svc.id}
                    type="button"
                    onClick={svc.onClick}
                    className={`rounded-2xl border p-2.5 flex flex-col items-center justify-center gap-1.5 text-center transition-transform active:scale-95 hover:opacity-95 ${svc.tone}`}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <span className="text-[10.5px] font-black leading-tight">{svc.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Search Input */}
          <div className="relative">
            <Search className="w-4 h-4 m-muted absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="m-input pr-10"
              placeholder="ابحث عن مطعم، متجر، أو منطقة في غزة..."
            />
          </div>

          {/* "اختر على مزاجك" 3x2 Category Grid */}
          <div className="space-y-2">
            <div className="flex items-center justify-between px-0.5">
              <h3 className="text-sm font-black">اختر على مزاجك</h3>
              <span className="text-[11px] font-bold m-muted">{activeZones.length} منطقة مخدومة</span>
            </div>
            <div className="grid grid-cols-3 gap-2">
              {CATEGORIES.map((c) => {
                const Icon = c.icon;
                const active = catFilter === c.id;
                return (
                  <button
                    key={c.id}
                    onClick={() => {
                      if (c.id === 'parcel') {
                        setTab('parcel');
                      } else {
                        setCatFilter(c.id);
                      }
                    }}
                    className={`rounded-2xl p-3 border text-center flex flex-col items-center gap-1.5 transition-all ${
                      active
                        ? 'bg-[#0B192C] text-[#F5DE8A] border-[#D4AF37]'
                        : 'm-surface hover:border-[#D4AF37]/60'
                    }`}
                  >
                    <div
                      className={`w-9 h-9 rounded-xl flex items-center justify-center ${
                        active ? 'bg-[#D4AF37]/20 text-[#F5DE8A]' : 'm-gold-soft text-[#9F7C33] dark:text-[#F5DE8A]'
                      }`}
                    >
                      <Icon className="w-4.5 h-4.5" />
                    </div>
                    <span className="text-[11px] font-extrabold leading-tight">{c.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Direct Parcel CTA Card */}
          <button
            onClick={() => setTab('parcel')}
            className="w-full m-card text-right flex items-center justify-between gap-3 border-[#D4AF37]/45 hover:opacity-95"
          >
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-[#0B192C] to-[#1C3B63] border border-[#D4AF37] flex items-center justify-center shrink-0">
                <Package className="w-5 h-5 text-[#F5DE8A]" />
              </div>
              <div className="min-w-0">
                <p className="text-sm font-black">طلب توصيل خاص / طرد فوري</p>
                <p className="text-xs m-muted truncate">
                  أرسل طرداً أو مستنداً أو طلبية من أي مكان في غزة
                </p>
              </div>
            </div>
            <ChevronLeft className="w-5 h-5 text-[#D4AF37] shrink-0" />
          </button>

          {/* Approved Merchants List from Firestore */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between px-0.5">
              <h3 className="text-sm font-black">المتاجر والمطاعم المعتمدة</h3>
              <span className="text-[11px] font-bold m-muted tabular-nums">{filteredMerchants.length} متجر</span>
            </div>

            {filteredMerchants.length === 0 ? (
              <div className="m-card text-center py-6 space-y-2">
                <Store className="w-8 h-8 mx-auto text-[#D4AF37]" />
                <p className="text-sm font-black">لا توجد متاجر مطابقة حالياً</p>
                <p className="text-xs m-muted leading-relaxed">
                  يمكنك استخدام خدمة «طلب توصيل خاص / طرد» الآن وسيتم إسناد أقرب كابتن لك مباشرة.
                </p>
                <button
                  onClick={() => setTab('parcel')}
                  className="mt-1 px-4 h-10 rounded-xl gold-btn text-xs font-black"
                >
                  اطلب مندوب توصيل خاص
                </button>
              </div>
            ) : (
              filteredMerchants.map((m) => (
                <button
                  key={m.id}
                  onClick={() => {
                    setSelectedMerchant(m);
                    setTab('store');
                  }}
                  className="w-full m-card text-right flex items-center justify-between gap-3 hover:border-[#D4AF37]/60 transition-colors"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    {m.logoUrl ? (
                      <img src={m.logoUrl} alt={m.name} className="w-13 h-13 rounded-2xl object-cover border border-[#D4AF37]/60 shrink-0" />
                    ) : (
                      <div className="w-13 h-13 rounded-2xl bg-gradient-to-br from-[#0B192C] to-[#1B365D] border border-[#D4AF37]/50 flex items-center justify-center shrink-0">
                        {m.businessType === 'restaurant' ? (
                          <Utensils className="w-5.5 h-5.5 text-[#F5DE8A]" />
                        ) : (
                          <Store className="w-5.5 h-5.5 text-[#F5DE8A]" />
                        )}
                      </div>
                    )}
                    <div className="min-w-0">
                      <p className="text-sm font-black truncate">{m.name}</p>
                      <p className="text-[11px] m-muted truncate">
                        {m.zoneName || m.address} · {m.businessType === 'restaurant' ? 'مطعم' : m.businessType === 'store' ? 'متجر' : 'خدمات'}
                      </p>
                      {m.description && (
                        <p className="text-[11px] m-muted truncate mt-0.5">{m.description}</p>
                      )}
                    </div>
                  </div>
                  <div className="flex flex-col items-end gap-1 shrink-0">
                    <span className="text-[10px] font-black px-2 py-0.5 rounded-full bg-emerald-500/12 text-emerald-700 dark:text-emerald-400">
                      مفتوح
                    </span>
                    <ChevronLeft className="w-4 h-4 m-muted" />
                  </div>
                </button>
              ))
            )}
          </div>
        </div>
      )}

      {/* STORE DETAIL SCREEN */}
      {tab === 'store' && selectedMerchant && (
        <div className="space-y-3.5">
          <button
            onClick={() => setTab('home')}
            className="inline-flex items-center gap-1.5 text-xs font-extrabold m-muted hover:opacity-80"
          >
            <ArrowRight className="w-4 h-4" />
            العودة للرئيسية
          </button>

          <div className="m-promo-banner space-y-2">
            <div className="flex items-center gap-3">
              {selectedMerchant.logoUrl && (
                <img src={selectedMerchant.logoUrl} alt={selectedMerchant.name} className="w-13 h-13 rounded-2xl object-cover border border-[#D4AF37] shrink-0" />
              )}
              <div className="min-w-0">
                <p className="text-[11px] font-extrabold text-[#F5DE8A]">
                  {selectedMerchant.businessType === 'restaurant' ? 'مطعم معتمد' : 'متجر معتمد'} · {selectedMerchant.zoneName || selectedMerchant.address}
                </p>
                <h2 className="mt-0.5 text-xl font-black truncate">{selectedMerchant.name}</h2>
              </div>
            </div>
            {selectedMerchant.description && (
              <p className="text-xs text-slate-200">{selectedMerchant.description}</p>
            )}
            <div className="flex flex-wrap items-center gap-3 text-[11px] text-[#F5DE8A]">
              <span className="font-mono" dir="ltr">{selectedMerchant.phone}</span>
              {selectedMerchant.workingHours && <span>الدوام: {selectedMerchant.workingHours}</span>}
              {Boolean(selectedMerchant.minOrderAmount && selectedMerchant.minOrderAmount > 0) && (
                <span>الحد الأدنى: {formatMoney(selectedMerchant.minOrderAmount || 0)}</span>
              )}
            </div>
          </div>

          <div className="space-y-2.5">
            <h3 className="text-sm font-black px-0.5">القائمة والمنتجات المتاحة</h3>
            {loadingProducts ? (
              <div className="m-card text-center py-8 text-xs m-muted">جارٍ تحميل القائمة...</div>
            ) : storeProducts.length === 0 ? (
              <div className="m-card text-center py-8 space-y-2">
                <p className="text-sm font-black">لا توجد أصناف منشورة بعد</p>
                <p className="text-xs m-muted">يمكنك إرسال طلب توصيل خاص لطلب ما تحتاجه من هذا المتجر.</p>
                <button
                  onClick={() => {
                    setPickupAddress(`${selectedMerchant.name} — ${selectedMerchant.address}`);
                    setZoneId(selectedMerchant.zoneId);
                    setOrderType('food');
                    setTab('parcel');
                  }}
                  className="px-4 h-10 rounded-xl gold-btn text-xs font-black"
                >
                  اطلب من هذا المتجر كطلب خاص
                </button>
              </div>
            ) : (
              storeProducts.map((p) => (
                <div key={p.id} className="m-card flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5 min-w-0">
                    {p.imageUrl && (
                      <img src={p.imageUrl} alt={p.name} className="w-14 h-14 rounded-xl object-cover border border-[#D4AF37]/40 shrink-0" />
                    )}
                    <div className="min-w-0">
                      <p className="text-sm font-black truncate">{p.name}</p>
                      <p className="text-[11px] m-muted">
                        {p.category}{p.prepTimeMin ? ` · ${p.prepTimeMin} د` : ''}
                      </p>
                      {p.description && <p className="text-xs m-muted mt-0.5 line-clamp-2">{p.description}</p>}
                      <div className="mt-1 flex items-center gap-2">
                        <p className="text-sm font-black text-[#9F7C33] dark:text-[#F5DE8A] tabular-nums">
                          {formatMoney(p.price)}
                        </p>
                        {p.originalPrice && p.originalPrice > p.price && (
                          <p className="text-xs line-through m-muted tabular-nums">
                            {formatMoney(p.originalPrice)}
                          </p>
                        )}
                      </div>
                    </div>
                  </div>
                  <button
                    onClick={() => {
                      setProductSheet(p);
                      setSheetQty(1);
                      setSheetNote('');
                    }}
                    className="h-10 px-3.5 rounded-xl navy-btn text-xs font-black inline-flex items-center gap-1 shrink-0"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    إضافة
                  </button>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* DIRECT PARCEL / CUSTOM DELIVERY SCREEN */}
      {tab === 'parcel' && (
        <form onSubmit={handleCreateParcelOrder} className="space-y-3.5">
          <div className="flex items-center justify-between">
            <button
              type="button"
              onClick={() => setTab('home')}
              className="inline-flex items-center gap-1.5 text-xs font-extrabold m-muted"
            >
              <ArrowRight className="w-4 h-4" />
              رجوع
            </button>
            <h2 className="text-base font-black">طلب توصيل خاص / طرد</h2>
          </div>

          <div className="m-card space-y-3">
            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="block text-[11px] font-extrabold mb-1">المنطقة</label>
                <select value={zoneId} onChange={(e) => setZoneId(e.target.value)} className="m-input">
                  {activeZones.map((z) => (
                    <option key={z.id} value={z.id}>{z.nameAr}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-extrabold mb-1">نوع الطلب</label>
                <select value={orderType} onChange={(e) => setOrderType(e.target.value as OrderType)} className="m-input">
                  {(Object.keys(ORDER_TYPE_LABELS) as OrderType[])
                    .filter((k) => k !== 'merchant_dispatch')
                    .map((k) => (
                      <option key={k} value={k}>{ORDER_TYPE_LABELS[k]}</option>
                    ))}
                </select>
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-extrabold mb-1">عنوان الاستلام</label>
              <input
                value={pickupAddress}
                onChange={(e) => setPickupAddress(e.target.value)}
                required
                className="m-input"
                placeholder="مثال: الرمال - برج الوحدة - الطابق الأرضي"
              />
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="text-[11px] font-extrabold">عنوان التسليم</label>
                <button
                  type="button"
                  onClick={() => setMapOpen(true)}
                  className="text-[11px] font-black text-[#9F7C33] dark:text-[#F5DE8A] inline-flex items-center gap-1"
                >
                  <MapPin className="w-3 h-3" />
                  تثبيت على الخريطة
                </button>
              </div>
              <input
                value={dropoffAddress}
                onChange={(e) => setDropoffAddress(e.target.value)}
                required
                className="m-input"
                placeholder="مثال: تل الهوى - شارع الجامعة"
              />
            </div>

            <div>
              <div className="flex items-center justify-between text-[11px] font-extrabold mb-1">
                <span>المسافة التقديرية</span>
                <span className="font-mono text-[#9F7C33] dark:text-[#F5DE8A] tabular-nums">{distanceKm} كم</span>
              </div>
              <input
                type="range"
                min="1"
                max="25"
                step="0.5"
                value={distanceKm}
                onChange={(e) => setDistanceKm(Number(e.target.value))}
                className="w-full accent-[#D4AF37]"
              />
            </div>

            <div>
              <label className="block text-[11px] font-extrabold mb-1">تفاصيل الطلب / ملاحظات الكابتن</label>
              <textarea
                rows={2}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                className="m-textarea"
                placeholder="وصف الطرد أو رقم المستلم البديل..."
              />
            </div>

            <div className="flex gap-2">
              <input
                value={couponInput}
                onChange={(e) => setCouponInput(e.target.value.toUpperCase())}
                className="m-input font-mono flex-1"
                dir="ltr"
                placeholder="كود الخصم"
              />
              <button
                type="button"
                onClick={handleApplyCoupon}
                className="px-4 rounded-xl navy-btn text-xs font-black"
              >
                تطبيق
              </button>
            </div>

            <div>
              <label className="block text-[11px] font-extrabold mb-1">طريقة الدفع</label>
              <select
                value={paymentMethod}
                onChange={(e) => setPaymentMethod(e.target.value as PaymentMethod)}
                className="m-input"
              >
                {settings.cashEnabled && <option value="cash">{PAYMENT_METHOD_LABELS.cash}</option>}
                <option value="wallet">محفظة مِرسال ({formatMoney(wallet?.balance ?? 0)})</option>
                {settings.bankTransferEnabled && <option value="bank_transfer">{PAYMENT_METHOD_LABELS.bank_transfer}</option>}
              </select>
            </div>
          </div>

          {/* Live Price Breakdown */}
          <div className="m-promo-banner space-y-1.5 text-xs">
            <div className="flex justify-between">
              <span className="text-slate-200">رسوم المنطقة الأساسية</span>
              <span className="font-mono font-bold tabular-nums">{formatMoney(estimate.baseFee)}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-200">مسافة إضافية ({estimate.extraKm} كم)</span>
              <span className="font-mono font-bold tabular-nums">{formatMoney(estimate.extraDistanceFee)}</span>
            </div>
            {estimate.discountAmount > 0 && (
              <div className="flex justify-between text-emerald-300">
                <span>خصم الكوبون</span>
                <span className="font-mono font-bold tabular-nums">-{formatMoney(estimate.discountAmount)}</span>
              </div>
            )}
            <div className="flex justify-between text-base font-black pt-2 border-t border-white/15">
              <span>إجمالي التوصيل</span>
              <span className="text-[#F5DE8A] font-mono tabular-nums">{formatMoney(estimate.totalPrice)}</span>
            </div>
          </div>

          <button
            type="submit"
            disabled={busy}
            className="w-full h-12 rounded-xl gold-btn text-sm font-black disabled:opacity-50"
          >
            {busy ? 'جارٍ إرسال الطلب...' : 'تأكيد وإرسال الطلب'}
          </button>
        </form>
      )}

      {/* CART SCREEN */}
      {tab === 'cart' && (
        <div className="space-y-3.5">
          <div className="flex items-center justify-between px-0.5">
            <h2 className="text-base font-black">سلّة المشتريات</h2>
            {cart.length > 0 && (
              <button
                onClick={() => setCart([])}
                className="text-xs font-bold text-rose-500 inline-flex items-center gap-1"
              >
                <Trash2 className="w-3.5 h-3.5" />
                إفراغ
              </button>
            )}
          </div>

          {cart.length === 0 ? (
            <div className="m-card text-center py-10 space-y-2.5">
              <ShoppingBag className="w-10 h-10 mx-auto text-[#D4AF37]" />
              <p className="text-sm font-black">سلّتك فارغة حالياً</p>
              <p className="text-xs m-muted">تصفح المتاجر المعتمدة أو اطلب توصيل طرد خاص مباشرة.</p>
              <div className="flex justify-center gap-2 pt-1">
                <button onClick={() => setTab('home')} className="px-4 h-10 rounded-xl navy-btn text-xs font-black">
                  تصفح المتاجر
                </button>
                <button onClick={() => setTab('parcel')} className="px-4 h-10 rounded-xl gold-btn text-xs font-black">
                  توصيل خاص
                </button>
              </div>
            </div>
          ) : (
            <>
              <div className="m-card space-y-3">
                <p className="text-xs font-black text-[#9F7C33] dark:text-[#F5DE8A] flex items-center gap-1.5">
                  <Store className="w-3.5 h-3.5" />
                  {cart[0].merchantName}
                </p>
                {cart.map((item) => (
                  <div
                    key={item.key}
                    className="flex items-center justify-between gap-2 pb-2.5 border-b border-[var(--m-border)] last:border-0 last:pb-0"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-black truncate">{item.name}</p>
                      {item.note && <p className="text-[11px] m-muted truncate">ملاحظة: {item.note}</p>}
                      <p className="text-xs font-bold text-[#9F7C33] dark:text-[#F5DE8A] tabular-nums">
                        {formatMoney(item.price * item.qty)}
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        onClick={() => updateCartQty(item.key, -1)}
                        className="w-8 h-8 rounded-lg m-surface-2 border flex items-center justify-center"
                      >
                        <Minus className="w-3.5 h-3.5" />
                      </button>
                      <span className="text-xs font-black w-5 text-center tabular-nums">{item.qty}</span>
                      <button
                        onClick={() => updateCartQty(item.key, 1)}
                        className="w-8 h-8 rounded-lg m-surface-2 border flex items-center justify-center"
                      >
                        <Plus className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>

              <div className="m-card space-y-3">
                <button
                  type="button"
                  onClick={() => setMapOpen(true)}
                  className={`w-full p-3 rounded-xl border text-right flex items-center justify-between gap-2 ${
                    savedPin ? 'm-gold-soft border-[#D4AF37]/60' : 'border-rose-500/40 bg-rose-500/5'
                  }`}
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <MapPin className="w-4 h-4 text-[#D4AF37] shrink-0" />
                    <span className="text-xs font-extrabold truncate">
                      {savedPin
                        ? `${savedPin.type}${savedPin.details ? ` — ${savedPin.details}` : ''}`
                        : 'مطلوب: ثبّت عنوان التوصيل على الخريطة'}
                    </span>
                  </div>
                  <span className="text-[11px] font-black text-[#9F7C33] dark:text-[#F5DE8A] shrink-0">
                    {savedPin ? 'تعديل' : 'تثبيت'}
                  </span>
                </button>

                <div className="flex gap-2">
                  <input
                    value={couponInput}
                    onChange={(e) => setCouponInput(e.target.value.toUpperCase())}
                    className="m-input font-mono flex-1"
                    dir="ltr"
                    placeholder="كود خصم التوصيل"
                  />
                  <button
                    type="button"
                    onClick={handleApplyCoupon}
                    className="px-4 rounded-xl navy-btn text-xs font-black"
                  >
                    تطبيق
                  </button>
                </div>

                <div>
                  <label className="block text-[11px] font-extrabold mb-1">طريقة سداد رسوم التوصيل</label>
                  <select
                    value={paymentMethod}
                    onChange={(e) => setPaymentMethod(e.target.value as PaymentMethod)}
                    className="m-input"
                  >
                    {settings.cashEnabled && <option value="cash">{PAYMENT_METHOD_LABELS.cash}</option>}
                    <option value="wallet">محفظة مِرسال ({formatMoney(wallet?.balance ?? 0)})</option>
                    {settings.bankTransferEnabled && <option value="bank_transfer">{PAYMENT_METHOD_LABELS.bank_transfer}</option>}
                  </select>
                </div>

                <div className="border-t border-[var(--m-border)] pt-3 space-y-1.5 text-xs">
                  <div className="flex justify-between">
                    <span className="m-muted font-bold">مجموع الأصناف (تُدفع للمتجر عند الاستلام)</span>
                    <span className="font-mono font-bold tabular-nums">{formatMoney(cartSubtotal)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="m-muted font-bold">رسوم التوصيل ({checkoutZone?.nameAr})</span>
                    <span className="font-mono font-bold tabular-nums">{formatMoney(estimate.totalPrice)}</span>
                  </div>
                  <div className="flex justify-between text-base font-black pt-1.5">
                    <span>الإجمالي الكلي</span>
                    <span className="text-[#9F7C33] dark:text-[#F5DE8A] font-mono tabular-nums">
                      {formatMoney(cartSubtotal + estimate.totalPrice)}
                    </span>
                  </div>
                </div>

                <button
                  disabled={busy}
                  onClick={handleCheckoutCart}
                  className="w-full h-12 rounded-xl gold-btn text-sm font-black disabled:opacity-50"
                >
                  {busy ? 'جارٍ تأكيد الطلب...' : 'تأكيد الطلب وإرسال الكابتن'}
                </button>
              </div>
            </>
          )}
        </div>
      )}

      {/* ORDERS SCREEN */}
      {tab === 'orders' && (
        <div className="space-y-3">
          <h2 className="text-base font-black px-0.5">طلباتي</h2>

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
            <div className="m-card text-center py-10 space-y-2">
              <Package className="w-8 h-8 mx-auto text-[#D4AF37]" />
              <p className="text-xs font-bold m-muted">لا توجد طلبات في هذا القسم حالياً.</p>
            </div>
          ) : (
            filteredOrders.map((o) => (
              <div key={o.id} className="m-card space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-xs font-black text-[#9F7C33] dark:text-[#F5DE8A]">
                    {o.orderCode}
                  </span>
                  <OrderStatusText status={o.status} variant="adaptive" className="text-xs" />
                </div>

                <p className="text-xs font-bold leading-relaxed">
                  {o.pickupAddress} <span className="m-muted">←</span> {o.dropoffAddress}
                </p>

                {o.description && (
                  <p className="text-[11px] m-muted leading-relaxed">{o.description}</p>
                )}

                <div className="flex items-center justify-between text-[11px] m-muted pt-1 border-t border-[var(--m-border)]">
                  <span>
                    {formatDateTime(o.createdAt)} · <GenericStatusText status={o.paymentStatus} variant="adaptive" />
                  </span>
                  <span className="font-mono font-black text-[#0F172A] dark:text-[#F5DE8A] tabular-nums">
                    {formatMoney(o.totalPrice)}
                  </span>
                </div>

                {o.captainName && (
                  <p className="text-[11px] font-bold text-emerald-700 dark:text-emerald-400">
                    الكابتن: {o.captainName} {o.captainPhone ? `· ${o.captainPhone}` : ''}
                  </p>
                )}

                <div className="flex items-center gap-2 pt-1 flex-wrap">
                  <button
                    onClick={() => setTimelineOrder(o)}
                    className="flex-1 h-9 rounded-xl m-surface-2 border text-xs font-extrabold"
                  >
                    سجل الحالات
                  </button>
                  {typeof o.dropoffLat === 'number' && typeof o.dropoffLng === 'number' && (
                    <a
                      href={googleEarthUrl(o.dropoffLat, o.dropoffLng, 600)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="h-9 px-3 rounded-xl m-gold-soft border border-[#D4AF37]/40 text-[#9F7C33] dark:text-[#F5DE8A] text-[11px] font-black inline-flex items-center gap-1"
                    >
                      <MapPin className="w-3.5 h-3.5" />
                      Google Earth
                    </a>
                  )}
                  {FREE_CANCEL_STATUSES.includes(o.status) && (
                    <button
                      onClick={() => handleCancelOrder(o)}
                      className="h-9 px-3.5 rounded-xl bg-rose-500/10 text-rose-600 dark:text-rose-400 border border-rose-500/30 text-xs font-extrabold"
                    >
                      إلغاء الطلب
                    </button>
                  )}
                  {['accepted', 'picked_up', 'on_the_way'].includes(o.status) && (
                    <button
                      onClick={() => {
                        setCancelReqOrder(o);
                        setCancelReqReason('');
                      }}
                      className="h-9 px-3.5 rounded-xl bg-amber-500/10 text-amber-700 dark:text-amber-300 border border-amber-500/40 text-xs font-extrabold"
                    >
                      طلب إلغاء ومراجعة
                    </button>
                  )}
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* WALLET SCREEN — V8: Citizens NEVER see withdraw UI */}
      {tab === 'wallet' && (
        <MobileWalletView
          preferredType="citizen"
          hideWithdraw={true}
          autoOpenTopup={autoOpenTopup}
          onTopupOpened={() => setAutoOpenTopup(false)}
          focusTransfer={focusTransfer}
          onTransferFocused={() => setFocusTransfer(false)}
          roleHint="محفظتك الشخصية المستقلة — اشحن رصيدك لتسديد رسوم التوصيل فوراً أو حوّل لأي مستخدم برقم الجوال."
        />
      )}

      {/* LIVE CHAT SCREEN */}
      {tab === 'chat' && (
        <LiveSupportChat profile={profile} orders={orders} settings={settings} />
      )}

      {/* PROFILE SCREEN */}
      {tab === 'profile' && (
        <div className="space-y-3.5">
          <form onSubmit={handleSaveProfile} className="space-y-3.5">
            <div className="flex items-center justify-between">
              <button type="button" onClick={() => setTab('home')} className="inline-flex items-center gap-1 text-xs font-extrabold m-muted">
                <ArrowRight className="w-4 h-4" /> رجوع
              </button>
              <h2 className="text-base font-black">بيانات حسابي</h2>
            </div>
            <div className="m-card space-y-3">
              <div>
                <label className="block text-[11px] font-extrabold mb-1">الاسم الكامل</label>
                <input value={fullName} onChange={(e) => setFullName(e.target.value)} required className="m-input" />
              </div>
              <div>
                <label className="block text-[11px] font-extrabold mb-1">رقم الجوال (للتحويلات والتواصل)</label>
                <input value={phone} onChange={(e) => setPhone(e.target.value)} className="m-input font-mono" dir="ltr" placeholder="059xxxxxxx" />
              </div>
              <p className="text-[11px] m-muted leading-relaxed">
                تحديث رقم الجوال يتيح استقبال التحويلات الداخلية بالمحفظة وتسهيل تواصل الكباتن معك.
              </p>
              <button disabled={busy} className="w-full h-11 rounded-xl gold-btn text-sm font-black">
                {busy ? 'جارٍ الحفظ...' : 'حفظ التغييرات'}
              </button>
            </div>
          </form>

          {/* Official Support Contact Box */}
          <div className="m-card space-y-2.5">
            <p className="text-sm font-black flex items-center gap-1.5">
              <Headphones className="w-4 h-4 text-[#D4AF37]" />
              مركز المساعدة والتواصل الرسمي
            </p>
            {settings.supportWorkingHours && (
              <p className="text-[11px] m-muted">ساعات العمل: {settings.supportWorkingHours}</p>
            )}
            <div className="grid grid-cols-1 gap-2">
              <button
                type="button"
                onClick={() => setTab('chat')}
                className="h-10 rounded-xl navy-btn text-xs font-black inline-flex items-center justify-center gap-1.5"
              >
                <MessageSquare className="w-4 h-4" /> محادثة مباشرة مع الإدارة
              </button>
              {settings.showSupportContact !== false && settings.directCallEnabled !== false && settings.supportPhone && (
                <a
                  href={`tel:${settings.supportPhone}`}
                  className="h-10 rounded-xl gold-btn text-xs font-black inline-flex items-center justify-center gap-1.5"
                >
                  <Phone className="w-4 h-4" /> اتصال مباشر: <span className="font-mono" dir="ltr">{settings.supportPhone}</span>
                </a>
              )}
              {settings.showSupportContact !== false && settings.whatsappEnabled !== false && whatsappDigits && (
                <a
                  href={`https://wa.me/${whatsappDigits}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="h-10 rounded-xl bg-emerald-600 text-white text-xs font-black inline-flex items-center justify-center gap-1.5"
                >
                  <MessageCircle className="w-4 h-4" /> تواصل عبر واتساب
                </a>
              )}
              <PWAInstallButton className="w-full justify-center" />
              <button
                type="button"
                onClick={() => setTab('support')}
                className="h-9 rounded-xl m-surface-2 border text-xs font-extrabold"
              >
                إرسال تذكرة دعم أو شكوى
              </button>
            </div>
          </div>
        </div>
      )}

      {/* SUPPORT SCREEN */}
      {tab === 'support' && (
        <form onSubmit={handleSendTicket} className="space-y-3.5">
          <div className="flex items-center justify-between">
            <button type="button" onClick={() => setTab('home')} className="inline-flex items-center gap-1 text-xs font-extrabold m-muted">
              <ArrowRight className="w-4 h-4" /> رجوع
            </button>
            <h2 className="text-base font-black">الدعم والشكاوى</h2>
          </div>
          <div className="m-card space-y-3">
            <input
              value={ticketSubject}
              onChange={(e) => setTicketSubject(e.target.value)}
              required
              className="m-input"
              placeholder="عنوان التذكرة أو الشكوى"
            />
            <textarea
              rows={4}
              value={ticketMsg}
              onChange={(e) => setTicketMsg(e.target.value)}
              required
              className="m-textarea"
              placeholder="اشرح التفاصيل ورقم الطلب إن وجد..."
            />
            <button disabled={busy} className="w-full h-11 rounded-xl gold-btn text-sm font-black">
              {busy ? 'جارٍ الإرسال...' : 'إرسال لفريق الدعم'}
            </button>
          </div>
        </form>
      )}

      {/* Product Option Bottom Sheet */}
      {productSheet && (
        <div
          className="fixed inset-0 z-50 bg-[#07101D]/72 backdrop-blur-xs flex items-end justify-center"
          onClick={(e) => e.target === e.currentTarget && setProductSheet(null)}
        >
          <div className="w-full max-w-[500px] m-surface rounded-t-[24px] p-5 border-t-2 border-[#D4AF37] space-y-3.5">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="text-base font-black">{productSheet.name}</h3>
                <p className="text-xs m-muted mt-0.5">{productSheet.description || productSheet.category}</p>
              </div>
              <button
                onClick={() => setProductSheet(null)}
                className="w-9 h-9 rounded-xl m-surface-2 border flex items-center justify-center shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex items-center justify-between m-surface-2 border rounded-xl p-3">
              <span className="text-xs font-extrabold">الكمية</span>
              <div className="flex items-center gap-3">
                <button
                  onClick={() => setSheetQty((q) => Math.max(1, q - 1))}
                  className="w-8 h-8 rounded-lg m-surface border flex items-center justify-center"
                >
                  <Minus className="w-3.5 h-3.5" />
                </button>
                <span className="font-black text-sm tabular-nums w-6 text-center">{sheetQty}</span>
                <button
                  onClick={() => setSheetQty((q) => q + 1)}
                  className="w-8 h-8 rounded-lg m-surface border flex items-center justify-center"
                >
                  <Plus className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            <input
              value={sheetNote}
              onChange={(e) => setSheetNote(e.target.value)}
              className="m-input"
              placeholder="ملاحظة خاصة (اختياري)"
            />

            <button
              onClick={handleAddToCart}
              className="w-full h-12 rounded-xl gold-btn text-sm font-black tabular-nums"
            >
              أضف إلى السلّة · {formatMoney(productSheet.price * sheetQty)}
            </button>
          </div>
        </div>
      )}

      <MobileMapModal
        open={mapOpen}
        initial={savedPin}
        pickupCoords={
          cart.length > 0
            ? resolveZoneCoords(cart[0].merchantZoneId, cart[0].merchantAddress)
            : resolveZoneCoords(currentZone?.id, currentZone?.nameAr)
        }
        onClose={() => setMapOpen(false)}
        onSave={handleSavePin}
      />

      <OrderTimelineModal
        order={timelineOrder}
        onClose={() => setTimelineOrder(null)}
        adaptive
      />

      {/* Cancellation Request Modal (Post-Acceptance) */}
      {cancelReqOrder && (
        <div
          className="fixed inset-0 z-50 bg-[#07101D]/72 backdrop-blur-xs flex items-end justify-center"
          onClick={(e) => e.target === e.currentTarget && setCancelReqOrder(null)}
        >
          <form
            onSubmit={handleSubmitCancelRequest}
            className="w-full max-w-[500px] m-surface rounded-t-[24px] p-5 border-t-2 border-[#D4AF37] space-y-3"
          >
            <div className="flex items-center justify-between">
              <strong className="text-base font-black">طلب إلغاء ومراجعة — {cancelReqOrder.orderCode}</strong>
              <button
                type="button"
                onClick={() => setCancelReqOrder(null)}
                className="w-9 h-9 rounded-xl m-surface-2 border flex items-center justify-center"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs m-muted leading-relaxed">
              تم قبول هذا الطلب بالفعل لذا يتطلب الإلغاء مراجعة الإدارة لضمان حقوق الجميع وتنظيم أي استرداد مالي مستحق.
            </p>
            <textarea
              rows={3}
              required
              value={cancelReqReason}
              onChange={(e) => setCancelReqReason(e.target.value)}
              className="m-textarea"
              placeholder="اكتب سبب طلب الإلغاء بوضوح..."
            />
            <button disabled={busy} className="w-full h-11 rounded-xl gold-btn text-sm font-black">
              {busy ? 'جارٍ الإرسال...' : 'إرسال الطلب للإدارة'}
            </button>
          </form>
        </div>
      )}

      {/* Controlled MERSAL AI Assistant (floating pill moved into non-overlapping stack below) */}
      <MersalAiAssistant
        profile={profile}
        wallet={wallet}
        orders={orders}
        settings={settings}
        onOpenLiveChat={() => setTab('chat')}
        open={aiBotOpen}
        onOpenChange={setAiBotOpen}
        hideFloatingTrigger={true}
      />

      {verifyOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm">
          <div className="m-card w-full max-w-sm space-y-3 border-2 border-[#D4AF37]">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-black">توثيق رقم الهاتف عبر OTP</h3>
              <button type="button" onClick={() => setVerifyOpen(false)} className="m-muted">
                <X className="w-4 h-4" />
              </button>
            </div>
            {!verifyOtpSent ? (
              <div className="space-y-3">
                <input
                  value={verifyPhone}
                  onChange={(e) => setVerifyPhone(e.target.value)}
                  dir="ltr"
                  placeholder="059XXXXXXX"
                  className="m-input font-mono"
                />
                {verifyNotice && (
                  <p className="text-xs text-amber-600 dark:text-amber-300 leading-relaxed">{verifyNotice}</p>
                )}
                <button
                  type="button"
                  disabled={verifyBusy}
                  onClick={handleSendCitizenVerifyOtp}
                  className="w-full h-10 rounded-xl gold-btn text-xs font-black disabled:opacity-50"
                >
                  {verifyBusy ? 'جارٍ الإرسال...' : 'إرسال رمز التحقق SMS'}
                </button>
              </div>
            ) : (
              <form onSubmit={handleConfirmCitizenVerifyOtp} className="space-y-3">
                <input
                  value={verifyCode}
                  onChange={(e) => setVerifyCode(e.target.value.replace(/\D/g, ''))}
                  dir="ltr"
                  maxLength={6}
                  placeholder="أدخل الرمز"
                  className="m-input text-center font-mono tracking-widest text-base"
                  required
                />
                <button
                  type="submit"
                  disabled={verifyBusy}
                  className="w-full h-10 rounded-xl gold-btn text-xs font-black disabled:opacity-50"
                >
                  {verifyBusy ? 'جارٍ التحقق...' : 'تأكيد التوثيق'}
                </button>
              </form>
            )}
          </div>
        </div>
      )}

      {/* Non-Overlapping Floating Action Stack (Track Order + AI Assistant) */}
      {!aiBotOpen && (() => {
        const activeList = orders.filter(
          (o) => !['completed', 'cancelled'].includes(o.status),
        );
        return (
          <div className="fixed bottom-24 left-3.5 z-40 flex flex-col items-start gap-2 print:hidden">
            {activeList.length > 0 && (
              <button
                type="button"
                onClick={() => setTrackingOrder(activeList[0])}
                className="h-10 px-3.5 rounded-full m-orange-btn text-[11px] font-black inline-flex items-center gap-2 shadow-xl"
              >
                <Navigation className="w-3.5 h-3.5" />
                <span>تتبّع طلبك</span>
                <span className="min-w-[18px] h-[18px] px-1 rounded-full bg-white text-[#9A3412] text-[10px] font-black inline-flex items-center justify-center">
                  {activeList.length}
                </span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setAiBotOpen(true)}
              aria-label="مساعد مِرسال الذكي"
              className="h-10 px-3.5 rounded-full bg-[#0E1D39] border border-[#DFC27E]/60 text-[#F5DE8A] text-[11px] font-black inline-flex items-center gap-1.5 shadow-xl hover:bg-[#13284F] active:scale-95 transition"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span className="whitespace-nowrap">مساعد مِرسال</span>
            </button>
          </div>
        );
      })()}

      <RoyalSplashScreen ready={authReady} />

      <ServiceStatusModal
        settings={settings}
        open={!serviceModalDismissed && (settings.serviceStatus === 'paused' || settings.serviceStatus === 'closed')}
        onDismiss={() => setServiceModalDismissed(true)}
        onTrackExistingOrders={() => {
          setTab('orders');
          setOrdersFilter('active');
        }}
      />

      <V4OrderTrackingModal
        order={trackingOrder}
        citizen={profile}
        onClose={() => setTrackingOrder(null)}
      />
    </MobileAppShell>
  );
};
