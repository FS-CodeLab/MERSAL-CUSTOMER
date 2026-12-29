import { PaymentMethod } from '../types';

export interface PaymentAdapterInfo {
  provider: Exclude<PaymentMethod, 'wallet'>;
  nameAr: string;
  mode: 'live_manual' | 'live_cash' | 'awaiting_credentials';
  statusLabel: string;
  requiredEnvVars: string[];
  description: string;
}

export const PAYMENT_ADAPTERS: PaymentAdapterInfo[] = [
  {
    provider: 'jawwal_pay',
    nameAr: 'Jawwal Pay',
    mode: 'awaiting_credentials',
    statusLabel: 'بانتظار مفاتيح الربط الرسمية من المزود',
    requiredEnvVars: ['JAWWAL_PAY_MERCHANT_ID', 'JAWWAL_PAY_API_KEY', 'JAWWAL_PAY_WEBHOOK_SECRET'],
    description: 'محول دفع إلكتروني جاهز مع التحقق من توقيع Webhooks ومفاتيح منع التكرار.',
  },
  {
    provider: 'palpay',
    nameAr: 'PalPay',
    mode: 'awaiting_credentials',
    statusLabel: 'بانتظار مفاتيح الربط الرسمية من المزود',
    requiredEnvVars: ['PALPAY_TERMINAL_ID', 'PALPAY_SECRET_KEY', 'PALPAY_WEBHOOK_SECRET'],
    description: 'محول دفع PalPay مهيأ لإنشاء طلبات الدفع ومراجعة الحالة من الخادم.',
  },
  {
    provider: 'bank_transfer',
    nameAr: 'التحويل البنكي / شحن يدوي',
    mode: 'live_manual',
    statusLabel: 'نشط عبر مراجعة واعتماد الإدارة',
    requiredEnvVars: [],
    description: 'إرسال طلب شحن برقم مرجعي وإيصال مع توثيق ومراجعة إدارية كاملة.',
  },
  {
    provider: 'cash',
    nameAr: 'الدفع النقدي عند التسليم',
    mode: 'live_cash',
    statusLabel: 'نشط وقابل للتحكم من إعدادات الإدارة',
    requiredEnvVars: [],
    description: 'تحصيل قيمة الطلب نقداً بواسطة الكابتن مع تسوية عمولة المنصة في المحفظة.',
  },
];

export function getAdapterByProvider(provider: Exclude<PaymentMethod, 'wallet'>): PaymentAdapterInfo | undefined {
  return PAYMENT_ADAPTERS.find((a) => a.provider === provider);
}
