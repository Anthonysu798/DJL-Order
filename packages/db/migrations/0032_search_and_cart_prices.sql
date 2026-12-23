-- EC-008: search matches the translated names too ("poutine végé", "珍珠奶茶"), for the store and its dishes.
-- EC-023: a cart line remembers the unit price it was shown at, so a menu change can be pointed out.
CREATE FUNCTION i18n_words(p_names jsonb) RETURNS text LANGUAGE sql IMMUTABLE PARALLEL SAFE AS $$
  SELECT coalesce(string_agg(t.value, ' ' ORDER BY t.key), '') FROM jsonb_each_text(CASE WHEN jsonb_typeof(p_names) = 'object' THEN p_names ELSE '{}'::jsonb END) t
$$;

CREATE OR REPLACE FUNCTION store_search_doc_refresh() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE items text;
BEGIN
  IF TG_OP = 'UPDATE' AND NEW.name IS NOT DISTINCT FROM OLD.name AND NEW.name_i18n IS NOT DISTINCT FROM OLD.name_i18n
     AND NEW.cuisine_tags IS NOT DISTINCT FROM OLD.cuisine_tags AND NEW.active_menu_version_id IS NOT DISTINCT FROM OLD.active_menu_version_id
     AND OLD.search_doc IS NOT NULL AND NEW.search_doc IS NOT NULL THEN
    RETURN NEW;
  END IF;
  SELECT string_agg(concat_ws(' ', name, i18n_words(name_i18n)), ' ') INTO items FROM (
    SELECT i.name, i.name_i18n FROM menu_items i WHERE i.menu_version_id = NEW.active_menu_version_id
    ORDER BY i.popular_rank NULLS LAST, i.sort LIMIT 40) top;
  NEW.search_doc :=
    setweight(to_tsvector('simple', immutable_unaccent(concat_ws(' ', NEW.name, i18n_words(NEW.name_i18n)))), 'A') ||
    setweight(to_tsvector('simple', replace(array_to_string(NEW.cuisine_tags, ' '), '_', ' ')), 'B') ||
    setweight(to_tsvector('simple', immutable_unaccent(coalesce(items, ''))), 'C');
  RETURN NEW;
END $$;
UPDATE stores SET search_doc = NULL, version = version + 1; -- the trigger rebuilds it

ALTER TABLE cart_items ADD COLUMN seen_unit_cents integer CHECK (seen_unit_cents >= 0);
