import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  runTransaction,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  auth,
  BOOTSTRAPPED_ADMIN_EMAIL,
  db,
  handleFirestoreError,
  OperationType,
} from '../lib/firebase';
import {
  ALLOWED_STATUS_TRANSITIONS,
  calculateDeliveryPrice,
  calculateOrderSettlementBreakdown,
  DEFAULT_SETTINGS,
  INITIAL_GAZA_ZONES,
  isServiceOpenForOrders,
  makeId,
  makeOrderCode,
  makePaymentRefKey,
  makeReferenceCode,
  normalizePhoneKey,
  normalizeReceiptReference,
  roundMoney,
} from '../lib/pricing';
import { getDefaultPermissionsForRole, getRoleOperationalCheck } from '../lib/permissions';
import {
  AgreementAcceptance,
  AuditLog,
  BlockedPhone,
  CaptainApplication,
  Coupon,
  DeliveryZone,
  DispatchMode,
  DispatchOffer,
  ManualPaymentMethod,
  Merchant,
  MerchantApplication,
  MerchantPrepStatus,
  MerchantProduct,
  OnboardingStatus,
  Order,
  OrderCancellationRequest,
  OrderStatus,
  OrderType,
  PaymentMethod,
  PlatformSettings,
  Profile,
  RefundRequest,
  SupportConversation,
  SupportConversationCategory,
  SupportConversationStatus,
  SupportMessage,
  SupportTicket,
  TopupRequest,
  UserNotification,
  UserRoleType,
  VestDepositRecord,
  Wallet,
  WalletTransaction,
  WithdrawalRequest,
  WithdrawalStatus,
} from '../types';

const nowIso = () => new Date().toISOString();

export async function writeAuditLog(
  action: string,
  targetType: string,
  targetId: string,
  details: string,
): Promise<void> {
  const user = auth.currentUser;
  if (!user) return;
  const id = makeId('aud');
  const payload: AuditLog = {
    id,
    actorId: user.uid,
    actorEmail: user.email || '',
    action,
    targetType,
    targetId,
    details: details.slice(0, 990),
    createdAt: nowIso(),
  };
  try {
    await setDoc(doc(db, 'audit_logs', id), payload);
  } catch {
    // Non-blocking fallback log
  }
}

export async function sendNotification(
  userId: string,
  title: string,
  body: string,
  category: UserNotification['category'],
  link?: string,
): Promise<void> {
  if (!userId) return;
  const id = makeId('ntf');
  const payload: UserNotification = {
    id,
    userId,
    title: title.slice(0, 155),
    body: body.slice(0, 580),
    category,
    isRead: false,
    ...(link ? { link } : {}),
    createdAt: nowIso(),
  };
  try {
    await setDoc(doc(db, 'user_notifications', id), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `user_notifications/${id}`);
  }
}

export async function ensurePlatformBootstrapped(): Promise<void> {
  const user = auth.currentUser;
  if (!user || !user.emailVerified || user.email !== BOOTSTRAPPED_ADMIN_EMAIL) return;

  try {
    const adminMarkerRef = doc(db, 'admins', user.uid);
    const adminSnap = await getDoc(adminMarkerRef);
    if (!adminSnap.exists()) {
      await setDoc(adminMarkerRef, {
        uid: user.uid,
        email: user.email,
        createdAt: nowIso(),
      });
    }

    const settingsRef = doc(db, 'platform_settings', 'global');
    const settingsSnap = await getDoc(settingsRef);
    if (!settingsSnap.exists()) {
      await setDoc(settingsRef, { ...DEFAULT_SETTINGS, updatedAt: nowIso() });
    }

    const companyWalletRef = doc(db, 'wallets', 'company');
    const companyWalletSnap = await getDoc(companyWalletRef);
    if (!companyWalletSnap.exists()) {
      const cw: Wallet = {
        id: 'company',
        ownerId: user.uid,
        ownerName: 'محفظة شركة مِرسال الرئيسية',
        walletType: 'company',
        balance: 0,
        totalCredited: 0,
        totalDebited: 0,
        currency: 'ILS',
        updatedAt: nowIso(),
      };
      await setDoc(companyWalletRef, cw);
    }

    const existingZones = await getDocs(query(collection(db, 'delivery_zones'), limit(30)));
    if (existingZones.empty) {
      const batch = writeBatch(db);
      const ts = nowIso();
      for (const z of INITIAL_GAZA_ZONES) {
        batch.set(doc(db, 'delivery_zones', z.id), { ...z, updatedAt: ts });
      }
      await batch.commit();
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'bootstrap');
  }
}

export async function fetchPlatformSettings(): Promise<PlatformSettings> {
  try {
    const snap = await getDoc(doc(db, 'platform_settings', 'global'));
    if (snap.exists()) {
      return snap.data() as PlatformSettings;
    }
  } catch {
    // Public fallback defaults before first admin seed
  }
  return { ...DEFAULT_SETTINGS, updatedAt: nowIso() };
}

export async function fetchDeliveryZones(): Promise<DeliveryZone[]> {
  try {
    const snap = await getDocs(query(collection(db, 'delivery_zones'), limit(50)));
    if (!snap.empty) {
      return snap.docs.map((d) => d.data() as DeliveryZone);
    }
  } catch {
    // Public fallback before first admin seed
  }
  const ts = nowIso();
  return INITIAL_GAZA_ZONES.map((z) => ({ ...z, updatedAt: ts }));
}

export async function syncUserProfileAndWallet(
  uid: string,
  email: string,
  displayName: string,
  emailVerified: boolean,
  photoURL?: string | null,
): Promise<{ profile: Profile; isAdmin: boolean }> {
  const isBootstrapped = emailVerified && email === BOOTSTRAPPED_ADMIN_EMAIL;
  const profileRef = doc(db, 'profiles', uid);
  const walletRef = doc(db, 'wallets', uid);

  let profile: Profile;
  try {
    const snap = await getDoc(profileRef);
    const ts = nowIso();
    if (!snap.exists()) {
      profile = {
        uid,
        fullName: (displayName || email.split('@')[0] || 'مستخدم مِرسال').slice(0, 120),
        email,
        phone: '',
        role: isBootstrapped ? 'admin' : 'citizen',
        status: 'active',
        isBanned: false,
        captainApproved: false,
        captainAvailable: false,
        allowedZoneIds: [],
        ...(photoURL ? { avatarUrl: photoURL.slice(0, 490) } : {}),
        createdAt: ts,
        updatedAt: ts,
      };
      await setDoc(profileRef, profile);
    } else {
      profile = snap.data() as Profile;
    }

    const wSnap = await getDoc(walletRef);
    if (!wSnap.exists()) {
      const wallet: Wallet = {
        id: uid,
        ownerId: uid,
        ownerName: profile.fullName,
        ownerPhone: profile.phone || '',
        walletType: profile.role === 'admin' ? 'citizen' : profile.role,
        balance: 0,
        totalCredited: 0,
        totalDebited: 0,
        currency: 'ILS',
        updatedAt: ts,
      };
      await setDoc(walletRef, wallet);
    }

    let adminCheck = isBootstrapped;
    if (!adminCheck && emailVerified) {
      const adminSnap = await getDoc(doc(db, 'admins', uid));
      adminCheck = adminSnap.exists();
    }

    return { profile, isAdmin: adminCheck };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `profiles/${uid}`);
  }
}

export async function isPhoneBlocked(phone: string): Promise<BlockedPhone | null> {
  const key = normalizePhoneKey(phone);
  if (!key) return null;
  try {
    const snap = await getDoc(doc(db, 'blocked_phones', key));
    if (!snap.exists()) return null;
    const data = snap.data() as BlockedPhone;
    if (!data.isPermanent && data.expiresAt && new Date(data.expiresAt).getTime() < Date.now()) {
      return null;
    }
    return data;
  } catch {
    return null;
  }
}

