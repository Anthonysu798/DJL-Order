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

-- ── 3a. Orders ──
-- What the rules below trust (is it over, was it accepted, what does it cost) isn't the request role's to write freely. A
-- customer may only call off an order nobody accepted yet. The restaurant answers it, may leave dishes out while it does, and
-- moves the food on; ending an accepted order, refunds' outcomes and what the payment company said are the worker's.
CREATE FUNCTION orders_guard_request() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  v_ours boolean;
  v_done CONSTANT text[] := ARRAY['REJECTED', 'EXPIRED', 'CANCELED', 'COMPLETED', 'DELIVERED'];
BEGIN
  IF NOT pg_has_role(current_user, 'app_rw', 'MEMBER') OR pg_has_role(current_user, 'app_system', 'MEMBER') THEN RETURN NEW; END IF;
  v_ours := app_reaches_store(OLD.merchant_id, OLD.store_id);
  IF NEW.merchant_id IS DISTINCT FROM OLD.merchant_id THEN RAISE EXCEPTION 'an order stays with its restaurant' USING ERRCODE = '42501'; END IF;
  -- The customer: calling it off, and nothing beside that. (What the restaurant may write at all is granted below, by column.)
  IF NOT v_ours AND to_jsonb(NEW) - '{fulfillment_status,canceled_at,cancel_reason,version}'::text[] IS DISTINCT FROM to_jsonb(OLD) - '{fulfillment_status,canceled_at,cancel_reason,version}'::text[] THEN
    RAISE EXCEPTION 'a customer changes nothing on an order but calling it off' USING ERRCODE = '42501';
  END IF;
  IF NEW.fulfillment_status IS DISTINCT FROM OLD.fulfillment_status AND NOT (CASE
      WHEN OLD.fulfillment_status = 'PLACED' THEN NEW.fulfillment_status = 'CANCELED' OR (v_ours AND NEW.fulfillment_status IN ('ACCEPTED', 'REJECTED'))
      ELSE v_ours AND OLD.fulfillment_status <> ALL (v_done) AND NEW.fulfillment_status NOT IN ('PLACED', 'ACCEPTED', 'REJECTED', 'EXPIRED', 'CANCELED') END) THEN
    RAISE EXCEPTION 'this order cannot go from % to % here', OLD.fulfillment_status, NEW.fulfillment_status USING ERRCODE = '42501';
  END IF;
  IF (NEW.accepted_at IS DISTINCT FROM OLD.accepted_at) <> (OLD.fulfillment_status = 'PLACED' AND NEW.fulfillment_status = 'ACCEPTED') THEN
    RAISE EXCEPTION 'accepted_at belongs to accepting' USING ERRCODE = '42501';
  END IF;
  IF (NEW.subtotal_cents, NEW.tax_cents, NEW.total_cents, NEW.discount_cents, NEW.credit_cents, NEW.tax_breakdown)
       IS DISTINCT FROM (OLD.subtotal_cents, OLD.tax_cents, OLD.total_cents, OLD.discount_cents, OLD.credit_cents, OLD.tax_breakdown)
     AND NOT (v_ours AND OLD.fulfillment_status = 'PLACED' AND NEW.fulfillment_status = 'PLACED' AND NEW.total_cents < OLD.total_cents AND NEW.subtotal_cents < OLD.subtotal_cents
       AND NEW.tax_cents <= OLD.tax_cents AND NEW.credit_cents <= OLD.credit_cents) THEN
    RAISE EXCEPTION 'a price only goes down, while the restaurant answers the order' USING ERRCODE = '42501';
  END IF;
  IF NEW.payment_status IS DISTINCT FROM OLD.payment_status AND NOT (v_ours AND OLD.payment_status = 'AUTHORIZED' AND NEW.payment_status = 'CAPTURE_PENDING' AND NEW.accepted_at IS NOT NULL) THEN
    RAISE EXCEPTION 'the payment company decides this' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER orders_guard_request BEFORE UPDATE ON orders FOR EACH ROW EXECUTE FUNCTION orders_guard_request();
