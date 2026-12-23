-- 0031 · Payment provider health (EC-074, 04 §12). Hand-written, forward-only.
--
-- Every instance counts its calls to the payment provider per minute. When more than one in five fails for two minutes,
-- the worker turns `payments.new_checkouts` off, so nobody starts a payment that can't finish. Only a person turns it on
-- again. Counts only: no ids, no amounts. UNLOGGED for the same reasons as rate_limit_windows (0019).
CREATE UNLOGGED TABLE provider_minutes (
  provider text NOT NULL CHECK (length(provider) BETWEEN 1 AND 40),
  minute   timestamptz NOT NULL,
  ok       int NOT NULL DEFAULT 0 CHECK (ok >= 0),
  failed   int NOT NULL DEFAULT 0 CHECK (failed >= 0),
  PRIMARY KEY (provider, minute)
);
ALTER TABLE provider_minutes ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON provider_minutes FROM PUBLIC, app_rw, app_system, app_catalog_ro;
GRANT SELECT, DELETE ON provider_minutes TO app_system;
CREATE POLICY system_all ON provider_minutes TO app_system USING (true) WITH CHECK (true);
ALTER TABLE provider_minutes OWNER TO app_ratelimit_owner;

CREATE FUNCTION public.provider_call_note(p_provider text, p_failed boolean) RETURNS void
  LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  INSERT INTO public.provider_minutes AS m (provider, minute, ok, failed)
  VALUES (p_provider, date_trunc('minute', clock_timestamp()), (NOT p_failed)::int, p_failed::int)
  ON CONFLICT (provider, minute) DO UPDATE SET ok = m.ok + EXCLUDED.ok, failed = m.failed + EXCLUDED.failed
$$;
ALTER FUNCTION public.provider_call_note(text, boolean) OWNER TO app_ratelimit_owner;
REVOKE ALL ON FUNCTION public.provider_call_note(text, boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.provider_call_note(text, boolean) TO app_rw, app_system;

-- NULL = Maple turned the switch off by itself; people always leave their id.
ALTER TABLE capabilities ALTER COLUMN changed_by DROP NOT NULL;
ALTER TABLE capabilities ADD CONSTRAINT capabilities_auto_only_off CHECK (changed_by IS NOT NULL OR NOT enabled);