export async function updateOwnProfile(uid: string, fullName: string, phone: string): Promise<void> {
  const cleanPhone = phone.trim();
  if (cleanPhone) {
    const blocked = await isPhoneBlocked(cleanPhone);
    if (blocked) {
      throw new Error(`هذا الرقم محظور من استخدام المنصة: ${blocked.reason}`);
    }
  }
  const ts = nowIso();
  try {
    await updateDoc(doc(db, 'profiles', uid), {
      fullName: fullName.trim().slice(0, 120),
      phone: cleanPhone.slice(0, 32),
      updatedAt: ts,
    });
    if (cleanPhone.length >= 6) {
      const key = normalizePhoneKey(cleanPhone);
      await setDoc(doc(db, 'phone_directory', key), {
        phone: cleanPhone.slice(0, 32),
        uid,
        displayName: fullName.trim().slice(0, 120),
        updatedAt: ts,
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `profiles/${uid}`);
  }
}

export async function toggleCaptainAvailability(uid: string, available: boolean): Promise<void> {
  try {
    await updateDoc(doc(db, 'profiles', uid), {
      captainAvailable: available,
      updatedAt: nowIso(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `profiles/${uid}`);
  }
}

export async function submitCaptainApplication(
  profile: Profile,
  data: {
    fullName?: string;
    phone?: string;
    nationalId?: string;
    dateOfBirth?: string;
    residenceAddress?: string;
    personalPhotoUrl?: string;
    vehicleType: string;
    plateNumber: string;
    vehiclePhotoUrl?: string;
    drivingLicenseUrl?: string;
    vehicleLicenseUrl?: string;
    nationalIdLast4: string;
    requestedZoneIds: string[];
    payoutMethod?: string;
    payoutAccount?: string;
    payoutBeneficiary?: string;
    registrationFeeAmount?: number;
    termsAccepted?: boolean;
  },
): Promise<string> {
  const id = makeId('capapp');
  const ts = nowIso();
  const payload: CaptainApplication = {
    id,
    userId: profile.uid,
    fullName: (data.fullName || profile.fullName).trim(),
    phone: (data.phone || profile.phone).trim(),
    ...(data.nationalId ? { nationalId: data.nationalId.trim() } : {}),
    ...(data.dateOfBirth ? { dateOfBirth: data.dateOfBirth.trim() } : {}),
    ...(data.residenceAddress ? { residenceAddress: data.residenceAddress.trim() } : {}),
    ...(data.personalPhotoUrl ? { personalPhotoUrl: data.personalPhotoUrl } : {}),
    vehicleType: data.vehicleType.trim(),
    plateNumber: data.plateNumber.trim(),
    ...(data.vehiclePhotoUrl ? { vehiclePhotoUrl: data.vehiclePhotoUrl } : {}),
    ...(data.drivingLicenseUrl ? { drivingLicenseUrl: data.drivingLicenseUrl } : {}),
    ...(data.vehicleLicenseUrl ? { vehicleLicenseUrl: data.vehicleLicenseUrl } : {}),
    nationalIdLast4: (data.nationalIdLast4 || data.nationalId?.slice(-4) || '').trim().slice(0, 4),
    requestedZoneIds: data.requestedZoneIds,
    ...(data.payoutMethod ? { payoutMethod: data.payoutMethod } : {}),
    ...(data.payoutAccount ? { payoutAccount: data.payoutAccount.trim() } : {}),
    ...(data.payoutBeneficiary ? { payoutBeneficiary: data.payoutBeneficiary.trim() } : {}),
    registrationFeeAmount: data.registrationFeeAmount ?? 100,
    registrationFeePaid: false,
    termsAccepted: data.termsAccepted ?? true,
    status: 'pending_review',
    createdAt: ts,
    updatedAt: ts,
  };
  try {
    await setDoc(doc(db, 'captain_applications', id), payload);
    await writeAuditLog('captain_application_submitted', 'captain_application', id, `طلب انضمام كابتن: ${payload.fullName}`);
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `captain_applications/${id}`);
  }
}

export async function submitMerchantApplication(
  profile: Profile,
  data: {
    ownerFullName?: string;
    ownerEmail?: string;
    businessName: string;
    businessType: 'restaurant' | 'store' | 'service';
    phone: string;
    altPhone?: string;
    governorate?: string;
    zoneId: string;
    address: string;
    description: string;
    logoUrl?: string;
    coverUrl?: string;
    licenseUrl?: string;
    ownerIdUrl?: string;
    workingHours?: string;
    workingDays?: string;
    deliveryZoneIds?: string[];
    minOrderAmount?: number;
    payoutMethod?: string;
    payoutAccount?: string;
    payoutBeneficiary?: string;
    registrationFeeAmount?: number;
    agreementAccepted?: boolean;
  },
): Promise<string> {
  const id = makeId('merapp');
  const ts = nowIso();
  const payload: MerchantApplication = {
    id,
    userId: profile.uid,
    ownerFullName: (data.ownerFullName || profile.fullName).trim(),
    ...(data.ownerEmail ? { ownerEmail: data.ownerEmail.trim() } : {}),
    businessName: data.businessName.trim(),
    businessType: data.businessType,
    phone: data.phone.trim(),
    ...(data.altPhone ? { altPhone: data.altPhone.trim() } : {}),
    governorate: data.governorate || 'غزة',
    zoneId: data.zoneId,
    address: data.address.trim(),
    description: data.description.trim(),
    ...(data.logoUrl ? { logoUrl: data.logoUrl } : {}),
    ...(data.coverUrl ? { coverUrl: data.coverUrl } : {}),
    ...(data.licenseUrl ? { licenseUrl: data.licenseUrl } : {}),
    ...(data.ownerIdUrl ? { ownerIdUrl: data.ownerIdUrl } : {}),
    ...(data.workingHours ? { workingHours: data.workingHours.trim() } : {}),
    ...(data.workingDays ? { workingDays: data.workingDays.trim() } : {}),
    ...(data.deliveryZoneIds ? { deliveryZoneIds: data.deliveryZoneIds } : {}),
    ...(typeof data.minOrderAmount === 'number' ? { minOrderAmount: data.minOrderAmount } : {}),
    ...(data.payoutMethod ? { payoutMethod: data.payoutMethod } : {}),
    ...(data.payoutAccount ? { payoutAccount: data.payoutAccount.trim() } : {}),
    ...(data.payoutBeneficiary ? { payoutBeneficiary: data.payoutBeneficiary.trim() } : {}),
    registrationFeeAmount: data.registrationFeeAmount ?? 50,
    registrationFeePaid: false,
    agreementAccepted: data.agreementAccepted ?? true,
    status: 'pending_review',
    createdAt: ts,
    updatedAt: ts,
  };
  try {
    await setDoc(doc(db, 'merchant_applications', id), payload);
    await writeAuditLog('merchant_application_submitted', 'merchant_application', id, `طلب اعتماد منشأة: ${data.businessName}`);
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `merchant_applications/${id}`);
  }
}

export async function createDeliveryOrder(params: {
  profile: Profile;
  zone: DeliveryZone;
  settings: PlatformSettings;
  orderType: OrderType;
  pickupAddress: string;
  dropoffAddress: string;
  pickupLat?: number;
  pickupLng?: number;
  dropoffLat?: number;
  dropoffLng?: number;
  distanceKm: number;
  description: string;
  paymentMethod: PaymentMethod;
  walletId?: string;
  couponCode?: string;
  discountAmount?: number;
  merchantId?: string;
  merchantName?: string;
  productsSubtotal?: number;
}): Promise<Order> {
  const permCheck = getRoleOperationalCheck(params.profile, 'citizen.orders.create', {
    isSignedIn: Boolean(auth.currentUser?.uid),
  });
  if (!permCheck.allowed) {
    throw new Error(permCheck.reasonAr || 'تعذر التحقق من حالة الحساب لإنشاء الطلب.');
  }
  const gate = isServiceOpenForOrders(params.settings, params.zone, Boolean(params.merchantId));
  if (!gate.allowed) {
    throw new Error(gate.reasonAr);
  }
  if (
    params.profile.role === 'citizen' &&
    params.profile.verificationStatus === 'unverified' &&
    params.settings.allowUnverifiedOrders === false
  ) {
    throw new Error('يرجى توثيق رقم هاتفك أولاً قبل إنشاء طلب جديد.');
  }
  const id = makeId('ord');
  const orderCode = makeOrderCode();
  const ts = nowIso();
  const estimate = calculateDeliveryPrice(params.zone, params.distanceKm, params.settings, params.discountAmount || 0);
  const productsSubtotal = roundMoney(Math.max(0, Number(params.productsSubtotal || 0)));
  const merchantCommissionPct = params.settings.merchantCommissionPct ?? 5;
  const captainSharePct = params.settings.captainSharePct ?? 80;
  const breakdown = calculateOrderSettlementBreakdown({
    productsSubtotal,
    deliveryFee: estimate.totalPrice,
    merchantCommissionPct,
    captainSharePct,
  });

  const order: Order = {
    id,
    orderCode,
    citizenId: params.profile.uid,
    citizenName: params.profile.fullName,
    citizenPhone: params.profile.phone || '',
    zoneId: params.zone.id,
    zoneName: params.zone.nameAr,
    orderType: params.orderType,
    pickupAddress: params.pickupAddress.trim(),
    dropoffAddress: params.dropoffAddress.trim(),
    ...(typeof params.pickupLat === 'number' ? { pickupLat: params.pickupLat } : {}),
    ...(typeof params.pickupLng === 'number' ? { pickupLng: params.pickupLng } : {}),
    ...(typeof params.dropoffLat === 'number' ? { dropoffLat: params.dropoffLat } : {}),
    ...(typeof params.dropoffLng === 'number' ? { dropoffLng: params.dropoffLng } : {}),
    distanceKm: roundMoney(params.distanceKm),
    description: params.description.trim(),
    baseFee: estimate.baseFee,
    extraDistanceFee: estimate.extraDistanceFee,
    discountAmount: estimate.discountAmount,
    ...(params.couponCode ? { couponCode: params.couponCode.trim().toUpperCase() } : {}),
    totalPrice: estimate.totalPrice,
    productsSubtotal: breakdown.productsSubtotal,
    deliveryFee: breakdown.deliveryFee,
    merchantCommissionPct: breakdown.merchantCommissionPct,
    companyFromMerchant: breakdown.companyFromMerchant,
    merchantNet: breakdown.merchantNet,
    captainSharePct: breakdown.captainSharePct,
    companyFromDelivery: breakdown.companyFromDelivery,
    companyShare: breakdown.companyTotal,
    captainShare: breakdown.captainNet,
    merchantShare: breakdown.merchantNet,
    paymentMethod: params.paymentMethod,
    paymentStatus: params.paymentMethod === 'wallet' ? 'paid' : 'pending',
    status: 'searching_captain',
    dispatchMode: 'unassigned',
    offeredCaptainIds: [],
    settled: false,
    createdAt: ts,
    updatedAt: ts,
    ...(params.merchantId ? { merchantId: params.merchantId } : {}),
    ...(params.merchantName ? { merchantName: params.merchantName } : {}),
  };

  try {
    await runTransaction(db, async (tx) => {
      if (params.paymentMethod === 'wallet') {
        const actorUid = auth.currentUser?.uid;
        if (!actorUid || actorUid !== params.profile.uid) {
          throw new Error('انتهت صلاحية الجلسة أو عدم تطابق الحساب. يرجى إعادة تسجيل الدخول.');
        }
        const payWalletId = params.walletId || params.profile.uid;
        const wRef = doc(db, 'wallets', payWalletId);
        const wSnap = await tx.get(wRef);
        if (!wSnap.exists()) {
          throw new Error('لم يتم العثور على المحفظة.');
        }
        const w = wSnap.data() as Wallet;
        if (w.ownerId !== actorUid) {
          throw new Error('لا يمكنك الدفع من محفظة مستخدم آخر.');
        }
        if (w.isSuspended) {
          throw new Error('محفظتك موقوفة مؤقتاً ولا يمكن استخدامها للدفع.');
        }
        if (w.balance < estimate.totalPrice) {
          throw new Error('رصيد المحفظة غير كافٍ لسداد قيمة التوصيل.');
        }
        const newBal = roundMoney(w.balance - estimate.totalPrice);
        tx.update(wRef, {
          balance: newBal,
          totalDebited: roundMoney(w.totalDebited + estimate.totalPrice),
          updatedAt: ts,
        });
        const txId = makeId('wtx');
        tx.set(doc(db, 'wallet_transactions', txId), {
          id: txId,
          walletId: w.id,
          ownerId: w.ownerId,
          walletType: w.walletType,
          type: 'order_payment',
          entrySide: 'debit',
          amount: estimate.totalPrice,
          balanceBefore: w.balance,
          balanceAfter: newBal,
          referenceCode: makeReferenceCode('PAY'),
          idempotencyKey: `order_pay_${id}`,
          orderId: id,
          description: `سداد طلب توصيل رقم ${orderCode}`,
          createdBy: params.profile.uid,
          createdAt: ts,
        });
      }

      tx.set(doc(db, 'orders', id), order);
      const histId = makeId('hst');
      tx.set(doc(db, 'orders', id, 'status_history', histId), {
        orderId: id,
        fromStatus: 'new',
        toStatus: 'searching_captain',
        changedBy: params.profile.uid,
        changedByName: params.profile.fullName,
        note: 'تم إنشاء الطلب بنجاح وجارٍ البحث عن كابتن متاح.',
        createdAt: ts,
      });
    });

    await sendNotification(
      params.profile.uid,
      `تم إنشاء الطلب ${orderCode}`,
      `طلبك في منطقة ${params.zone.nameAr} بقيمة ${estimate.totalPrice.toFixed(2)} ₪ قيد التوزيع الآن.`,
      'order',
      '/citizen',
    );
    return order;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `orders/${id}`);
  }
}

export async function dispatchOrderToCaptains(params: {
  order: Order;
  mode: Exclude<DispatchMode, 'unassigned'>;
  allCaptains: Profile[];
  limitedCount?: number;
  targetZoneId?: string;
  selectedCaptainIds?: string[];
  adminName: string;
}): Promise<number> {
  const adminUid = auth.currentUser?.uid;
  if (!adminUid) throw new Error('يجب تسجيل الدخول.');

  const rejectedSet = new Set(params.order.rejectedCaptainIds || []);
  const eligibleBase = params.allCaptains.filter(
    (c) =>
      c.captainApproved &&
      !c.isBanned &&
      c.status === 'active' &&
      c.captainAvailable &&
      !rejectedSet.has(c.uid),
  );

  let targets: Profile[] = [];
  if (params.mode === 'all_available') {
    targets = eligibleBase;
  } else if (params.mode === 'limited_count' || params.mode === 'progressive') {
    const n = Math.max(1, params.limitedCount || 3);
    targets = eligibleBase.slice(0, n);
  } else if (params.mode === 'zone_only') {
    const zoneId = params.targetZoneId || params.order.zoneId;
    targets = eligibleBase.filter((c) => !c.allowedZoneIds || c.allowedZoneIds.length === 0 || c.allowedZoneIds.includes(zoneId));
  } else if (params.mode === 'smart') {
    // Prefer zone-matched captains first, then expand to other available captains
    const zoneId = params.targetZoneId || params.order.zoneId;
    const zoneMatched = eligibleBase.filter((c) => !c.allowedZoneIds || c.allowedZoneIds.length === 0 || c.allowedZoneIds.includes(zoneId));
    const others = eligibleBase.filter((c) => !zoneMatched.some((z) => z.uid === c.uid));
    const n = Math.max(1, params.limitedCount || 5);
    targets = [...zoneMatched, ...others].slice(0, n);
  } else if (params.mode === 'manual') {
    const set = new Set(params.selectedCaptainIds || []);
    targets = params.allCaptains.filter((c) => set.has(c.uid) && c.captainApproved && !c.isBanned);
  }

  if (targets.length === 0) {
    throw new Error('لا يوجد كباتن معتمدون ومتاحون مطابقون لطريقة التوزيع المحددة.');
  }

  const ts = nowIso();
  const expiresAt = new Date(Date.now() + 90 * 1000).toISOString();
  const batch = writeBatch(db);
  const offeredIds = targets.map((c) => c.uid);

  for (const cap of targets) {
    const offerId = makeId('off');
    const offer: DispatchOffer = {
      id: offerId,
      orderId: params.order.id,
      orderCode: params.order.orderCode,
      zoneId: params.order.zoneId,
      zoneName: params.order.zoneName,
      captainId: cap.uid,
      captainName: cap.fullName,
      pickupAddress: params.order.pickupAddress,
      dropoffAddress: params.order.dropoffAddress,
      totalPrice: params.order.totalPrice,
      captainShare: params.order.captainShare,
      dispatchMode: params.mode,
      status: 'pending',
      expiresAt,
      createdAt: ts,
    };
    batch.set(doc(db, 'dispatch_offers', offerId), offer);
  }

  batch.update(doc(db, 'orders', params.order.id), {
    status: 'offered',
    dispatchMode: params.mode,
    offeredCaptainIds: offeredIds,
    updatedAt: ts,
  });

  const histId = makeId('hst');
  batch.set(doc(db, 'orders', params.order.id, 'status_history', histId), {
    orderId: params.order.id,
    fromStatus: params.order.status,
    toStatus: 'offered',
    changedBy: adminUid,
    changedByName: params.adminName,
    note: `تم إرسال عروض التوصيل إلى ${targets.length} كابتن (${params.mode}).`,
    createdAt: ts,
  });

  try {
    await batch.commit();
    await Promise.all(
      targets.map((c) =>
        sendNotification(
          c.uid,
          `عرض توصيل جديد: ${params.order.orderCode}`,
          `من ${params.order.pickupAddress} إلى ${params.order.dropoffAddress} — حصتك ${params.order.captainShare.toFixed(2)} ₪`,
          'order',
          '/captain',
        ),
      ),
    );
    await writeAuditLog(
      'order_dispatched',
      'order',
      params.order.id,
      `توزيع الطلب ${params.order.orderCode} على ${targets.length} كابتن بنمط ${params.mode}`,
    );
    return targets.length;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `dispatch_offers`);
  }
}

export async function acceptDispatchOffer(offer: DispatchOffer, captain: Profile): Promise<void> {
  const actorUid = auth.currentUser?.uid;
  if (!actorUid || actorUid !== captain.uid) {
    throw new Error('انتهت صلاحية الجلسة أو عدم تطابق الحساب. يرجى إعادة تسجيل الدخول.');
  }
  const preCheck = getRoleOperationalCheck(captain, 'captain.orders.accept', {
    isSignedIn: true,
    offerCaptainId: offer.captainId,
  });
  if (!preCheck.allowed) {
    throw new Error(preCheck.reasonAr || 'لا يمكن قبول الطلب على هذا الحساب حالياً.');
  }
  const ts = nowIso();
  try {
    let alreadyAcceptedBySelf = false;
    await runTransaction(db, async (tx) => {
      const orderRef = doc(db, 'orders', offer.orderId);
      const offerRef = doc(db, 'dispatch_offers', offer.id);
      const [orderSnap, offerSnap] = await Promise.all([tx.get(orderRef), tx.get(offerRef)]);

      if (!orderSnap.exists() || !offerSnap.exists()) {
        throw new Error('الطلب أو العرض غير متوفر.');
      }
      const order = orderSnap.data() as Order;
      const currentOffer = offerSnap.data() as DispatchOffer;

      // Idempotent guard: already accepted by this same captain
      if (order.captainId === captain.uid && order.status === 'accepted' && currentOffer.status === 'accepted') {
        alreadyAcceptedBySelf = true;
        return;
      }
      if (currentOffer.captainId !== captain.uid) {
        throw new Error('هذا العرض غير موجه لحسابك ولا يمكنك قبوله.');
      }
      if (currentOffer.status !== 'pending') {
        throw new Error('تغيّرت حالة هذا العرض ولم يعد متاحاً للقبول.');
      }
      const offerCheck = getRoleOperationalCheck(captain, 'captain.orders.accept', {
        isSignedIn: true,
        orderStatus: order.status,
        orderCaptainId: order.captainId || null,
        offeredCaptainIds: order.offeredCaptainIds || [],
        offerCaptainId: currentOffer.captainId,
      });
      if (!offerCheck.allowed) {
        throw new Error(offerCheck.reasonAr || 'تم إسناد هذا الطلب أو تغيّرت حالته.');
      }

      tx.update(offerRef, { status: 'accepted', respondedAt: ts });
      tx.update(orderRef, {
        captainId: captain.uid,
        captainName: captain.fullName,
        captainPhone: captain.phone || '',
        status: 'accepted',
        updatedAt: ts,
      });

      const histId = makeId('hst');
      tx.set(doc(db, 'orders', offer.orderId, 'status_history', histId), {
        orderId: offer.orderId,
        fromStatus: order.status,
        toStatus: 'accepted',
        changedBy: captain.uid,
        changedByName: captain.fullName,
        note: `قبل الكابتن ${captain.fullName} تنفيذ الطلب.`,
        createdAt: ts,
      });
    });

    if (alreadyAcceptedBySelf) return;

    const ordSnap = await getDoc(doc(db, 'orders', offer.orderId));
    if (ordSnap.exists()) {
      const o = ordSnap.data() as Order;
      await sendNotification(
        o.citizenId,
        `تم إسناد كابتن لطلبك ${o.orderCode}`,
        `الكابتن ${captain.fullName} في طريقه لاستلام الطلب.`,
        'order',
        '/citizen',
      );
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `dispatch_offers/${offer.id}`);
  }
}

