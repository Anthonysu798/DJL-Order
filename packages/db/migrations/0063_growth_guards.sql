-- 0063 · Guards around credits after the security review (tasks/M11-LAUNCH-PLAN.md §4.3 to §4.5, 09 §6.1). Forward-only.

-- 1. Two people for money: a new offer, and an e-Transfer to a restaurant that is written down. One asks, another decides; which roles is
--    core's rule, that it is somebody else is this table's.
CREATE TABLE growth_proposals (
  id            uuid PRIMARY KEY,
  kind          text NOT NULL CHECK (kind IN ('TERMS','PAID_OUT')),
  status        text NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING','APPROVED','REJECTED')),
  terms         jsonb CHECK (jsonb_typeof(terms) = 'object'),                   -- TERMS: the whole offer, checked again when it starts
  terms_seen    uuid REFERENCES growth_terms(id),                             -- TERMS: the offer it replaces
  store_id      uuid REFERENCES stores(id),
  amount_cents  bigint CHECK (amount_cents > 0),
  reference     text CHECK (reference ~ '^[A-Z0-9]{6,40}$'),                   -- PAID_OUT: Interac's own number
  reason        text NOT NULL CHECK (char_length(reason) BETWEEN 1 AND 200),   -- PAID_OUT: the restaurant reads it
  proposed_by   uuid NOT NULL REFERENCES users(id),
  proposed_at   timestamptz NOT NULL,
  decided_by    uuid REFERENCES users(id),
  decided_at    timestamptz,
  CHECK (CASE kind WHEN 'TERMS' THEN terms IS NOT NULL AND terms_seen IS NOT NULL AND store_id IS NULL AND amount_cents IS NULL AND reference IS NULL
    ELSE terms IS NULL AND terms_seen IS NULL AND store_id IS NOT NULL AND amount_cents IS NOT NULL AND reference IS NOT NULL END),
  CHECK ((status = 'PENDING') = (decided_by IS NULL)),
  CHECK (status <> 'APPROVED' OR decided_by <> proposed_by)
);
CREATE UNIQUE INDEX growth_proposals_one_offer ON growth_proposals (kind) WHERE kind = 'TERMS' AND status = 'PENDING';
CREATE UNIQUE INDEX growth_proposals_one_per_store ON growth_proposals (store_id) WHERE status = 'PENDING';
CREATE UNIQUE INDEX growth_proposals_reference ON growth_proposals (reference) WHERE status <> 'REJECTED';  -- one transfer is written down once
ALTER TABLE growth_proposals ENABLE ROW LEVEL SECURITY;
CREATE POLICY system_all ON growth_proposals TO app_system USING (true) WITH CHECK (true);
REVOKE ALL ON growth_proposals FROM PUBLIC;
GRANT SELECT, INSERT, UPDATE ON growth_proposals TO app_system;

-- The same promise where the money is: no offer and no payout without a second person. NOT VALID: rows from before this stay as they are.
ALTER TABLE growth_terms ADD COLUMN approved_by uuid REFERENCES users(id);
ALTER TABLE growth_terms ADD CONSTRAINT growth_terms_two_people CHECK (changed_by IS NULL OR (approved_by IS NOT NULL AND approved_by <> changed_by)) NOT VALID;
ALTER TABLE store_credit_entries ADD COLUMN approved_by uuid REFERENCES users(id);
ALTER TABLE store_credit_entries ADD CONSTRAINT store_credit_entries_two_people
  CHECK (kind <> 'PAID_OUT' OR (approved_by IS NOT NULL AND approved_by <> created_by)) NOT VALID;

-- 2. An invitation: refuse numbers whose kind can't be found out (off until Twilio answers for Canada), and SUPPORT's note for the person who decides.
ALTER TABLE growth_terms ADD COLUMN unknown_phone text NOT NULL DEFAULT 'FLAG' CHECK (unknown_phone IN ('FLAG','REFUSE'));
ALTER TABLE referrals ADD COLUMN prepared_note text CHECK (char_length(prepared_note) BETWEEN 1 AND 200);
ALTER TABLE referrals ADD COLUMN prepared_by uuid REFERENCES users(id);

-- 3. Two accounts that showed the same phone, email or card. Ids only; nobody who shares one with either side decides about an invitation.
CREATE TABLE growth_identity_shares (
  user_id    uuid NOT NULL REFERENCES users(id),
  owner_id   uuid NOT NULL REFERENCES users(id),                               -- who showed it first (growth_identities)
  kind       text NOT NULL CHECK (kind IN ('PHONE','EMAIL','CARD')),
  first_at   timestamptz NOT NULL,
  PRIMARY KEY (user_id, owner_id, kind),
  CHECK (user_id <> owner_id)
);
CREATE INDEX growth_identity_shares_owner ON growth_identity_shares (owner_id);
ALTER TABLE growth_identity_shares ENABLE ROW LEVEL SECURITY;
CREATE POLICY system_all ON growth_identity_shares TO app_system USING (true) WITH CHECK (true);
REVOKE ALL ON growth_identity_shares FROM PUBLIC;
GRANT SELECT, INSERT ON growth_identity_shares TO app_system;

