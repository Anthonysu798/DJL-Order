-- Staff tools: fee changes with a second person and notice (09 §6, ADM-011, EC-042), support conversations (09 §5),
-- a food-safety suspension (EC-165), and erasing an account once its last order is a week old (EC-200, PRIV-005).

-- ── Fee changes ──
-- A proposal becomes a fee_policies row only when someone other than its author approves it.
CREATE TABLE fee_policy_proposals (
  id                   uuid PRIMARY KEY,
  store_id             uuid REFERENCES stores(id), -- NULL = every store without its own terms
  payer                text NOT NULL CHECK (payer IN ('CUSTOMER', 'MERCHANT', 'NONE')),
  amount_cents         bigint NOT NULL CHECK (amount_cents BETWEEN 0 AND 500),
  effective_from       timestamptz NOT NULL,
  effective_to         timestamptz,
  reason               text NOT NULL CHECK (char_length(reason) BETWEEN 10 AND 500),
  status               text NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'APPROVED', 'REJECTED')),
  proposed_by          uuid NOT NULL REFERENCES users(id),
  merchant_notified_at timestamptz,
  decided_by           uuid REFERENCES users(id),
  decided_at           timestamptz,
  policy_id            uuid REFERENCES fee_policies(id),
  created_at           timestamptz NOT NULL DEFAULT now(),
  CHECK (payer <> 'NONE' OR amount_cents = 0),
  CHECK (effective_to IS NULL OR effective_to > effective_from),
  CHECK (status <> 'APPROVED' OR (decided_by IS NOT NULL AND decided_by <> proposed_by AND policy_id IS NOT NULL))
);
CREATE UNIQUE INDEX fee_policy_proposals_one_pending ON fee_policy_proposals (COALESCE(store_id, '00000000-0000-0000-0000-000000000000'::uuid)) WHERE status = 'PENDING';
CREATE INDEX fee_policy_proposals_recent ON fee_policy_proposals (created_at DESC);
ALTER TABLE fee_policy_proposals ENABLE ROW LEVEL SECURITY;
ALTER TABLE fee_policy_proposals FORCE ROW LEVEL SECURITY;
CREATE POLICY system_all ON fee_policy_proposals TO app_system USING (true) WITH CHECK (true);
GRANT SELECT, INSERT, UPDATE ON fee_policy_proposals TO app_system;

-- What a restaurant may know about a coming change: only once it was told, never who asked for it or why.
CREATE FUNCTION store_fee_notice(p_store uuid, p_now timestamptz)
  RETURNS TABLE (payer text, amount_cents bigint, effective_from timestamptz, effective_to timestamptz)
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp
  AS $$
    SELECT p.payer, p.amount_cents, p.effective_from, p.effective_to
      FROM fee_policy_proposals p
     WHERE app_owns_store(p_store) AND p.merchant_notified_at IS NOT NULL AND p.status IN ('PENDING', 'APPROVED') AND p.effective_from > p_now
       AND (p.store_id = p_store OR (p.store_id IS NULL AND NOT EXISTS (
             SELECT 1 FROM fee_policies f WHERE f.store_id = p_store AND f.effective_from <= p.effective_from
                AND (f.effective_to IS NULL OR f.effective_to > p.effective_from))))
     ORDER BY p.effective_from LIMIT 1
  $$;

-- ── Support conversations ──
-- CUSTOMER: between staff and the person who ordered. RESTAURANT: from staff to the store. INTERNAL: notes for colleagues.
CREATE TABLE support_messages (
  id         uuid PRIMARY KEY,
  case_id    uuid NOT NULL REFERENCES support_cases(id),
  order_id   uuid REFERENCES orders(id),
  thread     text NOT NULL CHECK (thread IN ('CUSTOMER', 'RESTAURANT', 'INTERNAL')),
  author     text NOT NULL CHECK (author IN ('CUSTOMER', 'STAFF')),
  author_id  uuid,
  body       text NOT NULL CHECK (char_length(body) BETWEEN 1 AND 2000),
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (author <> 'CUSTOMER' OR thread = 'CUSTOMER')
);
CREATE INDEX support_messages_case ON support_messages (case_id, created_at);
CREATE INDEX support_messages_order ON support_messages (order_id, created_at);
ALTER TABLE support_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE support_messages FORCE ROW LEVEL SECURITY;
CREATE POLICY system_all ON support_messages TO app_system USING (true) WITH CHECK (true);
GRANT SELECT, INSERT, UPDATE ON support_messages TO app_system;

