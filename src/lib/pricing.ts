import { DeliveryZone, OrderStatus, OrderType, PaymentMethod, PlatformSettings, WalletTxType } from '../types';

export const DEFAULT_SETTINGS: Omit<PlatformSettings, 'updatedAt'> = {
  platformName: 'مِرسال للنقليات والخدمات اللوجستية',
  tagline: 'مِرسال… طريقك الأسرع للوصول.',
  minDeliveryFee: 7,
  includedKm: 5,
  extraKmRate: 1.5,
  companySharePct: 20,
  captainSharePct: 80,
  merchantCommissionPct: 5,
  captainRegistrationFee: 100,
  merchantRegistrationFee: 50,
  minWithdrawalAmount: 100,
  maxWithdrawalAmount: 5000,
  transferFeeAmount: 0,
  withdrawalFeeAmount: 0,
  transfersEnabled: true,
  topupsEnabled: true,
  payoutsPaused: false,
  cashEnabled: true,
  jawwalPayEnabled: false,
  palPayEnabled: false,
  bankTransferEnabled: true,
  maintenanceMode: false,
  registrationOpen: true,
  smartRegistrationFallbackEnabled: true,
  allowUnverifiedOrders: false,
  dispatchDefaultMode: 'smart',
  dispatchAcceptTimeoutSec: 90,
  dispatchBatchDelaySec: 30,
  dispatchMaxRounds: 3,
  dispatchMaxCaptains: 5,
  companyLegalName: 'شركة الركن لتكنولوجيا المعلومات',
  officialWebsite: '',
  officialAddress: '',
  socialLinks: '',
  supportPhone: '',
  supportEmail: '',
  supportWhatsapp: '',
  supportWorkingHours: '',
  supportContactName: 'إدارة مِرسال',
  supportWelcomeMsg: 'فريق خدمة العملاء جاهز لمساعدتك والرد على استفساراتك.',
  showSupportContact: true,
  directCallEnabled: true,
  whatsappEnabled: true,
  autoPayoutDailyEnabled: false,
  instantPayoutEnabled: false,
  weeklyPayoutEnabled: false,
  thresholdPayoutEnabled: true,
  minAutoPayoutAmount: 100,
  serviceStatus: 'open',
  serviceClosedReason: '',
  serviceExpectedReopenAt: '',
  serviceHoursNote: 'يومياً من 08:00 صباحاً حتى 11:30 مساءً',
  restaurantsOrdersEnabled: true,
  deliveryOtpPolicy: 'optional',
};

export const APP_VERSION = '12.0.0';
export const APP_BUILD_ID = '2026-12-26-v12';

