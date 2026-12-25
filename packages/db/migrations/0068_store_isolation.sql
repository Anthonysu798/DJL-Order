-- 0068 · Red team of December 2026 (docs/security/redteam-2026-12-integrations.md, RT-021, RT-032). Forward-only.
-- Until now the database kept merchants apart, and only the application kept one merchant's stores and roles apart. One
-- forgotten check would have crossed stores or made a staff member an owner. The same rules now hold here as well.
-- 1. A member limited to some stores of a merchant reaches only those rows.
-- 2. Team, payout account and business rows are written by the role that may, read from merchant_members itself.
-- 3. A store's status moves only the ways a restaurant may move it; reviewers and the worker are app_system.
-- 4. A session's age, kind and person can't be changed after it was opened, and app_rw opens no staff-console session.

-- ── 1. Stores ──
-- app.limited_merchant_ids: merchants of which the caller has only the stores in app.store_ids. Not listed = all stores.
CREATE FUNCTION app_reaches_store(p_merchant uuid, p_store uuid) RETURNS boolean LANGUAGE sql STABLE
  AS $$ SELECT p_merchant = ANY (app_merchant_ids())
    AND (p_merchant <> ALL (coalesce(string_to_array(nullif(current_setting('app.limited_merchant_ids', true), ''), ',')::uuid[], '{}'))
      OR p_store = ANY (coalesce(string_to_array(nullif(current_setting('app.store_ids', true), ''), ',')::uuid[], '{}'))) $$;

CREATE OR REPLACE FUNCTION app_owns_store(p_store uuid) RETURNS boolean LANGUAGE sql STABLE
  AS $$ SELECT EXISTS (SELECT 1 FROM stores s WHERE s.id = p_store AND app_reaches_store(s.merchant_id, s.id)) $$;

DROP POLICY own ON stores;
CREATE POLICY own ON stores TO app_rw USING (app_reaches_store(merchant_id, id)) WITH CHECK (app_reaches_store(merchant_id, id));
DROP POLICY party ON orders;
CREATE POLICY party ON orders TO app_rw
  USING (user_id = app_user_id() OR app_reaches_store(merchant_id, store_id) OR cart_id = ANY (app_guest_cart_ids()))
  WITH CHECK (user_id = app_user_id() OR app_reaches_store(merchant_id, store_id) OR cart_id = ANY (app_guest_cart_ids()));

-- ── 2. Roles ──
-- The caller's own membership row is the authority. A store tablet carries its manager's user id but acts as STAFF.
CREATE FUNCTION app_team_role(p_merchant uuid) RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp
  AS $$ SELECT CASE WHEN current_setting('app.role', true) = 'STAFF' THEN 'STAFF' ELSE m.role END
          FROM merchant_members m
         WHERE m.merchant_id = p_merchant AND m.user_id = app_user_id() AND m.revoked_at IS NULL AND p_merchant = ANY (app_merchant_ids()) $$;
