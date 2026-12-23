-- 0020 · M6 security review fixes (DECISIONS-LOG 2026-12-21). Hand-written, forward-only.
--
-- 1. Rate limits (review L1, L2): the database clock decides windows, not the caller (one instance with a skewed
--    clock could pin a key shut or skip the sweep). The SECURITY DEFINER functions now run as a dedicated NOLOGIN
--    owner instead of the migration superuser, with search_path = pg_catalog, pg_temp and fully qualified names.
-- 2. deliveries.polled_at (review M2): the poller orders by last poll so 50 stuck rows cannot starve the rest.
-- 3. reconciliation_items (review L4): one open item per (day, kind, order, external ref) even under concurrent runs.
-- 4. notifications.status gains UNKNOWN (review M3), see below.

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'app_ratelimit_owner') THEN CREATE ROLE app_ratelimit_owner NOLOGIN; END IF;
END $$;

DROP FUNCTION rate_limit_hit(text, int, int, timestamptz);
DROP FUNCTION rate_limit_sweep(timestamptz);
ALTER TABLE public.rate_limit_windows OWNER TO app_ratelimit_owner;

CREATE FUNCTION public.rate_limit_hit(p_key text, p_max int, p_window_ms int) RETURNS int
  LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  w public.rate_limit_windows;
  t timestamptz := clock_timestamp();
  span interval := make_interval(secs => p_window_ms / 1000.0);
BEGIN
  IF p_key IS NULL OR length(p_key) NOT BETWEEN 1 AND 200 OR p_max < 1 OR p_window_ms < 1000 OR p_window_ms > 86400000 THEN
    RAISE EXCEPTION 'invalid rate limit' USING ERRCODE = '22023';
  END IF;
  INSERT INTO public.rate_limit_windows AS r (key, window_start, hits) VALUES (p_key, t, 1)
  ON CONFLICT (key) DO UPDATE SET
    window_start = CASE WHEN r.window_start + span <= t THEN t ELSE r.window_start END,
    hits = CASE WHEN r.window_start + span <= t THEN 1 ELSE least(r.hits + 1, 1000000) END
  RETURNING * INTO w;
  IF w.hits > p_max THEN
    RETURN greatest(1, ceil(extract(epoch FROM (w.window_start + span - t))))::int;
  END IF;
  RETURN NULL;
END $$;

CREATE FUNCTION public.rate_limit_sweep() RETURNS int
  LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  WITH gone AS (DELETE FROM public.rate_limit_windows WHERE window_start < clock_timestamp() - interval '1 day' RETURNING 1)
  SELECT count(*)::int FROM gone
$$;

ALTER FUNCTION public.rate_limit_hit(text, int, int) OWNER TO app_ratelimit_owner;
ALTER FUNCTION public.rate_limit_sweep() OWNER TO app_ratelimit_owner;
REVOKE ALL ON FUNCTION public.rate_limit_hit(text, int, int), public.rate_limit_sweep() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.rate_limit_hit(text, int, int) TO app_rw, app_system;
GRANT EXECUTE ON FUNCTION public.rate_limit_sweep() TO app_system;

ALTER TABLE deliveries ADD COLUMN polled_at timestamptz;

CREATE UNIQUE INDEX reconciliation_items_one_per_run
  ON reconciliation_items (run_date, kind, order_id, external_ref) NULLS NOT DISTINCT;

-- 4. notifications.status UNKNOWN (review M3): a send whose outcome is unknown (timeout, 5xx after the request left) is
--    recorded, resent at most once, then FAILED — at most two copies of a notice instead of eight.
ALTER TABLE notifications DROP CONSTRAINT notifications_status_check;
ALTER TABLE notifications ADD CONSTRAINT notifications_status_check CHECK (status IN ('QUEUED','SENT','DELIVERED','FAILED','SUPPRESSED','UNKNOWN'));