export async function rejectDispatchOffer(offerId: string): Promise<void> {
  try {
    await updateDoc(doc(db, 'dispatch_offers', offerId), {
      status: 'rejected',
      respondedAt: nowIso(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `dispatch_offers/${offerId}`);
  }
}

export async function transitionOrderStatus(params: {
  order: Order;
  nextStatus: OrderStatus;
  actor: Profile;
  isAdmin: boolean;
  note?: string;
  proofOfDeliveryNote?: string;
}): Promise<void> {
  if (!params.isAdmin) {
    const capCheck = getRoleOperationalCheck(params.actor, 'captain.orders.update_status', {
      isSignedIn: Boolean(auth.currentUser?.uid),
      orderCaptainId: params.order.captainId || null,
    });
    if (!capCheck.allowed) {
      throw new Error(capCheck.reasonAr || 'لا يمكن تحديث حالة هذا الطلب حالياً.');
    }
    const allowed = ALLOWED_STATUS_TRANSITIONS[params.order.status] || [];
    if (!allowed.includes(params.nextStatus)) {
      throw new Error('الانتقال إلى هذه الحالة غير مسموح وفق تسلسل دورة الطلب.');
    }
  }

  if (params.nextStatus === 'completed') {
    await settleOrderAtomically(params.order.id, params.actor);
    return;
  }

  const ts = nowIso();
  try {
    const updateData: Record<string, unknown> = {
      status: params.nextStatus,
      updatedAt: ts,
    };
    if (params.nextStatus === 'cancelled') {
      updateData.cancelReason = (params.note || 'إلغاء الطلب').slice(0, 290);
    }
    if (params.proofOfDeliveryNote) {
      updateData.proofOfDeliveryNote = params.proofOfDeliveryNote.slice(0, 490);
    }
    await updateDoc(doc(db, 'orders', params.order.id), updateData);

    const histId = makeId('hst');
    await setDoc(doc(db, 'orders', params.order.id, 'status_history', histId), {
      orderId: params.order.id,
      fromStatus: params.order.status,
      toStatus: params.nextStatus,
      changedBy: params.actor.uid,
      changedByName: params.actor.fullName,
      note: (params.note || params.proofOfDeliveryNote || `تغيير الحالة إلى ${params.nextStatus}`).slice(0, 490),
      createdAt: ts,
    });

    await sendNotification(
      params.order.citizenId,
      `تحديث الطلب ${params.order.orderCode}`,
      `أصبحت حالة طلبك الآن: ${params.nextStatus}`,
      'order',
      '/citizen',
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `orders/${params.order.id}`);
  }
}

export async function settleOrderAtomically(orderId: string, actor: Profile): Promise<void> {
  const ts = nowIso();
  try {
    await runTransaction(db, async (tx) => {
      // ============================================================
      // PHASE 1: ALL READS FIRST (Zero writes allowed before ALL reads finish!)
      // ============================================================
      const orderRef = doc(db, 'orders', orderId);
      const settlementRef = doc(db, 'order_settlements', orderId);
      const compWRef = doc(db, 'wallets', 'company');

      const [orderSnap, settlementSnap, compWSnap] = await Promise.all([
        tx.get(orderRef),
        tx.get(settlementRef),
        tx.get(compWRef),
      ]);

      if (!orderSnap.exists()) throw new Error('الطلب غير موجود.');
      if (settlementSnap.exists()) throw new Error('تمت تسوية هذا الطلب مسبقاً (حماية منع التكرار).');

      const order = orderSnap.data() as Order;
      if (order.settled) throw new Error('الطلب مسوّى بالفعل.');

      // Use snapshot breakdown stored on order when available so future rate changes never alter past orders
      const hasSnapshot =
        typeof order.merchantNet === 'number' || typeof order.companyFromMerchant === 'number';
      const breakdown = hasSnapshot
        ? {
            productsSubtotal: order.productsSubtotal ?? 0,
            merchantCommissionPct: order.merchantCommissionPct ?? 5,
            companyFromMerchant: order.companyFromMerchant ?? 0,
            merchantNet: order.merchantNet ?? order.merchantShare ?? 0,
            deliveryFee: order.deliveryFee ?? order.totalPrice,
            captainSharePct: order.captainSharePct ?? 80,
            captainNet: order.captainShare,
            companyFromDelivery: order.companyFromDelivery ?? order.companyShare,
            companyTotal: roundMoney(
              (order.companyFromMerchant ?? 0) + (order.companyFromDelivery ?? order.companyShare),
            ),
          }
        : calculateOrderSettlementBreakdown({
            productsSubtotal: order.productsSubtotal ?? 0,
            deliveryFee: order.deliveryFee ?? order.totalPrice,
            merchantCommissionPct: order.merchantCommissionPct ?? 5,
            captainSharePct: order.captainSharePct ?? 80,
          });

      const captainAmount = roundMoney(order.captainShare > 0 ? order.captainShare : breakdown.captainNet);
      const merchantAmount = roundMoney((order.merchantShare ?? 0) > 0 ? order.merchantShare! : breakdown.merchantNet);
      const companyAmount = roundMoney(
        (order.companyFromMerchant ?? 0) > 0
          ? breakdown.companyTotal
          : order.companyShare,
      );

      // Read captain & merchant wallets BEFORE any write
      const capDedicatedRef = order.captainId ? doc(db, 'wallets', `cap_${order.captainId}`) : null;
      const capLegacyRef = order.captainId ? doc(db, 'wallets', order.captainId) : null;
      const merDedicatedRef = order.merchantId ? doc(db, 'wallets', `mer_${order.merchantId}`) : null;
      const merLegacyRef = order.merchantId ? doc(db, 'wallets', order.merchantId) : null;

      const [capDedSnap, capLegSnap, merDedSnap, merLegSnap] = await Promise.all([
        capDedicatedRef && captainAmount > 0 ? tx.get(capDedicatedRef) : Promise.resolve(null),
        capLegacyRef && captainAmount > 0 ? tx.get(capLegacyRef) : Promise.resolve(null),
        merDedicatedRef && merchantAmount > 0 ? tx.get(merDedicatedRef) : Promise.resolve(null),
        merLegacyRef && merchantAmount > 0 ? tx.get(merLegacyRef) : Promise.resolve(null),
      ]);

      const capWSnap = capDedSnap?.exists() ? capDedSnap : capLegSnap?.exists() ? capLegSnap : null;
      const capWRef = capDedSnap?.exists() ? capDedicatedRef : capLegSnap?.exists() ? capLegacyRef : null;

      const merWSnap = merDedSnap?.exists() ? merDedSnap : merLegSnap?.exists() ? merLegSnap : null;
      const merWRef = merDedSnap?.exists() ? merDedicatedRef : merLegSnap?.exists() ? merLegacyRef : null;

      // ============================================================
      // PHASE 2: ALL WRITES AFTER ALL READS
      // ============================================================
      const pairId = `settle_${order.id}`;

      if (capWSnap && capWRef && captainAmount > 0) {
        const cw = capWSnap.data() as Wallet;
        const nextBal = roundMoney(cw.balance + captainAmount);
        tx.update(capWRef, {
          balance: nextBal,
          totalCredited: roundMoney(cw.totalCredited + captainAmount),
          updatedAt: ts,
        });
        const txId = makeId('wtx');
        tx.set(doc(db, 'wallet_transactions', txId), {
          id: txId,
          walletId: cw.id,
          ownerId: cw.ownerId,
          walletType: cw.walletType,
          type: 'order_earning',
          entrySide: 'credit',
          amount: captainAmount,
          balanceBefore: cw.balance,
          balanceAfter: nextBal,
          referenceCode: makeReferenceCode('CAP'),
          idempotencyKey: `settle_cap_${order.id}`,
          pairId,
          orderId: order.id,
          description: `أرباح توصيل الطلب ${order.orderCode} (${breakdown.captainSharePct}%)`,
          createdBy: actor.uid,
          createdAt: ts,
        });
      }

      if (merWSnap && merWRef && merchantAmount > 0) {
        const mw = merWSnap.data() as Wallet;
        const nextMerBal = roundMoney(mw.balance + merchantAmount);
        tx.update(merWRef, {
          balance: nextMerBal,
          totalCredited: roundMoney(mw.totalCredited + merchantAmount),
          updatedAt: ts,
        });
        const mtxId = makeId('wtx');
        tx.set(doc(db, 'wallet_transactions', mtxId), {
          id: mtxId,
          walletId: mw.id,
          ownerId: mw.ownerId,
          walletType: mw.walletType,
          type: 'merchant_payout',
          entrySide: 'credit',
          amount: merchantAmount,
          balanceBefore: mw.balance,
          balanceAfter: nextMerBal,
          referenceCode: makeReferenceCode('MER'),
          idempotencyKey: `settle_mer_${order.id}`,
          pairId,
          orderId: order.id,
          description: `صافي مبيعات الطلب ${order.orderCode} بعد عمولة مِرسال (${breakdown.merchantCommissionPct}%)`,
          createdBy: actor.uid,
          createdAt: ts,
        });
      }

      if (compWSnap.exists() && companyAmount > 0) {
        const compW = compWSnap.data() as Wallet;
        const nextCompBal = roundMoney(compW.balance + companyAmount);
        tx.update(compWRef, {
          balance: nextCompBal,
          totalCredited: roundMoney(compW.totalCredited + companyAmount),
          updatedAt: ts,
        });
        const txId = makeId('wtx');
        tx.set(doc(db, 'wallet_transactions', txId), {
          id: txId,
          walletId: 'company',
          ownerId: compW.ownerId,
          walletType: 'company',
          type: 'company_commission',
          entrySide: 'credit',
          amount: companyAmount,
          balanceBefore: compW.balance,
          balanceAfter: nextCompBal,
          referenceCode: makeReferenceCode('COM'),
          idempotencyKey: `settle_comp_${order.id}`,
          pairId,
          orderId: order.id,
          description: `إيراد المنصة من الطلب ${order.orderCode} (توصيل + عمولة تاجر)`,
          createdBy: actor.uid,
          createdAt: ts,
        });
      }

      tx.set(settlementRef, {
        orderId: order.id,
        orderCode: order.orderCode,
        totalPrice: order.totalPrice,
        companyShare: companyAmount,
        captainShare: captainAmount,
        merchantShare: merchantAmount,
        captainId: order.captainId || '',
        merchantId: order.merchantId || '',
        status: 'settled',
        reversed: false,
        createdAt: ts,
      });

      tx.update(orderRef, {
        status: 'completed',
        paymentStatus: 'paid',
        settlementStatus: 'settled',
        settled: true,
        updatedAt: ts,
      });

      const histId = makeId('hst');
      tx.set(doc(db, 'orders', order.id, 'status_history', histId), {
        orderId: order.id,
        fromStatus: order.status,
        toStatus: 'completed',
        changedBy: actor.uid,
        changedByName: actor.fullName,
        note: `تسوية مالية مكتملة لمرة واحدة (كابتن: ${captainAmount} ₪ · تاجر: ${merchantAmount} ₪ · منصة: ${companyAmount} ₪).`,
        createdAt: ts,
      });
    });

    await writeAuditLog('order_settled', 'order', orderId, `تسوية مالية مكتملة للطلب ${orderId}`);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `order_settlements/${orderId}`);
  }
}

export async function lookupRecipientByPhone(phone: string): Promise<{ uid: string; displayName: string; phone: string } | null> {
  const key = normalizePhoneKey(phone);
  if (!key) return null;
  try {
    const snap = await getDoc(doc(db, 'phone_directory', key));
    if (!snap.exists()) return null;
    const d = snap.data() as { uid: string; displayName: string; phone: string };
    return d;
  } catch {
    return null;
  }
}

export async function transferBetweenWallets(params: {
  sender: Profile;
  senderWalletId?: string;
  recipientUid: string;
  recipientWalletId?: string;
  recipientName: string;
  amount: number;
  note: string;
  idempotencyKey: string;
}): Promise<string> {
  const actorUid = auth.currentUser?.uid;
  if (!actorUid || actorUid !== params.sender.uid) {
    throw new Error('انتهت صلاحية الجلسة أو عدم تطابق حساب المرسل. يرجى إعادة تسجيل الدخول.');
  }
  const amt = roundMoney(params.amount);
  const srcWalletId = params.senderWalletId || params.sender.uid;
  const dstWalletId = params.recipientWalletId || params.recipientUid;
  if (amt <= 0) throw new Error('يجب أن يكون مبلغ التحويل أكبر من صفر.');
  if (srcWalletId === dstWalletId) throw new Error('لا يمكنك التحويل إلى نفس المحفظة.');

  const safeKey = params.idempotencyKey.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 96);
  if (!safeKey) throw new Error('مفتاح منع التكرار غير صالح.');

  const outTxId = `trfout_${safeKey}`;
  const inTxId = `trfin_${safeKey}`;
  const refCode = makeReferenceCode('TRF');
  const ts = nowIso();
  let alreadyExecutedRef: string | null = null;

  try {
    await runTransaction(db, async (tx) => {
      const sRef = doc(db, 'wallets', srcWalletId);
      const rRef = doc(db, 'wallets', dstWalletId);
      const outRef = doc(db, 'wallet_transactions', outTxId);
      const inRef = doc(db, 'wallet_transactions', inTxId);

      // PHASE 1: ALL READS FIRST (including idempotency guard)
      const [sSnap, rSnap, existingOutSnap] = await Promise.all([
        tx.get(sRef),
        tx.get(rRef),
        tx.get(outRef),
      ]);

      if (existingOutSnap.exists()) {
        const prev = existingOutSnap.data() as WalletTransaction;
        alreadyExecutedRef = prev.referenceCode || refCode;
        return;
      }

      if (!sSnap.exists()) throw new Error('محفظة المرسل غير مهيأة.');
      if (!rSnap.exists()) throw new Error('محفظة المستفيد غير موجودة.');

      const sW = sSnap.data() as Wallet;
      const rW = rSnap.data() as Wallet;

      if (sW.ownerId !== actorUid) {
        throw new Error('لا يمكنك استخدام محفظة شخص آخر كمحفظة مرسل.');
      }
      if (sW.isSuspended) {
        throw new Error('محفظتك موقوفة مؤقتاً ولا يمكن التحويل منها.');
      }
      if (rW.isSuspended) {
        throw new Error('محفظة المستفيد موقوفة مؤقتاً ولا يمكن التحويل إليها.');
      }
      if (sW.balance < amt) {
        throw new Error('رصيد المحفظة غير كافٍ لإتمام التحويل.');
      }

      // PHASE 2: ATOMIC WRITES
      const sAfter = roundMoney(sW.balance - amt);
      const rAfter = roundMoney(rW.balance + amt);
      const pairId = `pair_${safeKey}`;

      tx.update(sRef, {
        balance: sAfter,
        totalDebited: roundMoney(sW.totalDebited + amt),
        updatedAt: ts,
      });
      tx.update(rRef, {
        balance: rAfter,
        totalCredited: roundMoney(rW.totalCredited + amt),
        updatedAt: ts,
      });

      tx.set(outRef, {
        id: outTxId,
        walletId: sW.id,
        ownerId: sW.ownerId,
        walletType: sW.walletType,
        type: 'transfer_out',
        entrySide: 'debit',
        amount: amt,
        balanceBefore: sW.balance,
        balanceAfter: sAfter,
        referenceCode: refCode,
        idempotencyKey: `${safeKey}_out`,
        pairId,
        counterpartyName: params.recipientName,
        relatedTxId: inTxId,
        description: params.note || `تحويل مالي إلى ${params.recipientName}`,
        createdBy: actorUid,
        createdAt: ts,
      });

      tx.set(inRef, {
        id: inTxId,
        walletId: rW.id,
        ownerId: rW.ownerId,
        walletType: rW.walletType,
        type: 'transfer_in',
        entrySide: 'credit',
        amount: amt,
        balanceBefore: rW.balance,
        balanceAfter: rAfter,
        referenceCode: refCode,
        idempotencyKey: `${safeKey}_in`,
        pairId,
        counterpartyName: params.sender.fullName,
        relatedTxId: outTxId,
        description: params.note || `تحويل مالي وارد من ${params.sender.fullName}`,
        createdBy: actorUid,
        createdAt: ts,
      });
    });

    if (alreadyExecutedRef) return alreadyExecutedRef;

    await sendNotification(
      params.recipientUid,
      'حوالة مالية واردة',
      `تم استلام مبلغ ${amt.toFixed(2)} ₪ من ${params.sender.fullName} (المرجع: ${refCode})`,
      'wallet',
    );
    await sendNotification(
      params.sender.uid,
      'تم تنفيذ التحويل المالي',
      `تم إرسال ${amt.toFixed(2)} ₪ إلى ${params.recipientName} (المرجع: ${refCode})`,
      'wallet',
    );
    return refCode;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'wallet_transfer');
  }
}