-- 4. A credit that was used before the order that earned it was refunded or disputed. Later credits cover this first; nobody is ever asked
--    for money. What is owed here can't be spent, so the two calls of 0062 leave it out.
ALTER TABLE credit_accounts ADD COLUMN debt_cents int NOT NULL DEFAULT 0 CHECK (debt_cents >= 0);
CREATE OR REPLACE FUNCTION cart_credit_available(p_cart uuid) RETURNS int LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp
  AS $$ SELECT COALESCE((SELECT GREATEST(a.available_cents - a.debt_cents, 0) FROM carts k JOIN users u ON u.id = k.user_id AND u.status = 'ACTIVE' JOIN credit_accounts a ON a.user_id = u.id
         WHERE k.id = p_cart AND (k.user_id = app_user_id() OR k.id = ANY (app_guest_cart_ids()))), 0) $$;
CREATE OR REPLACE FUNCTION reserve_checkout_credit(p_checkout uuid, p_now timestamptz) RETURNS boolean LANGUAGE plpgsql VOLATILE SECURITY DEFINER
  SET search_path = public, pg_temp AS $$
DECLARE
  c record;
  held record;
  have int;
  used_again uuid;
BEGIN
  SELECT ch.id, ch.status, ch.payment_attempt, k.user_id, q.store_id, q.credit_cents INTO c
    FROM checkouts ch JOIN carts k ON k.id = ch.cart_id JOIN quotes q ON q.id = ch.quote_id
   WHERE ch.id = p_checkout AND (k.user_id = app_user_id() OR k.id = ANY (app_guest_cart_ids())) FOR UPDATE OF ch;
  IF NOT FOUND THEN RETURN false; END IF;
  SELECT * INTO held FROM order_credits WHERE checkout_id = c.id FOR UPDATE;
  IF held.status = 'RESERVED' THEN RETURN held.reserved_cents = c.credit_cents AND held.user_id = c.user_id AND held.order_id IS NULL; END IF; -- the same tap again
  IF c.credit_cents = 0 THEN RETURN true; END IF;
  IF c.user_id IS NULL OR c.status <> 'AWAITING_PAYMENT' OR (held.checkout_id IS NOT NULL AND held.status <> 'RELEASED') THEN RETURN false; END IF;
  SELECT a.available_cents - a.debt_cents INTO have FROM credit_accounts a JOIN users u ON u.id = a.user_id AND u.status = 'ACTIVE' WHERE a.user_id = c.user_id FOR UPDATE OF a;
  IF have IS NULL OR have < c.credit_cents THEN RETURN false; END IF;
  -- Money a full refund gave back is used first, so it can come back only once (§4.3).
  SELECT r.checkout_id INTO used_again FROM order_credits r
   WHERE r.user_id = c.user_id AND r.status = 'RETURNED' AND r.spent_cents > COALESCE((
     SELECT sum(CASE WHEN n.status = 'RESERVED' THEN n.reserved_cents ELSE n.spent_cents END) FROM order_credits n
      WHERE n.returned_from = r.checkout_id AND n.status <> 'RELEASED'), 0)
   ORDER BY r.updated_at, r.checkout_id LIMIT 1;
  INSERT INTO credit_entries (user_id, kind, available_delta_cents, reserved_delta_cents, source, source_id, effect_key, created_at)
    VALUES (c.user_id, 'RESERVE', -c.credit_cents, c.credit_cents, 'ORDER', c.id, format('reserve:%s:%s', c.id, c.payment_attempt), p_now);
  INSERT INTO order_credits (checkout_id, user_id, store_id, reserved_cents, returned_from, created_at, updated_at)
    VALUES (c.id, c.user_id, c.store_id, c.credit_cents, used_again, p_now, p_now)
    ON CONFLICT (checkout_id) DO UPDATE SET user_id = EXCLUDED.user_id, store_id = EXCLUDED.store_id, reserved_cents = EXCLUDED.reserved_cents,
      spent_cents = 0, owed_cents = 0, status = 'RESERVED', returned_from = EXCLUDED.returned_from, updated_at = EXCLUDED.updated_at;
  RETURN true;
END $$;

