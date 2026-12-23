-- 0025 · Problem reports reach staff (M9; 06 §5.14, 07 UX-009, 09 §4). Forward-only.
-- 1. A guest may report a problem with the one order their tracking link proves. Insert only: there is no read policy
--    for guests, so a link never shows earlier reports.
-- 2. Reports other than allergic reactions get their own staff queue type.

CREATE POLICY guest_report ON support_cases FOR INSERT TO app_rw
  WITH CHECK (
    user_id IS NULL AND status = 'OPEN' AND assigned_to IS NULL AND resolution IS NULL
    AND app_order_visible(order_id)
    AND EXISTS (SELECT 1 FROM orders o WHERE o.id = order_id AND o.store_id = support_cases.store_id AND o.cart_id = ANY (app_guest_cart_ids()))
  );

CREATE INDEX support_cases_order ON support_cases (order_id, created_at);

ALTER TABLE order_exceptions DROP CONSTRAINT order_exceptions_type_check;
ALTER TABLE order_exceptions ADD CONSTRAINT order_exceptions_type_check CHECK (type IN (
  'PAYMENT_UNKNOWN', 'PAYMENT_MISMATCH', 'CAPTURE_FAILED', 'POS_UNKNOWN', 'POS_FAILED', 'POS_PRICE_MISMATCH', 'DELIVERY_NO_COURIER',
  'DELIVERY_FAILED', 'DELIVERY_UNKNOWN', 'REFUND_UNKNOWN', 'DISPUTE_OPENED', 'LATE_ORDER', 'ALLERGY_REPORT', 'CUSTOMER_REPORT'));
