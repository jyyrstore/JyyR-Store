ALTER TABLE public.sprintpedia_supplier_capital_state
  ADD COLUMN IF NOT EXISTS last_profile_sync_at timestamptz,
  ADD COLUMN IF NOT EXISTS last_profile_sync_attempted_at timestamptz,
  ADD COLUMN IF NOT EXISTS profile_sync_lease_token uuid,
  ADD COLUMN IF NOT EXISTS profile_sync_lease_expires_at timestamptz;

DO $migration$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid='public.sprintpedia_supplier_capital_state'::regclass
      AND conname='sprintpedia_supplier_profile_sync_lease_check'
  ) THEN
    ALTER TABLE public.sprintpedia_supplier_capital_state
      ADD CONSTRAINT sprintpedia_supplier_profile_sync_lease_check
      CHECK ((profile_sync_lease_token IS NULL)=(profile_sync_lease_expires_at IS NULL));
  END IF;
END;
$migration$;