-- By column, so a new one is closed until somebody opens it here. Orders are made by the worker when the money is held.
-- (merchant_id is in the list so that trying it meets the row rules and the trigger; no value but its own passes.)
REVOKE INSERT, UPDATE ON orders FROM app_rw;
GRANT UPDATE (merchant_id, fulfillment_status, payment_status, refund_status, pos_status, subtotal_cents, tax_cents, discount_cents, total_cents, credit_cents, tax_breakdown,
  accepted_at, ready_at, picked_up_at, delivered_at, completed_at, canceled_at, promised_ready_at, promised_dropoff_at, prep_adjustments, cancel_reason, reject_reason_detail,
  delivery_mode, dropoff_code, dropoff_code_failures, pickup_code_failures, pickup_code_locked_until, version) ON orders TO app_rw;

-- ── 3b. Payments, disputes, deliveries ──
-- A payment moves on the request path once: held → to be charged, when the restaurant that reaches the order has accepted it.
-- What was charged or given back is written by the worker, from the payment company's answer.
REVOKE INSERT, UPDATE ON payments FROM app_rw;
GRANT UPDATE (status, version) ON payments TO app_rw;
CREATE FUNCTION payments_guard_request() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NOT pg_has_role(current_user, 'app_rw', 'MEMBER') OR pg_has_role(current_user, 'app_system', 'MEMBER') THEN RETURN NEW; END IF;
  IF NEW.status IS DISTINCT FROM OLD.status AND NOT (OLD.status = 'AUTHORIZED' AND NEW.status = 'CAPTURE_PENDING'
     AND EXISTS (SELECT 1 FROM orders o WHERE o.id = NEW.order_id AND o.accepted_at IS NOT NULL AND app_reaches_store(o.merchant_id, o.store_id))) THEN
    RAISE EXCEPTION 'the payment company decides this' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER payments_guard_request BEFORE UPDATE ON payments FOR EACH ROW EXECUTE FUNCTION payments_guard_request();
REVOKE INSERT, UPDATE ON disputes FROM app_rw;
REVOKE INSERT ON order_items FROM app_rw;
-- A customer sees their delivery. The restaurant sends its own driver; a courier company is asked by the worker.
CREATE POLICY own_driver ON deliveries AS RESTRICTIVE FOR INSERT TO app_rw
  WITH CHECK (provider = 'MERCHANT' AND EXISTS (SELECT 1 FROM orders o WHERE o.id = order_id AND app_reaches_store(o.merchant_id, o.store_id)));
CREATE POLICY restaurant_moves ON deliveries AS RESTRICTIVE FOR UPDATE TO app_rw
  USING (EXISTS (SELECT 1 FROM orders o WHERE o.id = order_id AND app_reaches_store(o.merchant_id, o.store_id)));
-- Whose courier it is, what it costs and who pays are fixed when it is made, or the worker's. (price_rise_cents: "book it anyway".)
REVOKE UPDATE ON deliveries FROM app_rw;
GRANT UPDATE (status, driver_id, courier_first_name, driver_token_hash, driver_token_expires_at, assigned_at, picked_up_at, delivered_at, proof, failure_reason, price_rise_cents, version) ON deliveries TO app_rw;

-- ── 3c. The records beside them ──
-- They are read as evidence (a dispute, a refund, "was it sent to the till"), so the customer can't write the restaurant's part.
CREATE POLICY own_driver ON delivery_events AS RESTRICTIVE FOR INSERT TO app_rw WITH CHECK (EXISTS (
  SELECT 1 FROM deliveries d JOIN orders o ON o.id = d.order_id WHERE d.id = delivery_id AND d.provider = 'MERCHANT' AND app_reaches_store(o.merchant_id, o.store_id)));
