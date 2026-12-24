-- 0064 · Signing in never ends a running group order (CART-012, CART-015). claim_guest_cart (0033) gave up the person's
-- other open cart at that restaurant, also when friends were choosing in it: they read "not ordered" and their dishes were
-- gone. Now the cart with the group stays. The guest's cart then stays the guest's own, opened by its token as before, and
-- moves to the account on the first request after the group is over. Same rights as before. Forward-only.

-- A group lasts six hours in all (0057); a closed one still waits to be paid. Reads under the caller's own rights: app_rw
-- learns it for its own carts only.
CREATE FUNCTION cart_runs_group(p_cart uuid, p_now timestamptz) RETURNS boolean LANGUAGE sql STABLE SET search_path = public, pg_temp
  AS $$ SELECT EXISTS (SELECT 1 FROM group_carts g WHERE g.cart_id = p_cart AND g.created_at > p_now - interval '6 hours') $$;
REVOKE ALL ON FUNCTION cart_runs_group(uuid, timestamptz) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION cart_runs_group(uuid, timestamptz) TO app_rw, app_system;

CREATE OR REPLACE FUNCTION claim_guest_cart(p_cart uuid, p_token_hash bytea, p_now timestamptz) RETURNS boolean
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
  -- Friends are in the person's other cart here. Two open carts at one restaurant are not allowed either (CART-002).
  -- The row locks come first: whoever starts a group holds its cart.
  PERFORM 1 FROM carts WHERE user_id = v_user AND status = 'OPEN' AND id <> p_cart ORDER BY id FOR UPDATE;
  IF EXISTS (SELECT 1 FROM carts WHERE user_id = v_user AND status = 'OPEN' AND store_id = v_store AND id <> p_cart AND expires_at > p_now
               AND cart_runs_group(id, p_now)) THEN
    RETURN false;
  END IF;
  UPDATE carts SET status = 'ABANDONED', updated_at = p_now
   WHERE user_id = v_user AND status = 'OPEN' AND store_id = v_store AND id <> p_cart;
  -- CART-003: a cart with a group keeps its place, however long ago somebody touched it.
  UPDATE carts SET status = 'ABANDONED', updated_at = p_now
   WHERE NOT cart_runs_group(id, p_now)
     AND id IN (SELECT id FROM carts WHERE user_id = v_user AND status = 'OPEN' ORDER BY cart_runs_group(id, p_now) DESC, updated_at DESC OFFSET 2);
  UPDATE carts SET user_id = v_user, claimed_at = p_now, updated_at = p_now, expires_at = p_now + interval '7 days' WHERE id = p_cart;
  RETURN true;
END $$;
