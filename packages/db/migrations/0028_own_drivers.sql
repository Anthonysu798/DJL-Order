-- 0028 · Restaurants' own drivers (M10 B; 05 §5, 08 §4.5, DLV-016/017). Forward-only.
-- 1. A driver's mobile is confirmed with an SMS code, like the store phone (0024). The daily cap per person counts both.
ALTER TABLE auth_challenges DROP CONSTRAINT auth_challenges_purpose_check;
ALTER TABLE auth_challenges ADD CONSTRAINT auth_challenges_purpose_check
  CHECK (purpose IN ('SIGN_IN', 'STEP_UP', 'SIGN_UP', 'STORE_PHONE', 'DRIVER_PHONE'));
CREATE OR REPLACE FUNCTION store_phone_code_count(p_user uuid, p_since timestamptz) RETURNS int LANGUAGE sql STABLE SECURITY DEFINER
  SET search_path = public, pg_temp
  AS $$ SELECT count(*)::int FROM auth_challenges WHERE user_id = p_user AND purpose IN ('STORE_PHONE', 'DRIVER_PHONE') AND created_at >= p_since $$;

ALTER TABLE store_drivers ADD COLUMN locale text NOT NULL DEFAULT 'en-CA' CHECK (locale IN ('en-CA', 'fr-CA', 'zh-Hans', 'zh-Hant'));
ALTER TABLE store_drivers ADD COLUMN deactivated_at timestamptz;

-- 2. Own-driver delivery is offered only while somebody can drive. Customers cannot read store_drivers, so they get a yes/no.
CREATE FUNCTION public.store_has_driver(p_store uuid) RETURNS boolean
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp
  AS $$ SELECT EXISTS (SELECT 1 FROM public.store_drivers d WHERE d.store_id = p_store AND d.status = 'ACTIVE') $$;

-- 3. The one-delivery link. The token is never stored; its SHA-256 opens exactly one delivery until it expires. The
--    customer's phone leaves the database only while the food is in the driver's hands.
CREATE UNIQUE INDEX deliveries_driver_token ON deliveries (driver_token_hash) WHERE driver_token_hash IS NOT NULL;
ALTER TABLE deliveries ADD CONSTRAINT deliveries_driver_token_ck CHECK ((driver_token_hash IS NULL) = (driver_token_expires_at IS NULL));
CREATE FUNCTION public.driver_link(p_token_hash bytea, p_now timestamptz)
  RETURNS TABLE (delivery_id uuid, order_id uuid, merchant_id uuid)
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp
  AS $$
    SELECT d.id, d.order_id, o.merchant_id FROM public.deliveries d JOIN public.orders o ON o.id = d.order_id
     WHERE d.driver_token_hash = p_token_hash AND d.driver_token_expires_at > p_now AND d.provider = 'MERCHANT'
  $$;
CREATE FUNCTION public.driver_dropoff(p_token_hash bytea, p_now timestamptz)
  RETURNS TABLE (address_enc bytea, phone_enc bytea)
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp
  AS $$
    SELECT q.address_snapshot_enc, CASE WHEN d.status IN ('PICKED_UP', 'AT_DROPOFF') THEN c.contact_phone_enc END
      FROM public.deliveries d JOIN public.orders o ON o.id = d.order_id
      JOIN public.quotes q ON q.id = o.quote_id JOIN public.checkouts c ON c.id = o.checkout_id
     WHERE d.driver_token_hash = p_token_hash AND d.driver_token_expires_at > p_now AND d.provider = 'MERCHANT'
       AND d.status IN ('ASSIGNED', 'PICKED_UP', 'AT_DROPOFF')
  $$;

REVOKE ALL ON FUNCTION public.store_has_driver(uuid), public.driver_link(bytea, timestamptz), public.driver_dropoff(bytea, timestamptz) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.store_has_driver(uuid), public.driver_link(bytea, timestamptz), public.driver_dropoff(bytea, timestamptz) TO app_rw, app_system;
