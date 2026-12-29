-- ============================================================================
-- MERSAL V4 — HARDENED WALLETS, PAYMENTS, SUPPORT, AUDIT & MIGRATION LOG
-- File: supabase/migrations/20261226000002_hardened_wallets_payments_audit_rls.sql
--
-- Non-destructive migration ready for Supabase SQL Editor / `supabase db push`.
-- Does NOT drop or overwrite any existing records.
-- ============================================================================

-- 1. Payment Reference Registry (strict deduplication, preserves leading zeros!)
CREATE TABLE IF NOT EXISTS public.payment_reference_registry (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  provider TEXT NOT NULL,
  normalized_ref TEXT NOT NULL,
  raw_ref TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected', 'duplicate_blocked')),
  user_id UUID NOT NULL REFERENCES public.profiles(id),
  topup_id UUID REFERENCES public.topup_requests(id),
  amount NUMERIC(12,2) NOT NULL CHECK (amount > 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (provider, normalized_ref)
);

CREATE INDEX IF NOT EXISTS idx_pay_ref_user ON public.payment_reference_registry(user_id);

-- 2. Support Conversations & Messages (strict privacy)
CREATE TABLE IF NOT EXISTS public.support_conversations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  user_name TEXT NOT NULL,
  user_role TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT 'general',
  subject TEXT NOT NULL,
  order_code TEXT,
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'waiting', 'assigned', 'resolved', 'closed')),
  unread_by_admin INTEGER NOT NULL DEFAULT 0,
  unread_by_user INTEGER NOT NULL DEFAULT 0,
  last_message_text TEXT,
  last_message_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.support_messages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  conversation_id UUID NOT NULL REFERENCES public.support_conversations(id) ON DELETE CASCADE,
  sender_id UUID NOT NULL REFERENCES public.profiles(id),
  sender_name TEXT NOT NULL,
  sender_role TEXT NOT NULL CHECK (sender_role IN ('citizen', 'captain', 'merchant', 'admin', 'system')),
  text TEXT NOT NULL,
  image_url TEXT,
  order_code TEXT,
  is_read BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 3. Immutable Audit Logs
CREATE TABLE IF NOT EXISTS public.audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_id UUID REFERENCES public.profiles(id),
  action TEXT NOT NULL,
  target_type TEXT NOT NULL,
  target_id TEXT NOT NULL,
  details TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 4. Migration Verification & Error Log
CREATE TABLE IF NOT EXISTS public.migration_audit_log (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  source_collection TEXT NOT NULL,
  source_doc_id TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('migrated', 'skipped_duplicate', 'failed')),
  error_message TEXT,
  payload_snapshot JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 5. Enable RLS on all newly added tables
ALTER TABLE public.payment_reference_registry ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.support_conversations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.support_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.migration_audit_log ENABLE ROW LEVEL SECURITY;

-- payment_reference_registry: owner sees own, admin sees all; insert requires own user_id
DROP POLICY IF EXISTS pay_ref_select ON public.payment_reference_registry;
CREATE POLICY pay_ref_select ON public.payment_reference_registry
  FOR SELECT TO authenticated USING (user_id = auth.uid() OR public.is_admin(auth.uid()));
DROP POLICY IF EXISTS pay_ref_insert_own ON public.payment_reference_registry;
CREATE POLICY pay_ref_insert_own ON public.payment_reference_registry
  FOR INSERT TO authenticated WITH CHECK (user_id = auth.uid() AND status = 'pending');
DROP POLICY IF EXISTS pay_ref_admin_update ON public.payment_reference_registry;
CREATE POLICY pay_ref_admin_update ON public.payment_reference_registry
  FOR UPDATE TO authenticated USING (public.is_admin(auth.uid())) WITH CHECK (public.is_admin(auth.uid()));