-- The two read models outside staff tools go through functions, so neither side can reach the other's thread or a note.
-- A driver's safety report is about the customer: it never shows in the customer's list.
CREATE FUNCTION order_support_thread(p_order uuid)
  RETURNS TABLE (case_id uuid, category text, status text, opened_at timestamptz, description text, message_id uuid, author text, body text, sent_at timestamptz)
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp
  AS $$
    SELECT c.id, c.category, c.status, c.created_at, c.description, m.id, m.author, m.body, m.created_at
      FROM orders o JOIN support_cases c ON c.order_id = o.id AND c.category <> 'SAFETY'
      LEFT JOIN support_messages m ON m.case_id = c.id AND m.thread = 'CUSTOMER'
     WHERE o.id = p_order AND ((o.user_id = app_user_id() AND (c.user_id = app_user_id() OR c.user_id IS NULL)) OR o.cart_id = ANY (app_guest_cart_ids()))
     ORDER BY c.created_at, c.id, m.created_at, m.id LIMIT 500
  $$;

CREATE FUNCTION order_support_reply(p_id uuid, p_order uuid, p_case uuid, p_body text, p_now timestamptz) RETURNS boolean
  LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public, pg_temp
  AS $$
BEGIN
  PERFORM 1 FROM order_support_thread(p_order) t WHERE t.case_id = p_case AND t.status <> 'CLOSED';
  IF NOT FOUND THEN RETURN false; END IF;
  INSERT INTO support_messages (id, case_id, order_id, thread, author, author_id, body, created_at)
    VALUES (p_id, p_case, p_order, 'CUSTOMER', 'CUSTOMER', app_user_id(), p_body, p_now);
  RETURN true;
END $$;

CREATE FUNCTION store_support_messages(p_order uuid)
  RETURNS TABLE (id uuid, body text, sent_at timestamptz)
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp
  AS $$
    SELECT m.id, m.body, m.created_at FROM support_messages m JOIN orders o ON o.id = m.order_id
     WHERE m.order_id = p_order AND m.thread = 'RESTAURANT' AND o.merchant_id = ANY (app_merchant_ids())
     ORDER BY m.created_at DESC LIMIT 20
  $$;

-- ── EC-165 ──
ALTER TABLE stores DROP CONSTRAINT stores_pause_reason_ck;
ALTER TABLE stores ADD CONSTRAINT stores_pause_reason_ck CHECK (pause_reason IS NULL OR pause_reason IN
  ('MANUAL', 'MISSED_ORDERS', 'POS_DISCONNECTED', 'POS_STALE', 'ROUTE_SWITCH', 'PAYMENTS_RESTRICTED', 'ADMIN', 'FOOD_SAFETY'));

-- ── Erasing an account ──
ALTER TABLE data_subject_requests ADD COLUMN farewell_at timestamptz; -- the "it is being deleted" email was queued
CREATE INDEX data_subject_requests_open ON data_subject_requests (kind, due_at) WHERE status NOT IN ('COMPLETED', 'REJECTED');

-- NULL = it can go now; otherwise the reason it can't yet. EC-200: a week after the last order ended.
CREATE FUNCTION erase_blocker(p_user uuid, p_now timestamptz) RETURNS text LANGUAGE sql STABLE SET search_path = public, pg_temp
  AS $$
    SELECT CASE
      WHEN EXISTS (SELECT 1 FROM merchant_members WHERE user_id = p_user AND revoked_at IS NULL)
        OR EXISTS (SELECT 1 FROM platform_roles WHERE user_id = p_user AND revoked_at IS NULL) THEN 'HAS_ROLE'
      WHEN EXISTS (SELECT 1 FROM orders WHERE user_id = p_user AND fulfillment_status NOT IN ('COMPLETED', 'CANCELED', 'REJECTED', 'EXPIRED')) THEN 'ACTIVE_ORDER'
      WHEN EXISTS (SELECT 1 FROM orders WHERE user_id = p_user
                    AND GREATEST(placed_at, completed_at, canceled_at, delivered_at, picked_up_at) > p_now - interval '7 days') THEN 'RECENT_ORDER'
      WHEN EXISTS (SELECT 1 FROM support_cases WHERE user_id = p_user AND status NOT IN ('RESOLVED', 'CLOSED'))
        OR EXISTS (SELECT 1 FROM refunds r JOIN orders o ON o.id = r.order_id WHERE o.user_id = p_user AND r.status IN ('REQUESTED', 'APPROVED', 'SUBMITTED', 'UNKNOWN'))
        OR EXISTS (SELECT 1 FROM order_exceptions x JOIN orders o ON o.id = x.order_id WHERE o.user_id = p_user AND x.status <> 'RESOLVED') THEN 'UNSETTLED'
    END
  $$;

