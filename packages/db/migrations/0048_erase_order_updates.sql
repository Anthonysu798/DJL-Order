-- 0048 · Deleting an account also forgets the browsers that follow its orders (security review 2026-12-22, PRIV-005).
-- Since 0047 those rows belong to an order, not a person, so 0035 missed them; only the hourly sweep removed them.
-- Same function otherwise; EXECUTE stays with app_system only. Forward-only.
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
