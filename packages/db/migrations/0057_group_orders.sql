-- 0057 · Group orders (CART-015, tasks/M11-LAUNCH-PLAN.md §4.2). One person starts and pays; friends join by a link and
-- change only their own lines. Friends never hold the cart's own token, so no policy lets them near the checkout,
-- the order, the address or the payment: everything they do goes through one service. Forward-only.
CREATE TABLE group_carts (
  cart_id           uuid PRIMARY KEY REFERENCES carts(id),
  join_key_hash     bytea UNIQUE CHECK (octet_length(join_key_hash) = 32),   -- NULL = the link is switched off
  organizer_name    text NOT NULL CHECK (char_length(organizer_name) BETWEEN 1 AND 40),
  limit_cents       int CHECK (limit_cents BETWEEN 100 AND 50000),           -- per person, food before tax
  closes_at         timestamptz NOT NULL,
  closed_at         timestamptz,                                             -- the organizer stopped choosing
  created_at        timestamptz NOT NULL,
  version           int NOT NULL DEFAULT 0,
  CHECK (closes_at > created_at AND closes_at <= created_at + interval '6 hours')
);
CREATE TABLE group_members (
  id           uuid PRIMARY KEY,
  cart_id      uuid NOT NULL REFERENCES group_carts(cart_id),
  name         text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 40),
  token_hash   bytea NOT NULL UNIQUE CHECK (octet_length(token_hash) = 32),
  joined_at    timestamptz NOT NULL,
  done_at      timestamptz,                                                  -- "I'm done choosing"
  removed_at   timestamptz
);
CREATE UNIQUE INDEX group_members_name ON group_members (cart_id, lower(name)) WHERE removed_at IS NULL;
ALTER TABLE cart_items ADD COLUMN group_member_id uuid REFERENCES group_members(id); -- NULL = the organizer's own line
CREATE INDEX cart_items_group_member ON cart_items (group_member_id) WHERE group_member_id IS NOT NULL;

CREATE FUNCTION group_members_limit() RETURNS trigger LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
BEGIN
  PERFORM 1 FROM group_carts WHERE cart_id = NEW.cart_id FOR UPDATE;          -- two people joining at once are counted one after the other
  IF (SELECT count(*) FROM group_members WHERE cart_id = NEW.cart_id AND removed_at IS NULL) >= 19 THEN
    RAISE EXCEPTION 'group is full' USING ERRCODE = '23514', CONSTRAINT = 'group_members_full';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER group_members_limit BEFORE INSERT ON group_members FOR EACH ROW EXECUTE FUNCTION group_members_limit();

DO $$ DECLARE t text; BEGIN
  FOREACH t IN ARRAY ARRAY['group_carts', 'group_members'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('CREATE POLICY system_all ON %I TO app_system USING (true) WITH CHECK (true)', t);
    EXECUTE format('REVOKE ALL ON %I FROM PUBLIC', t);
    EXECUTE format('GRANT SELECT, INSERT, UPDATE ON %I TO app_system', t);
  END LOOP;
END $$;

-- The organizer holds the cart itself, so the same rule as cart_items lets them start and change its group, from the web
-- or a chat (the chat server has no app_system login). Friends stay without any policy; their key hashes are never readable.
CREATE POLICY via_cart ON group_carts TO app_rw USING (app_cart_visible(cart_id)) WITH CHECK (app_cart_visible(cart_id));
CREATE POLICY via_cart_read ON group_members FOR SELECT TO app_rw USING (app_cart_visible(cart_id));
CREATE POLICY via_cart_remove ON group_members FOR UPDATE TO app_rw USING (app_cart_visible(cart_id)) WITH CHECK (app_cart_visible(cart_id));
GRANT SELECT, INSERT ON group_carts TO app_rw;
-- created_at too: a signed-in person keeps one open cart per restaurant for days, and starting again resets the group's row.
GRANT UPDATE (join_key_hash, organizer_name, limit_cents, closes_at, closed_at, created_at, version) ON group_carts TO app_rw;
GRANT SELECT (id, cart_id, name, joined_at, done_at, removed_at), UPDATE (removed_at) ON group_members TO app_rw;
