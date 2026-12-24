-- 0062 · Using a credit (tasks/M11-LAUNCH-PLAN.md §4.3, EC-251 to EC-254). Customers and restaurants have no rights on the credit
-- tables (0058). They get exactly two calls: what a cart's owner can use, and setting it aside for a payment. Giving it
-- back when a checkout ends without an order is a trigger, so no path, old or new, can forget it. Forward-only.

-- The credit on a price and on an order. total_cents is what the card pays; everything else keeps its full amount.
ALTER TABLE quotes ADD COLUMN credit_cents int NOT NULL DEFAULT 0 CHECK (credit_cents BETWEEN 0 AND 500);
ALTER TABLE orders ADD COLUMN credit_cents int NOT NULL DEFAULT 0 CHECK (credit_cents BETWEEN 0 AND 500);
DO $$ DECLARE c text; BEGIN
  SELECT conname INTO STRICT c FROM pg_constraint
   WHERE conrelid = 'quotes'::regclass AND contype = 'c' AND pg_get_constraintdef(oid) LIKE '%total_cents = %subtotal_cents - discount_cents%';
  EXECUTE format('ALTER TABLE quotes DROP CONSTRAINT %I', c);
END $$;
ALTER TABLE quotes ADD CONSTRAINT quotes_total_ck
  CHECK (total_cents = subtotal_cents - discount_cents + service_fee_cents + delivery_fee_cents + tax_cents + tip_cents - credit_cents);
ALTER TABLE quotes ADD CONSTRAINT quotes_credit_leaves_a_dollar CHECK (credit_cents = 0 OR total_cents >= 100);

-- What the person this cart belongs to has. 0 for a guest, for nobody, and for a cart the caller doesn't hold.
CREATE FUNCTION cart_credit_available(p_cart uuid) RETURNS int LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp
  AS $$ SELECT COALESCE((SELECT a.available_cents FROM carts k JOIN users u ON u.id = k.user_id AND u.status = 'ACTIVE' JOIN credit_accounts a ON a.user_id = u.id
         WHERE k.id = p_cart AND (k.user_id = app_user_id() OR k.id = ANY (app_guest_cart_ids()))), 0) $$;

-- Sets aside the credit of this checkout's own price. The amount comes from the stored quote, never from the caller. The
-- account's row lock makes two tabs or two chats take turns; the second one finds too little and gets false (EC-251).
CREATE FUNCTION reserve_checkout_credit(p_checkout uuid, p_now timestamptz) RETURNS boolean LANGUAGE plpgsql VOLATILE SECURITY DEFINER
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
  SELECT a.available_cents INTO have FROM credit_accounts a JOIN users u ON u.id = a.user_id AND u.status = 'ACTIVE' WHERE a.user_id = c.user_id FOR UPDATE OF a;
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

-- A payment that ends without an order gives the credit back in the same statement.
CREATE FUNCTION checkouts_release_credit() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE r record;
BEGIN
  UPDATE order_credits SET status = 'RELEASED', updated_at = now() WHERE checkout_id = NEW.id AND status = 'RESERVED' AND order_id IS NULL
    RETURNING user_id, reserved_cents INTO r;
  IF FOUND THEN
    INSERT INTO credit_entries (user_id, kind, available_delta_cents, reserved_delta_cents, source, source_id, effect_key, created_at)
      VALUES (r.user_id, 'RELEASE', r.reserved_cents, -r.reserved_cents, 'ORDER', NEW.id, format('release:%s:%s', NEW.id, OLD.payment_attempt), now());
  END IF;
  RETURN NULL;
END $$;
CREATE TRIGGER checkouts_release_credit AFTER UPDATE OF status ON checkouts FOR EACH ROW
  WHEN (OLD.status = 'AWAITING_PAYMENT' AND NEW.status NOT IN ('AWAITING_PAYMENT', 'COMPLETED')) EXECUTE FUNCTION checkouts_release_credit();

REVOKE ALL ON FUNCTION cart_credit_available(uuid), reserve_checkout_credit(uuid, timestamptz), checkouts_release_credit() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION cart_credit_available(uuid), reserve_checkout_credit(uuid, timestamptz) TO app_rw, app_system;

-- A restaurant reads what DJL Order owes it, for its statement (EC-264).
CREATE POLICY own ON store_credit_accounts FOR SELECT TO app_rw USING (app_owns_store(store_id));
CREATE POLICY own ON store_credit_entries FOR SELECT TO app_rw USING (app_owns_store(store_id));
GRANT SELECT ON store_credit_accounts TO app_rw;
GRANT SELECT (id, store_id, kind, delta_cents, order_id, note, created_at) ON store_credit_entries TO app_rw; -- not who at DJL Order wrote it

-- The mobile number of an invited friend is confirmed with the same codes as every other number.
ALTER TABLE auth_challenges DROP CONSTRAINT auth_challenges_purpose_check;
ALTER TABLE auth_challenges ADD CONSTRAINT auth_challenges_purpose_check
  CHECK (purpose IN ('SIGN_IN', 'STEP_UP', 'SIGN_UP', 'STORE_PHONE', 'DRIVER_PHONE', 'ALERT_PHONE', 'FRIEND_PHONE'));
CREATE OR REPLACE FUNCTION store_phone_code_count(p_user uuid, p_since timestamptz) RETURNS int LANGUAGE sql STABLE SECURITY DEFINER
  SET search_path = public, pg_temp
  AS $$ SELECT count(*)::int FROM auth_challenges WHERE user_id = p_user AND purpose IN ('STORE_PHONE', 'DRIVER_PHONE', 'ALERT_PHONE', 'FRIEND_PHONE') AND created_at >= p_since $$;
