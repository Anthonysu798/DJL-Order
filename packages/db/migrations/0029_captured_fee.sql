-- 0029 · The platform fee that was really charged (specs/04 §3, §7, ADM-015). Forward-only.
-- Accepting with changes captures less money and a smaller platform fee than authorized, but payments kept the
-- authorized fee: refunds could return more fee than was taken, and the daily fee check reported a false mismatch.
-- The fee may now go down once, in the same write that records the capture.
CREATE OR REPLACE FUNCTION payments_column_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  old_row jsonb := to_jsonb(OLD);
  new_row jsonb := to_jsonb(NEW);
  k text;
BEGIN
  FOR k IN SELECT jsonb_object_keys(new_row) LOOP
    CONTINUE WHEN k IN ('status', 'amount_captured_cents', 'amount_refunded_cents', 'version') OR k LIKE 'payment_method\_%';
    CONTINUE WHEN k = 'application_fee_cents' AND OLD.status <> 'CAPTURED' AND NEW.status = 'CAPTURED'
      AND NEW.application_fee_cents BETWEEN 0 AND OLD.application_fee_cents;
    IF new_row -> k IS DISTINCT FROM old_row -> k THEN
      RAISE EXCEPTION 'payments.% cannot be changed (specs/01 §3.2)', k USING ERRCODE = 'insufficient_privilege';
    END IF;
  END LOOP;
  RETURN NEW;
END $$;

-- Orders already captured with changes: take the fee from the capture request that was sent.
ALTER TABLE payments DISABLE TRIGGER column_guard;
UPDATE payments p SET application_fee_cents = x.fee, version = p.version + 1
FROM (SELECT aggregate_id, (payload ->> 'application_fee_cents')::bigint AS fee FROM outbox WHERE topic = 'payment.capture' AND payload ? 'application_fee_cents') x
WHERE x.aggregate_id = p.order_id AND p.status = 'CAPTURED' AND x.fee < p.application_fee_cents;
ALTER TABLE payments ENABLE TRIGGER column_guard;
