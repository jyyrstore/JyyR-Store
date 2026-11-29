ALTER TABLE public.sprintpedia_orders
  ADD COLUMN IF NOT EXISTS markup_percent_snapshot smallint
    CHECK (markup_percent_snapshot IS NULL OR markup_percent_snapshot BETWEEN 0 AND 100);
