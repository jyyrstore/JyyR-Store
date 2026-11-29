-- Paid Sprintpedia orders can wait for provider balance without being submitted.
ALTER TABLE public.sprintpedia_orders
  DROP CONSTRAINT IF EXISTS sprintpedia_orders_submission_state_check;

ALTER TABLE public.sprintpedia_orders
  ADD CONSTRAINT sprintpedia_orders_submission_state_check
  CHECK (submission_state IN ('not_submitted','pending_balance','submitting','unknown','submitted','rejected','refunded'));

CREATE INDEX IF NOT EXISTS sprintpedia_orders_pending_balance_idx
  ON public.sprintpedia_orders(payment_verified_at)
  WHERE submission_state='pending_balance';
