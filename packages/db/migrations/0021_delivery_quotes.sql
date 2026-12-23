-- M7 · delivery ordering (specs/05 §3.3–3.5, 03 §4, 06 §5.7). Forward-only.
-- 1. A delivery quote carries the encrypted drop-off it was priced for (EXACT) or the fee range (ESTIMATE). The order
--    quote copies the snapshot into quotes.address_snapshot_enc, the sole source for the courier request (0008 note).
ALTER TABLE delivery_quotes ADD COLUMN address_snapshot_enc bytea;      -- AES-256-GCM JSON; NULL iff ESTIMATE
ALTER TABLE delivery_quotes ADD COLUMN fee_low_cents bigint CHECK (fee_low_cents IS NULL OR fee_low_cents >= 0); -- ESTIMATE only
ALTER TABLE delivery_quotes ADD CONSTRAINT delivery_quotes_snapshot_ck CHECK ((precision = 'EXACT') = (address_snapshot_enc IS NOT NULL));
ALTER TABLE delivery_quotes ADD CONSTRAINT delivery_quotes_range_ck
  CHECK ((precision = 'ESTIMATE') = (fee_low_cents IS NOT NULL) AND (fee_low_cents IS NULL OR fee_low_cents <= fee_cents));
CREATE INDEX delivery_quotes_cart_idx ON delivery_quotes (cart_id, created_at DESC);

-- 2. Order quotes for delivery must carry the address (EXACT) — enforced now that code writes it. PROVISIONAL quotes
--    (ESTIMATE delivery quote) have no snapshot and are never payable (checked at /pay).
CREATE FUNCTION quotes_delivery_snapshot_ck() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.fulfillment_type = 'DELIVERY' AND EXISTS (
       SELECT 1 FROM delivery_quotes d WHERE d.id = NEW.delivery_quote_id AND d.precision = 'EXACT') AND NEW.address_snapshot_enc IS NULL THEN
    RAISE EXCEPTION 'delivery quote % needs address_snapshot_enc', NEW.id USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER quotes_delivery_snapshot BEFORE INSERT ON quotes FOR EACH ROW EXECUTE FUNCTION quotes_delivery_snapshot_ck();

-- 3. Default fee bands for ESTIMATE (05 §3.3), city '*' = any city without its own rows. low = base, high = base + the
--    ON/BC regulatory surcharge. Refreshed weekly from real quotes once providers are live (finance job, P1).
INSERT INTO delivery_price_bands (city, min_km, max_km, low_cents, high_cents) VALUES
  ('*', 0, 5, 689, 889), ('*', 5, 10, 896, 1096), ('*', 10, 15, 1103, 1303)
ON CONFLICT DO NOTHING;
