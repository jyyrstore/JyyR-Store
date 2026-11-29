-- Sprintpedia supplier data and owner-controlled display settings.
-- All provider credentials and catalog persistence are backend-only.

CREATE TABLE IF NOT EXISTS public.sprintpedia_catalog (
  service_id text PRIMARY KEY CHECK (length(btrim(service_id)) BETWEEN 1 AND 128),
  provider_type text NOT NULL CHECK (length(btrim(provider_type)) BETWEEN 1 AND 80),
  provider_category text NOT NULL CHECK (length(btrim(provider_category)) BETWEEN 1 AND 160),
  provider_name text NOT NULL CHECK (length(btrim(provider_name)) BETWEEN 1 AND 300),
  supplier_price bigint NOT NULL CHECK (supplier_price >= 0),
  minimum_quantity integer NOT NULL CHECK (minimum_quantity > 0),
  maximum_quantity integer NOT NULL CHECK (maximum_quantity >= minimum_quantity),
  description text NOT NULL DEFAULT '',
  cancel_eligible boolean NOT NULL,
  refill_eligible boolean NOT NULL,
  refill_days integer CHECK (refill_days IS NULL OR refill_days >= 0),
  avg_time text,
  raw jsonb NOT NULL CHECK (jsonb_typeof(raw) = 'object'),
  is_active boolean NOT NULL DEFAULT true,
  synced_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS sprintpedia_catalog_active_idx
  ON public.sprintpedia_catalog(is_active, provider_category);

CREATE TABLE IF NOT EXISTS public.sprintpedia_display_categories (
  category_key text PRIMARY KEY CHECK (length(btrim(category_key)) BETWEEN 1 AND 80),
  provider_category text UNIQUE,
  platform_key text,
  name text NOT NULL CHECK (length(btrim(name)) BETWEEN 1 AND 100),
  icon_key text,
  sort_order integer NOT NULL DEFAULT 0 CHECK (sort_order BETWEEN 0 AND 100000),
  is_active boolean NOT NULL DEFAULT true,
  is_platform boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (platform_key IS NULL OR platform_key IN (
    'sprintpedia-platform-tiktok','sprintpedia-platform-instagram',
    'sprintpedia-platform-facebook','sprintpedia-platform-youtube',
    'sprintpedia-platform-spotify','sprintpedia-platform-telegram',
    'sprintpedia-platform-shopee','sprintpedia-unmapped'
  ))
);

CREATE TABLE IF NOT EXISTS public.sprintpedia_display_products (
  category_key text PRIMARY KEY REFERENCES public.sprintpedia_display_categories(category_key) ON DELETE RESTRICT,
  platform_category_key text NOT NULL REFERENCES public.sprintpedia_display_categories(category_key) ON DELETE RESTRICT,
  display_name text NOT NULL CHECK (length(btrim(display_name)) BETWEEN 2 AND 160),
  cover_path text,
  sort_order integer NOT NULL DEFAULT 0 CHECK (sort_order BETWEEN 0 AND 100000),
  is_active boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.sprintpedia_display_variants (
  service_id text PRIMARY KEY REFERENCES public.sprintpedia_catalog(service_id) ON DELETE RESTRICT,
  category_key text NOT NULL REFERENCES public.sprintpedia_display_products(category_key) ON DELETE RESTRICT,
  display_name text NOT NULL CHECK (length(btrim(display_name)) BETWEEN 1 AND 300),
  retail_price bigint CHECK (retail_price IS NULL OR retail_price >= 0),
  margin bigint CHECK (margin IS NULL OR margin >= 0),
  icon_path text,
  sort_order integer NOT NULL DEFAULT 0 CHECK (sort_order BETWEEN 0 AND 100000),
  is_active boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS sprintpedia_display_products_platform_idx
  ON public.sprintpedia_display_products(platform_category_key, sort_order);
CREATE INDEX IF NOT EXISTS sprintpedia_display_variants_category_idx
  ON public.sprintpedia_display_variants(category_key, sort_order);

CREATE TABLE IF NOT EXISTS public.sprintpedia_catalog_sync_state (
  id smallint PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  next_sync_at timestamptz NOT NULL DEFAULT now(),
  lease_token uuid,
  lease_expires_at timestamptz,
  last_synced_at timestamptz,
  last_error_code text CHECK (last_error_code IS NULL OR length(last_error_code) <= 64),
  last_error_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((lease_token IS NULL) = (lease_expires_at IS NULL))
);

INSERT INTO public.sprintpedia_display_categories
  (category_key,name,platform_key,icon_key,sort_order,is_active,is_platform)
VALUES
  ('sprintpedia-platform-tiktok','TikTok','sprintpedia-platform-tiktok','tiktok',10,true,true),
  ('sprintpedia-platform-instagram','Instagram','sprintpedia-platform-instagram','instagram',20,true,true),
  ('sprintpedia-platform-facebook','Facebook','sprintpedia-platform-facebook','facebook',30,true,true),
  ('sprintpedia-platform-youtube','YouTube','sprintpedia-platform-youtube','youtube',40,true,true),
  ('sprintpedia-platform-spotify','Spotify','sprintpedia-platform-spotify','spotify',50,true,true),
  ('sprintpedia-platform-telegram','Telegram','sprintpedia-platform-telegram','telegram',60,true,true),
  ('sprintpedia-platform-shopee','Shopee','sprintpedia-platform-shopee','shopee',70,true,true),
  ('sprintpedia-unmapped','Belum Dipetakan',NULL,'category-management',1000,true,true)
ON CONFLICT (category_key) DO NOTHING;

ALTER TABLE public.sprintpedia_catalog ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sprintpedia_display_categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sprintpedia_display_products ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sprintpedia_display_variants ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sprintpedia_catalog_sync_state ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.sprintpedia_catalog FROM anon, authenticated;
REVOKE ALL ON public.sprintpedia_display_categories FROM anon, authenticated;
REVOKE ALL ON public.sprintpedia_display_products FROM anon, authenticated;
REVOKE ALL ON public.sprintpedia_display_variants FROM anon, authenticated;
REVOKE ALL ON public.sprintpedia_catalog_sync_state FROM anon, authenticated;
