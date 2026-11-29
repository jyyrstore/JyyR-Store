-- Persist the unit verified against the complete Sprintpedia public price list.
ALTER TABLE public.sprintpedia_catalog
  ADD COLUMN IF NOT EXISTS supplier_price_unit text NOT NULL DEFAULT 'per_1000'
    CHECK (supplier_price_unit = 'per_1000');

ALTER TABLE public.sprintpedia_orders
  ADD COLUMN IF NOT EXISTS supplier_price_unit_snapshot text NOT NULL DEFAULT 'per_1000'
    CHECK (supplier_price_unit_snapshot = 'per_1000');
