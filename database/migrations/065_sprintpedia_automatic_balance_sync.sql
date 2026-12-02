ALTER TABLE public.sprintpedia_supplier_capital_state
  ADD COLUMN last_profile_sync_at timestamptz,
  ADD COLUMN last_profile_sync_attempted_at timestamptz,
  ADD COLUMN profile_sync_lease_token uuid,
  ADD COLUMN profile_sync_lease_expires_at timestamptz,
  ADD CONSTRAINT sprintpedia_supplier_profile_sync_lease_check
    CHECK ((profile_sync_lease_token IS NULL)=(profile_sync_lease_expires_at IS NULL));