-- Orders, payments and tax records stay; they point at a user without details. Refuses rather than doing half.
CREATE FUNCTION erase_person(p_request uuid, p_now timestamptz) RETURNS uuid LANGUAGE plpgsql VOLATILE SET search_path = public, pg_temp
  AS $$
DECLARE
  who uuid;
  blocker text;
BEGIN
  SELECT user_id INTO who FROM data_subject_requests
   WHERE id = p_request AND kind = 'DELETION' AND status IN ('RECEIVED', 'VERIFIED', 'IN_PROGRESS') FOR UPDATE;
  IF who IS NULL THEN RAISE EXCEPTION 'no open deletion request' USING ERRCODE = 'P0002'; END IF;
  PERFORM 1 FROM users WHERE id = who FOR UPDATE;
  blocker := erase_blocker(who, p_now);
  IF blocker IS NOT NULL THEN RAISE EXCEPTION 'not yet: %', blocker USING ERRCODE = '55000'; END IF;

  UPDATE web_sessions SET revoked_at = p_now WHERE user_id = who AND revoked_at IS NULL;
  UPDATE user_agent_grants SET revoked_at = p_now WHERE user_id = who AND revoked_at IS NULL;
  DELETE FROM push_subscriptions WHERE user_id = who;
  DELETE FROM auth_challenges WHERE user_id = who;

  UPDATE carts SET address_id = NULL, delivery_address_draft_enc = NULL, notes_for_kitchen = NULL WHERE user_id = who;
  UPDATE cart_items SET special_instructions = NULL, for_person = NULL WHERE cart_id IN (SELECT id FROM carts WHERE user_id = who);
  UPDATE delivery_quotes SET address_snapshot_enc = NULL, address_hash = NULL WHERE cart_id IN (SELECT id FROM carts WHERE user_id = who);
  DELETE FROM addresses WHERE user_id = who;

  UPDATE checkouts SET contact_email_enc = NULL, contact_email_hash = NULL, contact_email_masked = NULL, contact_phone_enc = NULL,
         contact_first_name = NULL, contact_last_initial = NULL, version = version + 1
   WHERE user_id = who OR cart_id IN (SELECT id FROM carts WHERE user_id = who);
  UPDATE orders SET customer_name_for_pickup = 'Deleted', customer_phone_masked = NULL, kitchen_notes = NULL, version = version + 1 WHERE user_id = who;
  UPDATE support_messages SET body = 'Deleted' WHERE thread = 'CUSTOMER' AND order_id IN (SELECT id FROM orders WHERE user_id = who);
  UPDATE support_cases SET description = NULL, photo_urls = '{}', version = version + 1
   WHERE user_id = who OR (user_id IS NULL AND order_id IN (SELECT id FROM orders WHERE user_id = who));
  UPDATE reviews SET comment = NULL WHERE user_id = who;

  UPDATE users SET auth_subject = 'deleted|' || id, email = NULL, email_hash = NULL, phone_e164_enc = NULL, phone_hash = NULL,
         display_name = NULL, marketing_opt_in_at = NULL, status = 'DELETED', version = version + 1 WHERE id = who;
  UPDATE data_subject_requests SET status = 'COMPLETED', completed_at = p_now WHERE id = p_request;
  RETURN who;
END $$;

-- ── Audit viewer: newest first, by action or target ──
CREATE INDEX audit_log_recent ON audit_log (id DESC) WHERE actor_kind = 'ADMIN';
CREATE INDEX audit_log_target ON audit_log (target_kind, target_id, id DESC);

REVOKE ALL ON FUNCTION store_fee_notice(uuid, timestamptz), order_support_thread(uuid), order_support_reply(uuid, uuid, uuid, text, timestamptz),
  store_support_messages(uuid), erase_blocker(uuid, timestamptz), erase_person(uuid, timestamptz) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION store_fee_notice(uuid, timestamptz), order_support_thread(uuid), order_support_reply(uuid, uuid, uuid, text, timestamptz),
  store_support_messages(uuid) TO app_rw, app_system;
GRANT EXECUTE ON FUNCTION erase_blocker(uuid, timestamptz), erase_person(uuid, timestamptz) TO app_system;
