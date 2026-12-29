import crypto from 'node:crypto';

export type TweetSmsErrorCategory =
  | 'ok'
  | 'not_configured'
  | 'missing_params'
  | 'invalid_api_key'
  | 'account_not_activated'
  | 'account_blocked'
  | 'sending_paused'
  | 'invalid_sender'
  | 'invalid_number'
  | 'insufficient_credit'
  | 'provider_busy'
  | 'ip_blocked'
  | 'provider_error'
  | 'provider_unreachable';

export interface TweetSmsResult<T = unknown> {
  ok: boolean;
  code: number;
  category: TweetSmsErrorCategory;
  messageAr: string;
  messageId?: string;
  raw?: T;
}

export interface SanitizedSmsLog {
  id: string;
  timestamp: string;
  phoneMasked: string;
  purpose: 'otp' | 'admin_test' | 'notification';
  status: 'sent' | 'failed' | 'blocked' | 'rate_limited';
  code: number;
  category: TweetSmsErrorCategory;
  messageId?: string;
  noteAr: string;
}

export const HONEST_OTP_UNAVAILABLE_MSG =
  'خدمة إرسال رمز التحقق غير متاحة حالياً. يرجى المحاولة لاحقاً أو التواصل مع الإدارة.';

export function classifyTweetSmsCode(code: number): {
  category: TweetSmsErrorCategory;
  messageAr: string;
} {
  switch (code) {
    case 999:
      return { category: 'ok', messageAr: 'تم الإرسال بنجاح.' };
    case -100:
      return { category: 'missing_params', messageAr: 'بيانات الإرسال ناقصة.' };
    case -110:
      return { category: 'invalid_api_key', messageAr: 'مفتاح API الخاص ببوابة SMS غير صحيح (تحذير: 5 محاولات خاطئة قد تحظر المفتاح 15 دقيقة).' };
    case -111:
      return { category: 'account_not_activated', messageAr: 'حساب بوابة الرسائل غير مفعّل.' };
    case -112:
      return { category: 'account_blocked', messageAr: 'حساب بوابة الرسائل محظور.' };
    case -114:
      return { category: 'sending_paused', messageAr: 'خدمة الإرسال متوقفة مؤقتاً من المزود.' };
    case -115:
      return { category: 'invalid_sender', messageAr: 'اسم المرسل (Sender Name) غير معتمد أو غير نشط.' };
    case -120:
      return { category: 'invalid_number', messageAr: 'رقم الهاتف غير صالح للإرسال.' };
    case -124:
      return { category: 'insufficient_credit', messageAr: 'رصيد الرسائل لدى مزود TweetSMS غير كافٍ.' };
    case -126:
      return { category: 'provider_busy', messageAr: 'بوابة الرسائل مشغولة حالياً، حاول بعد لحظات.' };
    case -133:
    case -134:
      return { category: 'ip_blocked', messageAr: 'عنوان الخادم محظور لدى بوابة الرسائل.' };
    default:
      return { category: 'provider_error', messageAr: `تعذر إرسال الرسالة من المزود (رمز ${code}).` };
  }
}

export function normalizePalestinianPhone(raw: string): string | null {
  let digits = String(raw || '').replace(/[^\d]/g, '');
  if (digits.startsWith('00')) digits = digits.slice(2);
  if (digits.startsWith('970') && digits.length === 12) digits = `0${digits.slice(3)}`;
  if (digits.startsWith('972') && digits.length === 12) digits = `0${digits.slice(3)}`;
  if (/^05[69]\d{7}$/.test(digits)) return digits;
  return null;
}

export function maskPhone(phone: string): string {
  const clean = String(phone || '').replace(/[^\d]/g, '');
  if (clean.length < 7) return '***';
  return `${clean.slice(0, 3)}****${clean.slice(-3)}`;
}

function getSmsConfig() {
  const apiKey = process.env.TWEETSMS_API_KEY?.trim() || '';
  const sender = process.env.TWEETSMS_SENDER?.trim() || '';
  const baseUrl = (process.env.TWEETSMS_BASE_URL?.trim() || 'https://tweetsms.ps/api.php').replace(/\/+$/, '');
  return { apiKey, sender, baseUrl, configured: Boolean(apiKey && sender) };
}

export function isSmsConfigured(): boolean {
  return getSmsConfig().configured;
}

