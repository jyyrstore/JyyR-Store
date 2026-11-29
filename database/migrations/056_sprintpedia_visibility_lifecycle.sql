-- Separate catalog visibility from purchase and supplier submission gates.
ALTER TABLE public.sprintpedia_display_variants
  ADD COLUMN IF NOT EXISTS is_orderable boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS margin_per_order bigint NOT NULL DEFAULT 100
    CHECK (margin_per_order BETWEEN 0 AND 100000000);

CREATE TABLE IF NOT EXISTS public.sprintpedia_orders (
  order_id uuid PRIMARY KEY REFERENCES public.orders(id) ON DELETE RESTRICT,
  service_id text NOT NULL REFERENCES public.sprintpedia_catalog(service_id) ON DELETE RESTRICT,
  product_name_snapshot text NOT NULL CHECK (length(btrim(product_name_snapshot)) BETWEEN 2 AND 160),
  service_name_snapshot text NOT NULL CHECK (length(btrim(service_name_snapshot)) BETWEEN 1 AND 300),
  provider_type_snapshot text NOT NULL CHECK (provider_type_snapshot IN ('primary','custom_comments')),
  supplier_order_id text UNIQUE,
  target_encrypted text NOT NULL,
  custom_comments_encrypted text,
  quantity integer NOT NULL CHECK (quantity > 0),
  supplier_price_api_snapshot bigint NOT NULL CHECK (supplier_price_api_snapshot >= 0),
  supplier_cost_snapshot bigint CHECK (supplier_cost_snapshot IS NULL OR supplier_cost_snapshot >= 0),
  transaction_cost_snapshot bigint NOT NULL DEFAULT 0 CHECK (transaction_cost_snapshot >= 0),
  margin_snapshot bigint NOT NULL DEFAULT 100 CHECK (margin_snapshot >= 0),
  retail_price_snapshot bigint CHECK (retail_price_snapshot IS NULL OR retail_price_snapshot >= 0),
  supplier_charge_raw text CHECK (supplier_charge_raw IS NULL OR supplier_charge_raw ~ '^[0-9]+([.][0-9]+)?$'),
  payment_verified_at timestamptz,
  submission_state text NOT NULL DEFAULT 'not_submitted'
    CHECK (submission_state IN ('not_submitted','submitting','unknown','submitted','rejected')),
  supplier_status text NOT NULL DEFAULT 'not_submitted'
    CHECK (supplier_status IN ('not_submitted','pending','processing','partial','failed','completed')),
  provider_status text CHECK (provider_status IS NULL OR provider_status IN ('Pending','Processing','Partial','Error','Success')),
  submission_started_at timestamptz,
  submitted_at timestamptz,
  last_polled_at timestamptz,
  last_error_code text CHECK (last_error_code IS NULL OR length(last_error_code) <= 96),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS sprintpedia_orders_supplier_status_idx
  ON public.sprintpedia_orders(supplier_status, updated_at);
CREATE INDEX IF NOT EXISTS sprintpedia_orders_submission_idx
  ON public.sprintpedia_orders(submission_state, submission_started_at)
  WHERE submission_state IN ('not_submitted','submitting','unknown');

ALTER TABLE public.sprintpedia_orders ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.sprintpedia_orders FROM anon, authenticated;