export const INITIAL_GAZA_ZONES: Array<Omit<DeliveryZone, 'updatedAt'>> = [
  { id: 'rimal', nameAr: 'الرمال', nameEn: 'Al-Rimal', baseFee: 7, includedKm: 5, extraKmRate: 1.5, isActive: true, notes: 'المنطقة المركزية' },
  { id: 'shujaiya', nameAr: 'الشجاعية', nameEn: 'Al-Shujaiya', baseFee: 7, includedKm: 5, extraKmRate: 1.5, isActive: true, notes: 'شرق مدينة غزة' },
  { id: 'zeitoun', nameAr: 'الزيتون', nameEn: 'Al-Zeitoun', baseFee: 7, includedKm: 5, extraKmRate: 1.5, isActive: true, notes: 'جنوب شرق غزة' },
  { id: 'tuffah', nameAr: 'التفاح', nameEn: 'Al-Tuffah', baseFee: 7, includedKm: 5, extraKmRate: 1.5, isActive: true, notes: 'شمال شرق غزة' },
  { id: 'daraj', nameAr: 'الدرج', nameEn: 'Al-Daraj', baseFee: 7, includedKm: 5, extraKmRate: 1.5, isActive: true, notes: 'قلب المدينة القديمة' },
  { id: 'sabra', nameAr: 'الصبرة', nameEn: 'Al-Sabra', baseFee: 7, includedKm: 5, extraKmRate: 1.5, isActive: true, notes: 'وسط وجنوب غزة' },
  { id: 'naser', nameAr: 'النصر', nameEn: 'Al-Naser', baseFee: 7, includedKm: 5, extraKmRate: 1.5, isActive: true, notes: 'شمال غرب غزة' },
  { id: 'sheikh-radwan', nameAr: 'الشيخ رضوان', nameEn: 'Sheikh Radwan', baseFee: 7, includedKm: 5, extraKmRate: 1.5, isActive: true, notes: 'شمال مدينة غزة' },
  { id: 'tel-al-hawa', nameAr: 'تل الهوى', nameEn: 'Tel Al-Hawa', baseFee: 7, includedKm: 5, extraKmRate: 1.5, isActive: true, notes: 'جنوب غرب غزة' },
  { id: 'sheikh-ajleen', nameAr: 'الشيخ عجلين', nameEn: 'Sheikh Ajleen', baseFee: 8, includedKm: 5, extraKmRate: 1.5, isActive: true, notes: 'الشريط الساحلي الجنوبي' },
  { id: 'nafaq', nameAr: 'النفق', nameEn: 'Al-Nafaq', baseFee: 7, includedKm: 5, extraKmRate: 1.5, isActive: true, notes: 'محور النفق واليرموك' },
  { id: 'shati', nameAr: 'الشاطئ', nameEn: 'Al-Shati', baseFee: 7, includedKm: 5, extraKmRate: 1.5, isActive: true, notes: 'الساحل الغربي' },
  { id: 'mughraqa', nameAr: 'المغراقة', nameEn: 'Al-Mughraqa', baseFee: 10, includedKm: 5, extraKmRate: 1.5, isActive: true, notes: 'جنوب محافظة غزة' },
  { id: 'zahra', nameAr: 'الزهراء', nameEn: 'Al-Zahra', baseFee: 10, includedKm: 5, extraKmRate: 1.5, isActive: true, notes: 'المدينة السكنية الجنوبية' },
  { id: 'juhor-al-deek', nameAr: 'جحر الديك', nameEn: 'Juhor Al-Deek', baseFee: 12, includedKm: 5, extraKmRate: 1.5, isActive: true, notes: 'الأطراف الشرقية الجنوبية' },
];

export interface PriceEstimate {
  baseFee: number;
  includedKm: number;
  extraKm: number;
  extraDistanceFee: number;
  discountAmount: number;
  totalPrice: number;
  companyShare: number;
  captainShare: number;
  companySharePct: number;
  captainSharePct: number;
}

export function roundMoney(val: number): number {
  return Math.round((val + Number.EPSILON) * 100) / 100;
}

export function calculateDeliveryPrice(
  zone: DeliveryZone | undefined,
  distanceKm: number,
  settings: PlatformSettings,
  discountAmount = 0,
): PriceEstimate {
  const safeDist = Math.max(0, Number.isFinite(distanceKm) ? distanceKm : 0);
  const baseFee = Math.max(settings.minDeliveryFee, zone?.baseFee ?? settings.minDeliveryFee);
  const includedKm = zone?.includedKm ?? settings.includedKm;
  const extraKmRate = zone?.extraKmRate ?? settings.extraKmRate;
  const extraKm = Math.max(0, roundMoney(safeDist - includedKm));
  const extraDistanceFee = roundMoney(extraKm * extraKmRate);
  const subtotal = roundMoney(baseFee + extraDistanceFee);
  const appliedDiscount = Math.min(subtotal, Math.max(0, roundMoney(discountAmount)));
  const totalPrice = roundMoney(subtotal - appliedDiscount);
  const companySharePct = settings.companySharePct;
  const captainSharePct = settings.captainSharePct;
  const companyShare = roundMoney((totalPrice * companySharePct) / 100);
  const captainShare = roundMoney(totalPrice - companyShare);

  return {
    baseFee,
    includedKm,
    extraKm,
    extraDistanceFee,
    discountAmount: appliedDiscount,
    totalPrice,
    companyShare,
    captainShare,
    companySharePct,
    captainSharePct,
  };
}

