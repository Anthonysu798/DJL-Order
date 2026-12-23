-- 0019 · Shared rate-limit windows (specs/06 §10, 14 SEC rate limits). Hand-written, forward-only.
--
-- Fixed-window counters shared by every API/MCP instance, so a caller cannot multiply its quota by hitting different
-- instances. Postgres instead of Redis for the pilot (DECISIONS-LOG 2026-12-21): no new dependency or service, and the
-- traffic is small. UNLOGGED: a crash forgets the counters, which only ever loosens limits for one window.
--
-- Keys are `<limit name>:<subject>` where the subject is a hash, a cart id or a user id — never PII (06 §10).
-- Roles never read or write the table directly: RLS is on with no policies, privileges are revoked, and the only way
-- in is `rate_limit_hit` (one hit, returns the seconds to wait or NULL) and `rate_limit_sweep` (worker cleanup).

CREATE UNLOGGED TABLE rate_limit_windows (
  key          text PRIMARY KEY CHECK (length(key) BETWEEN 1 AND 200),
  window_start timestamptz NOT NULL,
  hits         int NOT NULL CHECK (hits >= 1)
);
ALTER TABLE rate_limit_windows ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON rate_limit_windows FROM PUBLIC, app_rw, app_system, app_catalog_ro;

CREATE FUNCTION rate_limit_hit(p_key text, p_max int, p_window_ms int, p_now timestamptz) RETURNS int
  LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  w rate_limit_windows;
  span interval := make_interval(secs => p_window_ms / 1000.0);
BEGIN
  IF p_key IS NULL OR length(p_key) NOT BETWEEN 1 AND 200 OR p_max < 1 OR p_window_ms < 1000 OR p_window_ms > 86400000 THEN
    RAISE EXCEPTION 'invalid rate limit' USING ERRCODE = '22023';
  END IF;
  INSERT INTO rate_limit_windows AS r (key, window_start, hits) VALUES (p_key, p_now, 1)
  ON CONFLICT (key) DO UPDATE SET
    window_start = CASE WHEN r.window_start + span <= p_now THEN p_now ELSE r.window_start END,
    hits = CASE WHEN r.window_start + span <= p_now THEN 1 ELSE least(r.hits + 1, 1000000) END
  RETURNING * INTO w;
  IF w.hits > p_max THEN
    RETURN greatest(1, ceil(extract(epoch FROM (w.window_start + span - p_now))))::int;
  END IF;
  RETURN NULL;
END $$;

-- Windows older than a day can no longer limit anything (the longest window is one day).
CREATE FUNCTION rate_limit_sweep(p_now timestamptz) RETURNS int
  LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  WITH gone AS (DELETE FROM rate_limit_windows WHERE window_start < p_now - interval '1 day' RETURNING 1)
  SELECT count(*)::int FROM gone
$$;

REVOKE ALL ON FUNCTION rate_limit_hit(text, int, int, timestamptz), rate_limit_sweep(timestamptz) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION rate_limit_hit(text, int, int, timestamptz) TO app_rw, app_system;
GRANT EXECUTE ON FUNCTION rate_limit_sweep(timestamptz) TO app_system;
