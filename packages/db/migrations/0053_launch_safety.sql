-- 0053 · Before the first restaurants (tasks/M11-LAUNCH-PLAN.md §3, §4.1): places that are open, food-safety stops,
-- permits, the cutlery choice and which terms a customer agreed to. Forward-only.
-- It locks stores, carts, orders and checkouts while it runs: apply it while no orders come in (docs/runbooks/deploy.md). Behind
-- a lock it gives up after 5 seconds and changes nothing, instead of holding every customer up; run it again.
SET LOCAL lock_timeout = '5s';

-- ── Places (09 §3.4). A province sells only when it is OPEN here. No row, or a closed one, means closed. ──
CREATE FUNCTION place_key(p_name text) RETURNS text LANGUAGE sql IMMUTABLE PARALLEL SAFE SET search_path = public, pg_temp
  AS $$ SELECT btrim(regexp_replace(lower(immutable_unaccent(p_name)), '[^[:alnum:]]+', ' ', 'g')) $$; -- "Trois-Rivières" = "trois rivieres"

CREATE TABLE service_areas (
  id          uuid PRIMARY KEY,
  province    text NOT NULL CHECK (province IN ('AB','BC','MB','NB','NL','NS','NT','NU','ON','PE','QC','SK','YT')),
  city_key    text NOT NULL CHECK (char_length(city_key) <= 80),   -- '' = the province itself; else place_key(name)
  city_name   text CHECK (char_length(city_name) BETWEEN 1 AND 80),
  status      text NOT NULL DEFAULT 'CLOSED' CHECK (status IN ('OPEN','CLOSED')),
  city_rule   text CHECK (city_rule IN ('ALL','LISTED')),                    -- province only: every city, or only those opened by name
  checklist   jsonb NOT NULL DEFAULT '{}',                                   -- province only: {"TAX": {"by": user, "at": time}, …}
  reason      text NOT NULL CHECK (char_length(reason) BETWEEN 1 AND 500),
  changed_by  uuid REFERENCES users(id),
  changed_at  timestamptz NOT NULL,
  version     int NOT NULL DEFAULT 0,
  UNIQUE (province, city_key),
  CHECK (city_key = place_key(city_key)),
  CHECK ((city_key = '') = (city_rule IS NOT NULL)),
  CHECK ((city_key = '') = (city_name IS NULL)),
  CHECK (status = 'CLOSED' OR changed_by IS NOT NULL)                        -- only a person opens a place
);
INSERT INTO service_areas (id, province, city_key, city_rule, reason, changed_at)
  SELECT gen_random_uuid(), p, '', 'ALL', 'Not opened yet', now()
    FROM unnest(ARRAY['AB','BC','MB','NB','NL','NS','NT','NU','ON','PE','QC','SK','YT']) p;

-- Names people use for a part of a city that has its own switch.
CREATE TABLE city_aliases (
  province  text NOT NULL,
  alias_key text NOT NULL,
  city_key  text NOT NULL,
  PRIMARY KEY (province, alias_key),
  CHECK (alias_key <> city_key)
);
INSERT INTO city_aliases (province, alias_key, city_key) VALUES
  ('ON','scarborough','toronto'), ('ON','north york','toronto'), ('ON','etobicoke','toronto'), ('ON','east york','toronto'),
  ('ON','york','toronto'), ('ON','downtown toronto','toronto'), ('ON','kanata','ottawa'), ('ON','nepean','ottawa'), ('ON','orleans','ottawa');

CREATE FUNCTION city_key_of(p_province text, p_city text) RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp
  AS $$ SELECT COALESCE((SELECT a.city_key FROM city_aliases a WHERE a.province = p_province AND a.alias_key = place_key(p_city)), place_key(p_city)) $$;

-- Each store knows its city switch. In Ontario every postal code that starts with M is Toronto, whatever part of it the owner typed.
ALTER TABLE stores ADD COLUMN city_key text;
CREATE FUNCTION stores_city_key() RETURNS trigger LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
BEGIN
  NEW.city_key := CASE WHEN NEW.province = 'ON' AND upper(btrim(NEW.postal_code)) LIKE 'M%' THEN 'toronto' ELSE city_key_of(NEW.province, NEW.city) END;
  RETURN NEW;
END $$;
CREATE TRIGGER stores_city_key BEFORE INSERT OR UPDATE ON stores FOR EACH ROW EXECUTE FUNCTION stores_city_key();
UPDATE stores SET version = version + 1;
ALTER TABLE stores ALTER COLUMN city_key SET NOT NULL;

CREATE FUNCTION place_open(p_province text, p_city text) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp
  AS $$
    SELECT COALESCE((
      SELECT p.status = 'OPEN' AND COALESCE(c.status = 'OPEN', p.city_rule = 'ALL')
        FROM service_areas p
        LEFT JOIN service_areas c ON c.province = p.province AND c.city_key <> '' AND c.city_key = city_key_of(p_province, p_city)
       WHERE p.province = p_province AND p.city_key = ''), false)
  $$;

