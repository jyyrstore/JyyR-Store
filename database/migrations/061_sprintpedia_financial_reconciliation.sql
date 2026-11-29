-- Append-only evidence for manual supplier capital and per-order profit reconciliation.
CREATE TABLE public.sprintpedia_supplier_capital_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  provider text NOT NULL DEFAULT 'sprintpedia' CHECK (provider='sprintpedia'),
  event_type text NOT NULL CHECK (event_type IN ('MANUAL_TOPUP_PENDING','MANUAL_TOPUP_CONFIRMED','BALANCE_RECONCILED','MANUAL_ADJUSTMENT')),
  idempotency_key text NOT NULL UNIQUE CHECK (length(btrim(idempotency_key)) BETWEEN 8 AND 160),
  provider_reference text UNIQUE CHECK (provider_reference IS NULL OR length(btrim(provider_reference)) BETWEEN 3 AND 200),
  expected_amount bigint NOT NULL CHECK (expected_amount >= 0),
  reported_amount bigint CHECK (reported_amount IS NULL OR reported_amount > 0),
  balance_before bigint NOT NULL CHECK (balance_before >= 0),
  balance_after bigint CHECK (balance_after IS NULL OR balance_after >= 0),
  observed_change bigint CHECK (observed_change IS NULL OR observed_change >= 0),
  verification_status text NOT NULL CHECK (verification_status IN ('PENDING_RECONCILIATION','CONFIRMED')),
  evidence_reference text CHECK (evidence_reference IS NULL OR length(btrim(evidence_reference)) BETWEEN 3 AND 500),
  owner_attested_no_other_balance_activity boolean NOT NULL DEFAULT false,
  actor_user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  confirmed_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now(),
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(metadata)='object'),
  CHECK ((verification_status='CONFIRMED') = (confirmed_at IS NOT NULL)),
  CHECK (event_type<>'MANUAL_TOPUP_PENDING' OR expected_amount>0),
  CHECK ((verification_status='CONFIRMED') = (reported_amount IS NOT NULL AND balance_after IS NOT NULL AND observed_change IS NOT NULL AND owner_attested_no_other_balance_activity)),
  CHECK (event_type<>'MANUAL_TOPUP_CONFIRMED' OR (provider_reference IS NOT NULL AND evidence_reference IS NOT NULL)),
  CHECK (event_type<>'BALANCE_RECONCILED' OR provider_reference IS NULL)
);
CREATE INDEX sprintpedia_supplier_capital_status_idx
  ON public.sprintpedia_supplier_capital_events(verification_status,created_at);

CREATE TABLE public.sprintpedia_supplier_reservations (
  order_id uuid PRIMARY KEY REFERENCES public.sprintpedia_orders(order_id) ON DELETE RESTRICT,
  required_amount bigint NOT NULL CHECK (required_amount > 0),
  reservation_status text NOT NULL CHECK (reservation_status IN ('ACTIVE','SUBMISSION_UNKNOWN','RECONCILIATION_REQUIRED','RELEASED','CONSUMED')),
  supplier_order_id text,
  observed_balance_before bigint CHECK (observed_balance_before IS NULL OR observed_balance_before >= 0),
  observed_balance_after bigint CHECK (observed_balance_after IS NULL OR observed_balance_after >= 0),
  verified_supplier_debit bigint CHECK (verified_supplier_debit IS NULL OR verified_supplier_debit >= 0),
  evidence_reference text,
  actor_user_id uuid REFERENCES public.profiles(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  reconciled_at timestamptz,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(metadata)='object'),
  CHECK ((reservation_status IN ('RELEASED','CONSUMED')) = (reconciled_at IS NOT NULL))
);
CREATE INDEX sprintpedia_supplier_reservations_active_idx
  ON public.sprintpedia_supplier_reservations(reservation_status,created_at)
  WHERE reservation_status IN ('ACTIVE','SUBMISSION_UNKNOWN','RECONCILIATION_REQUIRED');

CREATE TABLE public.sprintpedia_supplier_processor_lock (
  id smallint PRIMARY KEY DEFAULT 1 CHECK (id=1),
  lease_token uuid,
  lease_expires_at timestamptz,
  CHECK ((lease_token IS NULL)=(lease_expires_at IS NULL))
);
INSERT INTO public.sprintpedia_supplier_processor_lock(id) VALUES (1);

