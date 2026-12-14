CREATE TABLE IF NOT EXISTS public.sprintpedia_provider_deposits (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  provider_deposit_id text NOT NULL UNIQUE,
  payment_method text NOT NULL,
  amount bigint NOT NULL CHECK (amount > 0),
  credited_balance numeric(20,4) NOT NULL CHECK (credited_balance >= 0),
  transaction_status text NOT NULL DEFAULT 'PENDING'
    CHECK (transaction_status IN ('PENDING','PAID','FAILED','EXPIRED')),
  description text,
  invoice_url text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS sprintpedia_provider_deposits_created_idx
  ON public.sprintpedia_provider_deposits (created_at DESC);

ALTER TABLE public.sprintpedia_provider_deposits ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.sprintpedia_provider_deposits FROM anon, authenticated;
GRANT ALL ON public.sprintpedia_provider_deposits TO service_role;
