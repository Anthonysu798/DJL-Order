-- 0061 · Couriers on the restaurant's own account (tasks/M11-LAUNCH-PLAN.md §4.6, EC-260, EC-261). Forward-only.
-- Which connected accounts a store has: no customer id, no keys. Quotes run as app_rw, which can't read the table.
CREATE FUNCTION store_couriers(p_store uuid) RETURNS TABLE (account_id uuid, provider text, livemode boolean)
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp
  AS $$ SELECT c.id, c.provider, c.livemode FROM courier_accounts c WHERE c.store_id = p_store AND c.status = 'ACTIVE'
        ORDER BY CASE c.provider WHEN 'UBER_DIRECT' THEN 1 WHEN 'DOORDASH_DRIVE' THEN 2 ELSE 3 END $$;
REVOKE ALL ON FUNCTION store_couriers(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION store_couriers(uuid) TO app_rw, app_system;

ALTER TABLE deliveries ADD COLUMN requested_at timestamptz;   -- when the booking was last sent: "not there" proves nothing until it must have ended (EC-261)
ALTER TABLE deliveries ADD COLUMN price_rise_cents bigint CHECK (price_rise_cents > 0); -- the rise above $1.00 that stopped this attempt: the restaurant is asked
CREATE INDEX deliveries_courier_account ON deliveries (courier_account_id) WHERE status NOT IN ('DELIVERED','CANCELED','FAILED','RETURNED');

ALTER TABLE order_exceptions DROP CONSTRAINT order_exceptions_type_check;
ALTER TABLE order_exceptions ADD CONSTRAINT order_exceptions_type_check CHECK (type IN (
  'PAYMENT_UNKNOWN','PAYMENT_MISMATCH','CAPTURE_FAILED','POS_UNKNOWN','POS_FAILED','POS_PRICE_MISMATCH','DELIVERY_NO_COURIER','DELIVERY_FAILED',
  'DELIVERY_UNKNOWN','DELIVERY_PRICE','REFUND_UNKNOWN','REFUND_FAILED','DISPUTE_OPENED','LATE_ORDER','ALLERGY_REPORT','CUSTOMER_REPORT','WEBHOOK_CONFLICT','SAFETY_STOP',
  'CREDIT_MISMATCH','CREDIT_REPEAT'));  -- the last two: credits that don't add up, one credit refunded twice (EC-254)
