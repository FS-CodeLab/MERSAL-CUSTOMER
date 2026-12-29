-- ============================================================================
-- MERSAL V4 — AUTOMATIC ROLE PERMISSIONS, RLS HARDENING & ATOMIC ORDER ACCEPT
-- File: supabase/migrations/20261226000001_auto_role_permissions_and_rls.sql
--
-- IMPORTANT NOTE:
-- The live AI Studio workspace currently runs on Firebase Firestore, NOT a
-- connected Supabase instance. This non-destructive migration is prepared and
-- ready to execute once a Supabase PostgreSQL project is connected via:
--   supabase db push   (or Supabase SQL Editor)
-- It preserves all existing data (uses IF NOT EXISTS and ON CONFLICT DO NOTHING).
-- ============================================================================

-- 1. Central Role -> Permission catalog
CREATE TABLE IF NOT EXISTS public.role_permissions (
  role TEXT NOT NULL CHECK (role IN ('citizen', 'captain', 'merchant', 'admin')),
  permission_key TEXT NOT NULL,
  is_allowed BOOLEAN NOT NULL DEFAULT TRUE,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (role, permission_key)
);

-- 2. Optional per-user explicit overrides (only Admin may write)
CREATE TABLE IF NOT EXISTS public.user_permissions (
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  permission_key TEXT NOT NULL,
  is_allowed BOOLEAN NOT NULL,
  updated_by UUID REFERENCES public.profiles(id),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (user_id, permission_key)
);

-- Ensure role column exists safely on profiles for quick canonical lookup
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'profiles' AND column_name = 'role'
  ) THEN
    ALTER TABLE public.profiles
      ADD COLUMN role TEXT NOT NULL DEFAULT 'citizen'
      CHECK (role IN ('citizen', 'captain', 'merchant', 'admin'));
  END IF;
END $$;

-- Unique single wallet per user (non-destructive if legacy rows already exist)
CREATE UNIQUE INDEX IF NOT EXISTS idx_wallets_single_owner_per_type
  ON public.wallets(owner_id, wallet_type)
  WHERE owner_id IS NOT NULL;

-- 3. Seed canonical automatic permissions (idempotent)
INSERT INTO public.role_permissions (role, permission_key, is_allowed) VALUES
  -- Citizen automatic operational permissions
  ('citizen', 'citizen.orders.create', TRUE),
  ('citizen', 'citizen.orders.view', TRUE),
  ('citizen', 'citizen.orders.track', TRUE),
  ('citizen', 'citizen.orders.cancel', TRUE),
  ('citizen', 'citizen.chat.use', TRUE),
  ('citizen', 'citizen.assistant.use', TRUE),
  ('citizen', 'citizen.wallet.view', TRUE),
  ('citizen', 'wallet.topup.submit', TRUE),
  ('citizen', 'wallet.transfer.send', TRUE),

  -- Captain automatic operational permissions (when approved & active)
  ('captain', 'captain.orders.view', TRUE),
  ('captain', 'captain.orders.accept', TRUE),
  ('captain', 'captain.orders.reject', TRUE),
  ('captain', 'captain.orders.update_status', TRUE),
  ('captain', 'captain.orders.contact_customer', TRUE),
  ('captain', 'captain.finance.view_wallet', TRUE),
  ('captain', 'captain.finance.request_withdrawal', TRUE),
  ('captain', 'captain.profile.edit', TRUE),
  ('captain', 'citizen.orders.create', TRUE),
  ('captain', 'citizen.orders.view', TRUE),
  ('captain', 'citizen.orders.track', TRUE),
  ('captain', 'citizen.wallet.view', TRUE),
  ('captain', 'wallet.topup.submit', TRUE),
  ('captain', 'wallet.transfer.send', TRUE),

  -- Merchant automatic operational permissions
  ('merchant', 'merchant.orders.view', TRUE),
  ('merchant', 'merchant.orders.accept', TRUE),
  ('merchant', 'merchant.orders.reject', TRUE),
  ('merchant', 'merchant.products.create', TRUE),
  ('merchant', 'merchant.products.edit', TRUE),
  ('merchant', 'merchant.products.delete', TRUE),
  ('merchant', 'merchant.finance.view_wallet', TRUE),
  ('merchant', 'merchant.finance.request_withdrawal', TRUE),
  ('merchant', 'merchant.profile.edit', TRUE),
  ('merchant', 'wallet.topup.submit', TRUE),
  ('merchant', 'wallet.transfer.send', TRUE),

  -- Admin full permissions
  ('admin', 'admin.releases.manage', TRUE),
  ('admin', 'admin.providers.manage', TRUE),
  ('admin', 'admin.permissions.manage', TRUE),
  ('admin', 'admin.identities.manage', TRUE),
  ('admin', 'admin.accounting.view', TRUE),
  ('admin', 'admin.profits.view', TRUE),
  ('admin', 'admin.wallets.view', TRUE),
  ('admin', 'admin.reports.export', TRUE),
  ('admin', 'admin.diagnostics.view', TRUE)
