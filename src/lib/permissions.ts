import { OrderStatus, PermissionKey, PermissionRole, Profile, UserPermissionsDoc, UserRoleType } from '../types';

export const PERMISSION_DENIED_MESSAGE =
  'تعذر تنفيذ هذا الإجراء لعدم توفر الصلاحية المناسبة على حسابك حالياً.';

export interface PermissionMeta {
  key: PermissionKey;
  group: 'citizen' | 'captain' | 'merchant' | 'wallet' | 'admin';
  labelAr: string;
  descriptionAr: string;
  defaultFor: UserRoleType[];
}

export const PERMISSION_CATALOG: PermissionMeta[] = [
  // Citizen automatic operational permissions
  {
    key: 'citizen.orders.create',
    group: 'citizen',
    labelAr: 'إنشاء طلب جديد',
    descriptionAr: 'السماح للمواطن النشط بإنشاء طلبات توصيل أو متاجر مباشرة دون موافقة يدوية.',
    defaultFor: ['citizen', 'captain', 'merchant', 'admin'],
  },
  {
    key: 'citizen.orders.view',
    group: 'citizen',
    labelAr: 'عرض طلباتي الخاصة',
    descriptionAr: 'الاطلاع على سجل الطلبات الخاصة بالمواطن فقط.',
    defaultFor: ['citizen', 'captain', 'merchant', 'admin'],
  },
  {
    key: 'citizen.orders.track',
    group: 'citizen',
    labelAr: 'تتبع الطلبات',
    descriptionAr: 'متابعة حالة الطلب وموقع الكابتن على الخريطة مباشرة.',
    defaultFor: ['citizen', 'captain', 'merchant', 'admin'],
  },
  {
    key: 'citizen.orders.cancel',
    group: 'citizen',
    labelAr: 'إلغاء الطلب وفق السياسة',
    descriptionAr: 'إلغاء الطلب مجاناً قبل إسناده لكابتن أو تقديم طلب إلغاء بعد ذلك.',
    defaultFor: ['citizen', 'captain', 'merchant', 'admin'],
  },
  {
    key: 'citizen.chat.use',
    group: 'citizen',
    labelAr: 'التواصل مع المطعم أو الدعم',
    descriptionAr: 'استخدام المحادثات المباشرة مع الدعم والمطاعم ضمن الطلبات.',
    defaultFor: ['citizen', 'captain', 'merchant', 'admin'],
  },
  {
    key: 'citizen.assistant.use',
    group: 'citizen',
    labelAr: 'استخدام مساعد مِرسال',
    descriptionAr: 'الاستفادة من مساعد مِرسال للاستفسار عن الخدمات والطلبات.',
    defaultFor: ['citizen', 'captain', 'merchant', 'admin'],
  },
  {
    key: 'citizen.wallet.view',
    group: 'citizen',
    labelAr: 'عرض المحفظة والمعاملات الخاصة',
    descriptionAr: 'متابعة رصيد وسجل معاملات محفظة المواطن المستقلة فقط.',
    defaultFor: ['citizen', 'captain', 'merchant', 'admin'],
  },

  // Captain permissions
  {
    key: 'captain.orders.view',
    group: 'captain',
    labelAr: 'مشاهدة الطلبات والعروض',
    descriptionAr: 'السماح للكابتن بعرض عروض التوصيل والطلبات المسندة له.',
    defaultFor: ['captain', 'admin'],
  },
  {
    key: 'captain.orders.accept',
    group: 'captain',
    labelAr: 'قبول الطلبات',
    descriptionAr: 'السماح للكابتن بقبول عروض التوصيل الجديدة.',
    defaultFor: ['captain', 'admin'],
  },
  {
    key: 'captain.orders.reject',
    group: 'captain',
    labelAr: 'رفض الطلبات',
    descriptionAr: 'السماح للكابتن برفض عروض التوصيل الواردة.',
    defaultFor: ['captain', 'admin'],
  },
  {
    key: 'captain.orders.update_status',
    group: 'captain',
    labelAr: 'تحديث مراحل التوصيل',
    descriptionAr: 'تحديث حالة الطلب (استلام / في الطريق / تم التسليم).',
    defaultFor: ['captain', 'admin'],
  },
  {
    key: 'captain.orders.contact_customer',
    group: 'captain',
    labelAr: 'التواصل مع المواطن',
    descriptionAr: 'إظهار زر الاتصال وواتساب ومركز التواصل مع العميل.',
    defaultFor: ['captain', 'admin'],
  },
  {
    key: 'captain.finance.view_wallet',
    group: 'captain',
    labelAr: 'عرض محفظة الكابتن',
    descriptionAr: 'الاطلاع على رصيد المحفظة وسجل الأرباح والحركات.',
    defaultFor: ['captain', 'admin'],
  },
  {
    key: 'captain.finance.request_withdrawal',
    group: 'captain',
    labelAr: 'طلب سحب الأرباح',
    descriptionAr: 'السماح بتقديم طلبات سحب من محفظة الكابتن.',
    defaultFor: ['captain', 'admin'],
  },
  {
    key: 'captain.profile.edit',
    group: 'captain',
    labelAr: 'تعديل الملف الشخصي',
    descriptionAr: 'تحديث الاسم والصورة وبيانات التوفر.',
    defaultFor: ['captain', 'admin'],
  },

  // Merchant permissions
  {
    key: 'merchant.orders.view',
    group: 'merchant',
    labelAr: 'مشاهدة طلبات المتجر',
    descriptionAr: 'الاطلاع على طلبات المطعم أو المتجر الواردة والسابقة.',
    defaultFor: ['merchant', 'admin'],
  },
  {
    key: 'merchant.orders.accept',
    group: 'merchant',
    labelAr: 'قبول الطلبات الواردة',
    descriptionAr: 'قبول الطلبات الجديدة وبدء التجهيز.',
    defaultFor: ['merchant', 'admin'],
  },
  {
    key: 'merchant.orders.reject',
    group: 'merchant',
    labelAr: 'رفض الطلبات',
    descriptionAr: 'رفض الطلب مع ذكر السبب.',
    defaultFor: ['merchant', 'admin'],
  },
  {
    key: 'merchant.products.create',
    group: 'merchant',
    labelAr: 'إضافة منتجات جديدة',
    descriptionAr: 'إضافة أصناف ومنتجات جديدة إلى قائمة المتجر.',
    defaultFor: ['merchant', 'admin'],
  },
  {
    key: 'merchant.products.edit',
    group: 'merchant',
    labelAr: 'تعديل المنتجات والأسعار',
    descriptionAr: 'تعديل اسم وسعر وتوفر المنتجات الحالية.',
    defaultFor: ['merchant', 'admin'],
  },
  {
    key: 'merchant.products.delete',
    group: 'merchant',
    labelAr: 'حذف المنتجات',
    descriptionAr: 'حذف أصناف من قائمة المتجر.',
    defaultFor: ['merchant', 'admin'],
  },
  {
    key: 'merchant.finance.view_wallet',
    group: 'merchant',
    labelAr: 'عرض محفظة المتجر',
    descriptionAr: 'الاطلاع على الرصيد والتسويات وعمولة المنصة.',
    defaultFor: ['merchant', 'admin'],
  },
  {
    key: 'merchant.finance.request_withdrawal',
    group: 'merchant',
    labelAr: 'طلب سحب مستحقات المتجر',
    descriptionAr: 'تقديم طلبات سحب للأرصدة المستحقة للمتجر.',
    defaultFor: ['merchant', 'admin'],
  },
  {
    key: 'merchant.profile.edit',
    group: 'merchant',
    labelAr: 'تعديل بيانات المتجر',
    descriptionAr: 'تحديث بيانات المطعم/المتجر وساعات العمل.',
    defaultFor: ['merchant', 'admin'],
  },

  // Shared wallet & payments
  {
    key: 'wallet.topup.submit',
    group: 'wallet',
    labelAr: 'إرسال طلبات شحن الرصيد',
    descriptionAr: 'رفع إيصال الدفع وإدخال الرقم المرجعي للشحن.',
    defaultFor: ['citizen', 'captain', 'merchant', 'admin'],
  },
  {
    key: 'wallet.transfer.send',
    group: 'wallet',
    labelAr: 'التحويل الداخلي بين المحافظ',
    descriptionAr: 'إرسال رصيد إلى حساب آخر برقم الجوال.',
    defaultFor: ['citizen', 'captain', 'merchant', 'admin'],
  },

  // Admin & Operations
  {
    key: 'admin.releases.manage',
    group: 'admin',
    labelAr: 'إدارة الإصدارات والتحديثات',
    descriptionAr: 'إصدار وتفعيل وإيقاف التحديثات الإلزامية.',
    defaultFor: ['admin'],
  },
  {
    key: 'admin.providers.manage',
    group: 'admin',
    labelAr: 'إدارة مزودي الدفع والبوابات',
    descriptionAr: 'إضافة وتعديل مزودي الدفع ووسائل الشحن.',
    defaultFor: ['admin'],
  },
  {
    key: 'admin.permissions.manage',
    group: 'admin',
    labelAr: 'إدارة الصلاحيات والأدوار',
    descriptionAr: 'منح وسحب الصلاحيات للمستخدمين.',
    defaultFor: ['admin'],
  },
  {
    key: 'admin.identities.manage',
    group: 'admin',
    labelAr: 'إدارة الهويات والحسابات الجديدة',
    descriptionAr: 'فتح حسابات المواطنين والكباتن ومراقبة التكرار.',
    defaultFor: ['admin'],
  },
  {
    key: 'admin.accounting.view',
    group: 'admin',
    labelAr: 'عرض التقارير المحاسبية',
    descriptionAr: 'الاطلاع على الملخصات المحاسبية ودفتر الأستاذ والإيرادات والمصروفات.',
    defaultFor: ['admin'],
  },
  {
    key: 'admin.profits.view',
    group: 'admin',
    labelAr: 'عرض تقارير الأرباح',
    descriptionAr: 'الاطلاع على تقارير الأرباح الأسبوعية والنصف سنوية والمقارنات.',
    defaultFor: ['admin'],
  },
  {
    key: 'admin.wallets.view',
    group: 'admin',
    labelAr: 'عرض المحافظ المستقلة',
    descriptionAr: 'مراجعة محافظ المستخدمين والكباتن والمتاجر لأغراض التدقيق الإداري.',
    defaultFor: ['admin'],
  },
  {
    key: 'admin.reports.export',
    group: 'admin',
    labelAr: 'تصدير وطباعة التقارير',
    descriptionAr: 'تصدير تقارير الأرباح وكشوفات الحساب بصيغة CSV وطباعة PDF.',
    defaultFor: ['admin'],
  },
  {
    key: 'admin.diagnostics.view',
    group: 'admin',
    labelAr: 'تشخيص النظام والجاهزية',
    descriptionAr: 'فحص حالة قاعدة البيانات وبوابات SMS والدفع وبيئة النشر.',
    defaultFor: ['admin'],
  },
];