CREATE POLICY own_words ON order_events AS RESTRICTIVE FOR INSERT TO app_rw WITH CHECK (EXISTS (
  SELECT 1 FROM orders o WHERE o.id = order_id AND (app_reaches_store(o.merchant_id, o.store_id)
    OR (actor_kind = 'CUSTOMER' AND type IN ('order.canceled', 'order.cancel_requested', 'order.no_courier_choice')))));
CREATE POLICY while_answering ON order_item_removals AS RESTRICTIVE FOR INSERT TO app_rw WITH CHECK (EXISTS (
  SELECT 1 FROM orders o JOIN order_items i ON i.order_id = o.id WHERE o.id = order_item_removals.order_id AND i.id = order_item_removals.order_item_id
    AND o.fulfillment_status = 'PLACED' AND app_reaches_store(o.merchant_id, o.store_id)));
-- A refund and a dispute name an order and a payment. That the two belong together is a key, not a check somebody has to
-- remember: otherwise a refund on one's own order could give back another restaurant's money.
ALTER TABLE payments ADD CONSTRAINT payments_id_order_uq UNIQUE (id, order_id);
-- (Both columns are NOT NULL, so the pair also proves that the payment exists: the old key on payment_id alone goes.)
ALTER TABLE refunds DROP CONSTRAINT refunds_payment_id_fkey, ADD CONSTRAINT refunds_payment_of_order_fk FOREIGN KEY (payment_id, order_id) REFERENCES payments (id, order_id);
ALTER TABLE disputes DROP CONSTRAINT disputes_payment_id_fkey, ADD CONSTRAINT disputes_payment_of_order_fk FOREIGN KEY (payment_id, order_id) REFERENCES payments (id, order_id);
-- 08 §2: refunds are for a MANAGER or the OWNER (how much a manager may give back is asked in core, over the whole order).
CREATE POLICY not_staff ON refunds AS RESTRICTIVE FOR INSERT TO app_rw WITH CHECK (status IN ('REQUESTED', 'APPROVED') AND EXISTS (
  SELECT 1 FROM orders o WHERE o.id = order_id AND app_reaches_store(o.merchant_id, o.store_id) AND app_team_role(o.merchant_id) IN ('OWNER', 'MANAGER')));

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
-- The worker acts as app_system on the ids a row carries. So for every topic this says three things: whose row it may be about
-- (the aggregate), that each id in the payload belongs to that same row, and which fields there may be at all. A topic or a
-- field that isn't listed is refused, so a new one is a decision made here and never a gap.
CREATE FUNCTION app_my_store_order(p_order uuid) RETURNS boolean LANGUAGE sql STABLE
  AS $$ SELECT EXISTS (SELECT 1 FROM orders o WHERE o.id = p_order AND app_reaches_store(o.merchant_id, o.store_id)) $$;
