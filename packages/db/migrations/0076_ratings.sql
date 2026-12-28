-- 07 §15: stars for a finished order. Nobody writes `reviews` directly (0068); these two functions are the only way in, for the person
-- whose order it is (signed in, or holding its tracking link). No words, only stars: nothing here has to be moderated.
ALTER TABLE reviews ADD COLUMN updated_at timestamptz NOT NULL DEFAULT now();

-- The order of the caller, if it may be rated: finished within 30 days, paid, and not by somebody who works at the restaurant.
CREATE FUNCTION order_to_rate(p_order uuid, p_now timestamptz) RETURNS TABLE (user_id uuid, store_id uuid, delivery boolean)
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp
  AS $$
    SELECT o.user_id, o.store_id, o.fulfillment_type = 'DELIVERY' FROM orders o JOIN stores s ON s.id = o.store_id
     WHERE o.id = p_order AND (o.user_id = app_user_id() OR o.cart_id = ANY (app_guest_cart_ids()))
       AND o.fulfillment_status IN ('DELIVERED', 'COMPLETED') AND o.payment_status = 'CAPTURED' AND o.refund_status <> 'FULL'
       AND COALESCE(o.completed_at, o.delivered_at) > p_now - interval '30 days'
       AND NOT EXISTS (SELECT 1 FROM order_events e WHERE e.order_id = o.id AND e.type = 'order.no_show')
       AND NOT EXISTS (SELECT 1 FROM merchant_members m WHERE m.merchant_id = s.merchant_id AND m.user_id = o.user_id)
  $$;

CREATE FUNCTION my_order_rating(p_order uuid, p_now timestamptz) RETURNS TABLE (delivery boolean, food_rating smallint, delivery_rating smallint)
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp
  AS $$ SELECT o.delivery, r.food_rating, r.delivery_rating FROM order_to_rate(p_order, p_now) o LEFT JOIN reviews r ON r.order_id = p_order $$;

-- One rating per order; giving it again changes it. A rating staff have hidden stays hidden.
CREATE FUNCTION rate_my_order(p_id uuid, p_order uuid, p_food smallint, p_delivery smallint, p_now timestamptz) RETURNS boolean
  LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public, pg_temp
  AS $$
BEGIN
  INSERT INTO reviews (id, order_id, user_id, store_id, food_rating, delivery_rating, created_at, updated_at)
    SELECT p_id, p_order, o.user_id, o.store_id, p_food, CASE WHEN o.delivery THEN p_delivery END, p_now, p_now FROM order_to_rate(p_order, p_now) o
    ON CONFLICT (order_id) DO UPDATE SET food_rating = EXCLUDED.food_rating, delivery_rating = EXCLUDED.delivery_rating, updated_at = EXCLUDED.updated_at;
  RETURN FOUND;
END $$;

REVOKE ALL ON FUNCTION order_to_rate(uuid, timestamptz), my_order_rating(uuid, timestamptz), rate_my_order(uuid, uuid, smallint, smallint, timestamptz) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION my_order_rating(uuid, timestamptz), rate_my_order(uuid, uuid, smallint, smallint, timestamptz) TO app_rw;

-- Who rated what is the customer's business: a restaurant sees its average, never the stars of one order.
DROP POLICY read ON reviews;
CREATE INDEX reviews_store ON reviews (store_id) WHERE status = 'PUBLISHED';
