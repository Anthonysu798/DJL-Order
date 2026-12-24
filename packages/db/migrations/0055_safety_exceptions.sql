-- 0055 · Two more reasons for a person to look (tasks/M11-LAUNCH-PLAN.md S2, S8). SAFETY_STOP: a courier or driver was not
-- sent because the kitchen is stopped. WEBHOOK_CONFLICT: one provider event id came back describing something else.
ALTER TABLE order_exceptions DROP CONSTRAINT order_exceptions_type_check;
ALTER TABLE order_exceptions ADD CONSTRAINT order_exceptions_type_check CHECK (type IN (
  'PAYMENT_UNKNOWN','PAYMENT_MISMATCH','CAPTURE_FAILED','POS_UNKNOWN','POS_FAILED','POS_PRICE_MISMATCH','DELIVERY_NO_COURIER','DELIVERY_FAILED',
  'DELIVERY_UNKNOWN','REFUND_UNKNOWN','REFUND_FAILED','DISPUTE_OPENED','LATE_ORDER','ALLERGY_REPORT','CUSTOMER_REPORT','WEBHOOK_CONFLICT','SAFETY_STOP'));