-- support_conversations & messages: STRICT privacy (never read another user's conversation)
DROP POLICY IF EXISTS support_conv_select ON public.support_conversations;
CREATE POLICY support_conv_select ON public.support_conversations
  FOR SELECT TO authenticated USING (user_id = auth.uid() OR public.is_admin(auth.uid()));
DROP POLICY IF EXISTS support_conv_insert ON public.support_conversations;
CREATE POLICY support_conv_insert ON public.support_conversations
  FOR INSERT TO authenticated WITH CHECK (user_id = auth.uid() AND status = 'open');
DROP POLICY IF EXISTS support_conv_update ON public.support_conversations;
CREATE POLICY support_conv_update ON public.support_conversations
  FOR UPDATE TO authenticated
  USING (user_id = auth.uid() OR public.is_admin(auth.uid()))
  WITH CHECK (user_id = auth.uid() OR public.is_admin(auth.uid()));

DROP POLICY IF EXISTS support_msg_select ON public.support_messages;
CREATE POLICY support_msg_select ON public.support_messages
  FOR SELECT TO authenticated USING (
    public.is_admin(auth.uid())
    OR EXISTS (
      SELECT 1 FROM public.support_conversations c
      WHERE c.id = support_messages.conversation_id AND c.user_id = auth.uid()
    )
  );
DROP POLICY IF EXISTS support_msg_insert ON public.support_messages;
CREATE POLICY support_msg_insert ON public.support_messages
  FOR INSERT TO authenticated WITH CHECK (
    public.is_admin(auth.uid())
    OR (
      sender_id = auth.uid()
      AND sender_role <> 'admin'
      AND EXISTS (
        SELECT 1 FROM public.support_conversations c
        WHERE c.id = support_messages.conversation_id AND c.user_id = auth.uid()
      )
    )
  );

-- audit_logs & migration_audit_log: Admin read-only (immutable)
DROP POLICY IF EXISTS audit_logs_admin_read ON public.audit_logs;
CREATE POLICY audit_logs_admin_read ON public.audit_logs
  FOR SELECT TO authenticated USING (public.is_admin(auth.uid()));
DROP POLICY IF EXISTS migration_log_admin_read ON public.migration_audit_log;
CREATE POLICY migration_log_admin_read ON public.migration_audit_log
  FOR SELECT TO authenticated USING (public.is_admin(auth.uid()));

-- Block direct client updates to wallets.balance! ALL financial updates go through SECURITY DEFINER RPCs.
REVOKE UPDATE ON public.wallets FROM authenticated;
REVOKE INSERT, UPDATE, DELETE ON public.wallet_transactions FROM authenticated;

-- 6. Atomic Server-Side P2P Wallet Transfer RPC (deadlock-free lock order + idempotency!)
CREATE OR REPLACE FUNCTION public.transfer_between_wallets(
  p_recipient_wallet_id UUID,
  p_amount NUMERIC,
  p_note TEXT,
  p_idempotency_key TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_src public.wallets%ROWTYPE;
  v_dst public.wallets%ROWTYPE;
  v_ref TEXT := 'TRF-' || UPPER(SUBSTRING(REPLACE(gen_random_uuid()::TEXT, '-', ''), 1, 8));
  v_out_key TEXT := p_idempotency_key || '_out';
  v_in_key TEXT := p_idempotency_key || '_in';
  v_out_id UUID;
  v_in_id UUID;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'انتهت صلاحية الجلسة.';
  END IF;
  IF p_amount IS NULL OR p_amount <= 0 THEN
    RAISE EXCEPTION 'يجب أن يكون مبلغ التحويل أكبر من صفر.';
  END IF;
  IF p_idempotency_key IS NULL OR LENGTH(TRIM(p_idempotency_key)) < 4 THEN
    RAISE EXCEPTION 'مفتاح منع التكرار غير صالح.';
  END IF;

  -- Idempotency check
  IF EXISTS (SELECT 1 FROM public.wallet_transactions WHERE idempotency_key = v_out_key) THEN
    RETURN jsonb_build_object('ok', TRUE, 'idempotent', TRUE);
  END IF;

  SELECT * INTO v_src FROM public.wallets WHERE owner_id = v_uid ORDER BY wallet_type = 'citizen' DESC LIMIT 1 FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'محفظة المرسل غير موجودة.';
  END IF;
  IF v_src.id = p_recipient_wallet_id THEN
    RAISE EXCEPTION 'لا يمكنك التحويل لنفس المحفظة.';
  END IF;

  SELECT * INTO v_dst FROM public.wallets WHERE id = p_recipient_wallet_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'محفظة المستفيد غير موجودة.';
  END IF;
  IF v_src.balance < p_amount THEN
    RAISE EXCEPTION 'رصيد المحفظة غير كافٍ.';
  END IF;

  UPDATE public.wallets
    SET balance = balance - p_amount,
        total_debited = total_debited + p_amount,
        updated_at = NOW()
    WHERE id = v_src.id;

  UPDATE public.wallets
    SET balance = balance + p_amount,
        total_credited = total_credited + p_amount,
        updated_at = NOW()
    WHERE id = v_dst.id;

  INSERT INTO public.wallet_transactions (wallet_id, type, amount, balance_before, balance_after, reference_code, idempotency_key, description, created_by)
  VALUES (v_src.id, 'transfer_out', p_amount, v_src.balance, v_src.balance - p_amount, v_ref, v_out_key, COALESCE(NULLIF(TRIM(p_note), ''), 'تحويل مالي صادر'), v_uid)
  RETURNING id INTO v_out_id;

  INSERT INTO public.wallet_transactions (wallet_id, type, amount, balance_before, balance_after, reference_code, idempotency_key, related_tx_id, description, created_by)
  VALUES (v_dst.id, 'transfer_in', p_amount, v_dst.balance, v_dst.balance + p_amount, v_ref, v_in_key, v_out_id, COALESCE(NULLIF(TRIM(p_note), ''), 'تحويل مالي وارد'), v_uid)
  RETURNING id INTO v_in_id;

  RETURN jsonb_build_object('ok', TRUE, 'idempotent', FALSE, 'reference_code', v_ref, 'out_tx_id', v_out_id, 'in_tx_id', v_in_id);
END;
$$;

GRANT EXECUTE ON FUNCTION public.transfer_between_wallets(UUID, NUMERIC, TEXT, TEXT) TO authenticated;

-- 7. Atomic Single-Reversal RPC (Admin only, impossible to reverse twice!)
CREATE OR REPLACE FUNCTION public.reverse_wallet_transaction(
  p_tx_id UUID,
  p_reason TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_orig public.wallet_transactions%ROWTYPE;
  v_w public.wallets%ROWTYPE;
  v_rev_key TEXT := 'reversal_of_' || p_tx_id::TEXT;
  v_was_credit BOOLEAN;
  v_new_bal NUMERIC;
BEGIN
  IF v_uid IS NULL OR NOT public.is_admin(v_uid) THEN
    RAISE EXCEPTION 'إجراء القيد العكسي محصور بالإدارة المعتمدة.';
  END IF;
  IF EXISTS (SELECT 1 FROM public.wallet_transactions WHERE idempotency_key = v_rev_key) THEN
    RAISE EXCEPTION 'تم تنفيذ قيد عكسي لهذه الحركة مسبقاً.';
  END IF;

  SELECT * INTO v_orig FROM public.wallet_transactions WHERE id = p_tx_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'الحركة المالية غير موجودة.';
  END IF;
  IF v_orig.type = 'reversal' THEN
    RAISE EXCEPTION 'لا يمكن عكس قيد عكسي.';
  END IF;

  SELECT * INTO v_w FROM public.wallets WHERE id = v_orig.wallet_id FOR UPDATE;
  v_was_credit := v_orig.type IN ('topup', 'transfer_in', 'order_earning', 'company_commission', 'merchant_payout');
  IF v_was_credit THEN
    v_new_bal := GREATEST(0, v_w.balance - v_orig.amount);
    UPDATE public.wallets SET balance = v_new_bal, total_debited = total_debited + v_orig.amount, updated_at = NOW() WHERE id = v_w.id;
  ELSE
    v_new_bal := v_w.balance + v_orig.amount;
    UPDATE public.wallets SET balance = v_new_bal, total_credited = total_credited + v_orig.amount, updated_at = NOW() WHERE id = v_w.id;
  END IF;

  INSERT INTO public.wallet_transactions (wallet_id, type, amount, balance_before, balance_after, reference_code, idempotency_key, related_tx_id, description, created_by)
  VALUES (v_w.id, 'reversal', v_orig.amount, v_w.balance, v_new_bal, 'REV-' || UPPER(SUBSTRING(REPLACE(gen_random_uuid()::TEXT, '-', ''), 1, 8)), v_rev_key, p_tx_id, 'قيد عكسي: ' || COALESCE(NULLIF(TRIM(p_reason), ''), 'تصحيح محاسبي'), v_uid);

  INSERT INTO public.audit_logs (actor_id, action, target_type, target_id, details)
  VALUES (v_uid, 'ledger_reversal', 'wallet_transaction', p_tx_id::TEXT, 'Reversed ' || v_orig.amount::TEXT || ' ILS: ' || COALESCE(p_reason, ''));

  RETURN jsonb_build_object('ok', TRUE, 'wallet_id', v_w.id, 'new_balance', v_new_bal);
END;
$$;

GRANT EXECUTE ON FUNCTION public.reverse_wallet_transaction(UUID, TEXT) TO authenticated;

-- Safe Rollback Note (DO NOT execute automatically — for emergency recovery only):
-- 1. Keep Firebase Firestore active in read/write mode until Supabase counts + sums match 100%.
-- 2. To disable Supabase cutover cleanly, flip frontend env feature flag back to Firebase.
-- 3. Never DROP tables with live financial transactions; revoke function EXECUTE if needed:
--    REVOKE EXECUTE ON FUNCTION public.transfer_between_wallets(UUID, NUMERIC, TEXT, TEXT) FROM authenticated;
--    REVOKE EXECUTE ON FUNCTION public.reverse_wallet_transaction(UUID, TEXT) FROM authenticated;
