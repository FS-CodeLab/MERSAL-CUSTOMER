-- MERSAL Payout gateway foundation. No existing wallet or withdrawal rows are deleted.
ALTER TABLE public.withdrawal_requests
  ADD COLUMN IF NOT EXISTS payout_state text NOT NULL DEFAULT 'not_configured',
  ADD COLUMN IF NOT EXISTS provider_reference text,
  ADD COLUMN IF NOT EXISTS payout_response_code integer,
  ADD COLUMN IF NOT EXISTS payout_message text,
  ADD COLUMN IF NOT EXISTS payout_submitted_at timestamptz,
  ADD COLUMN IF NOT EXISTS payout_completed_at timestamptz;

DO $$ BEGIN
  ALTER TABLE public.withdrawal_requests
    ADD CONSTRAINT withdrawal_payout_state_check
    CHECK (payout_state IN ('not_configured','queued','processing','paid','failed','needs_review'));
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE TABLE IF NOT EXISTS public.payout_provider_config (
  id text PRIMARY KEY DEFAULT 'global' CHECK (id = 'global'),
  provider_name text NOT NULL DEFAULT 'custom',
  base_url text NOT NULL,
  payout_path text NOT NULL,
  status_path text,
  auth_mode text NOT NULL DEFAULT 'none' CHECK (auth_mode IN ('none','basic','bearer','api_key','hmac_sha256')),
  auth_header_name text,
  signature_header_name text,
  timestamp_header_name text,
  response_status_path text NOT NULL DEFAULT 'status',
  response_reference_path text NOT NULL DEFAULT 'reference',
  success_values text[] NOT NULL DEFAULT ARRAY['paid','success','completed','succeeded'],
  processing_values text[] NOT NULL DEFAULT ARRAY['pending','processing','accepted','queued'],
  payload_template jsonb NOT NULL DEFAULT '{"amount":"${amount}","mobile":"${mobile}","external_reference":"${reference}","currency":"ILS","description":"MERSAL withdrawal"}'::jsonb,
  encrypted_credentials text NOT NULL,
  is_enabled boolean NOT NULL DEFAULT false,
  updated_by uuid REFERENCES public.profiles(id),
  updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.payout_provider_config ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS payout_config_admin_only ON public.payout_provider_config;
CREATE POLICY payout_config_admin_only ON public.payout_provider_config
  FOR ALL USING (public.is_admin(auth.uid())) WITH CHECK (public.is_admin(auth.uid()));
REVOKE ALL ON public.payout_provider_config FROM anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON public.payout_provider_config TO authenticated;

CREATE INDEX IF NOT EXISTS withdrawal_requests_payout_state_idx
  ON public.withdrawal_requests(payout_state, created_at DESC);

COMMENT ON TABLE public.payout_provider_config IS 'Encrypted provider credentials; read/write through payout-gateway Edge Function only.';
COMMENT ON COLUMN public.withdrawal_requests.payout_state IS 'External payout lifecycle; paid only after explicit provider success response.';