ON CONFLICT (role, permission_key) DO NOTHING;

-- 4. Security-definer helper functions (avoid recursive RLS)
CREATE OR REPLACE FUNCTION public.is_admin(p_uid UUID)
RETURNS BOOLEAN
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.user_roles
    WHERE user_id = p_uid AND role = 'admin'
  );
$$;

CREATE OR REPLACE FUNCTION public.is_active_account(p_uid UUID)
RETURNS BOOLEAN
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.profiles
    WHERE id = p_uid AND status = 'active' AND is_banned = FALSE
  );
$$;

CREATE OR REPLACE FUNCTION public.is_approved_captain(p_uid UUID)
RETURNS BOOLEAN
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.profiles
    WHERE id = p_uid
      AND status = 'active'
      AND is_banned = FALSE
      AND captain_approved = TRUE
  );
$$;

CREATE OR REPLACE FUNCTION public.has_permission(p_uid UUID, p_permission_key TEXT)
RETURNS BOOLEAN
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_override BOOLEAN;
  v_role TEXT;
BEGIN
  IF p_uid IS NULL THEN
    RETURN FALSE;
  END IF;

  -- Explicit per-user override takes precedence
  SELECT is_allowed INTO v_override
  FROM public.user_permissions
  WHERE user_id = p_uid AND permission_key = p_permission_key;
  IF FOUND THEN
    RETURN v_override;
  END IF;

  -- Admins always pass unless explicitly revoked above
  IF public.is_admin(p_uid) THEN
    RETURN TRUE;
  END IF;

  -- Check account active status
  IF NOT public.is_active_account(p_uid) THEN
    RETURN FALSE;
  END IF;

  -- Captain operational keys require captain approval
  IF p_permission_key LIKE 'captain.%' AND NOT public.is_approved_captain(p_uid) THEN
    RETURN FALSE;
  END IF;

  -- Canonical role check (supports user_roles or profiles.role)
  SELECT COALESCE(
    (SELECT ur.role FROM public.user_roles ur
     WHERE ur.user_id = p_uid
     ORDER BY CASE ur.role WHEN 'admin' THEN 1 WHEN 'captain' THEN 2 WHEN 'merchant' THEN 3 ELSE 4 END
     LIMIT 1),
    (SELECT pr.role FROM public.profiles pr WHERE pr.id = p_uid),
    'citizen'
  ) INTO v_role;

  RETURN EXISTS (
    SELECT 1 FROM public.role_permissions rp
    WHERE rp.role = v_role AND rp.permission_key = p_permission_key AND rp.is_allowed = TRUE
  );
END;
$$;

-- 5. Auto-provision citizen profile, role, and single independent wallet on signup
CREATE OR REPLACE FUNCTION public.handle_new_auth_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_name TEXT;
  v_phone TEXT;
