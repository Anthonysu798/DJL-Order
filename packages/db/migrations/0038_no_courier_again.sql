-- 0038 · No courier found, second look (05 §4.3, §6.1; security review). Forward-only.
-- 1. A "collect it" choice that ended without a change (a courier had been found after all) no longer blocks choosing again
--    when that courier falls through too. One still waiting, stuck or given up on does.
CREATE OR REPLACE FUNCTION order_without_courier(p_order uuid) RETURNS boolean
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp
  AS $$
    SELECT EXISTS (
      SELECT 1 FROM orders o
       WHERE o.id = p_order AND (o.user_id = app_user_id() OR o.cart_id = ANY (app_guest_cart_ids()))
         AND o.fulfillment_type = 'DELIVERY' AND o.fulfillment_status IN ('ACCEPTED','PREPARING','READY') AND o.payment_status = 'CAPTURED'
         AND EXISTS (SELECT 1 FROM order_exceptions x WHERE x.order_id = o.id AND x.type = 'DELIVERY_NO_COURIER' AND x.status <> 'RESOLVED')
         AND NOT EXISTS (SELECT 1 FROM deliveries d WHERE d.order_id = o.id AND d.status NOT IN ('CANCELED','FAILED','RETURNED'))
         AND NOT EXISTS (SELECT 1 FROM outbox b WHERE b.aggregate_id = o.id
           AND (b.topic = 'order.cancel_approved' OR (b.topic = 'order.pickup_instead' AND b.status <> 'DONE')
             OR (b.topic = 'delivery.create' AND b.status IN ('PENDING','IN_FLIGHT','UNKNOWN')))))
  $$;

-- 2. Has the customer (or anyone) already decided how this order ends? The restaurant can't read the outbox, so it gets a
--    yes or no, and only for its own order: a driver must not leave with food the customer is coming to collect.
CREATE FUNCTION order_outcome_chosen(p_order uuid) RETURNS boolean
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp
  AS $$
    SELECT EXISTS (
      SELECT 1 FROM orders o JOIN outbox b ON b.aggregate_id = o.id
       WHERE o.id = p_order AND o.merchant_id = ANY (app_merchant_ids())
         AND b.topic IN ('order.cancel_approved', 'order.pickup_instead') AND b.status <> 'DONE')
  $$;
REVOKE ALL ON FUNCTION order_outcome_chosen(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION order_outcome_chosen(uuid) TO app_rw;
