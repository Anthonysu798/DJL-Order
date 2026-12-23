-- 0027 · Issuing refunds (specs/04 §7, 08 §2, 09 §1). Forward-only.
-- 1. Who was at fault, which items, and what Maple owes the restaurant beyond its fee (paid by hand in P0).
ALTER TABLE refunds ADD COLUMN responsibility text NOT NULL DEFAULT 'RESTAURANT'
  CHECK (responsibility IN ('RESTAURANT', 'COURIER', 'PLATFORM', 'CUSTOMER', 'CANCELED'));
ALTER TABLE refunds ADD COLUMN lines jsonb NOT NULL DEFAULT '[]' CHECK (jsonb_typeof(lines) = 'array'); -- [{order_item_id, quantity}]
ALTER TABLE refunds ADD COLUMN platform_credit_cents bigint NOT NULL DEFAULT 0 CHECK (platform_credit_cents >= 0);

-- 2. One refund per order waits for a second person at a time, and one open approval per target.
CREATE UNIQUE INDEX refunds_one_waiting ON refunds (order_id) WHERE status = 'REQUESTED';
CREATE UNIQUE INDEX approval_requests_one_pending ON approval_requests (kind, target_id) WHERE status = 'PENDING';

-- 3. A refund's amount, order, reason and author never change. Its split may be set once, when a waiting one is approved.
CREATE FUNCTION refunds_column_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  old_row jsonb := to_jsonb(OLD);
  new_row jsonb := to_jsonb(NEW);
  k text;
BEGIN
  FOR k IN SELECT jsonb_object_keys(new_row) LOOP
    CONTINUE WHEN k IN ('status', 'stripe_refund_id', 'version');
    CONTINUE WHEN OLD.status = 'REQUESTED' AND k IN ('approved_by', 'allocation', 'refund_application_fee_cents', 'platform_credit_cents');
    IF new_row -> k IS DISTINCT FROM old_row -> k THEN
      RAISE EXCEPTION 'refunds.% cannot be changed (specs/01 §3.2)', k USING ERRCODE = 'insufficient_privilege';
    END IF;
  END LOOP;
  IF OLD.status IN ('SUCCEEDED', 'FAILED', 'REJECTED') AND NEW.status <> OLD.status THEN
    RAISE EXCEPTION 'refund % is already %', OLD.id, OLD.status USING ERRCODE = 'insufficient_privilege';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER column_guard BEFORE UPDATE ON refunds FOR EACH ROW EXECUTE FUNCTION refunds_column_guard();

-- 4. On the request path only the restaurant may create a refund (a customer can see their own order's rows, not add
--    one), and only the system role moves one along.
CREATE POLICY restaurant_creates ON refunds AS RESTRICTIVE FOR INSERT TO app_rw
  WITH CHECK (EXISTS (SELECT 1 FROM orders o WHERE o.id = order_id AND o.merchant_id = ANY (app_merchant_ids())));
REVOKE UPDATE ON refunds FROM app_rw;

-- 5. A refund the bank refused is work for a person.
ALTER TABLE order_exceptions DROP CONSTRAINT order_exceptions_type_check;
ALTER TABLE order_exceptions ADD CONSTRAINT order_exceptions_type_check CHECK (type IN (
  'PAYMENT_UNKNOWN', 'PAYMENT_MISMATCH', 'CAPTURE_FAILED', 'POS_UNKNOWN', 'POS_FAILED', 'POS_PRICE_MISMATCH', 'DELIVERY_NO_COURIER',
  'DELIVERY_FAILED', 'DELIVERY_UNKNOWN', 'REFUND_UNKNOWN', 'REFUND_FAILED', 'DISPUTE_OPENED', 'LATE_ORDER', 'ALLERGY_REPORT', 'CUSTOMER_REPORT'));
