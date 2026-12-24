-- 0052 · A checkout knows that a payment from a chat holds it (06 §5.9b, 04 §9). Forward-only.
-- Set when the person taps Pay, cleared when that payment ends without an order. Everything that opens, replaces or
-- expires a payment looks at this column, and the check makes "a page and a chat payment at once" impossible.
ALTER TABLE checkouts ADD COLUMN saved_attempt_id uuid REFERENCES saved_payment_attempts(id);
ALTER TABLE checkouts ADD CONSTRAINT checkouts_one_way_to_pay CHECK (saved_attempt_id IS NULL OR stripe_checkout_session_id IS NULL);
