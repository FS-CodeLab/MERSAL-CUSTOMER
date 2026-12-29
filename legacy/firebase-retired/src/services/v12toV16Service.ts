import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  runTransaction,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import { auth, db, extractFriendlyError } from '../lib/firebase';
import {
  makeId,
  makePaymentRefKey,
  normalizeNationalId,
  normalizePalestinianPhoneClient,
  normalizePhoneKey,
  normalizeReceiptReference,
  roundMoney,
} from '../lib/pricing';
import {
  AppRelease,
  AppUpdateInstallation,
  ContactAttempt,
  Order,
  OrderComplaint,
  OrderRating,
  PaymentProvider,
  PaymentReferenceRecord,
  PermissionKey,
  PermissionRole,
  Profile,
  RegistrationAttempt,
  UserPermissionsDoc,
  UserRoleType,
} from '../types';
import { sendNotification, writeAuditLog } from './mersalService';

function nowIso(): string {
  return new Date().toISOString();
}

/**
 * Computes a salted SHA-256 hex hash for a national ID using Web Crypto (browser)
 * or server endpoint fallback — raw national ID is NEVER used as a Firestore doc ID.
 */
export async function hashNationalIdClient(rawNid: string): Promise<string> {
  const clean = normalizeNationalId(rawNid);
  if (!clean) throw new Error('رقم الهوية غير صالح.');
  try {
    const resp = await fetch('/api/identity/hash-nid', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ nationalId: clean }),
    });
    if (resp.ok) {
      const data = (await resp.json()) as { hash?: string };
      if (data?.hash && /^[a-f0-9]{64}$/i.test(data.hash)) return data.hash.toLowerCase();
    }
  } catch {
    // Fallback to local SHA-256 if server endpoint unreachable
  }
  const encoder = new TextEncoder();
  const digest = await crypto.subtle.digest('SHA-256', encoder.encode(`mersal_nid_v16:${clean}`));
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

// ============================================================
// V16 – Unique Identity & Receipt Reference Locks
// ============================================================
export async function checkIdentityUniqueness(
  phone: string,
  nationalId?: string,
): Promise<{ phoneTaken: boolean; nidTaken: boolean }> {
  let phoneTaken = false;
  let nidTaken = false;

  const normPhone = normalizePalestinianPhoneClient(phone);
  if (normPhone) {
    const phoneKey = normalizePhoneKey(normPhone);
    try {
      const lockSnap = await getDoc(doc(db, 'identity_phone_locks', phoneKey));
      if (lockSnap.exists()) {
        phoneTaken = true;
      } else {
        const dirSnap = await getDoc(doc(db, 'phone_directory', phoneKey));
        if (dirSnap.exists()) phoneTaken = true;
      }
    } catch {
      // Unauthenticated pre-check may be restricted by rules; transaction enforces uniqueness
    }
  }

  if (nationalId) {
    const cleanNid = normalizeNationalId(nationalId);
    if (cleanNid) {
      try {
        const hash = await hashNationalIdClient(cleanNid);
        const nidSnap = await getDoc(doc(db, 'identity_nid_locks', `n_${hash.slice(0, 48)}`));
        if (nidSnap.exists()) nidTaken = true;
      } catch {
        // Non-blocking pre-check
      }
    }
  }

  return { phoneTaken, nidTaken };
}