CREATE FUNCTION app_merchant_has_team(p_merchant uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp
  AS $$ SELECT EXISTS (SELECT 1 FROM merchant_members m WHERE m.merchant_id = p_merchant) $$;
REVOKE ALL ON FUNCTION app_team_role(uuid), app_merchant_has_team(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app_team_role(uuid), app_merchant_has_team(uuid) TO app_rw, app_system;

DROP POLICY own ON merchants;
CREATE POLICY own_read ON merchants FOR SELECT TO app_rw USING (id = ANY (app_merchant_ids()));
CREATE POLICY start ON merchants FOR INSERT TO app_rw WITH CHECK (id = ANY (app_merchant_ids()) AND status = 'ONBOARDING');
CREATE POLICY owner_write ON merchants FOR UPDATE TO app_rw USING (app_team_role(id) = 'OWNER') WITH CHECK (app_team_role(id) = 'OWNER');

DROP POLICY own ON merchant_members;
CREATE POLICY own_read ON merchant_members FOR SELECT TO app_rw USING (merchant_id = ANY (app_merchant_ids()));
-- A new business has no team yet: the person opening it becomes its first owner. Everyone later comes in by invite (0014).
CREATE POLICY first_owner ON merchant_members FOR INSERT TO app_rw
  WITH CHECK (merchant_id = ANY (app_merchant_ids()) AND user_id = app_user_id() AND role = 'OWNER' AND NOT app_merchant_has_team(merchant_id));
CREATE POLICY owner_write ON merchant_members FOR UPDATE TO app_rw USING (app_team_role(merchant_id) = 'OWNER') WITH CHECK (app_team_role(merchant_id) = 'OWNER');

DROP POLICY own ON merchant_invites;
CREATE POLICY own_read ON merchant_invites FOR SELECT TO app_rw USING (merchant_id = ANY (app_merchant_ids()));
-- Nobody gives away a store they don't have: a member limited to some stores names them, and only those.
CREATE FUNCTION app_may_grant(p_merchant uuid, p_stores uuid[]) RETURNS boolean LANGUAGE sql STABLE
  AS $$ SELECT CASE WHEN p_stores IS NULL THEN app_reaches_store(p_merchant, NULL)
    ELSE NOT EXISTS (SELECT 1 FROM unnest(p_stores) AS g(id) WHERE NOT app_owns_store(g.id)) END $$;
CREATE POLICY invite ON merchant_invites FOR INSERT TO app_rw
  WITH CHECK (app_team_role(merchant_id) = 'OWNER' OR (app_team_role(merchant_id) = 'MANAGER' AND role = 'STAFF' AND app_may_grant(merchant_id, store_ids)));
-- A manager may end an invite (a newer one for the same address replaces it), never turn one into more.
CREATE POLICY withdraw ON merchant_invites FOR UPDATE TO app_rw USING (app_team_role(merchant_id) IN ('OWNER', 'MANAGER'))
  WITH CHECK (app_team_role(merchant_id) = 'OWNER' OR (app_team_role(merchant_id) = 'MANAGER' AND ((role = 'STAFF' AND app_may_grant(merchant_id, store_ids)) OR revoked_at IS NOT NULL)));

DROP POLICY own ON stripe_accounts;
CREATE POLICY own_read ON stripe_accounts FOR SELECT TO app_rw USING (merchant_id = ANY (app_merchant_ids()));
CREATE POLICY owner_insert ON stripe_accounts FOR INSERT TO app_rw WITH CHECK (app_team_role(merchant_id) = 'OWNER');
CREATE POLICY owner_write ON stripe_accounts FOR UPDATE TO app_rw USING (app_team_role(merchant_id) = 'OWNER') WITH CHECK (app_team_role(merchant_id) = 'OWNER');
-- Which account the money goes to is written once. Changing it is work for app_system.
REVOKE UPDATE ON stripe_accounts FROM app_rw;
GRANT UPDATE (card_payments_status, requirements_due, readiness_checked_at, updated_at) ON stripe_accounts TO app_rw;

-- Nothing in the api deletes these: they end by a status or a date.
REVOKE DELETE ON merchants, merchant_members, stripe_accounts, stores, orders, deliveries, disputes FROM app_rw;

-- ── 3. Store status ──
CREATE FUNCTION stores_guard_status() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NOT pg_has_role(current_user, 'app_rw', 'MEMBER') OR pg_has_role(current_user, 'app_system', 'MEMBER') THEN RETURN NEW; END IF;
  IF TG_OP = 'INSERT' THEN
    IF NEW.status <> 'DRAFT' THEN RAISE EXCEPTION 'a new store starts as a draft' USING ERRCODE = '42501'; END IF;
    RETURN NEW;
  END IF;
  IF NEW.merchant_id IS DISTINCT FROM OLD.merchant_id THEN RAISE EXCEPTION 'a store stays with its business' USING ERRCODE = '42501'; END IF;
  -- Relabelling a pause made by us, the bank or the till would be the first half of lifting it.
  IF OLD.status = 'PAUSED' AND OLD.pause_reason IS DISTINCT FROM NEW.pause_reason AND coalesce(OLD.pause_reason, '') NOT IN ('MANUAL', 'MISSED_ORDERS') THEN
    RAISE EXCEPTION 'a restaurant cannot change a pause made for %', OLD.pause_reason USING ERRCODE = '42501';
  END IF;
  IF NEW.status IS DISTINCT FROM OLD.status AND NOT (
       (OLD.status = 'DRAFT' AND NEW.status = 'READY_FOR_REVIEW')
    OR (OLD.status = 'LIVE' AND NEW.status = 'PAUSED')
    OR (OLD.status = 'PAUSED' AND NEW.status = 'LIVE' AND OLD.pause_reason IN ('MANUAL', 'MISSED_ORDERS'))) THEN
    RAISE EXCEPTION 'a restaurant cannot move a store from % to %', OLD.status, NEW.status USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER stores_guard_status BEFORE INSERT OR UPDATE ON stores FOR EACH ROW EXECUTE FUNCTION stores_guard_status();

-- ── 4. Sessions ──
REVOKE UPDATE ON web_sessions FROM app_rw;
GRANT UPDATE (last_seen_at, expires_at, revoked_at) ON web_sessions TO app_rw;
DROP POLICY start ON web_sessions;
CREATE POLICY start ON web_sessions FOR INSERT TO app_rw WITH CHECK (user_id = app_user_id() AND kind <> 'ADMIN');

-- ── 5. Reads by function that asked only for the merchant ──
CREATE OR REPLACE FUNCTION store_support_messages(p_order uuid)
  RETURNS TABLE (id uuid, body text, sent_at timestamptz)
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp
  AS $$
    SELECT m.id, m.body, m.created_at FROM support_messages m JOIN orders o ON o.id = m.order_id
     WHERE m.order_id = p_order AND m.thread = 'RESTAURANT' AND app_reaches_store(o.merchant_id, o.store_id)
     ORDER BY m.created_at DESC LIMIT 20
  $$;
CREATE OR REPLACE FUNCTION order_outcome_chosen(p_order uuid) RETURNS boolean
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp
  AS $$
    SELECT EXISTS (
      SELECT 1 FROM orders o JOIN outbox b ON b.aggregate_id = o.id
       WHERE o.id = p_order AND app_reaches_store(o.merchant_id, o.store_id)
         AND b.topic IN ('order.cancel_approved', 'order.pickup_instead') AND b.status <> 'DONE')
  $$;
-- A driver's link now also names the store, so the page runs with that one store's rows instead of the whole merchant's.
DROP FUNCTION public.driver_link(bytea, timestamptz);
CREATE FUNCTION public.driver_link(p_token_hash bytea, p_now timestamptz)
  RETURNS TABLE (delivery_id uuid, order_id uuid, merchant_id uuid, store_id uuid)
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp
  AS $$
    SELECT d.id, d.order_id, o.merchant_id, o.store_id FROM public.deliveries d JOIN public.orders o ON o.id = d.order_id
     WHERE d.driver_token_hash = p_token_hash AND d.driver_token_expires_at > p_now AND d.provider = 'MERCHANT'
  $$;
REVOKE ALL ON FUNCTION public.driver_link(bytea, timestamptz) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.driver_link(bytea, timestamptz) TO app_rw, app_system;
-- A courier account's id is part of its webhook address: not for callers asking about a store that isn't open yet.
-- The worker and the staff console set no actor and read every store, one in review included.
CREATE OR REPLACE FUNCTION store_couriers(p_store uuid) RETURNS TABLE (account_id uuid, provider text, livemode boolean)
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp
  AS $$ SELECT c.id, c.provider, c.livemode FROM courier_accounts c JOIN stores s ON s.id = c.store_id
         WHERE c.store_id = p_store AND c.status = 'ACTIVE' AND (s.status NOT IN ('DRAFT', 'READY_FOR_REVIEW')
           OR coalesce(current_setting('app.actor_kind', true), '') = '' OR app_reaches_store(s.merchant_id, s.id))
        ORDER BY CASE c.provider WHEN 'UBER_DIRECT' THEN 1 WHEN 'DOORDASH_DRIVE' THEN 2 ELSE 3 END $$;

-- ── 6. What a request may queue, record and sign ──
-- The worker acts on these rows as app_system, so a topic nobody listed here is refused. Money, couriers and tickets are
-- queued only for an order of a store the caller reaches. The customer of an order may end it before the restaurant's yes,
-- and after it only where the app offers that: no courier came (0038).
-- Notices, cases, cards and invites are tied to a row of the caller's own in the same way; their payload names that same row.
-- Open to all are only a line to staff and a provider's event, about which the worker asks the provider first.
CREATE FUNCTION app_may_queue(p_topic text, p_aggregate uuid, p_payload jsonb) RETURNS boolean LANGUAGE sql STABLE
  AS $$ SELECT coalesce(p_payload->>'order_id', p_aggregate::text) = p_aggregate::text AND CASE
      WHEN p_topic IN ('payment.capture', 'payment.refund', 'delivery.create', 'pos.submit', 'driver.notify') THEN
        EXISTS (SELECT 1 FROM orders o WHERE o.id = p_aggregate AND app_reaches_store(o.merchant_id, o.store_id))
      WHEN p_topic = 'payment.void' THEN NOT p_payload ? 'checkout_id'
        AND EXISTS (SELECT 1 FROM orders o WHERE o.id = p_aggregate AND (app_reaches_store(o.merchant_id, o.store_id) OR o.accepted_at IS NULL))
      WHEN p_topic = 'order.cancel_approved' THEN
        EXISTS (SELECT 1 FROM orders o WHERE o.id = p_aggregate AND app_reaches_store(o.merchant_id, o.store_id) AND p_payload->>'by_kind' = 'MERCHANT')
        OR (p_payload->>'by_kind' = 'CUSTOMER' AND p_payload->>'why' = 'DELIVERY_UNAVAILABLE' AND order_without_courier(p_aggregate))
      WHEN p_topic = 'order.pickup_instead' THEN order_without_courier(p_aggregate)
      WHEN p_topic IN ('notify.send', 'support.case') THEN app_order_visible(p_aggregate)
      WHEN p_topic = 'merchant.notify' THEN
        CASE WHEN p_payload ? 'store_id' THEN p_payload->>'store_id' = p_aggregate::text AND app_owns_store(p_aggregate) ELSE app_order_visible(p_aggregate) END
      WHEN p_topic = 'team.invite' THEN p_payload->>'invite_id' = p_aggregate::text AND EXISTS (SELECT 1 FROM merchant_invites i WHERE i.id = p_aggregate)
      WHEN p_topic IN ('account.passkey_added', 'card.tidy') THEN p_payload->>'user_id' = app_user_id()::text
      WHEN p_topic IN ('card.detach', 'account.card_notice') THEN
        p_payload->>'saved_method_id' = p_aggregate::text AND EXISTS (SELECT 1 FROM payment_methods_saved m WHERE m.id = p_aggregate AND m.user_id = app_user_id())
      WHEN p_topic = 'payment.saved_charge' THEN
        EXISTS (SELECT 1 FROM saved_payment_attempts a WHERE a.checkout_id = p_aggregate AND a.id::text = p_payload->>'attempt_id' AND a.user_id = app_user_id())
      WHEN p_topic IN ('admin.alert', 'webhook.process', 'webhook.conflict_check') THEN true
      ELSE false END $$;
CREATE POLICY own_orders ON outbox AS RESTRICTIVE FOR INSERT TO app_rw WITH CHECK (app_may_queue(topic, aggregate_id, payload));
-- Stripe and Square are asked again before anything changes, so their rows may come from the request role. Deliverect's
-- message is the news itself and a courier's is recorded with its account's keys: both are written as app_system.
CREATE POLICY asked_again ON inbound_webhooks AS RESTRICTIVE FOR INSERT TO app_rw WITH CHECK (provider IN ('stripe', 'stripe_v2', 'square', 'mock'));
CREATE POLICY not_staff ON audit_log AS RESTRICTIVE FOR INSERT TO app_rw WITH CHECK (actor_kind <> 'ADMIN');
