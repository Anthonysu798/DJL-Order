-- 0016 · Checkout payment attempts (specs/03 CHK-003, specs/04 §4). Hand-written, forward-only.
--
-- checkouts.version is the optimistic-lock counter (0010 version_bump_guard): every update bumps it, including a decline
-- note or a page-session slide. The provider idempotency key must change only when a *new payment attempt* starts
-- (re-bound quote, definitive session failure), so it gets its own counter: `cs:{checkout_id}:{payment_attempt}`.
-- The two session functions from 0015 are replaced so their updates bump version as the guard requires.

ALTER TABLE checkouts ADD COLUMN payment_attempt int NOT NULL DEFAULT 0 CHECK (payment_attempt BETWEEN 0 AND 1000);

CREATE OR REPLACE FUNCTION checkout_open_link(p_checkout uuid, p_key_hash bytea, p_session_hash bytea, p_session_expires timestamptz, p_now timestamptz)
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
  UPDATE checkouts SET link_token_used_at = p_now, page_session_hash = p_session_hash, page_session_expires_at = p_session_expires,
         version = version + 1
   WHERE id = p_checkout;
  RETURN QUERY SELECT 'OPENED'::text, r.cart;
END $$;

-- Slides only when less than 25 minutes remain, so ordinary page requests do not write on every call.
CREATE OR REPLACE FUNCTION checkout_session_cart(p_checkout uuid, p_session_hash bytea, p_now timestamptz) RETURNS uuid
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp
  AS $$
DECLARE
  v_cart uuid;
  v_expires timestamptz;
  v_checkout_expires timestamptz;
BEGIN
  SELECT c.cart_id, c.page_session_expires_at, c.expires_at INTO v_cart, v_expires, v_checkout_expires
    FROM checkouts c WHERE c.id = p_checkout AND c.page_session_hash = p_session_hash AND c.page_session_expires_at > p_now;
  IF NOT FOUND THEN RETURN NULL; END IF;
  IF v_expires < p_now + interval '25 minutes' THEN
    UPDATE checkouts c
       SET page_session_expires_at = LEAST(GREATEST(c.page_session_expires_at, p_now + interval '30 minutes'), c.expires_at + interval '15 minutes'),
           version = c.version + 1
     WHERE c.id = p_checkout AND c.page_session_hash = p_session_hash;
  END IF;
  RETURN v_cart;
END $$;

REVOKE ALL ON FUNCTION checkout_open_link(uuid, bytea, bytea, timestamptz, timestamptz), checkout_session_cart(uuid, bytea, timestamptz) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION checkout_open_link(uuid, bytea, bytea, timestamptz, timestamptz), checkout_session_cart(uuid, bytea, timestamptz)
  TO app_rw, app_system;
