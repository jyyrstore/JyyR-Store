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
    'sprintpedia-platform-google',
    'sprintpedia-platform-kick',
    'sprintpedia-platform-roblox',
    'sprintpedia-platform-twitch',
    'sprintpedia-platform-x',
    'sprintpedia-platform-website',
    'sprintpedia-unmapped'
  ));

INSERT INTO public.sprintpedia_display_categories
  (category_key, name, platform_key, icon_key, sort_order, is_active, is_platform)
VALUES
  ('sprintpedia-platform-google', 'Google', 'sprintpedia-platform-google', 'search', 90, true, true),
  ('sprintpedia-platform-kick', 'Kick', 'sprintpedia-platform-kick', 'play', 110, true, true),
  ('sprintpedia-platform-roblox', 'Roblox', 'sprintpedia-platform-roblox', 'video-game', 130, true, true),
  ('sprintpedia-platform-twitch', 'Twitch', 'sprintpedia-platform-twitch', 'video-game', 170, true, true),
  ('sprintpedia-platform-x', 'X / Twitter', 'sprintpedia-platform-x', 'share', 180, true, true),
  ('sprintpedia-platform-website', 'Website', 'sprintpedia-platform-website', 'link', 190, true, true)
ON CONFLICT (category_key) DO UPDATE SET
  name = EXCLUDED.name,
  platform_key = EXCLUDED.platform_key,
  icon_key = EXCLUDED.icon_key,
  is_active = true,
  is_platform = true,
  updated_at = now();

UPDATE public.sprintpedia_display_categories
SET platform_key = CASE
      WHEN provider_category ~* '(^|[^a-z0-9])tiktok([^a-z0-9]|$)' THEN 'sprintpedia-platform-tiktok'
      WHEN provider_category ~* '(^|[^a-z0-9])instagram([^a-z0-9]|$)' THEN 'sprintpedia-platform-instagram'
      WHEN provider_category ~* '(^|[^a-z0-9])facebook([^a-z0-9]|$)' THEN 'sprintpedia-platform-facebook'
      WHEN provider_category ~* '(^|[^a-z0-9])(youtube|yt)([^a-z0-9]|$)' THEN 'sprintpedia-platform-youtube'
      WHEN provider_category ~* '(^|[^a-z0-9])spotify([^a-z0-9]|$)' THEN 'sprintpedia-platform-spotify'
      WHEN provider_category ~* '(^|[^a-z0-9])(telegram|tg)([^a-z0-9]|$)' THEN 'sprintpedia-platform-telegram'
      WHEN provider_category ~* '(^|[^a-z0-9])shopee([^a-z0-9]|$)' THEN 'sprintpedia-platform-shopee'
      WHEN provider_category ~* '(^|[^a-z0-9])whatsapp([^a-z0-9]|$)' THEN 'sprintpedia-platform-whatsapp'
      WHEN provider_category ~* '(^|[^a-z0-9])google([^a-z0-9]|$)' THEN 'sprintpedia-platform-google'
      WHEN provider_category ~* '(^|[^a-z0-9])kick([^a-z0-9]|$)' THEN 'sprintpedia-platform-kick'
      WHEN provider_category ~* '(^|[^a-z0-9])roblox([^a-z0-9]|$)' THEN 'sprintpedia-platform-roblox'
      WHEN provider_category ~* '(^|[^a-z0-9])twitch([^a-z0-9]|$)' THEN 'sprintpedia-platform-twitch'
      WHEN provider_category ~* '(^|[^a-z0-9])(twitter|x)([^a-z0-9]|$)' THEN 'sprintpedia-platform-x'
      WHEN provider_category ~* '(^|[^a-z0-9])website([^a-z0-9]|$)' THEN 'sprintpedia-platform-website'
      ELSE platform_key
    END,
    updated_at = now()
WHERE is_platform = false;

UPDATE public.sprintpedia_display_products product
SET platform_category_key = category.platform_key,
    updated_at = now()
FROM public.sprintpedia_display_categories category
WHERE category.category_key = product.category_key
  AND category.platform_key IS NOT NULL
  AND category.platform_key <> 'sprintpedia-unmapped'
  AND product.platform_category_key IS DISTINCT FROM category.platform_key;