-- A guest may report a problem but not read the case back, so this looks for them. It only says whether the two belong together.
CREATE FUNCTION app_case_of_order(p_case text, p_order uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp
  AS $$ SELECT EXISTS (SELECT 1 FROM support_cases c WHERE c.order_id = p_order AND c.id::text = p_case) $$;
REVOKE ALL ON FUNCTION app_case_of_order(text, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app_case_of_order(text, uuid) TO app_rw, app_system;

CREATE FUNCTION app_may_queue(p_topic text, p_aggregate uuid, p_payload jsonb) RETURNS boolean LANGUAGE sql STABLE
  AS $$ SELECT CASE p_topic
      -- The restaurant's own order.
      WHEN 'payment.capture' THEN app_my_store_order(p_aggregate) AND p_payload->>'order_id' = p_aggregate::text AND p_payload - '{order_id,amount_cents,application_fee_cents}'::text[] = '{}'
        -- Accepted without some dishes: the order's new total, with the fee it was priced with. Never a number of the caller's own.
        AND EXISTS (SELECT 1 FROM orders o JOIN payments p ON p.order_id = o.id WHERE o.id = p_aggregate AND o.accepted_at IS NOT NULL
          AND (NOT p_payload ? 'amount_cents' OR p_payload->'amount_cents' = to_jsonb(o.total_cents)) AND (NOT p_payload ? 'application_fee_cents' OR p_payload->'application_fee_cents' = to_jsonb(p.application_fee_cents)))
      WHEN 'delivery.create' THEN app_my_store_order(p_aggregate) AND p_payload->>'order_id' = p_aggregate::text AND p_payload - '{order_id,attempt,agreed_cents}'::text[] = '{}'
      WHEN 'pos.submit' THEN app_my_store_order(p_aggregate) AND p_payload = jsonb_build_object('order_id', p_aggregate)
      WHEN 'payment.refund' THEN app_my_store_order(p_aggregate) AND p_payload - 'refund_id' = '{}'
        AND EXISTS (SELECT 1 FROM refunds r WHERE r.order_id = p_aggregate AND r.id::text = p_payload->>'refund_id')
      WHEN 'driver.notify' THEN app_my_store_order(p_aggregate) AND p_payload - '{kind,delivery_id,assignment_id,driver_id}'::text[] = '{}'
        AND EXISTS (SELECT 1 FROM deliveries d WHERE d.order_id = p_aggregate AND d.id::text = p_payload->>'delivery_id')
      -- Ending an order. The hold goes only once the order is over, in the same transaction: queued earlier, it could run after
      -- the restaurant's yes and leave the food unpaid. After that yes a customer ends it only when no courier came (0038).
      WHEN 'payment.void' THEN p_payload->>'order_id' = p_aggregate::text AND p_payload - '{order_id,reason}'::text[] = '{}'
        AND EXISTS (SELECT 1 FROM orders o WHERE o.id = p_aggregate AND o.fulfillment_status IN ('REJECTED', 'EXPIRED', 'CANCELED')
          AND (app_reaches_store(o.merchant_id, o.store_id) OR o.accepted_at IS NULL))
      WHEN 'order.cancel_approved' THEN p_payload->>'order_id' = p_aggregate::text AND p_payload - '{order_id,why,by_kind,by_id}'::text[] = '{}'
        AND CASE p_payload->>'by_kind' WHEN 'MERCHANT' THEN p_payload->>'by_id' = app_user_id()::text
            AND EXISTS (SELECT 1 FROM orders o WHERE o.id = p_aggregate AND app_reaches_store(o.merchant_id, o.store_id) AND app_team_role(o.merchant_id) IN ('OWNER', 'MANAGER'))
            AND p_payload->>'why' IN ('CUSTOMER_REQUEST', 'ITEM_UNAVAILABLE', 'STORE_CLOSED', 'OTHER')
          WHEN 'CUSTOMER' THEN p_payload->>'why' = 'DELIVERY_UNAVAILABLE' AND p_payload->>'by_id' IS NULL AND order_without_courier(p_aggregate) ELSE false END
      WHEN 'order.pickup_instead' THEN p_payload = jsonb_build_object('order_id', p_aggregate) AND order_without_courier(p_aggregate)
      -- Messages and reports about an order the caller sees, or a store they have.
      WHEN 'notify.send' THEN app_order_visible(p_aggregate) AND p_payload->>'order_id' = p_aggregate::text AND p_payload - '{order_id,audience,template}'::text[] = '{}'
      WHEN 'merchant.notify' THEN CASE WHEN p_payload ? 'store_id'
        THEN app_owns_store(p_aggregate) AND p_payload->>'store_id' = p_aggregate::text AND p_payload - '{store_id,template,channel}'::text[] = '{}'
        ELSE app_order_visible(p_aggregate) AND p_payload->>'order_id' = p_aggregate::text AND p_payload - '{order_id,template,channel}'::text[] = '{}' END
      WHEN 'support.case' THEN app_order_visible(p_aggregate) AND app_case_of_order(p_payload->>'case_id', p_aggregate) AND p_payload - '{case_id,message_id}'::text[] = '{}'
      -- The caller's own invite, passkeys and cards.
      WHEN 'team.invite' THEN p_payload = jsonb_build_object('invite_id', p_aggregate) AND EXISTS (SELECT 1 FROM merchant_invites i WHERE i.id = p_aggregate)
      WHEN 'account.passkey_added' THEN p_payload = jsonb_build_object('user_id', app_user_id())
      WHEN 'card.tidy' THEN p_payload = jsonb_build_object('user_id', app_user_id())
      WHEN 'card.detach' THEN p_payload = jsonb_build_object('saved_method_id', p_aggregate)
        AND EXISTS (SELECT 1 FROM payment_methods_saved m WHERE m.id = p_aggregate AND m.user_id = app_user_id())
      WHEN 'account.card_notice' THEN p_payload->>'saved_method_id' = p_aggregate::text AND p_payload - '{saved_method_id,template}'::text[] = '{}'
        AND EXISTS (SELECT 1 FROM payment_methods_saved m WHERE m.id = p_aggregate AND m.user_id = app_user_id())
      WHEN 'payment.saved_charge' THEN p_payload - 'attempt_id' = '{}'
        AND EXISTS (SELECT 1 FROM saved_payment_attempts a WHERE a.checkout_id = p_aggregate AND a.id::text = p_payload->>'attempt_id' AND a.user_id = app_user_id())
      -- A line to staff in fixed words, and a provider's event, about which the worker asks the provider first.
      -- The email shows key and scope, so they are an id of the caller's own and a date or two sums, never text.
      WHEN 'admin.alert' THEN p_payload->>'key' = p_aggregate::text AND p_payload - '{template,key,scope}'::text[] = '{}' AND CASE p_payload->>'template'
          WHEN 'admin.deletion' THEN p_payload->>'scope' ~ '^\d{4}-\d{2}-\d{2}$' AND EXISTS (SELECT 1 FROM data_subject_requests r WHERE r.id = p_aggregate AND r.user_id = app_user_id())
          WHEN 'admin.pricing' THEN p_payload->>'scope' ~ '^-?\d{1,12} / -?\d{1,12}$' AND EXISTS (SELECT 1 FROM checkouts c WHERE c.id = p_aggregate)
          ELSE false END
      WHEN 'webhook.process' THEN true
      WHEN 'webhook.conflict_check' THEN true
      ELSE false END $$;
CREATE POLICY own_orders ON outbox AS RESTRICTIVE FOR INSERT TO app_rw WITH CHECK (app_may_queue(topic, aggregate_id, payload));
-- Stripe and Square are asked again before anything changes, so their rows may come from the request role. Deliverect's
-- message is the news itself and a courier's is recorded with its account's keys: both are written as app_system.
CREATE POLICY asked_again ON inbound_webhooks AS RESTRICTIVE FOR INSERT TO app_rw WITH CHECK (provider IN ('stripe', 'stripe_v2', 'square', 'mock'));
CREATE POLICY not_staff ON audit_log AS RESTRICTIVE FOR INSERT TO app_rw WITH CHECK (actor_kind <> 'ADMIN');

-- ── 7. Rights nobody uses on the request path ──
-- 0009 gave every verb on every table and left the rest to row rules. These are written by the worker, the staff console or a
-- migration only, so the request role keeps reading them and nothing more.
REVOKE INSERT, UPDATE, DELETE ON agent_clients, capabilities, delivery_price_bands, fee_policies, srm_certified_pos, pos_connections, external_mappings,
  notifications, order_exceptions, reviews FROM app_rw;
-- What happened stays as it was written.
REVOKE UPDATE, DELETE ON delivery_events FROM app_rw;
REVOKE DELETE ON support_cases, checkouts, carts, data_subject_requests, users FROM app_rw;
