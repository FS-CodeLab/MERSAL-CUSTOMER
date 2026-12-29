-- MERSAL LOGISTICS 2027 — Non-destructive initial PostgreSQL migration for Supabase
-- Run safely in Supabase SQL Editor or via `supabase db push`
-- Uses CREATE TABLE IF NOT EXISTS so existing records are preserved.

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- 1. Profiles
CREATE TABLE IF NOT EXISTS public.profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  full_name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  phone TEXT UNIQUE,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','pending','suspended','rejected')),
  is_banned BOOLEAN NOT NULL DEFAULT FALSE,
  ban_reason TEXT,
  ban_expires_at TIMESTAMPTZ,
  captain_approved BOOLEAN NOT NULL DEFAULT FALSE,
  captain_available BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. User Roles (RBAC)
CREATE TABLE IF NOT EXISTS public.user_roles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK (role IN ('citizen','captain','merchant','admin')),
  granted_by UUID REFERENCES public.profiles(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(user_id, role)
);

-- 3. Delivery Zones
CREATE TABLE IF NOT EXISTS public.delivery_zones (
  id TEXT PRIMARY KEY,
  name_ar TEXT NOT NULL,
  name_en TEXT,
  base_fee NUMERIC(10,2) NOT NULL DEFAULT 7.00 CHECK (base_fee >= 0),
  included_km NUMERIC(6,2) NOT NULL DEFAULT 5.00 CHECK (included_km >= 0),
  extra_km_rate NUMERIC(10,2) NOT NULL DEFAULT 1.50 CHECK (extra_km_rate >= 0),
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  notes TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 4. Delivery Prices
CREATE TABLE IF NOT EXISTS public.delivery_prices (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  zone_id TEXT NOT NULL REFERENCES public.delivery_zones(id),
  order_type TEXT NOT NULL,
  base_fee NUMERIC(10,2) NOT NULL CHECK (base_fee >= 0),
  extra_km_rate NUMERIC(10,2) NOT NULL CHECK (extra_km_rate >= 0),
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(zone_id, order_type)
);

-- 5. Blocked Phones
CREATE TABLE IF NOT EXISTS public.blocked_phones (
  phone TEXT PRIMARY KEY,
  reason TEXT NOT NULL,
  is_permanent BOOLEAN NOT NULL DEFAULT TRUE,
  expires_at TIMESTAMPTZ,
  blocked_by UUID REFERENCES public.profiles(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 6. Merchants
CREATE TABLE IF NOT EXISTS public.merchants (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id UUID NOT NULL REFERENCES public.profiles(id),
  name TEXT NOT NULL,
  business_type TEXT NOT NULL CHECK (business_type IN ('restaurant','store','service')),
  phone TEXT NOT NULL,
  zone_id TEXT NOT NULL REFERENCES public.delivery_zones(id),
  address TEXT NOT NULL,
  description TEXT,
  commission_pct NUMERIC(5,2) NOT NULL DEFAULT 20.00 CHECK (commission_pct >= 0 AND commission_pct <= 100),
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  is_approved BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 7. Merchant Products
CREATE TABLE IF NOT EXISTS public.merchant_products (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  merchant_id UUID NOT NULL REFERENCES public.merchants(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  category TEXT NOT NULL,
  price NUMERIC(10,2) NOT NULL CHECK (price >= 0),
  description TEXT,
  image_url TEXT,
  is_available BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 8. Orders
CREATE TABLE IF NOT EXISTS public.orders (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_code TEXT NOT NULL UNIQUE,
  citizen_id UUID NOT NULL REFERENCES public.profiles(id),
  captain_id UUID REFERENCES public.profiles(id),
  merchant_id UUID REFERENCES public.merchants(id),
  zone_id TEXT NOT NULL REFERENCES public.delivery_zones(id),
  order_type TEXT NOT NULL CHECK (order_type IN ('parcel','food','grocery','pharmacy','documents','merchant_dispatch')),
  pickup_address TEXT NOT NULL,
  dropoff_address TEXT NOT NULL,
  distance_km NUMERIC(8,2) NOT NULL CHECK (distance_km >= 0),
  description TEXT,
  base_fee NUMERIC(10,2) NOT NULL DEFAULT 7.00,
  extra_distance_fee NUMERIC(10,2) NOT NULL DEFAULT 0.00,
  discount_amount NUMERIC(10,2) NOT NULL DEFAULT 0.00,
  total_price NUMERIC(10,2) NOT NULL CHECK (total_price >= 0),
  company_share NUMERIC(10,2) NOT NULL CHECK (company_share >= 0),
  captain_share NUMERIC(10,2) NOT NULL CHECK (captain_share >= 0),
  merchant_share NUMERIC(10,2) NOT NULL DEFAULT 0.00,
  payment_method TEXT NOT NULL CHECK (payment_method IN ('cash','wallet','jawwal_pay','palpay','bank_transfer')),
  payment_status TEXT NOT NULL DEFAULT 'pending' CHECK (payment_status IN ('pending','paid','failed','refunded')),
  status TEXT NOT NULL DEFAULT 'searching_captain' CHECK (status IN ('pending','searching_captain','offered','accepted','picked_up','on_the_way','delivered','completed','cancelled','disputed')),
  dispatch_mode TEXT DEFAULT 'unassigned',
  cancel_reason TEXT,
  proof_of_delivery_note TEXT,
  settled BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_orders_citizen ON public.orders(citizen_id);
CREATE INDEX IF NOT EXISTS idx_orders_captain ON public.orders(captain_id);
CREATE INDEX IF NOT EXISTS idx_orders_status ON public.orders(status);
CREATE INDEX IF NOT EXISTS idx_orders_zone ON public.orders(zone_id);

-- 9. Order Status History (immutable)
CREATE TABLE IF NOT EXISTS public.order_status_history (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id UUID NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE,
  from_status TEXT NOT NULL,
  to_status TEXT NOT NULL,
  changed_by UUID REFERENCES public.profiles(id),
  note TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 10. Dispatch Offers
CREATE TABLE IF NOT EXISTS public.dispatch_offers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id UUID NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE,
  captain_id UUID NOT NULL REFERENCES public.profiles(id),
  dispatch_mode TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','accepted','rejected','expired','superseded')),
  expires_at TIMESTAMPTZ,
  responded_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 11. Wallets
CREATE TABLE IF NOT EXISTS public.wallets (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id UUID REFERENCES public.profiles(id),
  wallet_type TEXT NOT NULL CHECK (wallet_type IN ('citizen','captain','merchant','company')),
  balance NUMERIC(14,2) NOT NULL DEFAULT 0.00 CHECK (balance >= 0),
  total_credited NUMERIC(14,2) NOT NULL DEFAULT 0.00,
  total_debited NUMERIC(14,2) NOT NULL DEFAULT 0.00,
  currency TEXT NOT NULL DEFAULT 'ILS',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 12. Wallet Transactions (immutable ledger)
CREATE TABLE IF NOT EXISTS public.wallet_transactions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  wallet_id UUID NOT NULL REFERENCES public.wallets(id),
  type TEXT NOT NULL CHECK (type IN ('topup','withdrawal','transfer_in','transfer_out','order_earning','company_commission','merchant_payout','order_payment','fee','reversal')),
  amount NUMERIC(14,2) NOT NULL CHECK (amount > 0),
  balance_before NUMERIC(14,2) NOT NULL,
  balance_after NUMERIC(14,2) NOT NULL,
  reference_code TEXT NOT NULL,
  idempotency_key TEXT NOT NULL UNIQUE,
  order_id UUID REFERENCES public.orders(id),
  related_tx_id UUID REFERENCES public.wallet_transactions(id),
  description TEXT NOT NULL,
  created_by UUID REFERENCES public.profiles(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 13. Top-up Requests
CREATE TABLE IF NOT EXISTS public.topup_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id),
  amount NUMERIC(12,2) NOT NULL CHECK (amount > 0),
  payment_method TEXT NOT NULL,
  reference_number TEXT NOT NULL,
  receipt_url TEXT,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected')),
  reviewed_by UUID REFERENCES public.profiles(id),
  review_note TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 14. Withdrawal Requests
CREATE TABLE IF NOT EXISTS public.withdrawal_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id),
  amount NUMERIC(12,2) NOT NULL CHECK (amount > 0),
  payout_method TEXT NOT NULL,
  account_details TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected')),
  reviewed_by UUID REFERENCES public.profiles(id),
  review_note TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 15. Payment Methods
CREATE TABLE IF NOT EXISTS public.payment_methods (
  id TEXT PRIMARY KEY,
  name_ar TEXT NOT NULL,
  is_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  requires_external_credentials BOOLEAN NOT NULL DEFAULT TRUE,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 16. Payment Transactions
CREATE TABLE IF NOT EXISTS public.payment_transactions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id UUID REFERENCES public.orders(id),
  user_id UUID NOT NULL REFERENCES public.profiles(id),
  provider TEXT NOT NULL CHECK (provider IN ('jawwal_pay','palpay','bank_transfer','cash')),
  amount NUMERIC(12,2) NOT NULL CHECK (amount > 0),
  currency TEXT NOT NULL DEFAULT 'ILS',
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','paid','failed','refunded')),
  provider_ref TEXT,
  idempotency_key TEXT NOT NULL UNIQUE,
  raw_metadata JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 17. Order Settlements (UNIQUE order_id enforces single settlement!)
CREATE TABLE IF NOT EXISTS public.order_settlements (
  order_id UUID PRIMARY KEY REFERENCES public.orders(id),
  total_price NUMERIC(12,2) NOT NULL,
  company_share NUMERIC(12,2) NOT NULL,
  captain_share NUMERIC(12,2) NOT NULL,
  merchant_share NUMERIC(12,2) NOT NULL DEFAULT 0.00,
  status TEXT NOT NULL DEFAULT 'settled' CHECK (status IN ('settled','reversed')),
  reversed_by UUID REFERENCES public.profiles(id),
  reversal_reason TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  reversed_at TIMESTAMPTZ
);

-- 18. Audit Logs
CREATE TABLE IF NOT EXISTS public.audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_id UUID REFERENCES public.profiles(id),
  action TEXT NOT NULL,
  target_type TEXT NOT NULL,
  target_id TEXT NOT NULL,
  details TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 19. User Notifications
CREATE TABLE IF NOT EXISTS public.user_notifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  category TEXT NOT NULL,
  is_read BOOLEAN NOT NULL DEFAULT FALSE,
  link TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 20. Captain Applications
CREATE TABLE IF NOT EXISTS public.captain_applications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id),
  full_name TEXT NOT NULL,
  phone TEXT NOT NULL,
  vehicle_type TEXT NOT NULL,
  plate_number TEXT,
  requested_zone_ids TEXT[] DEFAULT '{}',
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected')),
  reviewed_by UUID REFERENCES public.profiles(id),
  review_note TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 21. Merchant Applications
CREATE TABLE IF NOT EXISTS public.merchant_applications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id),
  business_name TEXT NOT NULL,
  business_type TEXT NOT NULL CHECK (business_type IN ('restaurant','store','service')),
  phone TEXT NOT NULL,
  zone_id TEXT NOT NULL REFERENCES public.delivery_zones(id),
  address TEXT NOT NULL,
  description TEXT,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected')),
  reviewed_by UUID REFERENCES public.profiles(id),
  review_note TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 22. Coupons & 23. Coupon Redemptions
CREATE TABLE IF NOT EXISTS public.coupons (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code TEXT NOT NULL UNIQUE,
  discount_type TEXT NOT NULL CHECK (discount_type IN ('fixed','percent')),
  discount_value NUMERIC(10,2) NOT NULL CHECK (discount_value > 0),
  min_order_amount NUMERIC(10,2) NOT NULL DEFAULT 0.00,
  max_uses INT NOT NULL DEFAULT 100,
  used_count INT NOT NULL DEFAULT 0,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  expires_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.coupon_redemptions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  coupon_id UUID NOT NULL REFERENCES public.coupons(id),
  user_id UUID NOT NULL REFERENCES public.profiles(id),
  order_id UUID NOT NULL REFERENCES public.orders(id),
  discount_applied NUMERIC(10,2) NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(coupon_id, order_id)
);

-- 24. Support Tickets
CREATE TABLE IF NOT EXISTS public.support_tickets (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id),
  subject TEXT NOT NULL,
  message TEXT NOT NULL,
  category TEXT NOT NULL,
  order_code TEXT,
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','in_progress','resolved','closed')),
  admin_reply TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 25. Platform Settings
CREATE TABLE IF NOT EXISTS public.platform_settings (
  id TEXT PRIMARY KEY DEFAULT 'global',
  platform_name TEXT NOT NULL DEFAULT 'مِرسال للنقليات والخدمات اللوجستية',
  tagline TEXT DEFAULT 'مِرسال… طريقك الأسرع للوصول.',
  min_delivery_fee NUMERIC(10,2) NOT NULL DEFAULT 7.00,
  included_km NUMERIC(6,2) NOT NULL DEFAULT 5.00,
  extra_km_rate NUMERIC(10,2) NOT NULL DEFAULT 1.50,
  company_share_pct NUMERIC(5,2) NOT NULL DEFAULT 20.00,
  captain_share_pct NUMERIC(5,2) NOT NULL DEFAULT 80.00,
  cash_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  maintenance_mode BOOLEAN NOT NULL DEFAULT FALSE,
  registration_open BOOLEAN NOT NULL DEFAULT TRUE,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Enable Row Level Security on sensitive tables
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.wallets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.wallet_transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.topup_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.withdrawal_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.blocked_phones ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.support_tickets ENABLE ROW LEVEL SECURITY;

-- Atomic Wallet Transfer Function (SECURITY DEFINER)
CREATE OR REPLACE FUNCTION public.mersal_transfer_wallet(
  p_sender_wallet UUID,
  p_recipient_wallet UUID,
  p_amount NUMERIC,
  p_idempotency_key TEXT,
  p_description TEXT
) RETURNS TEXT
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_sender RECORD;
  v_recipient RECORD;
  v_ref TEXT;
  v_out_id UUID := gen_random_uuid();
  v_in_id UUID := gen_random_uuid();
BEGIN
  IF p_amount <= 0 THEN
    RAISE EXCEPTION 'Amount must be positive';
  END IF;
  IF p_sender_wallet = p_recipient_wallet THEN
    RAISE EXCEPTION 'Cannot transfer to same wallet';
  END IF;

  SELECT * INTO v_sender FROM public.wallets WHERE id = p_sender_wallet FOR UPDATE;
  SELECT * INTO v_recipient FROM public.wallets WHERE id = p_recipient_wallet FOR UPDATE;

  IF v_sender.balance < p_amount THEN
    RAISE EXCEPTION 'Insufficient balance';
  END IF;

  v_ref := 'TRF-' || UPPER(SUBSTRING(gen_random_uuid()::TEXT FROM 1 FOR 8));

  UPDATE public.wallets
    SET balance = balance - p_amount, total_debited = total_debited + p_amount, updated_at = NOW()
    WHERE id = p_sender_wallet;

  UPDATE public.wallets
    SET balance = balance + p_amount, total_credited = total_credited + p_amount, updated_at = NOW()
    WHERE id = p_recipient_wallet;

  INSERT INTO public.wallet_transactions(id, wallet_id, type, amount, balance_before, balance_after, reference_code, idempotency_key, related_tx_id, description)
    VALUES (v_out_id, p_sender_wallet, 'transfer_out', p_amount, v_sender.balance, v_sender.balance - p_amount, v_ref, p_idempotency_key || '_out', v_in_id, p_description);

  INSERT INTO public.wallet_transactions(id, wallet_id, type, amount, balance_before, balance_after, reference_code, idempotency_key, related_tx_id, description)
    VALUES (v_in_id, p_recipient_wallet, 'transfer_in', p_amount, v_recipient.balance, v_recipient.balance + p_amount, v_ref, p_idempotency_key || '_in', v_out_id, p_description);

  RETURN v_ref;
END;
$$;
