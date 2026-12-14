CREATE TABLE IF NOT EXISTS public.dwigital_account_deposits (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  idempotency_key text NOT NULL UNIQUE,
  ref_id text UNIQUE,
  amount bigint NOT NULL CHECK (amount BETWEEN 10000 AND 2000000),
  bonus_amount bigint NOT NULL DEFAULT 0 CHECK (bonus_amount >= 0),
  fee_customer bigint NOT NULL DEFAULT 0 CHECK (fee_customer >= 0),
  total_amount bigint CHECK (total_amount IS NULL OR total_amount = amount + fee_customer),
  status text NOT NULL DEFAULT 'creating'
    CHECK (status IN ('creating','unknown','pending','paid','expired','failed','rejected','not_created')),
  checkout_url_encrypted text,
  qr_string_encrypted text,
  expires_at timestamptz,
  provider_environment text,
  reconciliation_actor_id uuid REFERENCES public.profiles(id) ON DELETE RESTRICT,
  reconciliation_reason text,
  reconciled_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((status IN ('creating','unknown') AND ref_id IS NULL) OR status NOT IN ('creating','unknown'))
);

CREATE INDEX IF NOT EXISTS dwigital_account_deposits_created_idx
  ON public.dwigital_account_deposits (created_at DESC);
CREATE INDEX IF NOT EXISTS dwigital_account_deposits_status_idx
  ON public.dwigital_account_deposits (status, created_at DESC);
CREATE UNIQUE INDEX IF NOT EXISTS dwigital_account_deposits_single_unknown_idx
  ON public.dwigital_account_deposits ((status))
  WHERE status IN ('creating','unknown');

CREATE TABLE IF NOT EXISTS public.dwigital_deposit_webhook_events (
  event_key text PRIMARY KEY CHECK (event_key ~ '^[0-9a-f]{64}$'),
  received_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.dwigital_account_deposits ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.dwigital_deposit_webhook_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.dwigital_account_deposits FROM anon, authenticated;
REVOKE ALL ON public.dwigital_deposit_webhook_events FROM anon, authenticated;
GRANT ALL ON public.dwigital_account_deposits TO service_role;
GRANT ALL ON public.dwigital_deposit_webhook_events TO service_role;
