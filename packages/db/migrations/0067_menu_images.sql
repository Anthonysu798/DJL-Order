-- 0067 · Dish photos a restaurant uploads (specs/02 §5.1a, CAT-016). What is kept is the cleaned JPEG (no camera or
-- location data), named by its own SHA-256, so the same picture is stored once per store and its address never changes.
-- They live in the database until photos move to object storage and a CDN (OPS-D05); the code reaches them through one
-- interface (core/catalog/imageStore.ts), so that move changes no table a menu depends on. Forward-only.
CREATE TABLE menu_images (
  store_id    uuid NOT NULL REFERENCES stores(id),
  sha256      text NOT NULL CHECK (sha256 ~ '^[0-9a-f]{64}$'),
  jpeg        bytea NOT NULL CHECK (octet_length(jpeg) BETWEEN 1 AND 2097152),
  created_by  uuid NOT NULL REFERENCES users(id),
  created_at  timestamptz NOT NULL, -- of the latest upload: the sweep counts its month from here
  PRIMARY KEY (store_id, sha256)
);
ALTER TABLE menu_images ALTER COLUMN jpeg SET STORAGE EXTERNAL; -- a JPEG does not compress
CREATE INDEX menu_images_sha ON menu_images (sha256);
CREATE INDEX menu_images_age ON menu_images (created_at);

ALTER TABLE menu_images ENABLE ROW LEVEL SECURITY;
CREATE POLICY system_all ON menu_images TO app_system USING (true) WITH CHECK (true);
GRANT SELECT, INSERT, DELETE ON menu_images TO app_system;
-- A restaurant's people see and add only their own store's photos. Nobody changes a picture: a new one is a new row.
-- The one thing an upload may change is the date of a photo it sends again, so the sweep does not take it meanwhile.
CREATE POLICY own_read ON menu_images FOR SELECT TO app_rw USING (app_owns_store(store_id));
CREATE POLICY own_add ON menu_images FOR INSERT TO app_rw WITH CHECK (app_owns_store(store_id));
CREATE POLICY own_again ON menu_images FOR UPDATE TO app_rw USING (app_owns_store(store_id)) WITH CHECK (app_owns_store(store_id));
GRANT SELECT, INSERT ON menu_images TO app_rw;
GRANT UPDATE (created_at) ON menu_images TO app_rw;

-- The public may fetch a photo only while it is on the menu customers see: the store is LIVE or PAUSED and an item of
-- its active menu carries this photo's address. A store that never opened, a draft and a photo taken off the menu
-- answer nothing, so nobody can use us to host pictures. It gives the picture alone, never whose it is, and is the only
-- way past the row rules above.
CREATE FUNCTION menu_image(p_sha256 text) RETURNS bytea
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp
  AS $$ SELECT i.jpeg FROM menu_images i JOIN stores s ON s.id = i.store_id
        WHERE i.sha256 = p_sha256 AND s.status IN ('LIVE', 'PAUSED')
          AND EXISTS (SELECT 1 FROM menu_items m WHERE m.menu_version_id = s.active_menu_version_id
                        AND m.image_url = '/v1/menu-images/' || p_sha256 || '.jpg')
        LIMIT 1 $$;
REVOKE ALL ON FUNCTION menu_image(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION menu_image(text) TO app_rw, app_system;
