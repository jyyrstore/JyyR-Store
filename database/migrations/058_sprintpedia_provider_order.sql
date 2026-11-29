-- Preserve the original position of each service in the Sprintpedia API response.
ALTER TABLE public.sprintpedia_catalog
  ADD COLUMN IF NOT EXISTS provider_sort_order integer NOT NULL DEFAULT 0
    CHECK (provider_sort_order >= 0);
