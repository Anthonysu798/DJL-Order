-- 0049 · A server says it is ready only on a database that has the migrations it was built with (specs/13 §4).
-- schema_migrations stays closed to the app roles (RLS suite): this answers yes or no for one version, nothing else.
CREATE FUNCTION public.schema_has_migration(p_version text) RETURNS boolean
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT EXISTS (SELECT 1 FROM public.schema_migrations WHERE version = p_version)
$$;
REVOKE ALL ON FUNCTION public.schema_has_migration(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.schema_has_migration(text) TO app_rw, app_system;