export const CITIZEN_PERMISSIONS = PERMISSION_CATALOG.filter((p) => p.group === 'citizen');
export const CAPTAIN_PERMISSIONS = PERMISSION_CATALOG.filter((p) => p.group === 'captain');
export const MERCHANT_PERMISSIONS = PERMISSION_CATALOG.filter((p) => p.group === 'merchant');

export function getDefaultPermissionsForRole(role: UserRoleType): Record<string, boolean> {
  const map: Record<string, boolean> = {};
  for (const meta of PERMISSION_CATALOG) {
    map[meta.key] = meta.defaultFor.includes(role);
  }
  return map;
}

/**
 * Resolves the canonical operational role of a profile without allowing self-escalation.
 * If an admin already set captainApproved = true, the user automatically resolves as 'captain'
 * even if an older profile record still shows role: 'citizen'.
 */
export function resolveEffectiveRole(
  profile?: Pick<Profile, 'role' | 'captainApproved' | 'merchantId'> | null,
): UserRoleType | undefined {
  if (!profile) return undefined;
  if (profile.role === 'admin') return 'admin';
  if (profile.role === 'captain' || profile.captainApproved === true) return 'captain';
  if (profile.role === 'merchant') return 'merchant';
  return 'citizen';
}

/**
 * Resolves effective permission with strict precedence:
 * 1. Explicit per-user override (grant or revoke)
 * 2. Assigned role template (if any)
 * 3. Canonical role default (automatic for citizen/captain/merchant/admin)
 * Admins always pass unless explicitly revoked.
 */