export async function reserveIdentityLocks(params: {
  uid: string;
  phone: string;
  nationalId?: string;
  role: 'citizen' | 'captain' | 'merchant';
}): Promise<void> {
  const normPhone = normalizePalestinianPhoneClient(params.phone);
  if (!normPhone) throw new Error('رقم الهاتف غير صالح.');
  const phoneKey = normalizePhoneKey(normPhone);
  const ts = nowIso();
  const nidHash = params.nationalId ? await hashNationalIdClient(params.nationalId) : null;
  const nidDocId = nidHash ? `n_${nidHash.slice(0, 48)}` : null;

  await runTransaction(db, async (tx) => {
    const phoneRef = doc(db, 'identity_phone_locks', phoneKey);
    const phoneSnap = await tx.get(phoneRef);
    if (phoneSnap.exists() && phoneSnap.data().uid !== params.uid) {
      throw new Error('رقم الجوال هذا مسجل مسبقاً لحساب آخر في مِرسال.');
    }

    let nidRef = null;
    if (nidDocId) {
      nidRef = doc(db, 'identity_nid_locks', nidDocId);
      const nidSnap = await tx.get(nidRef);
      if (nidSnap.exists() && nidSnap.data().uid !== params.uid) {
        throw new Error('رقم الهوية هذا مسجل مسبقاً لحساب آخر ولا يمكن تكراره.');
      }
    }

    if (!phoneSnap.exists()) {
      tx.set(phoneRef, {
        id: phoneKey,
        uid: params.uid,
        role: params.role,
        createdAt: ts,
      });
    }
    if (nidRef && nidDocId) {
      tx.set(nidRef, {
        id: nidDocId,
        uid: params.uid,
        role: params.role,
        createdAt: ts,
      });
    }
  });
}

export async function logRegistrationAttempt(params: {
  role: 'citizen' | 'captain' | 'merchant';
  phone: string;
  result: RegistrationAttempt['result'];
  reason?: string;
}): Promise<void> {
  try {
    const id = makeId('rega');
    const clean = params.phone.replace(/[^\d]/g, '');
    const masked = clean.length >= 6 ? `${clean.slice(0, 3)}****${clean.slice(-2)}` : '****';
    await setDoc(doc(db, 'registration_attempts', id), {
      id,
      role: params.role,
      phoneMasked: masked,
      result: params.result,
      ...(params.reason ? { reason: params.reason.slice(0, 200) } : {}),
      createdAt: nowIso(),
    });
  } catch {
    // Logging must never block registration flow
  }
}

export async function checkPaymentReferenceAvailability(
  provider: string,
  rawRef: string,
): Promise<{ available: boolean; normalized: string }> {
  const normalized = normalizeReceiptReference(rawRef);
  if (normalized.length < 3) return { available: true, normalized };
  const refKey = makePaymentRefKey(provider, normalized);
  try {
    const snap = await getDoc(doc(db, 'payment_reference_registry', refKey));
    return { available: !snap.exists(), normalized };
  } catch {
    return { available: true, normalized };
  }
}

export async function fetchPaymentReferenceRecords(): Promise<PaymentReferenceRecord[]> {
  const snap = await getDocs(query(collection(db, 'payment_reference_registry'), limit(120)));
  return snap.docs
    .map((d) => d.data() as PaymentReferenceRecord)
    .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
}

export async function fetchRegistrationAttempts(): Promise<RegistrationAttempt[]> {
  const snap = await getDocs(query(collection(db, 'registration_attempts'), limit(100)));
  return snap.docs
    .map((d) => d.data() as RegistrationAttempt)
    .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
}

// ============================================================
// V12 – Centralized Releases & Update Tracking
// ============================================================
export async function fetchAppReleases(): Promise<AppRelease[]> {
  const snap = await getDocs(query(collection(db, 'app_releases'), limit(50)));
  return snap.docs
    .map((d) => d.data() as AppRelease)
    .sort((a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || ''));
}

export async function saveAppRelease(release: AppRelease): Promise<void> {
  const ts = nowIso();
  await setDoc(doc(db, 'app_releases', release.id), { ...release, updatedAt: ts });
  await writeAuditLog('release_saved', 'app_release', release.id, `إصدار v${release.version} (${release.status})`);
}

export async function fetchUpdateInstallations(): Promise<AppUpdateInstallation[]> {
  const snap = await getDocs(query(collection(db, 'app_update_installations'), limit(200)));
  return snap.docs
    .map((d) => d.data() as AppUpdateInstallation)
    .sort((a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || ''));
}

// ============================================================
// V14 – Advanced RBAC & Permission Center
// ============================================================
export async function fetchPermissionRoles(): Promise<PermissionRole[]> {
  const snap = await getDocs(query(collection(db, 'permission_roles'), limit(40)));
  return snap.docs.map((d) => d.data() as PermissionRole);
}