BEGIN
  v_name := COALESCE(NULLIF(TRIM(NEW.raw_user_meta_data ->> 'full_name'), ''), split_part(NEW.email, '@', 1), 'مستخدم مِرسال');
  v_phone := NULLIF(TRIM(NEW.raw_user_meta_data ->> 'phone'), '');

  INSERT INTO public.profiles (id, full_name, email, phone, role, status, is_banned, captain_approved, captain_available)
  VALUES (NEW.id, v_name, NEW.email, v_phone, 'citizen', 'active', FALSE, FALSE, FALSE)
  ON CONFLICT (id) DO NOTHING;

  INSERT INTO public.user_roles (user_id, role)
  VALUES (NEW.id, 'citizen')
  ON CONFLICT (user_id, role) DO NOTHING;

  INSERT INTO public.wallets (owner_id, wallet_type, balance, total_credited, total_debited, currency)
  SELECT NEW.id, 'citizen', 0.00, 0.00, 0.00, 'ILS'
  WHERE NOT EXISTS (
    SELECT 1 FROM public.wallets WHERE owner_id = NEW.id
  );

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created_mersal ON auth.users;
CREATE TRIGGER on_auth_user_created_mersal
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_auth_user();

-- 6. Auto-assign captain role & wallet on admin approval + prevent self-escalation
CREATE OR REPLACE FUNCTION public.prevent_profile_self_escalation()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF auth.uid() IS NOT NULL AND NOT public.is_admin(auth.uid()) THEN
    IF NEW.role IS DISTINCT FROM OLD.role
       OR NEW.captain_approved IS DISTINCT FROM OLD.captain_approved
       OR NEW.is_banned IS DISTINCT FROM OLD.is_banned
       OR NEW.status IS DISTINCT FROM OLD.status THEN
      RAISE EXCEPTION 'تعديل الدور أو حالة الاعتماد أو الحظر محصور بحساب الإدارة.';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_prevent_profile_self_escalation ON public.profiles;
CREATE TRIGGER trg_prevent_profile_self_escalation
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.prevent_profile_self_escalation();

CREATE OR REPLACE FUNCTION public.sync_captain_role_on_approval()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.captain_approved = TRUE AND (OLD.captain_approved IS DISTINCT FROM TRUE) THEN
    INSERT INTO public.user_roles (user_id, role)
    VALUES (NEW.id, 'captain')
    ON CONFLICT (user_id, role) DO NOTHING;

    UPDATE public.profiles
    SET role = 'captain', status = 'active', updated_at = NOW()
    WHERE id = NEW.id AND role = 'citizen';

    INSERT INTO public.wallets (owner_id, wallet_type, balance, total_credited, total_debited, currency)
    SELECT NEW.id, 'captain', 0.00, 0.00, 0.00, 'ILS'
    WHERE NOT EXISTS (
      SELECT 1 FROM public.wallets WHERE owner_id = NEW.id
    );
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_sync_captain_role_on_approval ON public.profiles;
CREATE TRIGGER trg_sync_captain_role_on_approval
  AFTER UPDATE OF captain_approved ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.sync_captain_role_on_approval();