export function hasPermission(
  role: UserRoleType | undefined,
  key: PermissionKey,
  userOverride?: UserPermissionsDoc | null,
  roleTemplate?: PermissionRole | null,
  options?: { captainApproved?: boolean },
): boolean {
  if (!role) return false;
  if (userOverride?.overrides && key in userOverride.overrides) {
    return Boolean(userOverride.overrides[key]);
  }
  if (role === 'admin') return true;
  if (roleTemplate?.permissions && key in roleTemplate.permissions) {
    return Boolean(roleTemplate.permissions[key]);
  }
  const effectiveRole: UserRoleType =
    options?.captainApproved && role === 'citizen' ? 'captain' : role;
  const meta = PERMISSION_CATALOG.find((m) => m.key === key);
  if (!meta) return false;
  return meta.defaultFor.includes(effectiveRole);
}

export interface OperationalCheckResult {
  allowed: boolean;
  code?:
    | 'unauthenticated'
    | 'banned'
    | 'suspended'
    | 'captain_not_approved'
    | 'permission_revoked'
    | 'order_not_assigned'
    | 'order_already_taken'
    | 'invalid_status'
    | 'merchant_not_owner';
  reasonAr?: string;
}

export interface OperationalCheckContext {
  isSignedIn?: boolean;
  userOverride?: UserPermissionsDoc | null;
  roleTemplate?: PermissionRole | null;
  orderStatus?: OrderStatus;
  orderCaptainId?: string | null;
  offeredCaptainIds?: string[];
  offerCaptainId?: string | null;
  merchantOwnerId?: string | null;
  acceptableStatuses?: OrderStatus[];
}