export async function createTopupRequest(
  profile: Profile,
  amount: number,
  paymentMethod: TopupRequest['paymentMethod'],
  referenceNumber: string,
  receiptNote: string,
  receiptImageUrl?: string,
  walletId?: string,
): Promise<string> {
  const actorUid = auth.currentUser?.uid;
  if (!actorUid || actorUid !== profile.uid) {
    throw new Error('انتهت صلاحية الجلسة أو عدم تطابق الحساب. يرجى إعادة تسجيل الدخول.');
  }
  const cleanAmount = roundMoney(amount);
  if (!Number.isFinite(cleanAmount) || cleanAmount < 1 || cleanAmount > 500000) {
    throw new Error('مبلغ الشحن يجب أن يكون بين 1 ₪ و 500,000 ₪.');
  }
  const targetWalletId = walletId || actorUid;
  const allowedWalletIds = new Set([actorUid, `cap_${actorUid}`, `mer_${actorUid}`]);
  if (!allowedWalletIds.has(targetWalletId)) {
    throw new Error('لا يمكن إرسال طلب شحن لمحفظة لا تخص حسابك.');
  }
  const id = makeId('top');
  const ts = nowIso();
  const normalizedRef = normalizeReceiptReference(referenceNumber);
  if (normalizedRef.length < 3) {
    throw new Error('الرقم المرجعي قصير جداً. يرجى إدخال الرقم المرجعي الصحيح الظاهر على الوصل.');
  }
  const refLockId = makePaymentRefKey(paymentMethod, normalizedRef);
  const payload: TopupRequest = {
    id,
    userId: actorUid,
    walletId: targetWalletId,
    userName: profile.fullName,
    userPhone: profile.phone || '',
    amount: cleanAmount,
    paymentMethod,
    referenceNumber: normalizedRef,
    receiptNote: receiptNote.trim(),
    ...(receiptImageUrl ? { receiptImageUrl } : {}),
    status: 'pending',
    createdAt: ts,
    updatedAt: ts,
  };
  try {
    await runTransaction(db, async (tx) => {
      const refLockDoc = doc(db, 'payment_reference_registry', refLockId);
      const refSnap = await tx.get(refLockDoc);
      if (refSnap.exists()) {
        throw new Error('هذا الرقم المرجعي مستخدم مسبقاً في عملية شحن أخرى ولا يمكن تكراره نهائياً.');
      }
      tx.set(refLockDoc, {
        id: refLockId,
        provider: paymentMethod,
        normalizedRef,
        rawRef: referenceNumber.trim().slice(0, 100),
        status: 'pending',
        userId: profile.uid,
        topupId: id,
        amount: roundMoney(amount),
        createdAt: ts,
      });
      tx.set(doc(db, 'topup_requests', id), payload);
    });
    return id;
  } catch (error) {
    if (error instanceof Error && error.message.includes('مستخدم مسبقاً')) {
      throw error;
    }
    handleFirestoreError(error, OperationType.CREATE, `topup_requests/${id}`);
  }
}

export async function reviewTopupRequest(
  reqItem: TopupRequest,
  decision: 'approved' | 'rejected',
  reviewNote: string,
): Promise<void> {
  const adminUid = auth.currentUser?.uid;
  if (!adminUid) throw new Error('يجب تسجيل الدخول كمدير.');
  const ts = nowIso();

  try {
    await runTransaction(db, async (tx) => {
      const reqRef = doc(db, 'topup_requests', reqItem.id);
      const reqSnap = await tx.get(reqRef);
      if (!reqSnap.exists()) throw new Error('طلب الشحن غير موجود.');
      const current = reqSnap.data() as TopupRequest;
      if (current.status !== 'pending') throw new Error('تمت مراجعة هذا الطلب مسبقاً.');

      const refLockId = makePaymentRefKey(current.paymentMethod, current.referenceNumber);
      const refLockDoc = doc(db, 'payment_reference_registry', refLockId);
      const wRef = doc(db, 'wallets', current.walletId || current.userId);
      const [wSnap, refLockSnap] = await Promise.all([
        decision === 'approved' ? tx.get(wRef) : Promise.resolve(null),
        tx.get(refLockDoc),
      ]);

      if (decision === 'approved') {
        if (!wSnap || !wSnap.exists()) throw new Error('محفظة المستخدم غير موجودة.');
        const w = wSnap.data() as Wallet;
        const nextBal = roundMoney(w.balance + current.amount);
        tx.update(wRef, {
          balance: nextBal,
          totalCredited: roundMoney(w.totalCredited + current.amount),
          updatedAt: ts,
        });
        const txId = makeId('wtx');
        tx.set(doc(db, 'wallet_transactions', txId), {
          id: txId,
          walletId: w.id,
          ownerId: w.ownerId,
          walletType: w.walletType,
          type: 'topup',
          entrySide: 'credit',
          amount: current.amount,
          balanceBefore: w.balance,
          balanceAfter: nextBal,
          referenceCode: makeReferenceCode('TOP'),
          idempotencyKey: `topup_${current.id}`,
          description: `اعتماد شحن رصيد يدوي (${current.referenceNumber})`,
          createdBy: adminUid,
          createdAt: ts,
        });
      }

      if (refLockSnap.exists()) {
        tx.update(refLockDoc, {
          status: decision,
          reviewedBy: adminUid,
          reviewNote: reviewNote.slice(0, 280),
          updatedAt: ts,
        });
      }

      tx.update(reqRef, {
        status: decision,
        reviewedBy: adminUid,
        reviewNote: reviewNote.slice(0, 390),
        updatedAt: ts,
      });
    });

    await sendNotification(
      reqItem.userId,
      decision === 'approved' ? 'تم اعتماد طلب شحن الرصيد' : 'تم رفض طلب شحن الرصيد',
      decision === 'approved'
        ? `تمت إضافة مبلغ ${reqItem.amount.toFixed(2)} ₪ إلى محفظتك.`
        : `سبب الرفض: ${reviewNote || 'لم يتم توضيح السبب'}`,
      'wallet',
    );
    await writeAuditLog(`topup_${decision}`, 'topup_request', reqItem.id, `${decision} ${reqItem.amount} ILS for ${reqItem.userName}`);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `topup_requests/${reqItem.id}`);
  }
}