-- 7. Atomic safe captain order acceptance RPC
CREATE OR REPLACE FUNCTION public.accept_order(p_order_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_order public.orders%ROWTYPE;
  v_offer public.dispatch_offers%ROWTYPE;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'انتهت صلاحية الجلسة أو لم يتم تسجيل الدخول.';
  END IF;

  IF NOT public.is_active_account(v_uid) THEN
    RAISE EXCEPTION 'حسابك موقوف أو محظور حالياً ولا يمكن قبول الطلبات.';
  END IF;

  IF NOT public.is_approved_captain(v_uid) THEN
    RAISE EXCEPTION 'حساب الكابتن بانتظار اعتماد الإدارة قبل قبول الطلبات.';
  END IF;

  IF NOT public.has_permission(v_uid, 'captain.orders.accept') THEN
    RAISE EXCEPTION 'تم إيقاف صلاحية قبول الطلبات مؤقتاً على حسابك من الإدارة.';
  END IF;

  -- Lock order row atomically to prevent double acceptance
  SELECT * INTO v_order FROM public.orders WHERE id = p_order_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'الطلب غير موجود.';
  END IF;

  -- Idempotent return if already accepted by this exact captain
  IF v_order.captain_id = v_uid AND v_order.status = 'accepted' THEN
    RETURN jsonb_build_object('ok', TRUE, 'idempotent', TRUE, 'order_id', v_order.id, 'status', v_order.status);
  END IF;

  IF v_order.captain_id IS NOT NULL AND v_order.captain_id <> v_uid THEN
    RAISE EXCEPTION 'تم قبول هذا الطلب وإسناده إلى كابتن آخر بالفعل.';
  END IF;

  IF v_order.status NOT IN ('pending', 'searching_captain', 'offered') THEN
    RAISE EXCEPTION 'تغيّرت حالة الطلب ولم يعد متاحاً للقبول.';
  END IF;

  -- Verify an active pending offer exists for THIS captain (blocks unassigned orders)
  SELECT * INTO v_offer
  FROM public.dispatch_offers
  WHERE order_id = p_order_id AND captain_id = v_uid AND status = 'pending'
  FOR UPDATE
  LIMIT 1;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'هذا الطلب غير مسند أو غير معروض على حسابك حالياً.';
  END IF;

  UPDATE public.dispatch_offers
    SET status = 'accepted', responded_at = NOW()
    WHERE id = v_offer.id;

  UPDATE public.dispatch_offers
    SET status = 'superseded', responded_at = NOW()
    WHERE order_id = p_order_id AND id <> v_offer.id AND status = 'pending';

  UPDATE public.orders
    SET captain_id = v_uid, status = 'accepted', updated_at = NOW()
    WHERE id = p_order_id;

  INSERT INTO public.order_status_history (order_id, from_status, to_status, changed_by, note)
  VALUES (p_order_id, v_order.status, 'accepted', v_uid, 'تم قبول الطلب بشكل ذري من الكابتن المعتمد.');

  RETURN jsonb_build_object('ok', TRUE, 'idempotent', FALSE, 'order_id', p_order_id, 'status', 'accepted');
END;
$$;

GRANT EXECUTE ON FUNCTION public.accept_order(UUID) TO authenticated;

-- 8. Row Level Security (RLS) Policies
ALTER TABLE public.role_permissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_permissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.dispatch_offers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.wallets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.wallet_transactions ENABLE ROW LEVEL SECURITY;

-- role_permissions: signed-in read, admin write
DROP POLICY IF EXISTS role_permissions_read ON public.role_permissions;
CREATE POLICY role_permissions_read ON public.role_permissions
  FOR SELECT TO authenticated USING (TRUE);
DROP POLICY IF EXISTS role_permissions_admin_write ON public.role_permissions;
CREATE POLICY role_permissions_admin_write ON public.role_permissions
  FOR ALL TO authenticated USING (public.is_admin(auth.uid())) WITH CHECK (public.is_admin(auth.uid()));

-- user_permissions: self read, admin write
DROP POLICY IF EXISTS user_permissions_read_own_or_admin ON public.user_permissions;
CREATE POLICY user_permissions_read_own_or_admin ON public.user_permissions
  FOR SELECT TO authenticated USING (user_id = auth.uid() OR public.is_admin(auth.uid()));
DROP POLICY IF EXISTS user_permissions_admin_write ON public.user_permissions;
CREATE POLICY user_permissions_admin_write ON public.user_permissions
  FOR ALL TO authenticated USING (public.is_admin(auth.uid())) WITH CHECK (public.is_admin(auth.uid()));

-- user_roles: self read, admin write
DROP POLICY IF EXISTS user_roles_read_own_or_admin ON public.user_roles;
CREATE POLICY user_roles_read_own_or_admin ON public.user_roles
  FOR SELECT TO authenticated USING (user_id = auth.uid() OR public.is_admin(auth.uid()));
DROP POLICY IF EXISTS user_roles_admin_write ON public.user_roles;
CREATE POLICY user_roles_admin_write ON public.user_roles
  FOR ALL TO authenticated USING (public.is_admin(auth.uid())) WITH CHECK (public.is_admin(auth.uid()));

-- orders: strict isolation + automatic citizen create + approved captain update
DROP POLICY IF EXISTS orders_select_participants ON public.orders;
CREATE POLICY orders_select_participants ON public.orders
  FOR SELECT TO authenticated USING (
    public.is_admin(auth.uid())
    OR citizen_id = auth.uid()
    OR captain_id = auth.uid()
    OR EXISTS (
      SELECT 1 FROM public.dispatch_offers o
      WHERE o.order_id = orders.id AND o.captain_id = auth.uid() AND o.status = 'pending'
    )
    OR EXISTS (
      SELECT 1 FROM public.merchants m
      WHERE m.id = orders.merchant_id AND m.owner_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS orders_insert_citizen ON public.orders;
CREATE POLICY orders_insert_citizen ON public.orders
  FOR INSERT TO authenticated WITH CHECK (
    public.is_admin(auth.uid())
    OR (
      citizen_id = auth.uid()
      AND public.has_permission(auth.uid(), 'citizen.orders.create')
      AND status IN ('pending', 'searching_captain')
      AND settled = FALSE
    )
  );

DROP POLICY IF EXISTS orders_update_participants ON public.orders;
CREATE POLICY orders_update_participants ON public.orders
  FOR UPDATE TO authenticated
  USING (
    public.is_admin(auth.uid())
    OR (citizen_id = auth.uid() AND status IN ('pending', 'searching_captain', 'offered'))
    OR (captain_id = auth.uid() AND public.is_approved_captain(auth.uid()))
  )
  WITH CHECK (
    public.is_admin(auth.uid())
    OR (citizen_id = auth.uid() AND status = 'cancelled')
    OR (captain_id = auth.uid() AND public.is_approved_captain(auth.uid()))
  );

-- wallets & transactions: STRICT privacy (owner or admin ONLY)
DROP POLICY IF EXISTS wallets_select_own_or_admin ON public.wallets;
CREATE POLICY wallets_select_own_or_admin ON public.wallets
  FOR SELECT TO authenticated USING (owner_id = auth.uid() OR public.is_admin(auth.uid()));

DROP POLICY IF EXISTS wallet_tx_select_own_or_admin ON public.wallet_transactions;
CREATE POLICY wallet_tx_select_own_or_admin ON public.wallet_transactions
  FOR SELECT TO authenticated USING (
    public.is_admin(auth.uid())
    OR EXISTS (
      SELECT 1 FROM public.wallets w
      WHERE w.id = wallet_transactions.wallet_id AND w.owner_id = auth.uid()
    )
  );

-- 9. Idempotent backfill for existing accounts (preserves all existing balances)
INSERT INTO public.user_roles (user_id, role)
SELECT p.id, 'citizen'
FROM public.profiles p
WHERE NOT EXISTS (
  SELECT 1 FROM public.user_roles ur WHERE ur.user_id = p.id
)
ON CONFLICT (user_id, role) DO NOTHING;

INSERT INTO public.user_roles (user_id, role)
SELECT p.id, 'captain'
FROM public.profiles p
WHERE p.captain_approved = TRUE
ON CONFLICT (user_id, role) DO NOTHING;

UPDATE public.profiles
SET role = 'captain', updated_at = NOW()
WHERE captain_approved = TRUE AND role = 'citizen';

INSERT INTO public.wallets (owner_id, wallet_type, balance, total_credited, total_debited, currency)
SELECT p.id,
       CASE WHEN p.role IN ('captain', 'merchant') THEN p.role ELSE 'citizen' END,
       0.00, 0.00, 0.00, 'ILS'
FROM public.profiles p
WHERE NOT EXISTS (
  SELECT 1 FROM public.wallets w WHERE w.owner_id = p.id
);