export async function savePermissionRole(role: PermissionRole): Promise<void> {
  const ts = nowIso();
  await setDoc(doc(db, 'permission_roles', role.id), { ...role, updatedAt: ts });
  await writeAuditLog('permission_role_saved', 'permission_role', role.id, role.name);
}

export async function fetchUserPermissions(uid: string): Promise<UserPermissionsDoc | null> {
  try {
    const snap = await getDoc(doc(db, 'user_permissions', uid));
    return snap.exists() ? (snap.data() as UserPermissionsDoc) : null;
  } catch {
    return null;
  }
}

export async function saveUserPermissions(
  uid: string,
  overrides: Record<string, boolean>,
  roleTemplateId?: string,
): Promise<void> {
  const adminUid = auth.currentUser?.uid || 'system';
  const ts = nowIso();
  const payload: UserPermissionsDoc = {
    uid,
    overrides,
    ...(roleTemplateId ? { roleTemplateId } : {}),
    updatedBy: adminUid,
    updatedAt: ts,
  };
  await setDoc(doc(db, 'user_permissions', uid), payload);
  await writeAuditLog('user_permissions_updated', 'profile', uid, `تحديث صلاحيات المستخدم (${Object.keys(overrides).length} قاعدة)`);
}

export async function logDeniedPermissionAttempt(actor: Profile, permissionKey: PermissionKey): Promise<void> {
  try {
    await writeAuditLog('permission_denied', 'permission', permissionKey, `رفض تنفيذ إجراء لـ ${actor.fullName}`);
  } catch {
    // Non-blocking audit
  }
}

// ============================================================
// V15 – Dynamic Payment Providers Management
// ============================================================
export async function fetchPaymentProviders(): Promise<PaymentProvider[]> {
  const snap = await getDocs(query(collection(db, 'payment_providers'), limit(50)));
  return snap.docs
    .map((d) => d.data() as PaymentProvider)
    .sort((a, b) => (a.name || '').localeCompare(b.name || ''));
}

export async function savePaymentProvider(provider: PaymentProvider): Promise<void> {
  const ts = nowIso();
  await setDoc(doc(db, 'payment_providers', provider.id), { ...provider, updatedAt: ts });
  await writeAuditLog('payment_provider_saved', 'payment_provider', provider.id, `${provider.name} (${provider.status})`);
}

// ============================================================
// V4 – Smart Contact Center, Ratings, Complaints & Delivery OTP
// ============================================================
export async function logContactAttempt(params: {
  order: Order;
  captain: Profile;
  channel: ContactAttempt['channel'];
  outcome: ContactAttempt['outcome'];
  note?: string;
}): Promise<void> {
  const id = makeId('cnt');
  const ts = nowIso();
  const record: ContactAttempt = {
    id,
    orderId: params.order.id,
    orderCode: params.order.orderCode,
    captainId: params.captain.uid,
    captainName: params.captain.fullName,
    citizenId: params.order.citizenId,
    channel: params.channel,
    outcome: params.outcome,
    ...(params.note ? { note: params.note.slice(0, 300) } : {}),
    createdAt: ts,
  };
  await setDoc(doc(db, 'contact_attempts', id), record);
  const contactStatus =
    params.outcome === 'escalated'
      ? 'escalated'
      : params.outcome === 'answered'
        ? 'answered'
        : params.outcome === 'no_answer'
          ? 'no_answer'
          : params.outcome === 'busy'
            ? 'busy'
            : params.outcome === 'switched_off'
              ? 'switched_off'
              : 'called';
  try {
    await updateDoc(doc(db, 'orders', params.order.id), {
      contactStatus,
      lastContactAt: ts,
      contactAttemptsCount: (params.order.contactAttemptsCount || 0) + 1,
      updatedAt: ts,
    });
  } catch {
    // Rules may restrict non-admin order field updates depending on state; contact_attempt is saved
  }
}

