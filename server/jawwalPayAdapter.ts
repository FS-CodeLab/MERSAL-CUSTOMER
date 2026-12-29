import crypto from 'node:crypto';

/**
 * Jawwal Pay Merchant API Adapter Skeleton (MERSAL V15)
 *
 * IMPORTANT HONESTY NOTICE:
 * No official Jawwal Pay Merchant API credentials or endpoint specifications
 * are configured in this environment. Every operation returns an explicit
 * `awaiting_credentials` status instead of fabricating transactions or balances.
 */

export function verifyWebhookHmacSignature(
  rawBody: string,
  providedSignature: string,
  secret: string,
): boolean {
  if (!rawBody || !providedSignature || !secret) return false;
  const cleanSig = providedSignature.replace(/^sha256=/i, '').trim();
  const expected = crypto.createHmac('sha256', secret).update(rawBody, 'utf8').digest('hex');
  if (cleanSig.length !== expected.length) return false;
  try {
    return crypto.timingSafeEqual(Buffer.from(cleanSig, 'utf8'), Buffer.from(expected, 'utf8'));
  } catch {
    return false;
  }
}

export interface JawwalPayEnvConfig {
  configured: boolean;
  mode: 'sandbox' | 'production';
  baseUrl?: string;
  merchantId?: string;
  hasApiKey: boolean;
  hasWebhookSecret: boolean;
}

export interface AdapterResult<T = unknown> {
  ok: boolean;
  status: 'awaiting_credentials' | 'not_implemented' | 'ok' | 'error';
  messageAr: string;
  data?: T;
}

export function getJawwalPayConfig(): JawwalPayEnvConfig {
  const apiKey = process.env.JAWWAL_PAY_API_KEY?.trim();
  const webhookSecret = process.env.JAWWAL_PAY_WEBHOOK_SECRET?.trim();
  const merchantId = process.env.JAWWAL_PAY_MERCHANT_ID?.trim();
  const baseUrl = process.env.JAWWAL_PAY_BASE_URL?.trim();
  const mode = process.env.JAWWAL_PAY_MODE === 'production' ? 'production' : 'sandbox';

  const configured = Boolean(apiKey && webhookSecret && merchantId && baseUrl);
  return {
    configured,
    mode,
    baseUrl: baseUrl || undefined,
    merchantId: merchantId ? `${merchantId.slice(0, 3)}***` : undefined,
    hasApiKey: Boolean(apiKey),
    hasWebhookSecret: Boolean(webhookSecret),
  };
}

function unconfiguredResult<T>(actionAr: string): AdapterResult<T> {
  return {
    ok: false,
    status: 'awaiting_credentials',
    messageAr: `تعذّر تنفيذ (${actionAr}) عبر Jawwal Pay: بانتظار اعتماد وتزويد وثائق الربط ومفاتيح التاجر الرسمية في متغيرات الخادم.`,
  };
}

export const jawwalPayAdapter = {
  async createDeposit(_params: { amount: number; customerPhone: string; reference: string }): Promise<AdapterResult> {
    if (!getJawwalPayConfig().configured) return unconfiguredResult('إنشاء إيداع');
    return {
      ok: false,
      status: 'not_implemented',
      messageAr: 'المفاتيح موجودة لكن يلزم ربط مسارات الطلب الرسمية المعتمدة من Jawwal Pay.',
    };
  },

  async verifyDeposit(_params: { transactionRef: string }): Promise<AdapterResult> {
    if (!getJawwalPayConfig().configured) return unconfiguredResult('التحقق من الإيداع');
    return {
      ok: false,
      status: 'not_implemented',
      messageAr: 'يلزم ربط مسار التحقق الرسمي المعتمد من Jawwal Pay.',
    };
  },

  async handleDepositWebhook(_rawBody: string, _signature: string): Promise<AdapterResult> {
    if (!getJawwalPayConfig().configured) return unconfiguredResult('استقبال إشعار الدفع');
    return {
      ok: false,
      status: 'not_implemented',
      messageAr: 'يلزم اعتماد خوارزمية التحقق من التوقيع الرسمي من Jawwal Pay.',
    };
  },

  async createPayout(_params: { amount: number; recipientPhone: string; reference: string }): Promise<AdapterResult> {
    if (!getJawwalPayConfig().configured) return unconfiguredResult('إنشاء صرف/سحب');
    return {
      ok: false,
      status: 'not_implemented',
      messageAr: 'يلزم ربط مسار الصرف الرسمي المعتمد من Jawwal Pay.',
    };
  },

  async verifyPayout(_params: { payoutRef: string }): Promise<AdapterResult> {
    if (!getJawwalPayConfig().configured) return unconfiguredResult('التحقق من الصرف');
    return {
      ok: false,
      status: 'not_implemented',
      messageAr: 'يلزم ربط مسار التحقق من الصرف من Jawwal Pay.',
    };
  },

  async getMerchantBalance(): Promise<AdapterResult<{ balance?: number; currency?: string }>> {
    if (!getJawwalPayConfig().configured) return unconfiguredResult('الاستعلام عن رصيد التاجر');
    return {
      ok: false,
      status: 'not_implemented',
      messageAr: 'يلزم ربط مسار الاستعلام عن رصيد التاجر الرسمي.',
    };
  },

  async getTransactionStatus(_ref: string): Promise<AdapterResult> {
    if (!getJawwalPayConfig().configured) return unconfiguredResult('حالة العملية');
    return {
      ok: false,
      status: 'not_implemented',
      messageAr: 'يلزم ربط مسار حالة العملية الرسمي من Jawwal Pay.',
    };
  },

  async requestRefund(_params: { transactionRef: string; amount: number; reason: string }): Promise<AdapterResult> {
    if (!getJawwalPayConfig().configured) return unconfiguredResult('طلب استرداد');
    return {
      ok: false,
      status: 'not_implemented',
      messageAr: 'يلزم ربط مسار الاسترداد الرسمي من Jawwal Pay.',
    };
  },

  async reconcileTransactions(_fromIso: string, _toIso: string): Promise<AdapterResult> {
    if (!getJawwalPayConfig().configured) return unconfiguredResult('المطابقة المالية');
    return {
      ok: false,
      status: 'not_implemented',
      messageAr: 'يلزم ربط مسار المطابقة المالية الرسمي من Jawwal Pay.',
    };
  },
};
