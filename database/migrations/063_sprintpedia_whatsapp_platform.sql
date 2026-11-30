ALTER TABLE public.sprintpedia_display_categories
  DROP CONSTRAINT IF EXISTS sprintpedia_display_categories_platform_key_check;

ALTER TABLE public.sprintpedia_display_categories
  ADD CONSTRAINT sprintpedia_display_categories_platform_key_check
  CHECK (platform_key IS NULL OR platform_key IN (
    'sprintpedia-platform-tiktok',
    'sprintpedia-platform-instagram',
    'sprintpedia-platform-facebook',
    'sprintpedia-platform-youtube',
    'sprintpedia-platform-spotify',
    'sprintpedia-platform-telegram',
    'sprintpedia-platform-shopee',
    'sprintpedia-platform-whatsapp',
    'sprintpedia-unmapped'
  ));

INSERT INTO public.sprintpedia_display_categories
  (category_key, name, platform_key, icon_key, sort_order, is_active, is_platform)
VALUES
  ('sprintpedia-platform-whatsapp', 'WhatsApp', 'sprintpedia-platform-whatsapp', 'whatsapp', 80, true, true)
ON CONFLICT (category_key) DO UPDATE SET
  name = EXCLUDED.name,
  platform_key = EXCLUDED.platform_key,
  icon_key = EXCLUDED.icon_key,
  is_active = true,
  is_platform = true,
  updated_at = now();
