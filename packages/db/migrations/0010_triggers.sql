-- 0010_triggers: hand-written. Implements specs/01 §3.2 items 1–3 (item 4 search_doc → W1.2; item 5 ledger balance → P1).

-- 1. Append-only tables: no UPDATE, DELETE or TRUNCATE, for any role.
CREATE FUNCTION forbid_change() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION '% on % is not allowed (append-only, specs/01 §3.2)', TG_OP, TG_TABLE_NAME USING ERRCODE = 'insufficient_privilege';
END $$;

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['quotes', 'order_items', 'order_events', 'audit_log', 'ledger_lines', 'consent_records'] LOOP
    EXECUTE format('CREATE TRIGGER append_only BEFORE UPDATE OR DELETE ON %I FOR EACH ROW EXECUTE FUNCTION forbid_change()', t);
    EXECUTE format('CREATE TRIGGER append_only_truncate BEFORE TRUNCATE ON %I FOR EACH STATEMENT EXECUTE FUNCTION forbid_change()', t);
  END LOOP;
END $$;

-- Financial rows are never deleted.
CREATE TRIGGER no_delete BEFORE DELETE ON payments FOR EACH ROW EXECUTE FUNCTION forbid_change();
CREATE TRIGGER no_delete BEFORE DELETE ON refunds FOR EACH ROW EXECUTE FUNCTION forbid_change();

-- 2. payments: only status, amount_captured_cents, amount_refunded_cents, version and payment_method_* may change.
CREATE FUNCTION payments_column_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  old_row jsonb := to_jsonb(OLD);
  new_row jsonb := to_jsonb(NEW);
  k text;
BEGIN
  FOR k IN SELECT jsonb_object_keys(new_row) LOOP
    CONTINUE WHEN k IN ('status', 'amount_captured_cents', 'amount_refunded_cents', 'version') OR k LIKE 'payment_method\_%';
    IF new_row -> k IS DISTINCT FROM old_row -> k THEN
      RAISE EXCEPTION 'payments.% cannot be changed (specs/01 §3.2)', k USING ERRCODE = 'insufficient_privilege';
    END IF;
  END LOOP;
  RETURN NEW;
END $$;
CREATE TRIGGER column_guard BEFORE UPDATE ON payments FOR EACH ROW EXECUTE FUNCTION payments_column_guard();

-- 3. Optimistic locking: every update of a versioned row must set version = OLD.version + 1.
CREATE FUNCTION version_bump_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.version IS DISTINCT FROM OLD.version + 1 THEN
    RAISE EXCEPTION '%.version must be % (was %, got %)', TG_TABLE_NAME, OLD.version + 1, OLD.version, NEW.version
      USING ERRCODE = 'serialization_failure';
  END IF;
  RETURN NEW;
END $$;

DO $$
DECLARE t text;
BEGIN
  FOR t IN SELECT table_name FROM information_schema.columns
           WHERE table_schema = 'public' AND column_name = 'version' AND table_name <> 'schema_migrations' LOOP
    EXECUTE format('CREATE TRIGGER version_bump BEFORE UPDATE ON %I FOR EACH ROW EXECUTE FUNCTION version_bump_guard()', t);
  END LOOP;
END $$;
