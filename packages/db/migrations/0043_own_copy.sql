-- 0043 · A person's own copy of their data (07 UX-008, PRIV-004) lists their waitlist places and how many photos each
-- report has. The customer side can't read those tables (0040, 0041) and still can't: each function answers only for
-- app.user_id, and never returns an address, a hash or a photo. Forward-only.
CREATE FUNCTION my_waitlist() RETURNS TABLE (kind text, place text, province text, created_at timestamptz, invited_at timestamptz)
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp
  AS $$
    SELECT w.kind, w.place, w.province, w.created_at, w.invited_at
      FROM waitlist_entries w JOIN users u ON u.email_hash = w.email_hash WHERE u.id = app_user_id() ORDER BY w.created_at
  $$;
CREATE FUNCTION my_report_photos() RETURNS TABLE (case_id uuid, photos integer)
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp
  AS $$
    SELECT p.case_id, count(*)::int FROM support_photos p JOIN support_cases c ON c.id = p.case_id WHERE c.user_id = app_user_id() GROUP BY p.case_id
  $$;
REVOKE ALL ON FUNCTION my_waitlist(), my_report_photos() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION my_waitlist(), my_report_photos() TO app_rw, app_system;
