-- Record the first verified provider-balance shortage and expose the business
-- terminal state requested for a fully refunded Sprintpedia balance timeout.
ALTER TYPE public.order_status ADD VALUE IF NOT EXISTS 'PARTIAL';

ALTER TABLE public.sprintpedia_orders
  ADD COLUMN IF NOT EXISTS balance_shortage_at timestamptz;

UPDATE public.sprintpedia_orders s
SET balance_shortage_at=coalesce(
  (SELECT min(e.created_at) FROM public.sprintpedia_financial_audit_events e
   WHERE e.order_id=s.order_id AND e.event_type='SPRINTPEDIA_PENDING_BALANCE'),
  now()
)
WHERE s.submission_state='pending_balance' AND s.balance_shortage_at IS NULL;

CREATE INDEX IF NOT EXISTS sprintpedia_orders_balance_shortage_idx
  ON public.sprintpedia_orders(balance_shortage_at)
  WHERE submission_state='pending_balance';
