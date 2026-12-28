-- SEC-070, RT-211: how many wrong sign-in codes one address collected, over all its codes. Five tries per code and five codes an
-- hour still left 600 guesses a day against every account. Only the count comes out.
CREATE FUNCTION auth_recent_wrong_codes(p_destination bytea, p_since timestamptz) RETURNS int LANGUAGE sql STABLE SECURITY DEFINER
  SET search_path = public, pg_temp
  AS $$ SELECT COALESCE(sum(attempts), 0)::int FROM auth_challenges WHERE destination_hash = p_destination AND created_at >= p_since $$;
REVOKE ALL ON FUNCTION auth_recent_wrong_codes(bytea, timestamptz) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION auth_recent_wrong_codes(bytea, timestamptz) TO app_rw, app_system;
