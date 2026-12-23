-- M7 security review L-5. Forward-only. The 0021 trigger decided "FINAL" by looking for a visible EXACT delivery quote,
-- which runs as the invoker under RLS: a row the caller cannot see made the check pass silently. Decide from the quote's
-- own hashed body instead (QuoteBody.delivery.kind), which needs no other table.
CREATE OR REPLACE FUNCTION quotes_delivery_snapshot_ck() RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog, public AS $$
BEGIN
  IF NEW.fulfillment_type = 'DELIVERY' AND (NEW.body -> 'delivery' ->> 'kind') IS DISTINCT FROM 'PROVISIONAL'
     AND NEW.address_snapshot_enc IS NULL THEN
    RAISE EXCEPTION 'delivery quote % needs address_snapshot_enc', NEW.id USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;
