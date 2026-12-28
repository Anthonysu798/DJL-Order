-- 13 §6.3 "Cron missed": an uptime service outside asks our api whether the worker still works. The api may add health samples and
-- read none (0071), so it gets this one answer: when the worker last wrote one.
CREATE FUNCTION worker_seen_at() RETURNS timestamptz LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp
  AS $$ SELECT max(sampled_at) FROM service_health WHERE service = 'worker' AND sampled_at > clock_timestamp() - interval '1 day' $$;
REVOKE ALL ON FUNCTION worker_seen_at() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION worker_seen_at() TO app_rw, app_system;