export async function createWithdrawalRequest(
  profile: Profile,
  amount: number,
  payoutMethod: WithdrawalRequest['payoutMethod'],
  accountDetails: string,
  feeAmount = 0,
  walletId?: string,
): Promise<string> {
  const actorUid = auth.currentUser?.uid;
  if (!actorUid || actorUid !== profile.uid) {
    throw new Error('انتهت صلاحية الجلسة أو عدم تطابق الحساب. يرجى إعادة تسجيل الدخول.');
  }
  if (profile.role === 'citizen') {
    throw new Error('خاصية سحب الرصيد غير متاحة لحسابات المواطنين.');
  }
  const id = makeId('wdr');
  const amt = roundMoney(amount);
  const targetWalletId = walletId || profile.uid;
  if (!Number.isFinite(amt) || amt <= 0) throw new Error('يجب أن يكون المبلغ أكبر من صفر.');
  const ts = nowIso();
  try {
    await runTransaction(db, async (tx) => {
      const wRef = doc(db, 'wallets', targetWalletId);
      const wSnap = await tx.get(wRef);
      if (!wSnap.exists()) throw new Error('محفظتك غير مهيأة.');
      const w = wSnap.data() as Wallet;
      if (w.ownerId !== actorUid) throw new Error('لا يمكنك تقديم طلب سحب من محفظة مستخدم آخر.');
      if (w.isSuspended) throw new Error('المحفظة موقوفة مؤقتاً ولا يمكن السحب منها.');
      if (w.balance < amt) throw new Error('الرصيد المتاح للسحب غير كافٍ.');

      const currentReserved = w.reservedBalance ?? 0;
      const nextBal = roundMoney(w.balance - amt);
      const nextRes = roundMoney(currentReserved + amt);

      tx.update(wRef, {
        balance: nextBal,
        reservedBalance: nextRes,
        updatedAt: ts,
      });

      const txId = makeId('wtx');
      tx.set(doc(db, 'wallet_transactions', txId), {
        id: txId,
        walletId: w.id,
        ownerId: w.ownerId,
        walletType: w.walletType,
        type: 'reserve',
        entrySide: 'debit',
        amount: amt,
        balanceBefore: w.balance,
        balanceAfter: nextBal,
        referenceCode: makeReferenceCode('RSV'),
        idempotencyKey: `reserve_${id}`,
        description: `حجز مبلغ لطلب سحب (${payoutMethod}) — ${accountDetails.trim()}`,
        createdBy: profile.uid,
        createdAt: ts,
      });

      const payload: WithdrawalRequest = {
        id,
        userId: profile.uid,
        walletId: targetWalletId,
        userName: profile.fullName,
        userPhone: profile.phone || '',
        amount: amt,
        feeAmount: roundMoney(feeAmount),
        payoutMethod,
        accountDetails: accountDetails.trim(),
        reservedFromBalance: true,
        status: 'pending',
        createdAt: ts,
        updatedAt: ts,
      };
      tx.set(doc(db, 'withdrawal_requests', id), payload);
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `withdrawal_requests/${id}`);
  }
}

export async function cancelOwnWithdrawal(reqItem: WithdrawalRequest, actor: Profile): Promise<void> {
  const ts = nowIso();
  try {
    await runTransaction(db, async (tx) => {
      const reqRef = doc(db, 'withdrawal_requests', reqItem.id);
      const reqSnap = await tx.get(reqRef);
      if (!reqSnap.exists()) throw new Error('طلب السحب غير موجود.');
      const current = reqSnap.data() as WithdrawalRequest;
      if (!['pending', 'requested'].includes(current.status)) {
        throw new Error('لا يمكن إلغاء طلب قيد التنفيذ أو مكتمل.');
      }

      if (current.reservedFromBalance) {
        const wRef = doc(db, 'wallets', current.walletId || current.userId);
        const wSnap = await tx.get(wRef);
        if (wSnap.exists()) {
          const w = wSnap.data() as Wallet;
          const resBefore = w.reservedBalance ?? 0;
          const releaseAmt = Math.min(resBefore, current.amount);
          const nextBal = roundMoney(w.balance + releaseAmt);
          const nextRes = roundMoney(resBefore - releaseAmt);
          tx.update(wRef, {
            balance: nextBal,
            reservedBalance: nextRes,
            updatedAt: ts,
          });
          if (releaseAmt > 0) {
            const txId = makeId('wtx');
            tx.set(doc(db, 'wallet_transactions', txId), {
              id: txId,
              walletId: w.id,
              ownerId: w.ownerId,
              walletType: w.walletType,
              type: 'release',
              entrySide: 'credit',
              amount: releaseAmt,
              balanceBefore: w.balance,
              balanceAfter: nextBal,
              referenceCode: makeReferenceCode('REL'),
              idempotencyKey: `release_cancel_${current.id}`,
              description: `فك حجز مبلغ بعد إلغاء طلب السحب`,
              createdBy: actor.uid,
              createdAt: ts,
            });
          }
        }
      }

      tx.update(reqRef, {
        status: 'cancelled',
        reviewNote: 'ألغاه صاحب الطلب وتم فك حجز المبلغ.',
        updatedAt: ts,
      });
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `withdrawal_requests/${reqItem.id}`);
  }
}

export async function reviewWithdrawalRequest(
  reqItem: WithdrawalRequest,
  decision: WithdrawalStatus,
  reviewNote: string,
  payoutReference?: string,
): Promise<void> {
  const adminUid = auth.currentUser?.uid;
  if (!adminUid) throw new Error('يجب تسجيل الدخول كمدير.');
  const ts = nowIso();

  try {
    await runTransaction(db, async (tx) => {
      const reqRef = doc(db, 'withdrawal_requests', reqItem.id);
      const reqSnap = await tx.get(reqRef);
      if (!reqSnap.exists()) throw new Error('طلب السحب غير موجود.');
      const current = reqSnap.data() as WithdrawalRequest;
      if (['completed', 'rejected', 'cancelled'].includes(current.status)) {
        throw new Error('هذا الطلب مغلق ولا يمكن تعديله.');
      }

      const wRef = doc(db, 'wallets', current.walletId || current.userId);
      const wSnap = await tx.get(wRef);
      if (!wSnap.exists()) throw new Error('محفظة المستخدم غير موجودة.');
      const w = wSnap.data() as Wallet;
      const resBefore = w.reservedBalance ?? 0;

      if (decision === 'completed' || decision === 'approved') {
        if (current.reservedFromBalance && resBefore >= current.amount) {
          tx.update(wRef, {
            reservedBalance: roundMoney(resBefore - current.amount),
            totalDebited: roundMoney(w.totalDebited + current.amount),
            updatedAt: ts,
          });
        } else if (!current.reservedFromBalance) {
          if (w.balance < current.amount) throw new Error('رصيد المستخدم غير كافٍ لإتمام السحب.');
          tx.update(wRef, {
            balance: roundMoney(w.balance - current.amount),
            totalDebited: roundMoney(w.totalDebited + current.amount),
            updatedAt: ts,
          });
        }
        const txId = makeId('wtx');
        tx.set(doc(db, 'wallet_transactions', txId), {
          id: txId,
          walletId: w.id,
          ownerId: w.ownerId,
          walletType: w.walletType,
          type: 'withdrawal',
          entrySide: 'debit',
          amount: current.amount,
          balanceBefore: w.balance,
          balanceAfter: current.reservedFromBalance ? w.balance : roundMoney(w.balance - current.amount),
          referenceCode: payoutReference?.trim() || makeReferenceCode('WDR'),
          idempotencyKey: `withdraw_${current.id}`,
          description: `صرف سحب رصيد إلى ${current.accountDetails}${payoutReference ? ` (مرجع: ${payoutReference})` : ''}`,
          createdBy: adminUid,
          createdAt: ts,
        });
      } else if (decision === 'rejected' || decision === 'cancelled') {
        if (current.reservedFromBalance && resBefore > 0) {
          const releaseAmt = Math.min(resBefore, current.amount);
          const nextBal = roundMoney(w.balance + releaseAmt);
          tx.update(wRef, {
            balance: nextBal,
            reservedBalance: roundMoney(resBefore - releaseAmt),
            updatedAt: ts,
          });
          const txId = makeId('wtx');
          tx.set(doc(db, 'wallet_transactions', txId), {
            id: txId,
            walletId: w.id,
            ownerId: w.ownerId,
            walletType: w.walletType,
            type: 'release',
            entrySide: 'credit',
            amount: releaseAmt,
            balanceBefore: w.balance,
            balanceAfter: nextBal,
            referenceCode: makeReferenceCode('REL'),
            idempotencyKey: `release_rej_${current.id}`,
            description: `إعادة المبلغ المحجوز بعد رفض/إلغاء طلب السحب`,
            createdBy: adminUid,
            createdAt: ts,
          });
        }
      }

      tx.update(reqRef, {
        status: decision,
        reviewedBy: adminUid,
        reviewNote: reviewNote.slice(0, 390),
        ...(payoutReference ? { payoutReference: payoutReference.trim().slice(0, 110) } : {}),
        updatedAt: ts,
      });
    });

    await sendNotification(
      reqItem.userId,
      decision === 'completed' || decision === 'approved'
        ? 'تم اعتماد وصرف طلب السحب'
        : decision === 'rejected' || decision === 'cancelled'
          ? 'تم رفض طلب السحب وإعادة المبلغ المحجوز'
          : 'تحديث حالة طلب السحب',
      reviewNote || `أصبحت حالة طلب السحب: ${decision}`,
      'wallet',
    );
    await writeAuditLog(`withdrawal_${decision}`, 'withdrawal_request', reqItem.id, `${decision} ${reqItem.amount} ILS for ${reqItem.userName}`);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `withdrawal_requests/${reqItem.id}`);
  }
}

export async function adminCreateReversalEntry(
  origTx: WalletTransaction,
  reason: string,
  adminProfile: Profile,
): Promise<void> {
  const adminUid = auth.currentUser?.uid;
  if (!adminUid || adminUid !== adminProfile.uid) {
    throw new Error('انتهت جلسة الإدارة. يرجى إعادة تسجيل الدخول.');
  }
  if (origTx.type === 'reversal') {
    throw new Error('لا يمكن تنفيذ قيد عكسي على حركة عكسية.');
  }
  const ts = nowIso();
  // Deterministic doc ID guarantees a single transaction can NEVER be reversed twice!
  const revId = `rev_${origTx.id}`;
  try {
    await runTransaction(db, async (tx) => {
      const wRef = doc(db, 'wallets', origTx.walletId);
      const revRef = doc(db, 'wallet_transactions', revId);
      const [wSnap, existingRevSnap] = await Promise.all([tx.get(wRef), tx.get(revRef)]);
      if (existingRevSnap.exists()) {
        throw new Error('تم تنفيذ قيد عكسي لهذه الحركة مسبقاً (حماية منع التكرار).');
      }
      if (!wSnap.exists()) throw new Error('المحفظة المرتبطة بالحركة غير موجودة.');
      const w = wSnap.data() as Wallet;

      const wasCredit = origTx.entrySide
        ? origTx.entrySide === 'credit'
        : ['topup', 'transfer_in', 'order_earning', 'company_commission', 'merchant_payout', 'refund', 'release'].includes(origTx.type);

      const nextBal = wasCredit
        ? roundMoney(Math.max(0, w.balance - origTx.amount))
        : roundMoney(w.balance + origTx.amount);

      tx.update(wRef, {
        balance: nextBal,
        ...(wasCredit
          ? { totalDebited: roundMoney(w.totalDebited + origTx.amount) }
          : { totalCredited: roundMoney(w.totalCredited + origTx.amount) }),
        updatedAt: ts,
      });

      tx.set(revRef, {
        id: revId,
        walletId: w.id,
        ownerId: w.ownerId,
        walletType: w.walletType,
        type: 'reversal',
        entrySide: wasCredit ? 'debit' : 'credit',
        amount: origTx.amount,
        balanceBefore: w.balance,
        balanceAfter: nextBal,
        referenceCode: makeReferenceCode('REV'),
        idempotencyKey: `reversal_of_${origTx.id}`,
        reversalOfTxId: origTx.id,
        relatedTxId: origTx.id,
        description: `قيد عكسي موثق للحركة ${origTx.referenceCode}: ${reason.trim()}`,
        createdBy: adminUid,
        createdAt: ts,
      });
    });

    await writeAuditLog('ledger_reversal', 'wallet_transaction', origTx.id, `قيد عكسي بمبلغ ${origTx.amount} ₪: ${reason}`);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `wallet_transactions/${revId}`);
  }
}

export async function adminToggleWalletSuspend(
  wallet: Wallet,
  suspend: boolean,
  reason: string,
): Promise<void> {
  try {
    await updateDoc(doc(db, 'wallets', wallet.id), {
      isSuspended: suspend,
      suspendReason: suspend ? reason.trim().slice(0, 290) : '',
      updatedAt: nowIso(),
    });
    await writeAuditLog(
      suspend ? 'wallet_suspended' : 'wallet_unsuspended',
      'wallet',
      wallet.id,
      suspend ? `تعليق المحفظة: ${reason}` : 'إعادة تفعيل المحفظة',
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `wallets/${wallet.id}`);
  }
}

export async function adminCollectRegistrationFee(
  targetType: 'captain' | 'merchant',
  app: CaptainApplication | MerchantApplication,
  feeAmount: number,
  feeReference: string,
): Promise<void> {
  const adminUid = auth.currentUser?.uid;
  if (!adminUid) throw new Error('يجب تسجيل الدخول كمدير.');
  if (app.registrationFeePaid) {
    throw new Error('تم تحصيل رسوم التسجيل مسبقاً لهذا الحساب (منع التكرار).');
  }
  const ts = nowIso();
  const amt = roundMoney(feeAmount);
  const refCode = feeReference.trim() || makeReferenceCode(targetType === 'captain' ? 'CAPFEE' : 'MERFEE');
  const collName = targetType === 'captain' ? 'captain_applications' : 'merchant_applications';

  try {
    await runTransaction(db, async (tx) => {
      const appRef = doc(db, collName, app.id);
      const appSnap = await tx.get(appRef);
      if (!appSnap.exists()) throw new Error('طلب التسجيل غير موجود.');
      const currentApp = appSnap.data() as CaptainApplication | MerchantApplication;
      if (currentApp.registrationFeePaid) throw new Error('رسوم التسجيل مسددة بالفعل.');

      const compRef = doc(db, 'wallets', 'company');
      const compSnap = await tx.get(compRef);
      if (!compSnap.exists()) throw new Error('محفظة الشركة الرئيسية غير مهيأة.');
      const cw = compSnap.data() as Wallet;
      const nextCompBal = roundMoney(cw.balance + amt);

      tx.update(compRef, {
        balance: nextCompBal,
        totalCredited: roundMoney(cw.totalCredited + amt),
        updatedAt: ts,
      });

      const txId = makeId('wtx');
      tx.set(doc(db, 'wallet_transactions', txId), {
        id: txId,
        walletId: 'company',
        ownerId: cw.ownerId,
        walletType: 'company',
        type: 'registration_fee',
        entrySide: 'credit',
        amount: amt,
        balanceBefore: cw.balance,
        balanceAfter: nextCompBal,
        referenceCode: refCode,
        idempotencyKey: `reg_fee_${targetType}_${app.userId}`,
        counterpartyName: targetType === 'captain' ? (app as CaptainApplication).fullName : (app as MerchantApplication).businessName,
        description: `تحصيل رسوم تسجيل ${targetType === 'captain' ? 'كابتن' : 'منشأة'} لمرة واحدة (${refCode})`,
        createdBy: adminUid,
        createdAt: ts,
      });

      tx.update(appRef, {
        registrationFeePaid: true,
        registrationFeeAmount: amt,
        registrationFeeRef: refCode,
        updatedAt: ts,
      });
    });

    await sendNotification(
      app.userId,
      'تم تأكيد سداد رسوم التسجيل',
      `تم تسجيل سداد مبلغ ${amt.toFixed(2)} ₪ بنجاح (المرجع: ${refCode}).`,
      'payment',
    );
    await writeAuditLog(
      `${targetType}_reg_fee_paid`,
      collName,
      app.id,
      `تحصيل رسوم تسجيل ${amt} ₪ بالمرجع ${refCode}`,
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `${collName}/${app.id}`);
  }
}

export async function adminReviewCaptainApp(
  app: CaptainApplication,
  decision: OnboardingStatus,
  reviewNote: string,
  allowedZoneIds: string[],
): Promise<void> {
  const adminUid = auth.currentUser?.uid;
  if (!adminUid) throw new Error('غير مصرح.');
  const ts = nowIso();
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'captain_applications', app.id), {
      status: decision,
      reviewNote: reviewNote.slice(0, 390),
      reviewedBy: adminUid,
      updatedAt: ts,
    });
    if (decision === 'approved' || decision === 'active') {
      batch.update(doc(db, 'profiles', app.userId), {
        role: 'captain',
        status: 'active',
        captainApproved: true,
        allowedZoneIds,
        updatedAt: ts,
      });
      batch.set(doc(db, 'user_roles', app.userId), {
        uid: app.userId,
        role: 'captain',
        grantedBy: adminUid,
        updatedAt: ts,
      });
    } else if (decision === 'suspended') {
      batch.update(doc(db, 'profiles', app.userId), {
        captainApproved: false,
        captainAvailable: false,
        status: 'suspended',
        updatedAt: ts,
      });
    }
    await batch.commit();
    if (decision === 'approved' || decision === 'active') {
      await adminEnsureEntityWallet(app.userId, `محفظة الكابتن: ${app.fullName}`, app.phone, 'captain');
    }
    await sendNotification(
      app.userId,
      decision === 'approved' || decision === 'active'
        ? 'تم اعتماد وتفعيل حسابك ككابتن في مِرسال'
        : 'تحديث حالة طلب الكابتن',
      reviewNote || `أصبحت حالة طلبك الآن: ${decision}`,
      'approval',
      '/captain',
    );
    await writeAuditLog(`captain_${decision}`, 'captain_application', app.id, `مراجعة طلب الكابتن ${app.fullName} -> ${decision}`);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `captain_applications/${app.id}`);
  }
}

export async function adminReviewMerchantApp(
  app: MerchantApplication,
  decision: OnboardingStatus,
  reviewNote: string,
  commissionPct: number,
  zones: DeliveryZone[],
): Promise<void> {
  const adminUid = auth.currentUser?.uid;
  if (!adminUid) throw new Error('غير مصرح.');
  const ts = nowIso();
  const zoneName = zones.find((z) => z.id === app.zoneId)?.nameAr || app.zoneId;
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'merchant_applications', app.id), {
      status: decision,
      reviewNote: reviewNote.slice(0, 390),
      reviewedBy: adminUid,
      updatedAt: ts,
    });
    if (decision === 'approved' || decision === 'active') {
      const merchant: Merchant = {
        id: app.userId,
        ownerId: app.userId,
        name: app.businessName,
        businessType: app.businessType,
        phone: app.phone,
        zoneId: app.zoneId,
        zoneName,
        address: app.address,
        description: app.description || '',
        ...(app.logoUrl ? { logoUrl: app.logoUrl } : {}),
        ...(app.coverUrl ? { coverUrl: app.coverUrl } : {}),
        ...(app.workingHours ? { workingHours: app.workingHours } : {}),
        ...(app.workingDays ? { workingDays: app.workingDays } : {}),
        ...(typeof app.minOrderAmount === 'number' ? { minOrderAmount: app.minOrderAmount } : {}),
        commissionPct,
        isActive: true,
        isApproved: true,
        registrationFeePaid: Boolean(app.registrationFeePaid),
        ...(app.payoutMethod ? { payoutMethod: app.payoutMethod } : {}),
        ...(app.payoutAccount ? { payoutAccount: app.payoutAccount } : {}),
        ...(app.payoutBeneficiary ? { payoutBeneficiary: app.payoutBeneficiary } : {}),
        createdAt: ts,
        updatedAt: ts,
      };
      batch.set(doc(db, 'merchants', app.userId), merchant);
      batch.update(doc(db, 'profiles', app.userId), {
        role: 'merchant',
        status: 'active',
        merchantId: app.userId,
        updatedAt: ts,
      });
      batch.set(doc(db, 'user_roles', app.userId), {
        uid: app.userId,
        role: 'merchant',
        grantedBy: adminUid,
        updatedAt: ts,
      });
    }
    await batch.commit();
    if (decision === 'approved' || decision === 'active') {
      await adminEnsureEntityWallet(app.userId, `محفظة المنشأة: ${app.businessName}`, app.phone, 'merchant');
    }
    await sendNotification(
      app.userId,
      decision === 'approved' || decision === 'active'
        ? 'تم اعتماد منشأتك في مِرسال'
        : 'تحديث حالة طلب المنشأة',
      reviewNote || `أصبحت حالة طلب منشأتك: ${decision}`,
      'approval',
      '/business',
    );
    await writeAuditLog(`merchant_${decision}`, 'merchant_application', app.id, `مراجعة طلب المنشأة ${app.businessName} -> ${decision}`);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `merchant_applications/${app.id}`);
  }
}

