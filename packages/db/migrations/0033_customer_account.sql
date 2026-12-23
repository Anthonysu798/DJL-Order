-- Customer account pieces: guest cart claim (CART-012, EC-033), a checkout opened on a second device (EC-061), a default
-- address (07 UX-008), and what a receipt needs (04 §3.1).

-- ── CART-012: a guest cart becomes the signed-in person's ──
ALTER TABLE carts ADD COLUMN claimed_at timestamptz;

-- After a claim the old token opens nothing but the finished order, for 24 h; the API's order lookup is the only reader.
DROP FUNCTION guest_cart_for_token(uuid, bytea);
CREATE FUNCTION guest_cart_for_token(p_cart uuid, p_token_hash bytea, p_now timestamptz) RETURNS uuid
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp
  AS $$
    SELECT c.id FROM carts c
     WHERE c.id = p_cart AND c.guest_token_hash = p_token_hash
       AND (c.claimed_at IS NULL OR (c.status = 'CONVERTED' AND c.claimed_at > p_now - interval '24 hours'))
  $$;

-- The person is always the session's own user, never an argument. Whoever holds the token and is signed in takes the cart;
-- their other open cart at that store ends (CART-002) and at most three stores stay open (CART-003). Test accounts never
-- take a real cart: they may only order from test restaurants (ADM-012).
CREATE FUNCTION claim_guest_cart(p_cart uuid, p_token_hash bytea, p_now timestamptz) RETURNS boolean
  LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public, pg_temp
  AS $$
DECLARE
  v_user uuid := app_user_id();
  v_store uuid;
BEGIN
  IF v_user IS NULL THEN RETURN false; END IF;
  -- One claim at a time per person, so two tabs can't leave two open carts for one store.
  PERFORM 1 FROM users u WHERE u.id = v_user AND u.status = 'ACTIVE' AND NOT u.review_mode FOR UPDATE;
  IF NOT FOUND THEN RETURN false; END IF;
  SELECT c.store_id INTO v_store FROM carts c
   WHERE c.id = p_cart AND c.guest_token_hash = p_token_hash AND c.user_id IS NULL AND c.claimed_at IS NULL
     AND c.status IN ('OPEN', 'LOCKED') AND c.expires_at > p_now
     FOR UPDATE;
  IF NOT FOUND THEN RETURN false; END IF;
  UPDATE carts SET status = 'ABANDONED', updated_at = p_now
   WHERE user_id = v_user AND status = 'OPEN' AND store_id = v_store AND id <> p_cart;
  UPDATE carts SET status = 'ABANDONED', updated_at = p_now
   WHERE id IN (SELECT id FROM carts WHERE user_id = v_user AND status = 'OPEN' ORDER BY updated_at DESC OFFSET 2);
  UPDATE carts SET user_id = v_user, claimed_at = p_now, updated_at = p_now, expires_at = p_now + interval '7 days' WHERE id = p_cart;
  RETURN true;
END $$;

-- ── EC-061: the link was opened somewhere else. The person the order belongs to may continue here after signing in. ──
-- No key needed: a session is the stronger proof. "Belongs to" = the cart is theirs, or the checkout's email is theirs.
CREATE FUNCTION checkout_resume(p_checkout uuid, p_session_hash bytea, p_session_expires timestamptz, p_now timestamptz) RETURNS uuid
  LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public, pg_temp
  AS $$
DECLARE
  v_cart uuid;
BEGIN
  IF app_user_id() IS NULL THEN RETURN NULL; END IF;
  SELECT c.cart_id INTO v_cart
    FROM checkouts c JOIN carts k ON k.id = c.cart_id JOIN users u ON u.id = app_user_id() AND u.status = 'ACTIVE'
   WHERE c.id = p_checkout AND c.status IN ('OPEN', 'AWAITING_PAYMENT') AND c.expires_at > p_now
     AND (k.user_id = u.id OR (k.user_id IS NULL AND c.contact_email_hash = u.email_hash))
     FOR UPDATE OF c;
  IF NOT FOUND THEN RETURN NULL; END IF;
  UPDATE checkouts SET link_token_used_at = COALESCE(link_token_used_at, p_now), page_session_hash = p_session_hash,
         page_session_expires_at = p_session_expires, version = version + 1
   WHERE id = p_checkout;
  RETURN v_cart;
END $$;

-- ── Default address ──
ALTER TABLE addresses ADD COLUMN is_default boolean NOT NULL DEFAULT false;
CREATE UNIQUE INDEX addresses_one_default ON addresses (user_id) WHERE is_default AND archived_at IS NULL;

-- ── Receipt ──
-- Set only when the restaurant accepted with changes: the quote's own tax rows no longer add up to what was charged.
ALTER TABLE orders ADD COLUMN tax_breakdown jsonb;

-- The seller on the receipt is the restaurant (04 §3.1): its legal name and tax numbers, only for someone who may see the order.
CREATE FUNCTION order_seller(p_order uuid)
  RETURNS TABLE (legal_name text, gst_hst_number text, qst_number text, store_name text, address text, city text, province text, postal_code text)
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp
  AS $$
    SELECT m.legal_name, m.gst_hst_number, m.qst_number, s.name, s.address_line1, s.city, s.province, s.postal_code
      FROM orders o JOIN merchants m ON m.id = o.merchant_id JOIN stores s ON s.id = o.store_id
     WHERE o.id = p_order AND (o.user_id = app_user_id() OR o.cart_id = ANY (app_guest_cart_ids()))
  $$;

REVOKE ALL ON FUNCTION guest_cart_for_token(uuid, bytea, timestamptz), claim_guest_cart(uuid, bytea, timestamptz),
  checkout_resume(uuid, bytea, timestamptz, timestamptz), order_seller(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION guest_cart_for_token(uuid, bytea, timestamptz), claim_guest_cart(uuid, bytea, timestamptz),
  checkout_resume(uuid, bytea, timestamptz, timestamptz), order_seller(uuid) TO app_rw, app_system;