async function callTweetSms<T = Record<string, unknown>>(
  route: string,
  payload: Record<string, unknown>,
  timeoutMs = 10_000,
): Promise<TweetSmsResult<T>> {
  const cfg = getSmsConfig();
  if (!cfg.apiKey) {
    return {
      ok: false,
      code: -1,
      category: 'not_configured',
      messageAr: 'مفتاح TWEETSMS_API_KEY غير مضبوط على الخادم.',
    };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const resp = await fetch(`${cfg.baseUrl}/office/${route.replace(/^\/+/, '')}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ api_key: cfg.apiKey, ...payload }),
      signal: controller.signal,
    });
    const text = await resp.text();
    let parsed: Record<string, unknown> = {};
    try {
      parsed = JSON.parse(text) as Record<string, unknown>;
    } catch {
      return {
        ok: false,
        code: -2,
        category: 'provider_unreachable',
        messageAr: 'رد غير متوقع من بوابة TweetSMS.',
      };
    }

    const code = Number(parsed.code ?? parsed.status ?? -999);
    const classified = classifyTweetSmsCode(code);
    if (code === 999) {
      const msgId =
        typeof parsed.message_id === 'string' || typeof parsed.message_id === 'number'
          ? String(parsed.message_id)
          : undefined;
      return {
        ok: true,
        code: 999,
        category: 'ok',
        messageAr: classified.messageAr,
        messageId: msgId,
        raw: parsed as T,
      };
    }
    return {
      ok: false,
      code,
      category: classified.category,
      messageAr: classified.messageAr,
      raw: parsed as T,
    };
  } catch {
    return {
      ok: false,
      code: -3,
      category: 'provider_unreachable',
      messageAr: 'تعذر الاتصال بخادم TweetSMS في الوقت الحالي.',
    };
  } finally {
    clearTimeout(timer);
  }
}

// Sanitized in-memory SMS logs (NEVER contains OTP plaintext or API keys)
const smsLogs: SanitizedSmsLog[] = [];
export function pushSmsLog(entry: Omit<SanitizedSmsLog, 'id' | 'timestamp'>): void {
  smsLogs.unshift({
    id: `sms_${Date.now().toString(36)}_${crypto.randomBytes(3).toString('hex')}`,
    timestamp: new Date().toISOString(),
    ...entry,
  });
  if (smsLogs.length > 200) smsLogs.length = 200;
}

export function getSanitizedSmsLogs(limit = 100): SanitizedSmsLog[] {
  return smsLogs.slice(0, Math.min(200, Math.max(1, limit)));
}

export async function getTweetSmsAdminStatus() {
  const cfg = getSmsConfig();
  if (!cfg.configured) {
    return {
      configured: false,
      hasApiKey: Boolean(cfg.apiKey),
      hasSender: Boolean(cfg.sender),
      senderName: cfg.sender || '',
      baseUrl: cfg.baseUrl,
      connectionOk: false,
      balance: null as string | number | null,
      senders: [] as Array<{ name: string; status: string }>,
      category: 'not_configured' as TweetSmsErrorCategory,
      messageAr: 'بانتظار ضبط متغيرات البيئة TWEETSMS_API_KEY و TWEETSMS_SENDER على الخادم.',
    };
  }

  const [chkUser, chkBal, chkSenders] = await Promise.all([
    callTweetSms<Record<string, unknown>>('chk_user', {}),
    callTweetSms<Record<string, unknown>>('chk_balance', {}),
    callTweetSms<Record<string, unknown>>('usersender', {}),
  ]);

  const rawBal = chkBal.raw as Record<string, unknown> | undefined;
  const balance =
    chkBal.ok && rawBal
      ? (rawBal.balance ?? rawBal.credit ?? rawBal.sms_balance ?? rawBal.data ?? null)
      : null;

  const rawSenders = chkSenders.raw as Record<string, unknown> | undefined;
  const sendersList: Array<{ name: string; status: string }> = [];
  const candidate = rawSenders?.senders ?? rawSenders?.data ?? [];
  if (Array.isArray(candidate)) {
    for (const s of candidate) {
      if (s && typeof s === 'object') {
        const obj = s as Record<string, unknown>;
        sendersList.push({
          name: String(obj.sender ?? obj.name ?? obj.sender_name ?? '—'),
          status: String(obj.status ?? 'Unknown'),
        });
      }
    }
  }

  return {
    configured: true,
    hasApiKey: true,
    hasSender: true,
    senderName: cfg.sender,
    baseUrl: cfg.baseUrl,
    connectionOk: chkUser.ok,
    balance: typeof balance === 'number' || typeof balance === 'string' ? balance : null,
    senders: sendersList,
    category: chkUser.ok ? (chkBal.ok ? 'ok' : chkBal.category) : chkUser.category,
    messageAr: chkUser.ok
      ? chkBal.ok
        ? 'تم الاتصال ببوابة TweetSMS بنجاح.'
        : chkBal.messageAr
      : chkUser.messageAr,
  };
}

export async function sendTweetSmsMessage(
  phone: string,
  message: string,
  purpose: SanitizedSmsLog['purpose'],
): Promise<TweetSmsResult> {
  const cfg = getSmsConfig();
  const normalized = normalizePalestinianPhone(phone);
  if (!normalized) {
    pushSmsLog({
      phoneMasked: maskPhone(phone),
      purpose,
      status: 'blocked',
      code: -120,
      category: 'invalid_number',
      noteAr: 'رقم غير مطابق لصيغة 059 أو 056.',
    });
    return {
      ok: false,
      code: -120,
      category: 'invalid_number',
      messageAr: 'يرجى إدخال رقم هاتف فلسطيني صحيح يبدأ بـ 059 أو 056.',
    };
  }

  if (!cfg.configured) {
    pushSmsLog({
      phoneMasked: maskPhone(normalized),
      purpose,
      status: 'failed',
      code: -1,
      category: 'not_configured',
      noteAr: 'لم يتم ضبط مفاتيح TweetSMS على الخادم.',
    });
    return {
      ok: false,
      code: -1,
      category: 'not_configured',
      messageAr: HONEST_OTP_UNAVAILABLE_MSG,
    };
  }

  const res = await callTweetSms('sendsms', {
    sender: cfg.sender,
    to: normalized,
    message,
  });

  pushSmsLog({
    phoneMasked: maskPhone(normalized),
    purpose,
    status: res.ok ? 'sent' : 'failed',
    code: res.code,
    category: res.category,
    messageId: res.messageId,
    noteAr: res.ok ? 'تم إرسال الرسالة عبر TweetSMS.' : res.messageAr,
  });

  return res;
}

// ============================================================
// Secure OTP Challenge Store (SHA-256 hash only, 5-min TTL, single-use)
// ============================================================
interface OtpRecord {
  hash: string;
  salt: string;
  expiresAt: number;
  attempts: number;
  maxAttempts: number;
  used: boolean;
  lastSentAt: number;
}

const otpStore = new Map<string, OtpRecord>();
const otpRatePhone = new Map<string, { count: number; resetAt: number }>();
const otpRateIp = new Map<string, { count: number; resetAt: number }>();
const receiptSecret = process.env.OTP_RECEIPT_SECRET || crypto.randomBytes(32).toString('hex');

export function hashOtp(otp: string, salt: string): string {
  return crypto.createHash('sha256').update(`${salt}:${otp}`).digest('hex');
}

export function checkOtpRateLimit(phone: string, ip: string): boolean {
  const now = Date.now();
  const pEntry = otpRatePhone.get(phone);
  if (!pEntry || pEntry.resetAt <= now) {
    otpRatePhone.set(phone, { count: 1, resetAt: now + 10 * 60_000 });
  } else if (pEntry.count >= 4) {
    return false;
  } else {
    pEntry.count += 1;
  }

  const ipEntry = otpRateIp.get(ip);
  if (!ipEntry || ipEntry.resetAt <= now) {
    otpRateIp.set(ip, { count: 1, resetAt: now + 10 * 60_000 });
  } else if (ipEntry.count >= 12) {
    return false;
  } else {
    ipEntry.count += 1;
  }
  return true;
}

export function signPhoneVerificationReceipt(phone: string): string {
  const exp = Date.now() + 15 * 60_000;
  const payload = `${phone}.${exp}`;
  const sig = crypto.createHmac('sha256', receiptSecret).update(payload).digest('hex');
  return `${payload}.${sig}`;
}

export function createAndHashOtpChallenge(phone: string): { otp: string; expiresInSec: number } {
  const otp = String(crypto.randomInt(100000, 1000000));
  const salt = crypto.randomBytes(12).toString('hex');
  const expiresInSec = 300;
  otpStore.set(phone, {
    hash: hashOtp(otp, salt),
    salt,
    expiresAt: Date.now() + expiresInSec * 1000,
    attempts: 0,
    maxAttempts: 5,
    used: false,
    lastSentAt: Date.now(),
  });
  return { otp, expiresInSec };
}

export function clearOtpChallenge(phone: string): void {
  otpStore.delete(phone);
}

export function verifyOtpChallenge(
  phone: string,
  submittedCode: string,
): { ok: boolean; messageAr: string; receipt?: string } {
  const rec = otpStore.get(phone);
  if (!rec || rec.used) {
    return { ok: false, messageAr: 'لا يوجد رمز تحقق نشط لهذا الرقم. يرجى طلب رمز جديد.' };
  }
  if (Date.now() > rec.expiresAt) {
    otpStore.delete(phone);
    return { ok: false, messageAr: 'انتهت صلاحية رمز التحقق. يرجى طلب رمز جديد.' };
  }
  if (rec.attempts >= rec.maxAttempts) {
    otpStore.delete(phone);
    return { ok: false, messageAr: 'تم تجاوز الحد الأقصى للمحاولات الخاطئة. يرجى طلب رمز جديد.' };
  }

  rec.attempts += 1;
  const candidateHash = hashOtp(submittedCode.trim(), rec.salt);
  const a = Buffer.from(candidateHash, 'hex');
  const b = Buffer.from(rec.hash, 'hex');
  const match = a.length === b.length && crypto.timingSafeEqual(a, b);
  if (!match) {
    const remaining = rec.maxAttempts - rec.attempts;
    return {
      ok: false,
      messageAr:
        remaining > 0
          ? `رمز التحقق غير صحيح. المحاولات المتبقية: ${remaining}.`
          : 'تم تجاوز الحد الأقصى للمحاولات. يرجى طلب رمز جديد.',
    };
  }

  rec.used = true;
  otpStore.delete(phone);
  return {
    ok: true,
    messageAr: 'تم تأكيد ملكية رقم الهاتف بنجاح.',
    receipt: signPhoneVerificationReceipt(phone),
  };
}