-- ── Permits (05 §5, 09 §2): a food licence for every store, insurance for its own drivers. ──
CREATE TABLE store_permits (
  id            uuid PRIMARY KEY,
  store_id      uuid NOT NULL REFERENCES stores(id),
  kind          text NOT NULL CHECK (kind IN ('FOOD_PREMISES','DRIVER_INSURANCE')),
  number        text NOT NULL CHECK (char_length(number) BETWEEN 1 AND 60),
  issuer        text NOT NULL CHECK (char_length(issuer) BETWEEN 2 AND 120),
  expires_on    date NOT NULL,                                               -- last valid day, in the store's own time zone
  status        text NOT NULL DEFAULT 'SUBMITTED' CHECK (status IN ('SUBMITTED','VERIFIED','REJECTED','REPLACED')),
  submitted_by  uuid NOT NULL REFERENCES users(id),
  submitted_at  timestamptz NOT NULL,
  reviewed_by   uuid REFERENCES users(id),
  reviewed_at   timestamptz,
  review_note   text CHECK (char_length(review_note) <= 500),
  CHECK (status NOT IN ('VERIFIED','REJECTED') OR (reviewed_by IS NOT NULL AND reviewed_at IS NOT NULL)),
  CHECK (reviewed_by IS NULL OR reviewed_by <> submitted_by)
);
CREATE UNIQUE INDEX store_permits_one_verified ON store_permits (store_id, kind) WHERE status = 'VERIFIED';
CREATE UNIQUE INDEX store_permits_one_waiting ON store_permits (store_id, kind) WHERE status = 'SUBMITTED';
CREATE INDEX store_permits_expiry ON store_permits (expires_on) WHERE status = 'VERIFIED';

CREATE FUNCTION store_permit_valid(p_store uuid, p_kind text, p_now timestamptz) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp
  AS $$ SELECT EXISTS (SELECT 1 FROM store_permits p JOIN stores s ON s.id = p.store_id
     WHERE p.store_id = p_store AND p.kind = p_kind AND p.status = 'VERIFIED' AND p.expires_on >= (p_now AT TIME ZONE s.timezone)::date) $$;

-- ── Food-safety stops (EC-165, EC-243, EC-244). A store sells again only when every stop on it is closed. ──
CREATE TABLE safety_incidents (
  id            uuid PRIMARY KEY,
  store_id      uuid NOT NULL REFERENCES stores(id),
  opened_kind   text NOT NULL CHECK (opened_kind IN ('RESTAURANT','STAFF')),
  opened_by     uuid NOT NULL REFERENCES users(id),
  note          text NOT NULL CHECK (char_length(note) BETWEEN 10 AND 1000),
  orders_since  timestamptz NOT NULL,                                        -- orders placed from here on may be affected
  opened_at     timestamptz NOT NULL,
  store_before  text NOT NULL DEFAULT 'LIVE' CHECK (store_before IN ('LIVE','PAUSED')), -- what the store goes back to when the last stop closes
  clear_by      uuid REFERENCES users(id),                                   -- first person who says it is safe again
  clear_at      timestamptz,
  clear_note    text CHECK (char_length(clear_note) <= 1000),
  closed_by     uuid REFERENCES users(id),                                   -- second person, never the first
  closed_at     timestamptz,
  CHECK (orders_since <= opened_at),
  CHECK (closed_at IS NULL OR (closed_by IS NOT NULL AND clear_by IS NOT NULL AND closed_by <> clear_by))
);
CREATE INDEX safety_incidents_open ON safety_incidents (store_id) WHERE closed_at IS NULL;

CREATE TABLE safety_order_reviews (
  incident_id  uuid NOT NULL REFERENCES safety_incidents(id),
  order_id     uuid NOT NULL REFERENCES orders(id),
  outcome      text NOT NULL CHECK (outcome IN ('CONTACTED','NO_ANSWER','NOT_AFFECTED')),
  note         text CHECK (char_length(note) <= 500),
  reviewed_by  uuid NOT NULL REFERENCES users(id),
  reviewed_at  timestamptz NOT NULL,
  PRIMARY KEY (incident_id, order_id)
);

CREATE FUNCTION store_safety_stopped(p_store uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp
  AS $$ SELECT EXISTS (SELECT 1 FROM safety_incidents i WHERE i.store_id = p_store AND i.closed_at IS NULL) $$;

-- ── Orders: cutlery is asked for, never assumed (Toronto Code ch. 702); the terms the customer agreed to. ──
ALTER TABLE carts ADD COLUMN cutlery boolean NOT NULL DEFAULT false;
ALTER TABLE orders ADD COLUMN cutlery boolean NOT NULL DEFAULT false;
ALTER TABLE checkouts ADD COLUMN terms_version text CHECK (char_length(terms_version) <= 20);
ALTER TABLE orders ADD COLUMN terms_version text CHECK (char_length(terms_version) <= 20);

-- ── Who may read and write ──
DO $$ DECLARE t text; BEGIN
  FOREACH t IN ARRAY ARRAY['service_areas', 'city_aliases', 'store_permits', 'safety_incidents', 'safety_order_reviews'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('CREATE POLICY system_all ON %I TO app_system USING (true) WITH CHECK (true)', t);
    EXECUTE format('REVOKE ALL ON %I FROM PUBLIC', t);
    EXECUTE format('GRANT SELECT, INSERT, UPDATE ON %I TO app_system', t);
  END LOOP;
END $$;
-- A restaurant sees its own permits and hands one in; only staff verify it. Stops go through a service in both cases.
CREATE POLICY own ON store_permits FOR SELECT TO app_rw USING (app_owns_store(store_id));
CREATE POLICY hand_in ON store_permits FOR INSERT TO app_rw
  WITH CHECK (app_owns_store(store_id) AND submitted_by = app_user_id() AND status = 'SUBMITTED' AND reviewed_by IS NULL AND reviewed_at IS NULL);
GRANT SELECT, INSERT ON store_permits TO app_rw;

REVOKE ALL ON FUNCTION city_key_of(text, text), place_open(text, text), store_permit_valid(uuid, text, timestamptz), store_safety_stopped(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION place_key(text), city_key_of(text, text), place_open(text, text), store_permit_valid(uuid, text, timestamptz), store_safety_stopped(uuid) TO app_rw, app_system;
