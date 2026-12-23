-- 0015_checkout_payments: hand-written. Cart → quote → checkout → Stripe authorization (specs/03 §4–§6, 04 §2–§5).
-- Deltas reported for 01 §3.4. The checkout page is a guest surface: it is authorized only by an httpOnly cookie
-- whose HMAC is stored here; two narrow SECURITY DEFINER functions turn that cookie (or the one-time link key)
-- into the cart id the request may act on. Everything else runs under the normal RLS policies of 0009.

-- ── Quotes keep the exact body that was hashed (QUOTE-002) and the platform fee charged on it (04 §3). ──
ALTER TABLE quotes ADD COLUMN body jsonb NOT NULL DEFAULT '{}'::jsonb;
ALTER TABLE quotes ALTER COLUMN body DROP DEFAULT;
ALTER TABLE quotes ADD COLUMN application_fee_cents bigint NOT NULL DEFAULT 0 CHECK (application_fee_cents >= 0);
ALTER TABLE quotes ADD COLUMN service_fee_payer text NOT NULL DEFAULT 'CUSTOMER' CHECK (service_fee_payer IN ('CUSTOMER', 'RESTAURANT', 'NONE'));
CREATE INDEX quotes_cart_revision ON quotes(cart_id, cart_revision, created_at DESC);

-- ── Checkout page session, guest contact (encrypted) and payment pointers. ──
ALTER TABLE checkouts ADD COLUMN page_session_hash bytea;
ALTER TABLE checkouts ADD COLUMN page_session_expires_at timestamptz;
ALTER TABLE checkouts ADD COLUMN contact_email_enc bytea;                 -- AES-256-GCM, key from the secret manager
ALTER TABLE checkouts ADD COLUMN contact_email_hash bytea;                -- HMAC, links the light account later
ALTER TABLE checkouts ADD COLUMN contact_email_masked text CHECK (char_length(contact_email_masked) <= 80);
ALTER TABLE checkouts ADD COLUMN contact_phone_enc bytea;
ALTER TABLE checkouts ADD COLUMN contact_first_name text CHECK (char_length(contact_first_name) <= 40);
ALTER TABLE checkouts ADD COLUMN contact_last_initial text CHECK (char_length(contact_last_initial) <= 2);
ALTER TABLE checkouts ADD COLUMN marketing_opt_in boolean NOT NULL DEFAULT false;   -- CASL: separate, unchecked (CHK-007)
ALTER TABLE checkouts ADD COLUMN marketing_consent_at timestamptz;
ALTER TABLE checkouts ADD COLUMN payment_provider text CHECK (payment_provider IN ('stripe', 'mock'));
ALTER TABLE checkouts ADD COLUMN stripe_payment_intent_id text;
ALTER TABLE checkouts ADD COLUMN payment_started_at timestamptz;
ALTER TABLE checkouts ADD COLUMN last_payment_error text CHECK (char_length(last_payment_error) <= 64);  -- decline code only
CREATE INDEX checkouts_awaiting ON checkouts(payment_started_at) WHERE status = 'AWAITING_PAYMENT';
CREATE INDEX checkouts_open_expiry ON checkouts(expires_at) WHERE status IN ('OPEN', 'AWAITING_PAYMENT');
CREATE INDEX carts_expiry ON carts(expires_at) WHERE status = 'OPEN';

-- ── Connected accounts: which provider, test or live, and when readiness was last read (60 s cache, 04 §2). ──
ALTER TABLE stripe_accounts ADD COLUMN provider text NOT NULL DEFAULT 'stripe' CHECK (provider IN ('stripe', 'mock'));
ALTER TABLE stripe_accounts ADD COLUMN livemode boolean NOT NULL DEFAULT false;
ALTER TABLE stripe_accounts ADD COLUMN readiness_checked_at timestamptz;
ALTER TABLE stripe_accounts ADD COLUMN created_at timestamptz NOT NULL DEFAULT now();

-- ── Link key → page session (03 §5.1). Answers USED only to a caller who holds the right key: no existence oracle. ──
CREATE FUNCTION checkout_open_link(p_checkout uuid, p_key_hash bytea, p_session_hash bytea, p_session_expires timestamptz, p_now timestamptz)
  RETURNS TABLE (outcome text, cart_id uuid) LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp
  AS $$
DECLARE
  r record;
BEGIN
  SELECT c.cart_id AS cart, c.link_token_hash, c.link_token_used_at, c.expires_at, c.status
    INTO r FROM checkouts c WHERE c.id = p_checkout FOR UPDATE;
  IF NOT FOUND OR r.link_token_hash IS DISTINCT FROM p_key_hash THEN
    RETURN QUERY SELECT 'NOT_FOUND'::text, NULL::uuid; RETURN;
  END IF;
  IF r.link_token_used_at IS NOT NULL THEN RETURN QUERY SELECT 'USED'::text, NULL::uuid; RETURN; END IF;
  IF r.expires_at <= p_now OR r.status NOT IN ('OPEN', 'AWAITING_PAYMENT') THEN
    RETURN QUERY SELECT 'EXPIRED'::text, NULL::uuid; RETURN;
  END IF;
  UPDATE checkouts SET link_token_used_at = p_now, page_session_hash = p_session_hash, page_session_expires_at = p_session_expires
   WHERE id = p_checkout;
  RETURN QUERY SELECT 'OPENED'::text, r.cart;
END $$;

-- Cookie → cart id. The API then runs the request as a guest actor scoped to exactly that cart. Each use slides the
-- page session by 30 min, never past the checkout's own expiry plus 15 min (so the page can still show the outcome).
CREATE FUNCTION checkout_session_cart(p_checkout uuid, p_session_hash bytea, p_now timestamptz) RETURNS uuid
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp
  AS $$
DECLARE
  v_cart uuid;
BEGIN
  UPDATE checkouts c
     SET page_session_expires_at = LEAST(GREATEST(c.page_session_expires_at, p_now + interval '30 minutes'), c.expires_at + interval '15 minutes')
   WHERE c.id = p_checkout AND c.page_session_hash = p_session_hash AND c.page_session_expires_at > p_now
  RETURNING c.cart_id INTO v_cart;
  RETURN v_cart;
END $$;

-- A guest cart token → cart id (06 §4). Same idea for agents and the web cart before a checkout exists.
CREATE FUNCTION guest_cart_for_token(p_cart uuid, p_token_hash bytea) RETURNS uuid
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp
  AS $$ SELECT c.id FROM carts c WHERE c.id = p_cart AND c.guest_token_hash = p_token_hash $$;

-- Readiness for the store a cart belongs to, without exposing stripe_accounts rows to customers (QUOTE-004).
CREATE FUNCTION store_payments_account(p_store uuid)
  RETURNS TABLE (account_id text, provider text, card_payments_status text, livemode boolean, readiness_checked_at timestamptz)
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp
  AS $$
    SELECT a.account_id, a.provider, a.card_payments_status, a.livemode, a.readiness_checked_at
      FROM stores s JOIN stripe_accounts a ON a.merchant_id = s.merchant_id
     WHERE s.id = p_store AND s.status IN ('LIVE', 'PAUSED')
  $$;

REVOKE ALL ON FUNCTION checkout_open_link(uuid, bytea, bytea, timestamptz, timestamptz), checkout_session_cart(uuid, bytea, timestamptz),
  guest_cart_for_token(uuid, bytea), store_payments_account(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION checkout_open_link(uuid, bytea, bytea, timestamptz, timestamptz), checkout_session_cart(uuid, bytea, timestamptz),
  guest_cart_for_token(uuid, bytea), store_payments_account(uuid) TO app_rw, app_system;
