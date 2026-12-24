-- 0051 · Cards kept for paying from a chat (06 §5.9b, 04 §9). Only references: the card itself lives at Stripe. Forward-only.
-- One Stripe customer per person on the platform account; a card is copied from there to the restaurant for each payment.
CREATE TABLE payment_customers (
  user_id               uuid NOT NULL REFERENCES users(id),
  provider              text NOT NULL CHECK (provider IN ('stripe', 'mock')),
  livemode              boolean NOT NULL,
  provider_customer_id  text NOT NULL UNIQUE CHECK (char_length(provider_customer_id) <= 255),
  created_at            timestamptz NOT NULL,
  PRIMARY KEY (user_id, provider, livemode)
);

CREATE TABLE payment_methods_saved (
  id                    uuid PRIMARY KEY,
  user_id               uuid NOT NULL REFERENCES users(id),
  provider              text NOT NULL CHECK (provider IN ('stripe', 'mock')),
  livemode              boolean NOT NULL,
  provider_customer_id  text NOT NULL REFERENCES payment_customers(provider_customer_id),
  provider_method_id    text NOT NULL UNIQUE CHECK (char_length(provider_method_id) <= 255),
  brand                 text CHECK (char_length(brand) <= 24),
  last4                 text CHECK (last4 ~ '^[0-9]{4}$'),
  exp_month             smallint CHECK (exp_month BETWEEN 1 AND 12),
  exp_year              smallint CHECK (exp_year BETWEEN 2020 AND 2100),
  fingerprint           text CHECK (char_length(fingerprint) <= 64),
  created_at            timestamptz NOT NULL,
  checked_at            timestamptz NOT NULL,                       -- last time the whole card was typed on our page
  chat_allowed_at       timestamptz,                                -- null = may not be used from a chat
  chat_text_version     text CHECK (char_length(chat_text_version) <= 20),
  removed_at            timestamptz,
  CHECK (chat_allowed_at IS NULL OR chat_text_version IS NOT NULL),
  CHECK (removed_at IS NOT NULL OR (brand IS NOT NULL AND last4 IS NOT NULL AND exp_month IS NOT NULL AND exp_year IS NOT NULL)),
  CHECK (removed_at IS NULL OR (chat_allowed_at IS NULL AND brand IS NULL AND last4 IS NULL AND exp_month IS NULL AND exp_year IS NULL AND fingerprint IS NULL))
);
CREATE INDEX payment_methods_saved_user ON payment_methods_saved (user_id) WHERE removed_at IS NULL;

-- What the person was shown when they tapped Pay: one price, one card, one app, one use. Only the code's hash is kept.
CREATE TABLE saved_payment_confirmations (
  id               uuid PRIMARY KEY,
  code_hash        bytea NOT NULL UNIQUE CHECK (octet_length(code_hash) = 32),
  user_id          uuid NOT NULL REFERENCES users(id),
  channel          text NOT NULL CHECK (channel IN ('CHATGPT', 'CLAUDE')),
  cart_id          uuid NOT NULL REFERENCES carts(id),
  quote_id         uuid NOT NULL REFERENCES quotes(id),
  saved_method_id  uuid NOT NULL REFERENCES payment_methods_saved(id),
  amount_cents     int NOT NULL CHECK (amount_cents > 0),
  created_at       timestamptz NOT NULL,
  expires_at       timestamptz NOT NULL,
  used_at          timestamptz,
  CHECK (expires_at > created_at)
);
CREATE INDEX saved_payment_confirmations_quote ON saved_payment_confirmations (quote_id);
CREATE INDEX saved_payment_confirmations_expiry ON saved_payment_confirmations (expires_at);

-- One charge attempt with a saved card. (checkout, payment_attempt) is also what the provider's idempotency key is made of.
CREATE TABLE saved_payment_attempts (
  id                          uuid PRIMARY KEY,
  checkout_id                 uuid NOT NULL REFERENCES checkouts(id),
  payment_attempt             int NOT NULL CHECK (payment_attempt BETWEEN 0 AND 1000),
  user_id                     uuid NOT NULL REFERENCES users(id),
  saved_method_id             uuid NOT NULL REFERENCES payment_methods_saved(id),
  confirmation_id             uuid NOT NULL UNIQUE,                 -- no reference: used codes are swept, attempts stay
  amount_cents                int NOT NULL CHECK (amount_cents > 0),
  status                      text NOT NULL DEFAULT 'QUEUED' CHECK (status IN ('QUEUED', 'SENT', 'AUTHORIZED', 'NEEDS_PAGE', 'DECLINED', 'UNKNOWN')),
  provider_payment_intent_id  text UNIQUE CHECK (char_length(provider_payment_intent_id) <= 255),
  failure_code                text CHECK (char_length(failure_code) <= 80),
  created_at                  timestamptz NOT NULL,
  updated_at                  timestamptz NOT NULL,
  UNIQUE (checkout_id, payment_attempt),
  CHECK (status <> 'AUTHORIZED' OR provider_payment_intent_id IS NOT NULL)
);
CREATE INDEX saved_payment_attempts_user ON saved_payment_attempts (user_id, created_at);

-- A person sees and adds their own rows. The outcome of a payment is written by the worker only.
DO $$ DECLARE t text; BEGIN
  FOREACH t IN ARRAY ARRAY['payment_customers', 'payment_methods_saved', 'saved_payment_confirmations', 'saved_payment_attempts'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('CREATE POLICY system_all ON %I TO app_system USING (true) WITH CHECK (true)', t);
    EXECUTE format('REVOKE ALL ON %I FROM PUBLIC', t);
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON %I TO app_system', t);
    EXECUTE format('GRANT SELECT, INSERT ON %I TO app_rw', t);
  END LOOP;
END $$;
CREATE POLICY own ON payment_customers TO app_rw USING (user_id = app_user_id()) WITH CHECK (user_id = app_user_id());
CREATE POLICY own ON payment_methods_saved TO app_rw USING (user_id = app_user_id())
  WITH CHECK (user_id = app_user_id() AND EXISTS (SELECT 1 FROM payment_customers c WHERE c.provider_customer_id = payment_methods_saved.provider_customer_id AND c.user_id = app_user_id()));
CREATE POLICY own ON saved_payment_confirmations TO app_rw USING (user_id = app_user_id())
  WITH CHECK (user_id = app_user_id() AND EXISTS (SELECT 1 FROM payment_methods_saved m WHERE m.id = saved_method_id AND m.user_id = app_user_id())
    AND EXISTS (SELECT 1 FROM carts k WHERE k.id = cart_id AND k.user_id = app_user_id()));
CREATE POLICY own ON saved_payment_attempts TO app_rw USING (user_id = app_user_id())
  WITH CHECK (user_id = app_user_id() AND status = 'QUEUED' AND provider_payment_intent_id IS NULL
    AND EXISTS (SELECT 1 FROM payment_methods_saved m WHERE m.id = saved_method_id AND m.user_id = app_user_id())
    AND EXISTS (SELECT 1 FROM checkouts c JOIN carts k ON k.id = c.cart_id WHERE c.id = checkout_id AND k.user_id = app_user_id()));
GRANT UPDATE (brand, last4, exp_month, exp_year, fingerprint, checked_at, chat_allowed_at, chat_text_version, removed_at) ON payment_methods_saved TO app_rw;
GRANT UPDATE (used_at) ON saved_payment_confirmations TO app_rw;

-- Deleting an account also deletes its saved cards (PRIV-005). Same function as 0048 otherwise; EXECUTE stays with app_system.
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