export async function fetchContactAttempts(limitCount = 100): Promise<ContactAttempt[]> {
  const snap = await getDocs(query(collection(db, 'contact_attempts'), limit(limitCount)));
  return snap.docs
    .map((d) => d.data() as ContactAttempt)
    .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
}

export async function submitOrderRating(params: {
  order: Order;
  citizen: Profile;
  targetType: 'captain' | 'merchant';
  targetId: string;
  targetName: string;
  stars: number;
  comment?: string;
}): Promise<void> {
  const clampedStars = Math.min(5, Math.max(1, Math.round(params.stars)));
  const ratingId = `${params.order.id}_${params.targetType}_${params.citizen.uid}`.replace(/[^a-zA-Z0-9_-]/g, '_');
  const existing = await getDoc(doc(db, 'order_ratings', ratingId));
  if (existing.exists()) {
    throw new Error('لقد قمت بتقييم هذه الجهة لهذا الطلب مسبقاً.');
  }
  const payload: OrderRating = {
    id: ratingId,
    orderId: params.order.id,
    orderCode: params.order.orderCode,
    citizenId: params.citizen.uid,
    targetType: params.targetType,
    targetId: params.targetId,
    targetName: params.targetName,
    stars: clampedStars,
    ...(params.comment?.trim() ? { comment: params.comment.trim().slice(0, 400) } : {}),
    createdAt: nowIso(),
  };
  await setDoc(doc(db, 'order_ratings', ratingId), payload);
}

export async function fetchOrderRatings(): Promise<OrderRating[]> {
  const snap = await getDocs(query(collection(db, 'order_ratings'), limit(120)));
  return snap.docs
    .map((d) => d.data() as OrderRating)
    .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
}

export async function submitOrderComplaint(params: {
  order: Order;
  citizen: Profile;
  category: OrderComplaint['category'];
  description: string;
  photoUrl?: string;
}): Promise<void> {
  const id = makeId('cmp');
  const ts = nowIso();
  const payload: OrderComplaint = {
    id,
    orderId: params.order.id,
    orderCode: params.order.orderCode,
    citizenId: params.citizen.uid,
    citizenName: params.citizen.fullName,
    category: params.category,
    description: params.description.trim().slice(0, 1000),
    ...(params.photoUrl ? { photoUrl: params.photoUrl } : {}),
    status: 'open',
    createdAt: ts,
    updatedAt: ts,
  };
  await setDoc(doc(db, 'order_complaints', id), payload);
  await sendNotification(
    params.citizen.uid,
    `تم تسجيل شكوى للطلب ${params.order.orderCode}`,
    'وصلت شكواك إلى إدارة مرسال وسيتم مراجعتها والرد عليها.',
    'order',
    '/customer/dashboard',
  );
}

export async function fetchOrderComplaints(): Promise<OrderComplaint[]> {
  const snap = await getDocs(query(collection(db, 'order_complaints'), limit(100)));
  return snap.docs
    .map((d) => d.data() as OrderComplaint)
    .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
}

export async function adminReplyComplaint(
  complaint: OrderComplaint,
  status: OrderComplaint['status'],
  adminReply: string,
): Promise<void> {
  await updateDoc(doc(db, 'order_complaints', complaint.id), {
    status,
    adminReply: adminReply.trim().slice(0, 800),
    updatedAt: nowIso(),
  });
  await sendNotification(
    complaint.citizenId,
    `تحديث حول شكوى الطلب ${complaint.orderCode}`,
    adminReply.trim().slice(0, 200),
    'order',
    '/customer/dashboard',
  );
}

