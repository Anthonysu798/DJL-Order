-- 05 §6.1, EC-121, EC-122: no courier could be found, so the customer may collect the order or have it canceled for a full
-- refund. Customers can't read the staff queue or the outbox, so this answers only yes or no, and only for their own order.
CREATE FUNCTION order_without_courier(p_order uuid) RETURNS boolean
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp
  AS $$
    SELECT EXISTS (
      SELECT 1 FROM orders o
       WHERE o.id = p_order AND (o.user_id = app_user_id() OR o.cart_id = ANY (app_guest_cart_ids()))
         AND o.fulfillment_type = 'DELIVERY' AND o.fulfillment_status IN ('ACCEPTED','PREPARING','READY') AND o.payment_status = 'CAPTURED'
         AND EXISTS (SELECT 1 FROM order_exceptions x WHERE x.order_id = o.id AND x.type = 'DELIVERY_NO_COURIER' AND x.status <> 'RESOLVED')
         AND NOT EXISTS (SELECT 1 FROM deliveries d WHERE d.order_id = o.id AND d.status NOT IN ('CANCELED','FAILED','RETURNED'))
         AND NOT EXISTS (SELECT 1 FROM outbox b WHERE b.aggregate_id = o.id
           AND (b.topic IN ('order.cancel_approved','order.pickup_instead') OR (b.topic = 'delivery.create' AND b.status IN ('PENDING','IN_FLIGHT','UNKNOWN')))))
  $$;
REVOKE ALL ON FUNCTION order_without_courier(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION order_without_courier(uuid) TO app_rw;
