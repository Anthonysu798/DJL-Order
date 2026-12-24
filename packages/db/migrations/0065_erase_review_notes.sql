-- 0065 · Deleting an account also forgets what staff wrote down about its invitations (0063 `referrals.prepared_note`, PRIV-005).
-- 0063 only closed the ones still open; a paid, refused or reversed one kept its note. The rest of the function is as in 0063.
-- Forward-only.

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
  -- What staff wrote about either of them goes too, whatever became of the invitation (PRIV-005).
  UPDATE referrals SET prepared_note = NULL WHERE (inviter_id = who OR friend_id = who) AND prepared_note IS NOT NULL;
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

-- Accounts deleted before this ran.
UPDATE referrals SET prepared_note = NULL
 WHERE prepared_note IS NOT NULL AND EXISTS (SELECT 1 FROM users u WHERE u.id IN (inviter_id, friend_id) AND u.status = 'DELETED');
