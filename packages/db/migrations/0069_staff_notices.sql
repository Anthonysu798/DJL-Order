-- 0069_staff_notices: hand-written. 09 §17: the console's bell is a stored inbox.
-- A notice says that something happened and where to look: a kind, the id of the thing, when. It is addressed to
-- staff roles or to one person. It holds no name, no address and no words anybody typed: what the bell shows beside it
-- (a store's name, an order's code) is looked up when the list is read. Who has read what is kept per person.
-- Notices are never changed; the worker deletes them after 30 days (sweep_staff_notices), and their read marks go with them.
-- Forward-only.

CREATE TABLE staff_notices (
  id          uuid PRIMARY KEY,
  kind        text NOT NULL CHECK (kind IN ('STORE_SUBMITTED','EXCEPTION_OPENED','CASE_OPENED','CASE_REPLIED','SWITCH_ON','SWITCH_OFF',
                'STAFF_GRANTED','STAFF_ROLE_CHANGED','STAFF_REVOKED','ROLE_YOURS','FEE_PROPOSED')),
  roles       text[] NOT NULL DEFAULT '{}' CHECK (roles <@ ARRAY['SUPPORT','OPS','FINANCE','ADMIN']),  -- every role that gets it
  user_id     uuid REFERENCES users(id) ON DELETE CASCADE,                   -- or the one person it is for
  target_id   uuid,                                                          -- the store, exception, support case, fee proposal or member of staff
  target_key  text CHECK (target_key ~ '^[A-Za-z0-9_.]{1,60}$'),             -- one of our own names: a switch's key, a role
  actor_id    uuid REFERENCES users(id) ON DELETE SET NULL,                  -- the member of staff who did it; it never counts as unread for them
  event_key   text NOT NULL UNIQUE CHECK (event_key ~ '^[A-Za-z0-9_.:-]{1,120}$'), -- one notice per event, however often its writer runs
  created_at  timestamptz NOT NULL CHECK (created_at = date_trunc('milliseconds', created_at)), -- the list pages by this, as JSON carries it
  CHECK ((user_id IS NULL) <> (roles = '{}')),
  CHECK (target_id IS NOT NULL OR target_key IS NOT NULL)
);
CREATE INDEX staff_notices_newest ON staff_notices (created_at DESC, id DESC);
CREATE INDEX staff_notices_person ON staff_notices (user_id) WHERE user_id IS NOT NULL;

CREATE TABLE staff_notice_reads (
  notice_id   uuid NOT NULL REFERENCES staff_notices(id) ON DELETE CASCADE,
  user_id     uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  read_at     timestamptz NOT NULL,
  PRIMARY KEY (notice_id, user_id)
);
CREATE INDEX staff_notice_reads_person ON staff_notice_reads (user_id);

-- ── Row-level security ──
-- Admin services reach every other table as app_system with no questions asked. Not these two: a transaction says who is
-- reading (app.user_id, set by core/staffNotices), and the role is read from platform_roles here, not taken from the
-- caller. No person, a person without a role, or a role that was taken away: no rows.
CREATE FUNCTION app_staff_role() RETURNS text LANGUAGE sql STABLE SET search_path = public, pg_temp
  AS $$ SELECT role FROM platform_roles WHERE user_id = app_user_id() AND revoked_at IS NULL $$;
REVOKE ALL ON FUNCTION app_staff_role() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app_staff_role() TO app_system;

ALTER TABLE staff_notices ENABLE ROW LEVEL SECURITY;
ALTER TABLE staff_notice_reads ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON staff_notices, staff_notice_reads FROM PUBLIC;

-- Reading: what is addressed to my role, or to me while I have one. Writing: the use case that made the event adds its
-- notice in the same transaction; nobody updates one, and only the sweep below deletes.
CREATE POLICY addressed ON staff_notices FOR SELECT TO app_system
  USING ((SELECT app_staff_role()) = ANY (roles) OR (user_id = (SELECT app_user_id()) AND (SELECT app_staff_role()) IS NOT NULL));
CREATE POLICY announce ON staff_notices FOR INSERT TO app_system WITH CHECK (true);
GRANT SELECT, INSERT ON staff_notices TO app_system;

-- A restaurant owner submits their store in their own transaction (onboarding/submitForReview). They may say exactly
-- that, about a store of theirs, to the roles that review stores, and read nothing back.
CREATE POLICY own_store_submitted ON staff_notices FOR INSERT TO app_rw
  WITH CHECK (kind = 'STORE_SUBMITTED' AND roles = ARRAY['OPS','ADMIN'] AND user_id IS NULL AND actor_id IS NULL AND target_key IS NULL
    AND app_owns_store(target_id));
GRANT INSERT ON staff_notices TO app_rw;

-- Read marks: my own while I have a role, and only on a notice I can see.
CREATE POLICY own ON staff_notice_reads TO app_system
  USING (user_id = (SELECT app_user_id()) AND (SELECT app_staff_role()) IS NOT NULL)
  WITH CHECK (user_id = (SELECT app_user_id()) AND EXISTS (SELECT 1 FROM staff_notices n WHERE n.id = notice_id));
GRANT SELECT, INSERT ON staff_notice_reads TO app_system;

-- Retention (09 §17): the worker has no person to speak for, so it can't see a single notice. It deletes through this
-- function, which runs as the tables' owner; read marks follow by the foreign key.
CREATE FUNCTION sweep_staff_notices(p_before timestamptz) RETURNS integer LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path = public, pg_temp
  AS $$ WITH gone AS (DELETE FROM staff_notices WHERE created_at < p_before RETURNING 1) SELECT count(*)::int FROM gone $$;
REVOKE ALL ON FUNCTION sweep_staff_notices(timestamptz) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION sweep_staff_notices(timestamptz) TO app_system;
