-- 0047 · Web Push for one order (07 §7, §14). A browser signs up per order, guest or signed in, so nothing follows a person
-- from order to order or stays on a shared computer after sign-out. One browser can follow several orders. Forward-only.
ALTER TABLE push_subscriptions DROP CONSTRAINT push_subscriptions_endpoint_key;
ALTER TABLE push_subscriptions ADD CONSTRAINT push_subscriptions_order_endpoint UNIQUE (order_id, endpoint);
ALTER TABLE push_subscriptions ADD CONSTRAINT push_subscriptions_endpoint_len CHECK (char_length(endpoint) <= 1000);
-- Only the customer of that order: the account that placed it, or the holder of its tracking link. The restaurant, which can
-- read the order, can't see who follows it.
CREATE POLICY order_customer ON push_subscriptions TO app_rw
  USING (order_id IS NOT NULL AND EXISTS (SELECT 1 FROM orders o WHERE o.id = order_id AND (o.user_id = app_user_id() OR o.cart_id = ANY (app_guest_cart_ids()))))
  WITH CHECK (user_id IS NULL AND EXISTS (SELECT 1 FROM orders o WHERE o.id = order_id AND (o.user_id = app_user_id() OR o.cart_id = ANY (app_guest_cart_ids()))));
