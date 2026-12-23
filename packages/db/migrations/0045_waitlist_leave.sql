-- 0045 · Leaving the waitlist before its one email (EC-003, CASL). Forward-only.
-- Rows still holding an address go entirely, also when staff have just pressed "tell them" and the worker hasn't sent it
-- yet. A row whose email went out has no address any more and stays as proof of consent (0040). Says nothing back.
CREATE FUNCTION waitlist_leave(p_email_hash bytea) RETURNS void
  LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path = public, pg_temp
  AS $$ DELETE FROM waitlist_entries WHERE email_hash = p_email_hash AND email_enc IS NOT NULL $$;
REVOKE ALL ON FUNCTION waitlist_leave(bytea) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION waitlist_leave(bytea) TO app_rw;
