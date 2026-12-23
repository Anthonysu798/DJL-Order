-- 0012_catalog_publish: hand-written. specs/02 §2–5 and CAT-002 (published menus immutable at the DB level),
-- specs/01 §3.2 item 4 (stores.search_doc refresh on store/menu publish), one DRAFT per store (02 §5.1).

-- One editable draft per store; every editor session works on the same row.
CREATE UNIQUE INDEX menu_versions_one_draft ON menu_versions(store_id) WHERE status = 'DRAFT';

-- Status of a version regardless of the caller's RLS view: the guard must not be bypassable by hiding the parent row.
-- Returns only the status text, nothing else. Fixed search_path (no hijack via temp schemas).
CREATE FUNCTION menu_version_status(p_mv uuid) RETURNS text LANGUAGE sql STABLE SECURITY DEFINER
  SET search_path = public, pg_temp
  AS $$ SELECT status FROM menu_versions WHERE id = p_mv $$;
REVOKE ALL ON FUNCTION menu_version_status(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION menu_version_status(uuid) TO app_rw, app_system;

-- CAT-002: children of a non-DRAFT version cannot be inserted, changed or deleted. SQLSTATE 55000 → VERSION_IMMUTABLE.
CREATE FUNCTION menu_child_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  rec record := CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
  mv uuid;
BEGIN
  IF TG_TABLE_NAME = 'modifier_options' THEN
    SELECT g.menu_version_id INTO mv FROM modifier_groups g WHERE g.id = rec.group_id;
  ELSIF TG_TABLE_NAME = 'item_modifier_groups' THEN
    SELECT i.menu_version_id INTO mv FROM menu_items i WHERE i.id = rec.item_id;
  ELSE
    mv := rec.menu_version_id;
  END IF;
  IF menu_version_status(mv) IS DISTINCT FROM 'DRAFT' THEN
    RAISE EXCEPTION 'VERSION_IMMUTABLE: % belongs to a menu version that is not a draft', TG_TABLE_NAME
      USING ERRCODE = 'object_not_in_prerequisite_state';
  END IF;
  RETURN rec;
END $$;

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['menu_categories', 'menu_items', 'modifier_groups', 'modifier_options', 'item_modifier_groups'] LOOP
    EXECUTE format('CREATE TRIGGER draft_only BEFORE INSERT OR UPDATE OR DELETE ON %I FOR EACH ROW EXECUTE FUNCTION menu_child_guard()', t);
  END LOOP;
END $$;

-- Version rows: a draft may change freely; afterwards only PUBLISHED → SUPERSEDED (and review_status) may change.
CREATE FUNCTION menu_version_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF OLD.status <> 'DRAFT' THEN
      RAISE EXCEPTION 'VERSION_IMMUTABLE: only drafts can be discarded' USING ERRCODE = 'object_not_in_prerequisite_state';
    END IF;
    RETURN OLD;
  END IF;
  IF OLD.status = 'DRAFT' THEN
    IF NEW.status NOT IN ('DRAFT', 'PUBLISHED', 'REJECTED') THEN
      RAISE EXCEPTION 'VERSION_IMMUTABLE: draft cannot become %', NEW.status USING ERRCODE = 'object_not_in_prerequisite_state';
    END IF;
    RETURN NEW;
  END IF;
  IF (NEW.status = OLD.status OR (OLD.status = 'PUBLISHED' AND NEW.status = 'SUPERSEDED'))
     AND NEW.store_id = OLD.store_id AND NEW.version_no = OLD.version_no AND NEW.source = OLD.source
     AND NEW.content_hash = OLD.content_hash AND NEW.validation_report = OLD.validation_report
     AND NEW.published_at IS NOT DISTINCT FROM OLD.published_at AND NEW.published_by IS NOT DISTINCT FROM OLD.published_by
     AND NEW.source_ref IS NOT DISTINCT FROM OLD.source_ref THEN
    RETURN NEW;
  END IF;
  RAISE EXCEPTION 'VERSION_IMMUTABLE: % menu versions cannot change', OLD.status USING ERRCODE = 'object_not_in_prerequisite_state';
END $$;
CREATE TRIGGER immutable_after_publish BEFORE UPDATE OR DELETE ON menu_versions FOR EACH ROW EXECUTE FUNCTION menu_version_guard();

-- 01 §3.2 item 4: search text = store name (A) + cuisine tags (B) + up to 40 item names of the active menu (C).
-- Merchant text is already sanitized at write time (02 §8); this only indexes it.
CREATE FUNCTION store_search_doc_refresh() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE items text;
BEGIN
  IF TG_OP = 'UPDATE' AND NEW.name IS NOT DISTINCT FROM OLD.name AND NEW.cuisine_tags IS NOT DISTINCT FROM OLD.cuisine_tags
     AND NEW.active_menu_version_id IS NOT DISTINCT FROM OLD.active_menu_version_id AND OLD.search_doc IS NOT NULL THEN
    RETURN NEW;
  END IF;
  SELECT string_agg(name, ' ') INTO items FROM (
    SELECT i.name FROM menu_items i WHERE i.menu_version_id = NEW.active_menu_version_id
    ORDER BY i.popular_rank NULLS LAST, i.sort LIMIT 40) top;
  NEW.search_doc :=
    setweight(to_tsvector('simple', immutable_unaccent(NEW.name)), 'A') ||
    setweight(to_tsvector('simple', replace(array_to_string(NEW.cuisine_tags, ' '), '_', ' ')), 'B') ||
    setweight(to_tsvector('simple', immutable_unaccent(coalesce(items, ''))), 'C');
  RETURN NEW;
END $$;
CREATE TRIGGER search_doc BEFORE INSERT OR UPDATE ON stores FOR EACH ROW EXECUTE FUNCTION store_search_doc_refresh();

-- specs/12 §2 `maple-test-kitchen`: a store only platform reviewers (users.review_mode) can find and order from.
-- Search and menu reads exclude review_only stores for everyone else (enforced in core/catalog search).
ALTER TABLE stores ADD COLUMN review_only boolean NOT NULL DEFAULT false;
CREATE OR REPLACE VIEW public_catalog WITH (security_barrier = true) AS
SELECT s.id, s.slug, s.name, s.name_i18n, s.description, s.cuisine_tags, s.price_level, s.city, s.province,
       s.postal_code, s.location, s.timezone, s.pickup_instructions, s.hero_image_url, s.logo_url, s.status,
       s.accepts_pickup, s.accepts_delivery, s.prep_time_minutes, s.busy_extra_minutes, s.min_order_cents,
       s.active_menu_version_id, s.rating_avg, s.rating_count, s.review_only
FROM stores s
WHERE s.status IN ('LIVE', 'PAUSED');
