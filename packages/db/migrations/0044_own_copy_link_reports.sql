-- 0044 · A report sent from the order's link has no user_id (0025), but the order says whose it is: count its photos in
-- their own copy too, by the rule order_support_thread uses (0034). Forward-only.
CREATE OR REPLACE FUNCTION my_report_photos() RETURNS TABLE (case_id uuid, photos integer)
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp
  AS $$
    SELECT p.case_id, count(*)::int FROM support_photos p JOIN support_cases c ON c.id = p.case_id LEFT JOIN orders o ON o.id = c.order_id
     WHERE c.category <> 'SAFETY' AND (c.user_id = app_user_id() OR (c.user_id IS NULL AND o.user_id = app_user_id())) GROUP BY p.case_id
  $$;