export async function merchantUpdatePrepStatus(
  order: Order,
  merchantPrepStatus: MerchantPrepStatus,
  rejectReason?: string,
): Promise<void> {
  const ts = nowIso();
  try {
    await updateDoc(doc(db, 'orders', order.id), {
      merchantPrepStatus,
      ...(rejectReason ? { merchantRejectReason: rejectReason.trim().slice(0, 290) } : {}),
      updatedAt: ts,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `orders/${order.id}`);
  }
}

export async function adminToggleBanPhone(
  phone: string,
  reason: string,
  isPermanent: boolean,
  expiresAt?: string,
  relatedUserId?: string,
): Promise<void> {
  const adminUid = auth.currentUser?.uid;
  if (!adminUid) throw new Error('غير مصرح.');
  const key = normalizePhoneKey(phone);
  if (!key) throw new Error('رقم الهاتف غير صالح.');
  const ts = nowIso();
  try {
    await setDoc(doc(db, 'blocked_phones', key), {
      phone: phone.trim(),
      reason: reason.trim().slice(0, 290),
      isPermanent,
      ...(expiresAt ? { expiresAt } : {}),
      blockedBy: adminUid,
      createdAt: ts,
    });
    if (relatedUserId) {
      await updateDoc(doc(db, 'profiles', relatedUserId), {
        isBanned: true,
        status: 'suspended',
        banReason: reason.trim().slice(0, 290),
        ...(expiresAt ? { banExpiresAt: expiresAt } : {}),
        captainAvailable: false,
        updatedAt: ts,
      });
    }
    await writeAuditLog('phone_banned', 'blocked_phone', key, `حظر الرقم ${phone}: ${reason}`);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `blocked_phones/${key}`);
  }
}

export async function adminUnbanPhone(phone: string, relatedUserId?: string): Promise<void> {
  const key = normalizePhoneKey(phone);
  if (!key) return;
  try {
    await deleteDoc(doc(db, 'blocked_phones', key));
    if (relatedUserId) {
      await updateDoc(doc(db, 'profiles', relatedUserId), {
        isBanned: false,
        status: 'active',
        banReason: '',
        banExpiresAt: '',
        updatedAt: nowIso(),
      });
    }
    await writeAuditLog('phone_unbanned', 'blocked_phone', key, `فك حظر الرقم ${phone}`);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `blocked_phones/${key}`);
  }
}

export async function adminUpdateUserRole(uid: string, role: UserRoleType, status: Profile['status'], captainApproved?: boolean): Promise<void> {
  const adminUid = auth.currentUser?.uid;
  if (!adminUid) throw new Error('غير مصرح.');
  const ts = nowIso();
  try {
    const updates: Record<string, unknown> = { role, status, updatedAt: ts };
    if (typeof captainApproved === 'boolean') updates.captainApproved = captainApproved;
    await updateDoc(doc(db, 'profiles', uid), updates);
    await setDoc(doc(db, 'user_roles', uid), { uid, role, grantedBy: adminUid, updatedAt: ts });
    await writeAuditLog('user_role_updated', 'profile', uid, `تحديث الدور إلى ${role} والحالة إلى ${status}`);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `profiles/${uid}`);
  }
}

export async function adminSaveZone(zone: DeliveryZone): Promise<void> {
  try {
    await setDoc(doc(db, 'delivery_zones', zone.id), { ...zone, updatedAt: nowIso() });
    await writeAuditLog('zone_saved', 'delivery_zone', zone.id, `تحديث منطقة ${zone.nameAr} — السعر الأساسي ${zone.baseFee} ₪`);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `delivery_zones/${zone.id}`);
  }
}

export async function adminSaveSettings(settings: PlatformSettings): Promise<void> {
  try {
    await setDoc(doc(db, 'platform_settings', 'global'), { ...settings, updatedAt: nowIso() });
    await writeAuditLog('settings_updated', 'platform_settings', 'global', 'تحديث إعدادات المنصة العامة');
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'platform_settings/global');
  }
}

export async function adminSaveCoupon(coupon: Coupon): Promise<void> {
  try {
    await setDoc(doc(db, 'coupons', coupon.id), coupon);
    await writeAuditLog('coupon_saved', 'coupon', coupon.id, `كوبون ${coupon.code}`);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `coupons/${coupon.id}`);
  }
}

export async function saveMerchantProduct(merchantId: string, product: MerchantProduct): Promise<void> {
  try {
    await setDoc(doc(db, 'merchants', merchantId, 'products', product.id), {
      ...product,
      merchantId,
      updatedAt: nowIso(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `merchants/${merchantId}/products/${product.id}`);
  }
}

export async function deleteMerchantProduct(merchantId: string, productId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'merchants', merchantId, 'products', productId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `merchants/${merchantId}/products/${productId}`);
  }
}

export async function fetchMerchantProductsList(merchantId: string): Promise<MerchantProduct[]> {
  try {
    const snap = await getDocs(query(collection(db, 'merchants', merchantId, 'products'), limit(200)));
    return snap.docs
      .map((d) => d.data() as MerchantProduct)
      .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, `merchants/${merchantId}/products`);
  }
}

export async function adminEnsureEntityWallet(
  ownerUid: string,
  ownerName: string,
  ownerPhone: string,
  walletType: 'captain' | 'merchant',
): Promise<boolean> {
  // Single-wallet policy (V4 Production): one account = one wallet (wallets/{uid}).
  // Legacy cap_/mer_ wallets remain untouched and are never deleted.
  const primaryRef = doc(db, 'wallets', ownerUid);
  const legacyRef = doc(db, 'wallets', walletType === 'captain' ? `cap_${ownerUid}` : `mer_${ownerUid}`);
  try {
    const [primarySnap, legacySnap] = await Promise.all([getDoc(primaryRef), getDoc(legacyRef)]);
    if (primarySnap.exists() || legacySnap.exists()) return false;
    const w: Wallet = {
      id: ownerUid,
      ownerId: ownerUid,
      ownerName: ownerName.slice(0, 120),
      ownerPhone: (ownerPhone || '').slice(0, 32),
      walletType,
      balance: 0,
      reservedBalance: 0,
      pendingBalance: 0,
      totalCredited: 0,
      totalDebited: 0,
      isSuspended: false,
      currency: 'ILS',
      updatedAt: nowIso(),
    };
    await setDoc(primaryRef, w);
    await writeAuditLog(
      'entity_wallet_created',
      'wallet',
      ownerUid,
      `إنشاء محفظة واحدة مستقلة (${walletType}) لـ ${ownerName}`,
    );
    return true;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `wallets/${ownerUid}`);
  }
}

export async function adminProvisionMissingEntityWallets(
  captains: Profile[],
  merchants: Merchant[],
): Promise<number> {
  let created = 0;
  for (const c of captains) {
    if (c.captainApproved || c.role === 'captain') {
      const ok = await adminEnsureEntityWallet(c.uid, `محفظة الكابتن: ${c.fullName}`, c.phone || '', 'captain');
      if (ok) created += 1;
    }
  }
  for (const m of merchants) {
    if (m.isApproved) {
      const ok = await adminEnsureEntityWallet(m.ownerId, `محفظة المنشأة: ${m.name}`, m.phone || '', 'merchant');
      if (ok) created += 1;
    }
  }
  return created;
}

/**
 * Idempotent backfill for existing accounts:
 * - Seeds canonical role_permissions documents ('citizen', 'captain', 'merchant', 'admin')
 * - Aligns user_roles/{uid} with profiles/{uid}.role (and promotes approved captains whose role lagged behind)
 * - Ensures every account has one independent wallet (wallets/{uid}) without touching existing balances or legacy cap_/mer_ docs
 */
export async function adminSyncExistingRolePermissions(
  profiles: Profile[],
): Promise<{ rolesSeeded: number; userRolesSynced: number; captainRolesAligned: number; walletsCreated: number }> {
  const adminUid = auth.currentUser?.uid;
  if (!adminUid) throw new Error('انتهت جلسة الإدارة، يرجى إعادة تسجيل الدخول.');
  const ts = nowIso();
  let rolesSeeded = 0;
  let userRolesSynced = 0;
  let captainRolesAligned = 0;
  let walletsCreated = 0;

  try {
    const canonicalRoles: UserRoleType[] = ['citizen', 'captain', 'merchant', 'admin'];
    for (const r of canonicalRoles) {
      await setDoc(
        doc(db, 'role_permissions', r),
        {
          role: r,
          permissions: getDefaultPermissionsForRole(r),
          updatedBy: adminUid,
          updatedAt: ts,
        },
        { merge: true },
      );
      rolesSeeded += 1;
    }

    for (const p of profiles) {
      const effectiveRole: UserRoleType =
        p.role === 'admin'
          ? 'admin'
          : p.captainApproved && p.role === 'citizen'
            ? 'captain'
            : p.role || 'citizen';

      if (p.captainApproved && p.role === 'citizen') {
        await updateDoc(doc(db, 'profiles', p.uid), {
          role: 'captain',
          updatedAt: ts,
        });
        captainRolesAligned += 1;
      }

      const urRef = doc(db, 'user_roles', p.uid);
      const urSnap = await getDoc(urRef);
      if (!urSnap.exists() || urSnap.data()?.role !== effectiveRole) {
        await setDoc(urRef, {
          uid: p.uid,
          role: effectiveRole,
          grantedBy: adminUid,
          updatedAt: ts,
        });
        userRolesSynced += 1;
      }

      const primaryRef = doc(db, 'wallets', p.uid);
      const legacyCapRef = doc(db, 'wallets', `cap_${p.uid}`);
      const legacyMerRef = doc(db, 'wallets', `mer_${p.uid}`);
      const [primarySnap, legCapSnap, legMerSnap] = await Promise.all([
        getDoc(primaryRef),
        effectiveRole === 'captain' ? getDoc(legacyCapRef) : Promise.resolve(null),
        effectiveRole === 'merchant' ? getDoc(legacyMerRef) : Promise.resolve(null),
      ]);
      if (!primarySnap.exists() && !legCapSnap?.exists() && !legMerSnap?.exists()) {
        const wType = effectiveRole === 'admin' ? 'citizen' : effectiveRole;
        const w: Wallet = {
          id: p.uid,
          ownerId: p.uid,
          ownerName: (p.fullName || 'مستخدم مِرسال').slice(0, 120),
          ownerPhone: (p.phone || '').slice(0, 32),
          walletType: wType,
          balance: 0,
          reservedBalance: 0,
          pendingBalance: 0,
          totalCredited: 0,
          totalDebited: 0,
          isSuspended: false,
          currency: 'ILS',
          updatedAt: ts,
        };
        await setDoc(primaryRef, w);
        walletsCreated += 1;
      }
    }

    await writeAuditLog(
      'role_permissions_backfilled',
      'system',
      'rbac',
      `مزامنة الصلاحيات: ${rolesSeeded} أدوار، ${userRolesSynced} تعيينات، ${captainRolesAligned} تصحيح كباتن، ${walletsCreated} محافظ جديدة`,
    );
    return { rolesSeeded, userRolesSynced, captainRolesAligned, walletsCreated };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'role_permissions');
  }
}

export async function createSupportTicket(
  profile: Profile,
  subject: string,
  message: string,
  category: SupportTicket['category'],
  orderCode?: string,
): Promise<string> {
  const id = makeId('tkt');
  const ts = nowIso();
  const ticket: SupportTicket = {
    id,
    userId: profile.uid,
    userName: profile.fullName,
    userPhone: profile.phone || '',
    role: profile.role,
    subject: subject.trim(),
    message: message.trim(),
    category,
    ...(orderCode ? { orderCode: orderCode.trim() } : {}),
    status: 'open',
    createdAt: ts,
    updatedAt: ts,
  };
  try {
    await setDoc(doc(db, 'support_tickets', id), ticket);
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `support_tickets/${id}`);
  }
}

export async function adminReplyTicket(ticket: SupportTicket, status: SupportTicket['status'], adminReply: string): Promise<void> {
  try {
    await updateDoc(doc(db, 'support_tickets', ticket.id), {
      status,
      adminReply: adminReply.trim().slice(0, 990),
      updatedAt: nowIso(),
    });
    await sendNotification(ticket.userId, `رد الدعم الفني: ${ticket.subject}`, adminReply.slice(0, 300), 'system', '/support');
    await writeAuditLog('ticket_replied', 'support_ticket', ticket.id, `تحديث التذكرة إلى ${status}`);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `support_tickets/${ticket.id}`);
  }
}

export async function markNotificationRead(notifId: string): Promise<void> {
  try {
    await updateDoc(doc(db, 'user_notifications', notifId), { isRead: true });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `user_notifications/${notifId}`);
  }
}

export async function fetchOrderStatusHistory(orderId: string) {
  try {
    const snap = await getDocs(
      query(collection(db, 'orders', orderId, 'status_history'), orderBy('createdAt', 'desc'), limit(30)),
    );
    return snap.docs.map((d) => d.data());
  } catch {
    return [];
  }
}

