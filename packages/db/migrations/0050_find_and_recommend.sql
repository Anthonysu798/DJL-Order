-- 0050 · What an assistant needs to find and recommend food (specs/06 §5.1, §5.2; EC-238, EC-239).
-- 1. Search reads the whole menu and its category names. It read only the first 40 dishes, so the soups at the end of a
--    long menu could not be found.
CREATE OR REPLACE FUNCTION store_search_doc_refresh() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE items text; sections text;
BEGIN
  IF TG_OP = 'UPDATE' AND NEW.name IS NOT DISTINCT FROM OLD.name AND NEW.name_i18n IS NOT DISTINCT FROM OLD.name_i18n
     AND NEW.cuisine_tags IS NOT DISTINCT FROM OLD.cuisine_tags AND NEW.active_menu_version_id IS NOT DISTINCT FROM OLD.active_menu_version_id
     AND OLD.search_doc IS NOT NULL AND NEW.search_doc IS NOT NULL THEN
    RETURN NEW;
  END IF;
  SELECT string_agg(concat_ws(' ', i.name, i18n_words(i.name_i18n)), ' ' ORDER BY i.sort, i.id) INTO items
    FROM menu_items i WHERE i.menu_version_id = NEW.active_menu_version_id;
  SELECT string_agg(concat_ws(' ', c.name, i18n_words(c.name_i18n)), ' ' ORDER BY c.sort, c.id) INTO sections
    FROM menu_categories c WHERE c.menu_version_id = NEW.active_menu_version_id;
  NEW.search_doc :=
    setweight(to_tsvector('simple', immutable_unaccent(concat_ws(' ', NEW.name, i18n_words(NEW.name_i18n)))), 'A') ||
    setweight(to_tsvector('simple', replace(array_to_string(NEW.cuisine_tags, ' '), '_', ' ')), 'B') ||
    setweight(to_tsvector('simple', immutable_unaccent(concat_ws(' ', sections, items))), 'C');
  RETURN NEW;
END $$;
UPDATE stores SET search_doc = NULL, version = version + 1; -- the trigger rebuilds it

-- 2. Which dishes people order most, for "what's good here?". Anyone may ask, nobody may read orders to find out: only
--    the dish keys come back, never a count, and only dishes in at least five accepted orders in the last 30 days.
CREATE FUNCTION public.popular_dishes(p_store uuid, p_now timestamptz) RETURNS TABLE (stable_key text)
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT i.stable_key FROM public.orders o JOIN public.order_items i ON i.order_id = o.id
  WHERE o.store_id = p_store AND o.accepted_at IS NOT NULL AND o.fulfillment_status <> 'CANCELED' AND o.placed_at > p_now - interval '30 days' AND o.placed_at <= p_now
    AND EXISTS (SELECT 1 FROM public.stores s WHERE s.id = p_store AND s.status IN ('LIVE', 'PAUSED'))
  GROUP BY i.stable_key HAVING count(DISTINCT o.id) >= 5
  ORDER BY count(DISTINCT o.id) DESC, i.stable_key LIMIT 5
$$;
REVOKE ALL ON FUNCTION public.popular_dishes(uuid, timestamptz) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.popular_dishes(uuid, timestamptz) TO app_rw, app_system;
CREATE INDEX order_items_order ON order_items (order_id);
