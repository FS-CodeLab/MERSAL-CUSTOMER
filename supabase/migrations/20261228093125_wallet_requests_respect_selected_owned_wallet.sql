-- Preserve the caller-selected wallet when creating top-up/withdrawal requests.
-- Both branches verify that the wallet belongs to auth.uid().
CREATE OR REPLACE FUNCTION public.prepare_topup_request()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE v_wallet public.wallets%rowtype;
BEGIN
  IF new.user_id IS DISTINCT FROM auth.uid() THEN
    RAISE EXCEPTION 'طلب الشحن يجب أن يكون لصاحب الحساب.';
  END IF;
  IF new.status <> 'pending' OR new.reviewed_by IS NOT NULL THEN
    RAISE EXCEPTION 'لا يمكن اعتماد طلب الشحن من واجهة المستخدم.';
  END IF;
  IF new.wallet_id IS NOT NULL THEN
    SELECT * INTO v_wallet FROM public.wallets WHERE id = new.wallet_id AND owner_id = new.user_id;
  ELSE
    SELECT * INTO v_wallet FROM public.wallets WHERE owner_id = new.user_id
      ORDER BY CASE wallet_type WHEN 'citizen' THEN 1 WHEN 'captain' THEN 2 ELSE 3 END LIMIT 1;
  END IF;
  IF NOT FOUND THEN RAISE EXCEPTION 'المحفظة المحددة غير موجودة لهذا الحساب.'; END IF;
  new.wallet_id := v_wallet.id;
  new.reference_number := upper(regexp_replace(trim(new.reference_number), '\s', '', 'g'));
  IF length(new.reference_number) < 4 THEN RAISE EXCEPTION 'رقم الوصل المرجعي غير صالح.'; END IF;
  RETURN new;
END
$function$;

CREATE OR REPLACE FUNCTION public.prepare_withdrawal_request()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE v_wallet public.wallets%rowtype; v_ref text := 'WDR-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 10));
BEGIN
  IF new.user_id IS DISTINCT FROM auth.uid() THEN
    RAISE EXCEPTION 'طلب السحب يجب أن يكون لصاحب الحساب.';
  END IF;
  IF new.status <> 'pending' OR new.reviewed_by IS NOT NULL THEN
    RAISE EXCEPTION 'لا يمكن اعتماد طلب السحب من واجهة المستخدم.';
  END IF;
  IF new.wallet_id IS NOT NULL THEN
    SELECT * INTO v_wallet FROM public.wallets WHERE id = new.wallet_id AND owner_id = new.user_id FOR UPDATE;
  ELSE
    SELECT * INTO v_wallet FROM public.wallets WHERE owner_id = new.user_id
      ORDER BY CASE wallet_type WHEN 'citizen' THEN 1 WHEN 'captain' THEN 2 ELSE 3 END LIMIT 1 FOR UPDATE;
  END IF;
  IF NOT FOUND THEN RAISE EXCEPTION 'المحفظة المحددة غير موجودة لهذا الحساب.'; END IF;
  IF v_wallet.balance < new.amount THEN RAISE EXCEPTION 'الرصيد غير كافٍ.'; END IF;
  UPDATE public.wallets
  SET balance = balance - new.amount, total_debited = total_debited + new.amount, updated_at = now()
  WHERE id = v_wallet.id;
  new.wallet_id := v_wallet.id;
  RETURN new;
END
$function$;