export async function fetchRecentAdminData() {
  const [
    profiles,
    orders,
    topups,
    withdrawals,
    capApps,
    merApps,
    tickets,
    auditLogs,
    blocked,
    wallets,
    walletTxs,
    settlements,
    coupons,
    merchants,
    manualPaymentMethods,
    refunds,
    cancellations,
    conversations,
  ] = await Promise.all([
    getDocs(query(collection(db, 'profiles'), limit(200))),
    getDocs(query(collection(db, 'orders'), limit(200))),
    getDocs(query(collection(db, 'topup_requests'), limit(100))),
    getDocs(query(collection(db, 'withdrawal_requests'), limit(100))),
    getDocs(query(collection(db, 'captain_applications'), limit(100))),
    getDocs(query(collection(db, 'merchant_applications'), limit(100))),
    getDocs(query(collection(db, 'support_tickets'), limit(100))),
    getDocs(query(collection(db, 'audit_logs'), limit(100))),
    getDocs(query(collection(db, 'blocked_phones'), limit(100))),
    getDocs(query(collection(db, 'wallets'), limit(200))),
    getDocs(query(collection(db, 'wallet_transactions'), limit(200))),
    getDocs(query(collection(db, 'order_settlements'), limit(200))),
    getDocs(query(collection(db, 'coupons'), limit(100))),
    getDocs(query(collection(db, 'merchants'), limit(100))),
    getDocs(query(collection(db, 'manual_payment_methods'), limit(50))),
    getDocs(query(collection(db, 'refund_requests'), limit(100))),
    getDocs(query(collection(db, 'order_cancellation_requests'), limit(100))),
    getDocs(query(collection(db, 'support_conversations'), limit(100))),
  ]);

  return {
    profiles: profiles.docs.map((d) => d.data() as Profile),
    orders: orders.docs.map((d) => d.data() as Order).sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    topups: topups.docs.map((d) => d.data() as TopupRequest).sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    withdrawals: withdrawals.docs.map((d) => d.data() as WithdrawalRequest).sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    captainApps: capApps.docs.map((d) => d.data() as CaptainApplication).sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    merchantApps: merApps.docs.map((d) => d.data() as MerchantApplication).sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    tickets: tickets.docs.map((d) => d.data() as SupportTicket).sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    auditLogs: auditLogs.docs.map((d) => d.data() as AuditLog).sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    blockedPhones: blocked.docs.map((d) => d.data() as BlockedPhone),
    wallets: wallets.docs.map((d) => d.data() as Wallet),
    walletTxs: walletTxs.docs.map((d) => d.data() as WalletTransaction).sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    settlements: settlements.docs.map((d) => d.data()),
    coupons: coupons.docs.map((d) => d.data() as Coupon),
    merchants: merchants.docs.map((d) => d.data() as Merchant),
    manualPaymentMethods: manualPaymentMethods.docs
      .map((d) => d.data() as ManualPaymentMethod)
      .sort((a, b) => a.sortOrder - b.sortOrder),
    refunds: refunds.docs.map((d) => d.data() as RefundRequest).sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    cancellations: cancellations.docs
      .map((d) => d.data() as OrderCancellationRequest)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    conversations: conversations.docs
      .map((d) => d.data() as SupportConversation)
      .sort((a, b) => b.lastMessageAt.localeCompare(a.lastMessageAt)),
  };
}

export async function validateCouponByCode(code: string): Promise<Coupon | null> {
  const clean = code.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '');
  if (!clean) return null;
  try {
    const snap = await getDoc(doc(db, 'coupons', clean));
    if (!snap.exists()) return null;
    const c = snap.data() as Coupon;
    if (!c.isActive || c.usedCount >= c.maxUses) return null;
    return c;
  } catch {
    return null;
  }
}

export async function fetchUserOrdersByField(field: 'citizenId' | 'captainId' | 'merchantId', uid: string): Promise<Order[]> {
  const snap = await getDocs(query(collection(db, 'orders'), where(field, '==', uid), limit(100)));
  return snap.docs.map((d) => d.data() as Order).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

// ============================================================
// Manual Payment Methods (Admin-controlled receiving channels)
// ============================================================

export async function fetchActiveManualPaymentMethods(): Promise<ManualPaymentMethod[]> {
  try {
    const snap = await getDocs(query(collection(db, 'manual_payment_methods'), limit(50)));
    return snap.docs
      .map((d) => d.data() as ManualPaymentMethod)
      .filter((m) => m.isActive)
      .sort((a, b) => a.sortOrder - b.sortOrder);
  } catch {
    return [];
  }
}

export async function adminSaveManualPaymentMethod(
  method: Omit<ManualPaymentMethod, 'createdAt' | 'updatedAt'> & { createdAt?: string },
): Promise<void> {
  const ts = nowIso();
  const payload: ManualPaymentMethod = {
    ...method,
    id: method.id || makeId('mpm'),
    name: method.name.trim(),
    beneficiaryName: method.beneficiaryName.trim(),
    accountNumber: method.accountNumber.trim(),
    providerOrBank: method.providerOrBank.trim(),
    instructions: method.instructions.trim(),
    sortOrder: Number(method.sortOrder) || 0,
    minAmount: Math.max(0, roundMoney(Number(method.minAmount) || 0)),
    maxAmount: Math.max(1, roundMoney(Number(method.maxAmount) || 5000)),
    createdAt: method.createdAt || ts,
    updatedAt: ts,
  };
  try {
    await setDoc(doc(db, 'manual_payment_methods', payload.id), payload);
    await writeAuditLog('manual_payment_method_saved', 'manual_payment_method', payload.id, `حفظ وسيلة شحن يدوي: ${payload.name}`);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `manual_payment_methods/${payload.id}`);
  }
}

export async function adminDeleteManualPaymentMethod(methodId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'manual_payment_methods', methodId));
    await writeAuditLog('manual_payment_method_deleted', 'manual_payment_method', methodId, 'حذف وسيلة شحن يدوي');
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `manual_payment_methods/${methodId}`);
  }
}

// ============================================================
// Smart Order Cancellation & Atomic Refund Engine
// ============================================================

export const FREE_CANCEL_STATUSES: OrderStatus[] = ['pending', 'searching_captain', 'offered'];

export async function cancelOrderWithPolicy(params: {
  order: Order;
  actor: Profile;
  reason: string;
}): Promise<{ refunded: boolean; refundAmount: number }> {
  if (!FREE_CANCEL_STATUSES.includes(params.order.status)) {
    throw new Error('لا يمكن الإلغاء المجاني بعد قبول الطلب. يرجى إرسال "طلب إلغاء ومراجعة" للإدارة.');
  }

  const ts = nowIso();
  const cleanReason = (params.reason.trim() || 'إلغاء مجاني من العميل قبل قبول الكابتن').slice(0, 290);
  let refunded = false;
  let refundAmount = 0;

  try {
    await runTransaction(db, async (tx) => {
      const orderRef = doc(db, 'orders', params.order.id);
      const orderSnap = await tx.get(orderRef);
      if (!orderSnap.exists()) throw new Error('الطلب غير موجود.');
      const current = orderSnap.data() as Order;

      if (current.citizenId !== params.actor.uid) {
        throw new Error('لا يمكنك إلغاء طلب يخص مستخدماً آخر.');
      }
      if (!FREE_CANCEL_STATUSES.includes(current.status)) {
        throw new Error('تم قبول الطلب بالفعل، يرجى إرسال طلب إلغاء ومراجعة للإدارة.');
      }

      const needsWalletRefund = current.paymentMethod === 'wallet' && current.paymentStatus === 'paid' && current.totalPrice > 0;
      const refundId = `refund_${current.id}`;
      const refundRef = doc(db, 'refund_requests', refundId);
      const existingRefundSnap = needsWalletRefund ? await tx.get(refundRef) : null;

      if (needsWalletRefund && !existingRefundSnap?.exists()) {
        const wRef = doc(db, 'wallets', current.citizenId);
        const wSnap = await tx.get(wRef);
        if (!wSnap.exists()) throw new Error('لم يتم العثور على محفظة العميل لإتمام الاسترداد.');
        const w = wSnap.data() as Wallet;
        const amt = roundMoney(current.totalPrice);
        const nextBal = roundMoney(w.balance + amt);
        const txId = makeId('wtx');

        tx.update(wRef, {
          balance: nextBal,
          totalCredited: roundMoney(w.totalCredited + amt),
          updatedAt: ts,
        });

        tx.set(doc(db, 'wallet_transactions', txId), {
          id: txId,
          walletId: w.id,
          ownerId: w.ownerId,
          walletType: w.walletType,
          type: 'refund',
          entrySide: 'credit',
          amount: amt,
          balanceBefore: w.balance,
          balanceAfter: nextBal,
          referenceCode: makeReferenceCode('RFD'),
          idempotencyKey: `refund_order_${current.id}`,
          orderId: current.id,
          description: `استرداد تلقائي كامل لإلغاء الطلب ${current.orderCode} قبل القبول`,
          createdBy: params.actor.uid,
          createdAt: ts,
        });

        const refundDoc: RefundRequest = {
          id: refundId,
          orderId: current.id,
          orderCode: current.orderCode,
          citizenId: current.citizenId,
          citizenName: current.citizenName,
          amount: amt,
          paymentMethod: current.paymentMethod,
          reason: cleanReason,
          source: 'free_cancel',
          idempotencyKey: `refund_order_${current.id}`,
          status: 'completed',
          walletTxId: txId,
          createdAt: ts,
          updatedAt: ts,
        };
        tx.set(refundRef, refundDoc);
        refunded = true;
        refundAmount = amt;
      }

      tx.update(orderRef, {
        status: 'cancelled',
        cancelReason: cleanReason,
        ...(needsWalletRefund ? { paymentStatus: 'refunded' } : {}),
        updatedAt: ts,
      });

      const histId = makeId('hst');
      tx.set(doc(db, 'orders', current.id, 'status_history', histId), {
        orderId: current.id,
        fromStatus: current.status,
        toStatus: 'cancelled',
        changedBy: params.actor.uid,
        changedByName: params.actor.fullName,
        note: needsWalletRefund
          ? `إلغاء مجاني مع استرداد تلقائي بقيمة ${current.totalPrice.toFixed(2)} ₪ للمحفظة.`
          : 'إلغاء مجاني من العميل (لا توجد حركة مالية مخصومة).',
        createdAt: ts,
      });
    });

    if (refunded) {
      await sendNotification(
        params.actor.uid,
        `تم إلغاء الطلب ${params.order.orderCode} واسترداد المبلغ`,
        `تمت إعادة ${refundAmount.toFixed(2)} ₪ إلى محفظتك في مِرسال تلقائياً.`,
        'wallet',
        '/citizen',
      );
    }
    return { refunded, refundAmount };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `orders/${params.order.id}`);
  }
}

export async function requestOrderCancellation(params: {
  order: Order;
  actor: Profile;
  reason: string;
}): Promise<string> {
  const cleanReason = params.reason.trim();
  if (cleanReason.length < 4) {
    throw new Error('يرجى كتابة سبب واضح لطلب الإلغاء.');
  }
  const id = `creq_${params.order.id}`;
  const ts = nowIso();
  const payload: OrderCancellationRequest = {
    id,
    orderId: params.order.id,
    orderCode: params.order.orderCode,
    citizenId: params.actor.uid,
    citizenName: params.actor.fullName,
    orderStatusAtRequest: params.order.status,
    paymentMethod: params.order.paymentMethod,
    paymentStatus: params.order.paymentStatus,
    amount: roundMoney(params.order.totalPrice),
    reason: cleanReason.slice(0, 490),
    status: 'pending',
    createdAt: ts,
    updatedAt: ts,
  };
  try {
    await setDoc(doc(db, 'order_cancellation_requests', id), payload);
    await writeAuditLog('cancellation_requested', 'order', params.order.id, `طلب إلغاء ومراجعة للطلب ${params.order.orderCode}`);
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `order_cancellation_requests/${id}`);
  }
}

export async function adminRefundOrderAtomically(params: {
  orderId: string;
  adminProfile: Profile;
  reason: string;
  source: RefundRequest['source'];
}): Promise<{ refunded: boolean; amount: number }> {
  const ts = nowIso();
  let refunded = false;
  let amount = 0;

  try {
    await runTransaction(db, async (tx) => {
      const orderRef = doc(db, 'orders', params.orderId);
      const refundId = `refund_${params.orderId}`;
      const refundRef = doc(db, 'refund_requests', refundId);

      const orderSnap = await tx.get(orderRef);
      const existingRefundSnap = await tx.get(refundRef);
      if (!orderSnap.exists()) throw new Error('الطلب غير موجود.');
      const order = orderSnap.data() as Order;

      if (existingRefundSnap.exists() && (existingRefundSnap.data() as RefundRequest).status === 'completed') {
        throw new Error('تم استرداد مبلغ هذا الطلب مسبقاً (حماية منع التكرار).');
      }

      if (order.paymentMethod === 'wallet' && order.paymentStatus === 'paid' && order.totalPrice > 0) {
        const wRef = doc(db, 'wallets', order.citizenId);
        const wSnap = await tx.get(wRef);
        if (!wSnap.exists()) throw new Error('محفظة العميل غير موجودة.');
        const w = wSnap.data() as Wallet;
        const amt = roundMoney(order.totalPrice);
        const nextBal = roundMoney(w.balance + amt);
        const txId = makeId('wtx');

        tx.update(wRef, {
          balance: nextBal,
          totalCredited: roundMoney(w.totalCredited + amt),
          updatedAt: ts,
        });

        tx.set(doc(db, 'wallet_transactions', txId), {
          id: txId,
          walletId: w.id,
          ownerId: w.ownerId,
          walletType: w.walletType,
          type: 'refund',
          entrySide: 'credit',
          amount: amt,
          balanceBefore: w.balance,
          balanceAfter: nextBal,
          referenceCode: makeReferenceCode('RFD'),
          idempotencyKey: `refund_order_${order.id}`,
          orderId: order.id,
          description: `استرداد إداري للطلب ${order.orderCode}: ${params.reason.trim()}`,
          createdBy: params.adminProfile.uid,
          createdAt: ts,
        });

        tx.set(refundRef, {
          id: refundId,
          orderId: order.id,
          orderCode: order.orderCode,
          citizenId: order.citizenId,
          citizenName: order.citizenName,
          amount: amt,
          paymentMethod: order.paymentMethod,
          reason: params.reason.trim().slice(0, 490),
          source: params.source,
          idempotencyKey: `refund_order_${order.id}`,
          status: 'completed',
          reviewedBy: params.adminProfile.uid,
          reviewNote: params.reason.trim().slice(0, 490),
          walletTxId: txId,
          createdAt: ts,
          updatedAt: ts,
        });

        tx.update(orderRef, {
          status: 'cancelled',
          paymentStatus: 'refunded',
          cancelReason: params.reason.trim().slice(0, 290),
          updatedAt: ts,
        });
        refunded = true;
        amount = amt;
      } else {
        tx.update(orderRef, {
          status: 'cancelled',
          cancelReason: params.reason.trim().slice(0, 290),
          updatedAt: ts,
        });
      }

      const histId = makeId('hst');
      tx.set(doc(db, 'orders', order.id, 'status_history', histId), {
        orderId: order.id,
        fromStatus: order.status,
        toStatus: 'cancelled',
        changedBy: params.adminProfile.uid,
        changedByName: params.adminProfile.fullName,
        note: refunded
          ? `إلغاء الطلب بقرار الإدارة واسترداد ${amount.toFixed(2)} ₪ لمحفظة العميل.`
          : `إلغاء الطلب بقرار الإدارة: ${params.reason.trim()}`,
        createdAt: ts,
      });
    });

    await writeAuditLog('admin_order_refund_cancel', 'order', params.orderId, `${refunded ? `استرداد ${amount} ₪` : 'إلغاء بدون استرداد مالي'}: ${params.reason}`);
    return { refunded, amount };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `refund_requests/refund_${params.orderId}`);
  }
}

