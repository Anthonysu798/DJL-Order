-- 01 §7: a delivery address is masked to its postal code and city 90 days after the order. Two rules stood in the way.

-- 1. An exact courier quote had to keep its address for ever, so the address could not be forgotten, and deleting the account of
--    anyone who had ordered a delivery failed (0065 erase_person sets it to NULL). It is needed when the quote is made, not after.
ALTER TABLE delivery_quotes DROP CONSTRAINT delivery_quotes_snapshot_ck;
ALTER TABLE delivery_quotes ADD CONSTRAINT delivery_quotes_snapshot_ck CHECK (precision = 'EXACT' OR (address_snapshot_enc IS NULL AND address_hash IS NULL));
ALTER TABLE delivery_quotes DROP CONSTRAINT delivery_quotes_precision_ck;
CREATE FUNCTION delivery_quotes_need_address() RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog, public AS $$
BEGIN
  IF NEW.precision = 'EXACT' AND (NEW.address_snapshot_enc IS NULL OR NEW.address_hash IS NULL) THEN
    RAISE EXCEPTION 'an exact courier quote needs its address' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER delivery_quotes_address BEFORE INSERT ON delivery_quotes FOR EACH ROW EXECUTE FUNCTION delivery_quotes_need_address();

-- 2. Quotes never change (INV, 01 §3.2). One change is allowed, once, and to nothing else in the row: the masked address.
ALTER TABLE quotes ADD COLUMN address_masked_at timestamptz;
CREATE FUNCTION quotes_only_mask() RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog, public AS $$
BEGIN
  IF TG_OP = 'UPDATE' AND OLD.address_masked_at IS NULL AND NEW.address_masked_at IS NOT NULL
     AND (to_jsonb(NEW) - 'address_snapshot_enc' - 'address_masked_at') = (to_jsonb(OLD) - 'address_snapshot_enc' - 'address_masked_at') THEN
    RETURN NEW;
  END IF;
  RAISE EXCEPTION '% on quotes is not allowed (append-only, specs/01 §3.2)', TG_OP USING ERRCODE = 'insufficient_privilege';
END $$;
DROP TRIGGER append_only ON quotes;
CREATE TRIGGER append_only BEFORE UPDATE OR DELETE ON quotes FOR EACH ROW EXECUTE FUNCTION quotes_only_mask();
CREATE INDEX quotes_unmasked ON quotes (created_at) WHERE address_snapshot_enc IS NOT NULL AND address_masked_at IS NULL;
CREATE INDEX delivery_quotes_addressed ON delivery_quotes (created_at) WHERE address_snapshot_enc IS NOT NULL;
CREATE INDEX carts_over ON carts (updated_at) WHERE status IN ('EXPIRED', 'ABANDONED', 'CONVERTED');