/**
 * Returns an exact, human-readable Arabic explanation whenever an operation is blocked,
 * eliminating vague "ليست لديك الصلاحية" messages for legitimate account workflows.
 */
export function getRoleOperationalCheck(
  profile: Partial<Profile> | null | undefined,
  key: PermissionKey,
  ctx: OperationalCheckContext = {},
): OperationalCheckResult {
  if (ctx.isSignedIn === false || !profile || !profile.uid) {
    return {
      allowed: false,
      code: 'unauthenticated',
      reasonAr: 'انتهت صلاحية الجلسة أو لم يتم تسجيل الدخول. يرجى إعادة تسجيل الدخول.',
    };
  }
  if (profile.isBanned) {
    return {
      allowed: false,
      code: 'banned',
      reasonAr: profile.banReason
        ? `حسابك محظور حالياً: ${profile.banReason}`
        : 'حسابك محظور حالياً ولا يمكن تنفيذ هذا الإجراء.',
    };
  }
  if (profile.status && profile.status !== 'active') {
    return {
      allowed: false,
      code: 'suspended',
      reasonAr:
        profile.status === 'pending'
          ? 'حسابك لا يزال قيد المراجعة والتفعيل من الإدارة.'
          : profile.status === 'rejected'
            ? 'تم رفض تفعيل هذا الحساب. يرجى التواصل مع الدعم الفني.'
            : 'حسابك موقوف حالياً. يرجى التواصل مع إدارة مِرسال لمعرفة السبب.',
    };
  }

  const effectiveRole = resolveEffectiveRole({
    role: profile.role || 'citizen',
    captainApproved: Boolean(profile.captainApproved),
    merchantId: profile.merchantId,
  });

  if (key.startsWith('captain.') && effectiveRole !== 'admin') {
    if (!profile.captainApproved) {
      return {
        allowed: false,
        code: 'captain_not_approved',
        reasonAr: 'حساب الكابتن بانتظار اعتماد الإدارة قبل استقبال أو تنفيذ الطلبات.',
      };
    }
    if (key === 'captain.orders.accept') {
      if (ctx.orderCaptainId && ctx.orderCaptainId !== profile.uid) {
        return {
          allowed: false,
          code: 'order_already_taken',
          reasonAr: 'تم قبول هذا الطلب وإسناده إلى كابتن آخر بالفعل.',
        };
      }
      if (ctx.offerCaptainId && ctx.offerCaptainId !== profile.uid) {
        return {
          allowed: false,
          code: 'order_not_assigned',
          reasonAr: 'هذا العرض غير موجه لحسابك ولا يمكنك قبوله.',
        };
      }
      if (
        ctx.offeredCaptainIds &&
        ctx.offeredCaptainIds.length > 0 &&
        !ctx.offeredCaptainIds.includes(profile.uid) &&
        ctx.offerCaptainId !== profile.uid
      ) {
        return {
          allowed: false,
          code: 'order_not_assigned',
          reasonAr: 'هذا الطلب غير مسند أو غير معروض على حسابك حالياً.',
        };
      }
      const allowedStatuses = ctx.acceptableStatuses || ['pending', 'searching_captain', 'offered'];
      if (ctx.orderStatus && !allowedStatuses.includes(ctx.orderStatus)) {
        return {
          allowed: false,
          code: 'invalid_status',
          reasonAr: 'تغيّرت حالة الطلب ولم يعد متاحاً للقبول.',
        };
      }
    }
    if (key === 'captain.orders.update_status' && ctx.orderCaptainId && ctx.orderCaptainId !== profile.uid) {
      return {
        allowed: false,
        code: 'order_not_assigned',
        reasonAr: 'لا يمكنك تعديل حالة طلب مسند إلى كابتن آخر.',
      };
    }
  }

  if (key.startsWith('merchant.') && effectiveRole !== 'admin') {
    if (ctx.merchantOwnerId && ctx.merchantOwnerId !== profile.uid) {
      return {
        allowed: false,
        code: 'merchant_not_owner',
        reasonAr: 'هذا المتجر أو الطلب لا يتبع لحسابك.',
      };
    }
  }

  const permitted = hasPermission(effectiveRole, key, ctx.userOverride, ctx.roleTemplate, {
    captainApproved: Boolean(profile.captainApproved),
  });
  if (!permitted) {
    return {
      allowed: false,
      code: 'permission_revoked',
      reasonAr: 'تم إيقاف هذه الصلاحية مؤقتاً من الإدارة لحسابك. راجع الدعم لإعادة تفعيلها.',
    };
  }

  return { allowed: true };
}