CREATE TABLE public.sprintpedia_supplier_capital_state (
  id smallint PRIMARY KEY DEFAULT 1 CHECK (id=1),
  reconciliation_status text NOT NULL DEFAULT 'RECONCILIATION_REQUIRED'
    CHECK (reconciliation_status IN ('READY','RECONCILIATION_REQUIRED')),
  last_reconciled_balance bigint CHECK (last_reconciled_balance IS NULL OR last_reconciled_balance >= 0),
  latest_unconfirmed_balance bigint CHECK (latest_unconfirmed_balance IS NULL OR latest_unconfirmed_balance >= 0),
  last_reconciled_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((reconciliation_status='READY') = (last_reconciled_balance IS NOT NULL AND last_reconciled_at IS NOT NULL))
);
INSERT INTO public.sprintpedia_supplier_capital_state(id) VALUES (1);

CREATE TABLE public.sprintpedia_profit_ledger (
  order_id uuid PRIMARY KEY REFERENCES public.sprintpedia_orders(order_id) ON DELETE RESTRICT,
  payment_id uuid REFERENCES public.payments(id) ON DELETE RESTRICT,
  expected_markup bigint NOT NULL CHECK (expected_markup >= 0),
  payment_amount bigint CHECK (payment_amount IS NULL OR payment_amount >= 0),
  payment_total_amount bigint CHECK (payment_total_amount IS NULL OR payment_total_amount >= 0),
  payment_admin_fee bigint CHECK (payment_admin_fee IS NULL OR payment_admin_fee >= 0),
  payment_credit_amount bigint CHECK (payment_credit_amount IS NULL OR payment_credit_amount >= 0),
  payment_transaction_id text,
  verified_merchant_credit bigint CHECK (verified_merchant_credit IS NULL OR verified_merchant_credit >= 0),
  settlement_evidence_reference text,
  settlement_verified_at timestamptz,
  verified_supplier_debit bigint CHECK (verified_supplier_debit IS NULL OR verified_supplier_debit >= 0),
  supplier_evidence_reference text,
  supplier_verified_at timestamptz,
  other_verified_store_costs bigint NOT NULL DEFAULT 0 CHECK (other_verified_store_costs >= 0),
  other_verified_store_cost_evidence_reference text,
  realized_profit bigint,
  profit_status text NOT NULL CHECK (profit_status IN ('EXPECTED_MARKUP','PENDING_RECONCILIATION','SETTLEMENT_CONFIRMED','WITHDRAWABLE','WITHDRAWN','REVERSED')),
  actor_user_id uuid REFERENCES public.profiles(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(metadata)='object'),
  CHECK (other_verified_store_costs=0 OR length(btrim(other_verified_store_cost_evidence_reference)) BETWEEN 3 AND 500),
  CHECK ((profit_status IN ('WITHDRAWABLE','WITHDRAWN')) = (realized_profit IS NOT NULL AND realized_profit > 0 AND settlement_verified_at IS NOT NULL AND supplier_verified_at IS NOT NULL))
);
CREATE INDEX sprintpedia_profit_ledger_status_idx
  ON public.sprintpedia_profit_ledger(profit_status,updated_at);

CREATE TABLE public.sprintpedia_financial_audit_events (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  order_id uuid REFERENCES public.sprintpedia_orders(order_id) ON DELETE RESTRICT,
  capital_event_id uuid REFERENCES public.sprintpedia_supplier_capital_events(id) ON DELETE RESTRICT,
  event_type text NOT NULL CHECK (length(btrim(event_type)) BETWEEN 3 AND 80),
  actor_user_id uuid REFERENCES public.profiles(id) ON DELETE RESTRICT,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(metadata)='object'),
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (order_id IS NOT NULL OR capital_event_id IS NOT NULL)
);
CREATE INDEX sprintpedia_financial_audit_order_idx
  ON public.sprintpedia_financial_audit_events(order_id,created_at DESC);

ALTER TABLE public.sprintpedia_supplier_capital_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sprintpedia_supplier_reservations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sprintpedia_supplier_processor_lock ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sprintpedia_supplier_capital_state ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sprintpedia_profit_ledger ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sprintpedia_financial_audit_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.sprintpedia_supplier_capital_events FROM anon, authenticated;
REVOKE ALL ON public.sprintpedia_supplier_reservations FROM anon, authenticated;
REVOKE ALL ON public.sprintpedia_supplier_processor_lock FROM anon, authenticated;
REVOKE ALL ON public.sprintpedia_supplier_capital_state FROM anon, authenticated;
REVOKE ALL ON public.sprintpedia_profit_ledger FROM anon, authenticated;
REVOKE ALL ON public.sprintpedia_financial_audit_events FROM anon, authenticated;