export async function adminReviewCancellationRequest(params: {
  reqItem: OrderCancellationRequest;
  decision: 'approved' | 'rejected';
  reviewNote: string;
  adminProfile: Profile;
}): Promise<void> {
  const ts = nowIso();
  try {
    let refundCreated = false;
    if (params.decision === 'approved') {
      const res = await adminRefundOrderAtomically({
        orderId: params.reqItem.orderId,
        adminProfile: params.adminProfile,
        reason: params.reviewNote || params.reqItem.reason,
        source: 'cancel_request',
      });
      refundCreated = res.refunded;
    }

    await updateDoc(doc(db, 'order_cancellation_requests', params.reqItem.id), {
      status: params.decision,
      refundCreated,
      reviewedBy: params.adminProfile.uid,
      reviewNote: params.reviewNote.trim().slice(0, 490),
      updatedAt: ts,
    });

    await sendNotification(
      params.reqItem.citizenId,
      params.decision === 'approved'
        ? `تمت الموافقة على إلغاء الطلب ${params.reqItem.orderCode}`
        : `تم رفض طلب إلغاء الطلب ${params.reqItem.orderCode}`,
      params.reviewNote || (refundCreated ? 'تمت إعادة المبلغ إلى محفظتك.' : 'يرجى مراجعة تفاصيل الطلب.'),
      'order',
      '/citizen',
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `order_cancellation_requests/${params.reqItem.id}`);
  }
}

// ============================================================
// Real-Time Support Conversations (Citizen <-> Admin Live Chat)
// ============================================================

export async function createSupportConversation(params: {
  profile: Profile;
  category: SupportConversationCategory;
  subject: string;
  firstMessage: string;
  orderCode?: string;
  imageUrl?: string;
}): Promise<string> {
  const convId = makeId('conv');
  const msgId = makeId('msg');
  const ts = nowIso();
  const preview = (params.firstMessage.trim() || 'مرفق صورة').slice(0, 380);

  const conv: SupportConversation = {
    id: convId,
    userId: params.profile.uid,
    userName: params.profile.fullName,
    userPhone: params.profile.phone || '',
    userRole: params.profile.role,
    category: params.category,
    subject: params.subject.trim().slice(0, 155) || 'استفسار عام',
    ...(params.orderCode ? { orderCode: params.orderCode.trim().slice(0, 40) } : {}),
    status: 'open',
    lastMessageText: preview,
    lastMessageAt: ts,
    unreadByAdmin: 1,
    unreadByUser: 0,
    createdAt: ts,
    updatedAt: ts,
  };

  const msg: SupportMessage = {
    id: msgId,
    conversationId: convId,
    senderId: params.profile.uid,
    senderName: params.profile.fullName,
    senderRole: params.profile.role,
    text: params.firstMessage.trim().slice(0, 1990),
    ...(params.imageUrl ? { imageUrl: params.imageUrl } : {}),
    ...(params.orderCode ? { orderCode: params.orderCode.trim().slice(0, 40) } : {}),
    isRead: false,
    createdAt: ts,
  };

  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'support_conversations', convId), conv);
    batch.set(doc(db, 'support_conversations', convId, 'messages', msgId), msg);
    await batch.commit();
    return convId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `support_conversations/${convId}`);
  }
}

export async function sendSupportMessage(params: {
  conversation: SupportConversation;
  sender: Profile;
  senderIsAdmin: boolean;
  text: string;
  imageUrl?: string;
  orderCode?: string;
}): Promise<void> {
  const cleanText = params.text.trim();
  if (!cleanText && !params.imageUrl) return;

  const msgId = makeId('msg');
  const ts = nowIso();
  const preview = (cleanText || 'مرفق صورة').slice(0, 380);

  const msg: SupportMessage = {
    id: msgId,
    conversationId: params.conversation.id,
    senderId: params.sender.uid,
    senderName: params.senderIsAdmin ? `${params.sender.fullName} (الإدارة)` : params.sender.fullName,
    senderRole: params.senderIsAdmin ? 'admin' : params.sender.role,
    text: cleanText.slice(0, 1990),
    ...(params.imageUrl ? { imageUrl: params.imageUrl } : {}),
    ...(params.orderCode ? { orderCode: params.orderCode.trim().slice(0, 40) } : {}),
    isRead: false,
    createdAt: ts,
  };

  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'support_conversations', params.conversation.id, 'messages', msgId), msg);
    batch.update(doc(db, 'support_conversations', params.conversation.id), {
      lastMessageText: preview,
      lastMessageAt: ts,
      updatedAt: ts,
      ...(params.senderIsAdmin
        ? {
            unreadByUser: (params.conversation.unreadByUser || 0) + 1,
            unreadByAdmin: 0,
            status: params.conversation.status === 'closed' ? 'open' : params.conversation.status,
          }
        : {
            unreadByAdmin: (params.conversation.unreadByAdmin || 0) + 1,
            unreadByUser: 0,
            status: 'open',
          }),
    });
    await batch.commit();

    if (params.senderIsAdmin) {
      await sendNotification(
        params.conversation.userId,
        `رد جديد من إدارة مِرسال`,
        preview.slice(0, 200),
        'system',
        '/citizen',
      );
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `support_conversations/${params.conversation.id}`);
  }
}

export async function adminUpdateSupportConversation(
  convId: string,
  updates: {
    status?: SupportConversationStatus;
    assignedAdminId?: string;
    assignedAdminName?: string;
    internalNote?: string;
    unreadByAdmin?: number;
  },
): Promise<void> {
  try {
    await updateDoc(doc(db, 'support_conversations', convId), {
      ...updates,
      updatedAt: nowIso(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `support_conversations/${convId}`);
  }
}

export async function markConversationReadByUser(convId: string): Promise<void> {
  try {
    await updateDoc(doc(db, 'support_conversations', convId), {
      unreadByUser: 0,
      updatedAt: nowIso(),
    });
  } catch {
    // Non-critical
  }
}

// ============================================================
// V8 Agreements (with electronic signature) & Captain Vest Custody Deposit
// ============================================================

export async function saveAgreementAcceptance(params: {
  profile: Profile;
  agreementType: AgreementAcceptance['agreementType'];
  version: string;
  signatureDataUrl?: string;
}): Promise<string> {
  const id = makeId('agr');
  const payload: AgreementAcceptance = {
    id,
    userId: params.profile.uid,
    userName: params.profile.fullName,
    role: params.profile.role === 'admin' ? 'citizen' : params.profile.role,
    agreementType: params.agreementType,
    version: params.version,
    acceptedAt: nowIso(),
    method: params.signatureDataUrl ? 'electronic_signature' : 'checkbox',
    ...(params.signatureDataUrl ? { signatureDataUrl: params.signatureDataUrl } : {}),
  };
  await setDoc(doc(db, 'agreement_acceptances', id), payload);
  return id;
}

export async function recordCaptainVestDeposit(params: {
  captainApp: CaptainApplication;
  amount: number;
  paymentMethod: string;
  referenceCode: string;
  vestReceived: boolean;
  note?: string;
}): Promise<void> {
  const adminUid = auth.currentUser?.uid;
  if (!adminUid) throw new Error('غير مصرح.');
  if (params.captainApp.vestDepositStatus === 'paid') {
    throw new Error('تم تسجيل عهدة الفيست (CAPTAIN VEST DEPOSIT) مسبقاً لهذا الكابتن.');
  }
  const depId = `vest_${params.captainApp.userId}`;
  const ts = nowIso();
  const rec: VestDepositRecord = {
    id: depId,
    captainUserId: params.captainApp.userId,
    captainName: params.captainApp.fullName,
    amount: roundMoney(params.amount || 100),
    paymentMethod: params.paymentMethod || 'jawwal_pay',
    referenceCode: (params.referenceCode || makeReferenceCode('VEST')).trim(),
    paymentStatus: 'paid',
    vestReceived: params.vestReceived,
    refundStatus: 'none',
    handledBy: adminUid,
    ...(params.note ? { note: params.note.trim().slice(0, 300) } : {}),
    paidAt: ts,
    updatedAt: ts,
  };

  // Tracked as SEPARATE refundable custody record (NOT automatic company revenue!)
  const batch = writeBatch(db);
  batch.set(doc(db, 'vest_deposits', depId), rec);
  batch.update(doc(db, 'captain_applications', params.captainApp.id), {
    vestDepositStatus: 'paid',
    vestReceived: params.vestReceived,
    registrationFeePaid: true,
    registrationFeeAmount: rec.amount,
    registrationFeeRef: rec.referenceCode,
    updatedAt: ts,
  });
  await batch.commit();
  await writeAuditLog(
    'captain_vest_deposit_recorded',
    'vest_deposits',
    depId,
    `CAPTAIN VEST DEPOSIT عهدة مستردة ${rec.amount} ₪ للكابتن ${rec.captainName} (مرجع: ${rec.referenceCode})`,
  );
}

export async function refundCaptainVestDeposit(params: {
  captainAppId: string;
  captainUserId: string;
  note: string;
}): Promise<void> {
  const adminUid = auth.currentUser?.uid;
  if (!adminUid) throw new Error('غير مصرح.');
  const depId = `vest_${params.captainUserId}`;
  const ts = nowIso();
  const batch = writeBatch(db);
  batch.update(doc(db, 'vest_deposits', depId), {
    paymentStatus: 'refunded',
    refundStatus: 'refunded',
    refundedAt: ts,
    note: params.note.trim().slice(0, 300),
    updatedAt: ts,
  });
  batch.update(doc(db, 'captain_applications', params.captainAppId), {
    vestDepositStatus: 'refunded',
    updatedAt: ts,
  });
  await batch.commit();
  await writeAuditLog('captain_vest_deposit_refunded', 'vest_deposits', depId, `استرداد عهدة الفيست: ${params.note}`);
}

export async function verifyCitizenPhoneStatus(uid: string, phone: string, zoneId?: string, zoneName?: string): Promise<void> {
  const ts = nowIso();
  await updateDoc(doc(db, 'profiles', uid), {
    phone: phone.trim(),
    phoneVerified: true,
    verificationStatus: 'verified',
    verificationMethod: 'otp_sms',
    ...(zoneId ? { zoneId } : {}),
    ...(zoneName ? { zoneName } : {}),
    updatedAt: ts,
  });
  const key = normalizePhoneKey(phone);
  if (key) {
    await setDoc(doc(db, 'phone_directory', key), {
      phone: phone.trim(),
      uid,
      displayName: auth.currentUser?.displayName || 'مواطن مِرسال',
      updatedAt: ts,
    });
  }
}

export async function fetchVestDeposits(): Promise<VestDepositRecord[]> {
  try {
    const snap = await getDocs(query(collection(db, 'vest_deposits'), limit(150)));
    return snap.docs.map((d) => d.data() as VestDepositRecord).sort((a, b) => b.paidAt.localeCompare(a.paidAt));
  } catch {
    return [];
  }
}

export async function finalizePhoneCitizenRegistration(params: {
  uid: string;
  email: string;
  fullName: string;
  phone: string;
  phoneVerified: boolean;
  verificationStatus: 'verified' | 'unverified';
  verificationMethod: 'otp_sms' | 'fallback_unverified';
  zoneId: string;
  zoneName: string;
}): Promise<void> {
  const ts = nowIso();
  const profileRef = doc(db, 'profiles', params.uid);
  const walletRef = doc(db, 'wallets', params.uid);
  const cleanName = params.fullName.trim().slice(0, 120);
  const cleanPhone = params.phone.trim().slice(0, 32);

  const pSnap = await getDoc(profileRef);
  if (!pSnap.exists()) {
    const profile: Profile = {
      uid: params.uid,
      fullName: cleanName,
      email: params.email,
      phone: cleanPhone,
      role: 'citizen',
      status: 'active',
      isBanned: false,
      captainApproved: false,
      captainAvailable: false,
      allowedZoneIds: [],
      phoneVerified: params.phoneVerified,
      verificationStatus: params.verificationStatus,
      verificationMethod: params.verificationMethod,
      zoneId: params.zoneId,
      zoneName: params.zoneName,
      createdAt: ts,
      updatedAt: ts,
    };
    await setDoc(profileRef, profile);
  } else {
    await updateDoc(profileRef, {
      fullName: cleanName,
      phone: cleanPhone,
      phoneVerified: params.phoneVerified,
      verificationStatus: params.verificationStatus,
      verificationMethod: params.verificationMethod,
      zoneId: params.zoneId,
      zoneName: params.zoneName,
      updatedAt: ts,
    });
  }

  const wSnap = await getDoc(walletRef);
  if (!wSnap.exists()) {
    const wallet: Wallet = {
      id: params.uid,
      ownerId: params.uid,
      ownerName: cleanName,
      ownerPhone: cleanPhone,
      walletType: 'citizen',
      balance: 0,
      totalCredited: 0,
      totalDebited: 0,
      currency: 'ILS',
      updatedAt: ts,
    };
    await setDoc(walletRef, wallet);
  } else {
    await updateDoc(walletRef, {
      ownerName: cleanName,
      ownerPhone: cleanPhone,
      updatedAt: ts,
    });
  }

  const key = normalizePhoneKey(cleanPhone);
  if (key) {
    await setDoc(doc(db, 'phone_directory', key), {
      phone: cleanPhone,
      uid: params.uid,
      displayName: cleanName,
      updatedAt: ts,
    });
  }
}