export interface OrderSettlementBreakdown {
  productsSubtotal: number;
  merchantCommissionPct: number;
  companyFromMerchant: number;
  merchantNet: number;
  deliveryFee: number;
  captainSharePct: number;
  captainNet: number;
  companyFromDelivery: number;
  companyTotal: number;
  totalOrderAmount: number;
}

/**
 * Pure financial breakdown separating product subtotal (default 5% platform commission)
 * from delivery fee (default 80% captain / 20% platform).
 * Example: 100 products + 10 delivery -> 95 merchant, 5 companyFromMerchant,
 * 8 captain, 2 companyFromDelivery, 7 companyTotal, 110 totalOrderAmount.
 */
export function calculateOrderSettlementBreakdown(params: {
  productsSubtotal: number;
  deliveryFee: number;
  merchantCommissionPct?: number;
  captainSharePct?: number;
}): OrderSettlementBreakdown {
  const productsSubtotal = Math.max(0, roundMoney(Number(params.productsSubtotal) || 0));
  const deliveryFee = Math.max(0, roundMoney(Number(params.deliveryFee) || 0));
  const merchantCommissionPct = Math.min(100, Math.max(0, Number(params.merchantCommissionPct ?? 5)));
  const captainSharePct = Math.min(100, Math.max(0, Number(params.captainSharePct ?? 80)));

  const companyFromMerchant = roundMoney((productsSubtotal * merchantCommissionPct) / 100);
  const merchantNet = roundMoney(productsSubtotal - companyFromMerchant);

  const captainNet = roundMoney((deliveryFee * captainSharePct) / 100);
  const companyFromDelivery = roundMoney(deliveryFee - captainNet);

  return {
    productsSubtotal,
    merchantCommissionPct,
    companyFromMerchant,
    merchantNet,
    deliveryFee,
    captainSharePct,
    captainNet,
    companyFromDelivery,
    companyTotal: roundMoney(companyFromMerchant + companyFromDelivery),
    totalOrderAmount: roundMoney(productsSubtotal + deliveryFee),
  };
}

export function normalizePalestinianPhoneClient(raw: string): string | null {
  let digits = String(raw || '').replace(/[^\d]/g, '');
  if (digits.startsWith('00')) digits = digits.slice(2);
  if (digits.startsWith('970') && digits.length === 12) digits = `0${digits.slice(3)}`;
  if (digits.startsWith('972') && digits.length === 12) digits = `0${digits.slice(3)}`;
  if (/^05[69]\d{7}$/.test(digits)) return digits;
  return null;
}

export function phoneToAuthEmail(phone: string): string {
  const clean = normalizePalestinianPhoneClient(phone) || phone.replace(/[^\d]/g, '');
  return `${clean}@phone.mersal.ps`;
}

export function normalizePhoneKey(phone: string): string {
  const cleaned = phone.replace(/[^\d]/g, '');
  if (!cleaned) return '';
  return `p_${cleaned}`;
}

export function makeId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 9);
  return `${prefix}_${Date.now().toString(36)}_${rand}`;
}

export function makeOrderCode(): string {
  const num = Math.floor(100000 + Math.random() * 899999);
  return `MRS-${num}`;
}

export function makeReferenceCode(prefix = 'TX'): string {
  const tail = Math.random().toString(36).slice(2, 7).toUpperCase();
  return `${prefix}-${Date.now().toString().slice(-5)}-${tail}`;
}

export function formatMoney(amount: number, currency = '₪'): string {
  return `${roundMoney(amount).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${currency}`;
}

