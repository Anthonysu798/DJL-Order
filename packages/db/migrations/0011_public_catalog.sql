-- 0011_public_catalog: hand-written. specs/01 §3.1 "public catalog reads go through a public_catalog view owned by a
-- read-only role". Only non-sensitive columns of LIVE/PAUSED stores; no phone, address line, owner or payment data.
CREATE VIEW public_catalog WITH (security_barrier = true) AS
SELECT s.id, s.slug, s.name, s.name_i18n, s.description, s.cuisine_tags, s.price_level, s.city, s.province,
       s.postal_code, s.location, s.timezone, s.pickup_instructions, s.hero_image_url, s.logo_url, s.status,
       s.accepts_pickup, s.accepts_delivery, s.prep_time_minutes, s.busy_extra_minutes, s.min_order_cents,
       s.active_menu_version_id, s.rating_avg, s.rating_count
FROM stores s
WHERE s.status IN ('LIVE', 'PAUSED');

REVOKE ALL ON public_catalog FROM PUBLIC;
GRANT SELECT ON public_catalog TO app_catalog_ro, app_rw, app_system;