// ============================================================
// V16 – Admin Direct Account Creation (Citizen / Captain)
// ============================================================
export async function adminCreateManualUserRecord(params: {
  role: 'citizen' | 'captain';
  fullName: string;
  phone: string;
  zoneId: string;
  zoneName: string;
  nationalId?: string;
  vehicleType?: string;
  plateNumber?: string;
  address?: string;
}): Promise<{ uid: string; warning?: string }> {
  const normPhone = normalizePalestinianPhoneClient(params.phone);
  if (!normPhone) throw new Error('يرجى إدخال رقم هاتف فلسطيني صحيح يبدأ بـ 059 أو 056.');
  const dup = await checkIdentityUniqueness(normPhone, params.nationalId);
  if (dup.phoneTaken) throw new Error('رقم الجوال هذا مسجل مسبقاً في مرسال.');
  if (dup.nidTaken) throw new Error('رقم الهوية هذا مسجل مسبقاً في مرسال.');

  const uid = makeId(params.role === 'captain' ? 'capu' : 'citu');
  const ts = nowIso();
  const phoneKey = normalizePhoneKey(normPhone);

  await reserveIdentityLocks({
    uid,
    phone: normPhone,
    nationalId: params.nationalId,
    role: params.role,
  });

  const profile: Profile = {
    uid,
    fullName: params.fullName.trim(),
    email: `${normPhone}@phone.mersal.ps`,
    phone: normPhone,
    role: params.role,
    status: params.role === 'captain' ? 'pending' : 'active',
    isBanned: false,
    phoneVerified: true,
    verificationStatus: 'verified',
    verificationMethod: 'admin',
    zoneId: params.zoneId,
    zoneName: params.zoneName,
    captainApproved: false,
    captainAvailable: false,
    createdAt: ts,
    updatedAt: ts,
  };

  await setDoc(doc(db, 'profiles', uid), profile);
  await setDoc(doc(db, 'phone_directory', phoneKey), {
    phone: normPhone,
    uid,
    displayName: profile.fullName,
    updatedAt: ts,
  });
  await setDoc(doc(db, 'wallets', uid), {
    id: uid,
    ownerId: uid,
    ownerName: profile.fullName,
    ownerPhone: normPhone,
    walletType: params.role,
    balance: 0,
    pendingBalance: 0,
    reservedBalance: 0,
    totalCredited: 0,
    totalDebited: 0,
    currency: 'ILS',
    updatedAt: ts,
  });

  if (params.role === 'captain') {
    const appId = makeId('capp');
    const cleanNid = params.nationalId ? normalizeNationalId(params.nationalId) : null;
    await setDoc(doc(db, 'captain_applications', appId), {
      id: appId,
      userId: uid,
      fullName: profile.fullName,
      phone: normPhone,
      ...(cleanNid ? { nationalIdLast4: cleanNid.slice(-4) } : {}),
      ...(params.address ? { residenceAddress: params.address.trim() } : {}),
      vehicleType: params.vehicleType || 'دراجة نارية',
      ...(params.plateNumber ? { plateNumber: params.plateNumber.trim() } : {}),
      requestedZoneIds: [params.zoneId],
      vestDepositStatus: 'unpaid',
      vestReceived: false,
      officeVisitStatus: 'pending',
      status: 'pending_review',
      createdAt: ts,
      updatedAt: ts,
    });
  }

  await writeAuditLog(
    'admin_created_account',
    'profile',
    uid,
    `إنشاء حساب ${params.role === 'captain' ? 'كابتن' : 'مواطن'} جديد (${profile.fullName})`,
  );

  return {
    uid,
    warning:
      'تم إنشاء ملف المستخدم والمحفظة وحجز رقم الجوال/الهوية في قاعدة البيانات. لتفعيل كلمة مرور الدخول على Firebase Auth يتطلب إضافة المستخدم من لوحة Firebase أو تسجيله الذاتي بنفس الرقم.',
  };
}

export async function fetchUserRoleTemplate(roleTemplateId: string): Promise<PermissionRole | null> {
  try {
    const snap = await getDoc(doc(db, 'permission_roles', roleTemplateId));
    return snap.exists() ? (snap.data() as PermissionRole) : null;
  } catch {
    return null;
  }
}

export async function fetchPendingComplaintsCount(): Promise<number> {
  try {
    const snap = await getDocs(query(collection(db, 'order_complaints'), where('status', '==', 'open'), limit(50)));
    return snap.size;
  } catch (err) {
    console.warn('complaints count:', extractFriendlyError(err));
    return 0;
  }
}

export { roundMoney };
