ALTER TABLE public.sprintpedia_provider_deposits
  DROP CONSTRAINT IF EXISTS sprintpedia_provider_deposits_transaction_status_check;

ALTER TABLE public.sprintpedia_provider_deposits
  ADD CONSTRAINT sprintpedia_provider_deposits_transaction_status_check
  CHECK (transaction_status IN ('PENDING','PAID','FAILED','EXPIRED','CANCELED'));
