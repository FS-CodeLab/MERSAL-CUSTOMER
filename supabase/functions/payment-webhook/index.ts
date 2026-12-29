// Supabase Edge Function — Payment Webhook Handler (Jawwal Pay / PalPay / Bank of Palestine)
// Implements real Web Crypto HMAC-SHA256 timing-safe verification.
// Required Supabase Edge Function secrets:
//   JAWWAL_PAY_WEBHOOK_SECRET
//   PALPAY_WEBHOOK_SECRET
//   BOP_WEBHOOK_SECRET
//   SUPABASE_URL
//   SUPABASE_SERVICE_ROLE_KEY

async function verifyHmacSha256Hex(rawBody: string, signatureHeader: string, secret: string): Promise<boolean> {
  const cleanSig = signatureHeader.replace(/^sha256=/i, '').trim().toLowerCase();
  if (!cleanSig || !secret) return false;
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey(
    'raw',
    enc.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const sigBuf = await crypto.subtle.sign('HMAC', key, enc.encode(rawBody));
  const expectedHex = Array.from(new Uint8Array(sigBuf))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');

  if (cleanSig.length !== expectedHex.length) return false;
  let diff = 0;
  for (let i = 0; i < expectedHex.length; i++) {
    diff |= cleanSig.charCodeAt(i) ^ expectedHex.charCodeAt(i);
  }
  return diff === 0;
}

export async function handlePaymentWebhook(req: Request): Promise<Response> {
  if (req.method !== 'POST') {
    return new Response(JSON.stringify({ error: 'Method Not Allowed' }), { status: 405 });
  }

  const provider = (new URL(req.url).searchParams.get('provider') || '').toLowerCase();
  if (!['jawwal_pay', 'palpay', 'bank_of_palestine'].includes(provider)) {
    return new Response(JSON.stringify({ error: 'Unsupported provider' }), { status: 400 });
  }

  const envGet = (globalThis as unknown as { Deno?: { env: { get: (k: string) => string | undefined } } }).Deno?.env.get;
  const secretKey =
    provider === 'jawwal_pay'
      ? envGet?.('JAWWAL_PAY_WEBHOOK_SECRET')
      : provider === 'palpay'
        ? envGet?.('PALPAY_WEBHOOK_SECRET')
        : envGet?.('BOP_WEBHOOK_SECRET');

  if (!secretKey) {
    return new Response(
      JSON.stringify({
        status: 'awaiting_credentials',
        message: 'Provider webhook secret is not configured in Supabase Edge Function secrets yet.',
      }),
      { status: 503 },
    );
  }

  const signature = req.headers.get('x-signature') || req.headers.get('x-webhook-signature') || '';
  if (!signature) {
    return new Response(JSON.stringify({ error: 'Missing webhook signature' }), { status: 401 });
  }

  const rawBody = await req.text();
  const valid = await verifyHmacSha256Hex(rawBody, signature, secretKey);
  if (!valid) {
    return new Response(JSON.stringify({ error: 'Invalid webhook signature' }), { status: 401 });
  }

  let payload: Record<string, unknown>;
  try {
    payload = JSON.parse(rawBody) as Record<string, unknown>;
  } catch {
    return new Response(JSON.stringify({ error: 'Invalid JSON payload' }), { status: 400 });
  }

  const ref = String(payload.reference || payload.transactionRef || '').trim();
  const amount = Number(payload.amount || 0);
  const currency = String(payload.currency || 'ILS').toUpperCase();
  if (!ref || !Number.isFinite(amount) || amount <= 0 || currency !== 'ILS') {
    return new Response(
      JSON.stringify({ error: 'Invalid reference, amount, or currency (expected ILS).' }),
      { status: 422 },
    );
  }

  // Verified signature & validated fields. Connect Supabase service-role client here to record
  // payment_reference_registry + idempotent topup settlement after official provider spec sign-off.
  return new Response(
    JSON.stringify({
      received: true,
      verifiedSignature: true,
      credited: false,
      provider,
      reference: ref,
      amount,
      currency,
      status: 'pending_official_provider_settlement_hook',
    }),
    { status: 202 },
  );
}