export function formatDateTime(iso: string | undefined): string {
  if (!iso) return '—';
  try {
    return new Intl.DateTimeFormat('ar-EG', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

export const ORDER_STATUS_LABELS: Record<OrderStatus, string> = {
  pending: 'بانتظار المعالجة',
  searching_captain: 'جارٍ البحث عن كابتن',
  offered: 'تم إرسال العرض',
  accepted: 'تم قبول الطلب',
  picked_up: 'تم الاستلام',
  on_the_way: 'في الطريق للتسليم',
  delivered: 'تم التسليم',
  completed: 'مكتمل ومسوّى',
  cancelled: 'ملغي',
  disputed: 'قيد المراجعة',
};

export const ORDER_TYPE_LABELS: Record<OrderType, string> = {
  parcel: 'طرد / شحنة شخصية',
  food: 'وجبات ومطاعم',
  grocery: 'تموين وبقالة',
  pharmacy: 'صيدلية ومستلزمات',
  documents: 'مستندات وملفات',
  merchant_dispatch: 'توصيل تاجر',
};

export const PAYMENT_METHOD_LABELS: Record<PaymentMethod, string> = {
  cash: 'نقداً عند التسليم',
  wallet: 'محفظة مِرسال',
  jawwal_pay: 'Jawwal Pay',
  palpay: 'PalPay',
  bank_transfer: 'تحويل بنكي',
};

export const WALLET_TX_LABELS: Record<WalletTxType, string> = {
  topup: 'شحن رصيد',
  withdrawal: 'سحب رصيد',
  transfer_in: 'تحويل وارد',
  transfer_out: 'تحويل صادر',
  order_earning: 'أرباح توصيل',
  company_commission: 'عمولة المنصة',
  merchant_payout: 'مستحقات تاجر',
  order_payment: 'سداد طلب',
  registration_fee: 'رسوم تسجيل',
  refund: 'استرداد مبلغ',
  reserve: 'حجز مبلغ للسحب',
  release: 'فك حجز مبلغ',
  fee: 'رسوم خدمة',
  reversal: 'قيد عكسي',
  vest_deposit: 'عهدة فيست (مستردة)',
  vest_refund: 'استرداد عهدة فيست',
};

export const ONBOARDING_STATUS_LABELS: Record<string, string> = {
  new: 'جديد',
  pending: 'قيد المراجعة',
  pending_review: 'قيد المراجعة',
  documents_required: 'مطلوب استكمال مستندات',
  pending_registration_fee: 'بانتظار رسوم التسجيل',
  approved: 'معتمد',
  active: 'نشط ومفعّل',
  suspended: 'موقوف مؤقتاً',
  rejected: 'مرفوض',
};

export const WITHDRAWAL_STATUS_LABELS: Record<string, string> = {
  pending: 'جديد / قيد المراجعة',
  requested: 'جديد / مطلوب',
  under_review: 'قيد المراجعة',
  approved: 'معتمد',
  processing: 'قيد التنفيذ',
  completed: 'مكتمل ومصروف',
  rejected: 'مرفوض (تم فك الحجز)',
  cancelled: 'ملغي (تم فك الحجز)',
};

export const MERCHANT_PREP_LABELS: Record<string, string> = {
  pending: 'بانتظار قبول المطعم',
  accepted: 'مقبول من المطعم',
  preparing: 'قيد التجهيز',
  ready: 'جاهز للاستلام',
  rejected: 'مرفوض من المطعم',
};

export const ALLOWED_STATUS_TRANSITIONS: Record<OrderStatus, OrderStatus[]> = {
  pending: ['searching_captain', 'offered', 'accepted', 'cancelled', 'disputed'],
  searching_captain: ['offered', 'accepted', 'cancelled', 'disputed'],
  offered: ['searching_captain', 'accepted', 'cancelled', 'disputed'],
  accepted: ['picked_up', 'cancelled', 'disputed'],
  picked_up: ['on_the_way', 'delivered', 'disputed'],
  on_the_way: ['delivered', 'disputed'],
  delivered: ['completed', 'disputed'],
  completed: [],
  cancelled: [],
  disputed: ['completed', 'cancelled'],
};

export function exportToCsv(filename: string, headers: string[], rows: Array<Array<string | number>>): void {
  const escape = (val: string | number) => {
    const str = String(val ?? '');
    if (str.includes('"') || str.includes(',') || str.includes('\n')) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };
  const csvContent = '\uFEFF' + [headers.map(escape).join(','), ...rows.map((r) => r.map(escape).join(','))].join('\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

/**
 * Compares two semver strings like "12.0.0" vs "12.1.0".
 * Returns -1 if a < b, 0 if equal, 1 if a > b.
 */
export function compareSemver(a: string, b: string): number {
  const pa = String(a || '0.0.0').replace(/^v/i, '').split('.').map((n) => parseInt(n, 10) || 0);
  const pb = String(b || '0.0.0').replace(/^v/i, '').split('.').map((n) => parseInt(n, 10) || 0);
  const len = Math.max(pa.length, pb.length, 3);
  for (let i = 0; i < len; i += 1) {
    const va = pa[i] ?? 0;
    const vb = pb[i] ?? 0;
    if (va < vb) return -1;
    if (va > vb) return 1;
  }
  return 0;
}

export function isVersionOlder(currentVersion: string, requiredVersion: string): boolean {
  return compareSemver(currentVersion, requiredVersion) < 0;
}

/**
 * Normalizes a payment/receipt reference number to prevent sneaky duplicate variations
 * like spaces, dashes, underscores, or lowercase characters.
 */
export function normalizeReceiptReference(raw: string): string {
  return String(raw || '')
    .trim()
    .toUpperCase()
    .replace(/[\s\-_./\\#]+/g, '')
    .replace(/[^A-Z0-9]/g, '');
}

export function makePaymentRefKey(provider: string, rawRef: string): string {
  const cleanProvider = String(provider || 'manual').toLowerCase().replace(/[^a-z0-9]/g, '_');
  const cleanRef = normalizeReceiptReference(rawRef);
  return `${cleanProvider}__${cleanRef}`.slice(0, 120);
}

export function normalizeNationalId(raw: string): string | null {
  const digits = String(raw || '').replace(/[^\d]/g, '');
  if (digits.length < 7 || digits.length > 15) return null;
  return digits;
}

export function maskNationalId(raw: string | undefined): string {
  const digits = String(raw || '').replace(/[^\d]/g, '');
  if (digits.length < 4) return '••••';
  return `${'X'.repeat(Math.max(2, digits.length - 4))}${digits.slice(-4)}`;
}

export function isServiceOpenForOrders(
  settings: PlatformSettings,
  zone?: DeliveryZone | null,
  isMerchantOrder = false,
): { allowed: boolean; reasonAr: string } {
  const status = settings.serviceStatus || 'open';
  if (status === 'closed') {
    return {
      allowed: false,
      reasonAr:
        settings.serviceClosedReason?.trim() ||
        'نعتذر، خدمة استقبال الطلبات مغلقة حالياً. يمكنك متابعة طلباتك الحالية.',
    };
  }
  if (status === 'paused') {
    return {
      allowed: false,
      reasonAr:
        settings.serviceClosedReason?.trim() ||
        'نعتذر، استقبال الطلبات متوقف مؤقتاً بسبب الضغط التشغيلي. يرجى المحاولة بعد قليل.',
    };
  }
  if (isMerchantOrder && settings.restaurantsOrdersEnabled === false) {
    return {
      allowed: false,
      reasonAr: 'طلبات المطاعم والمتاجر متوقفة مؤقتاً بقرار الإدارة.',
    };
  }
  if (zone && !zone.isActive) {
    return {
      allowed: false,
      reasonAr: `خدمة التوصيل لمنطقة (${zone.nameAr}) متوقفة مؤقتاً حالياً.`,
    };
  }
  return { allowed: true, reasonAr: '' };
}