-- 5. Deleting an account: the same function as 0060, with its locks in the order everybody else takes them. EXECUTE stays with app_system.
CREATE OR REPLACE FUNCTION erase_person(p_request uuid, p_now timestamptz) RETURNS uuid LANGUAGE plpgsql VOLATILE SET search_path = public, pg_temp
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
  DELETE FROM push_subscriptions WHERE user_id = who OR order_id IN (SELECT id FROM orders WHERE user_id = who);
  DELETE FROM auth_challenges WHERE user_id = who;

  UPDATE carts SET address_id = NULL, delivery_address_draft_enc = NULL, notes_for_kitchen = NULL WHERE user_id = who;
  UPDATE cart_items SET special_instructions = NULL, for_person = NULL WHERE cart_id IN (SELECT id FROM carts WHERE user_id = who);
  UPDATE delivery_quotes SET address_snapshot_enc = NULL, address_hash = NULL WHERE cart_id IN (SELECT id FROM carts WHERE user_id = who);
  DELETE FROM addresses WHERE user_id = who;

  -- Cards: forgotten here at once, and the person's customer record at Stripe right after (its cards go with it).
  UPDATE payment_methods_saved SET removed_at = p_now, chat_allowed_at = NULL, brand = NULL, last4 = NULL, exp_month = NULL, exp_year = NULL, fingerprint = NULL
   WHERE user_id = who AND removed_at IS NULL;
  DELETE FROM saved_payment_confirmations WHERE user_id = who;
  INSERT INTO outbox (topic, aggregate_id, effect_key, payload, available_at)
    SELECT 'card.forget_customer', who, 'card-forget:' || c.provider_customer_id, jsonb_build_object('user_id', who), p_now
      FROM payment_customers c WHERE c.user_id = who ON CONFLICT (effect_key) DO NOTHING;

  -- Group orders: friends' names go with the organizer's account; the link stops working (0057).
  UPDATE group_members SET name = 'Deleted', removed_at = COALESCE(removed_at, p_now) WHERE cart_id IN (SELECT id FROM carts WHERE user_id = who);
  UPDATE group_carts SET organizer_name = 'Deleted', join_key_hash = NULL, version = version + 1 WHERE cart_id IN (SELECT id FROM carts WHERE user_id = who);

  -- Invitations before the credit account, the order every other writer takes them in (0063): the other way round, paying one
  -- at this moment and this deletion could each wait for the other.
  PERFORM 1 FROM referrals WHERE inviter_id = who OR friend_id = who ORDER BY id FOR UPDATE;
  UPDATE referrals SET status = 'REFUSED', refuse_reason = 'ACCOUNT_DELETED', version = version + 1
   WHERE (inviter_id = who OR friend_id = who) AND status IN ('JOINED', 'ORDERED', 'REVIEW', 'QUEUED');
  PERFORM 1 FROM credit_accounts WHERE user_id = who FOR UPDATE;
  -- Credits end, invitations that were not paid yet end, stamps don't count any more (0058, EC-259). growth_identities
  -- stays: a hash that only answers "was this phone, email or card already used for an invitation".
  INSERT INTO credit_entries (user_id, kind, available_delta_cents, reserved_delta_cents, source, source_id, effect_key, created_at)
    SELECT user_id, 'CANCEL', -available_cents, 0, 'ACCOUNT', p_request, 'erase:' || who, p_now FROM credit_accounts WHERE user_id = who AND available_cents > 0
    ON CONFLICT (effect_key) DO NOTHING;
  UPDATE credit_accounts SET earning_stopped_at = COALESCE(earning_stopped_at, p_now), stop_reason = 'ACCOUNT_DELETED' WHERE user_id = who;
  DELETE FROM referral_codes WHERE user_id = who;
  UPDATE reward_stamps SET status = 'VOID' WHERE user_id = who AND status IN ('WAITING', 'COUNTED');

  UPDATE checkouts SET contact_email_enc = NULL, contact_email_hash = NULL, contact_email_masked = NULL, contact_phone_enc = NULL,
         contact_first_name = NULL, contact_last_initial = NULL, version = version + 1
   WHERE user_id = who OR cart_id IN (SELECT id FROM carts WHERE user_id = who);
  UPDATE orders SET customer_name_for_pickup = 'Deleted', customer_phone_masked = NULL, kitchen_notes = NULL, version = version + 1 WHERE user_id = who;
  -- Every thread: staff notes and messages to the restaurant can name or quote the person too.
  UPDATE support_messages SET body = 'Deleted' WHERE order_id IN (SELECT id FROM orders WHERE user_id = who)
      OR case_id IN (SELECT id FROM support_cases WHERE user_id = who);
  UPDATE support_cases SET description = NULL, resolution = NULL, photo_urls = '{}', version = version + 1
   WHERE user_id = who OR (user_id IS NULL AND order_id IN (SELECT id FROM orders WHERE user_id = who));
  UPDATE reviews SET comment = NULL WHERE user_id = who;

  UPDATE users SET auth_subject = 'deleted|' || id, email = NULL, email_hash = NULL, phone_e164_enc = NULL, phone_hash = NULL,
         display_name = NULL, marketing_opt_in_at = NULL, status = 'DELETED', version = version + 1 WHERE id = who;
  UPDATE data_subject_requests SET status = 'COMPLETED', completed_at = p_now WHERE id = p_request;
  RETURN who;
END $$;
