-- 0024 · Go-live path (M9; 08 §2–3, 09 §1–3). Forward-only.
-- 1. Invites keep the encrypted address only until the email is sent (the worker sets it back to NULL).
-- 2. Recorded LIVE facts: verified store phone, practice order, reviewer ticks and the reviewer's note.
-- 3. Admin TOTP (ADM-001): the secret is encrypted with the PII key; readable by app_system only.

ALTER TABLE merchant_invites ADD COLUMN email_enc bytea;
ALTER TABLE merchant_invites ADD COLUMN locale text CHECK (locale IN ('en-CA', 'fr-CA', 'zh-Hans', 'zh-Hant'));

ALTER TABLE stores ADD COLUMN phone_verified_at timestamptz;
ALTER TABLE stores ADD COLUMN practice_order_at timestamptz;             -- owner finished the practice order (08 §3 step 9)
ALTER TABLE stores ADD COLUMN submitted_at timestamptz;                  -- review queue order
ALTER TABLE stores ADD COLUMN review_checks jsonb NOT NULL DEFAULT '{}'; -- {"PRICES": {"by": uuid, "at": ts}, …} (09 §2 #6, #8, #9)
ALTER TABLE stores ADD COLUMN review_note text CHECK (char_length(review_note) <= 1000);
ALTER TABLE stores ADD COLUMN reapply_after timestamptz;                 -- rejected: may submit again after this time

-- A new phone number is unverified, and a new address has not been checked by a reviewer. A new review starts clean.
CREATE FUNCTION stores_reset_review_facts() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  -- Only app_system (audited admin services) writes reviewer facts; a merchant transaction can never tick its own review.
  IF current_user = 'app_rw' AND (NEW.review_checks IS DISTINCT FROM OLD.review_checks OR NEW.reapply_after IS DISTINCT FROM OLD.reapply_after) THEN
    RAISE EXCEPTION 'review facts are written by reviewers only' USING ERRCODE = '42501';
  END IF;
  IF NEW.phone_e164 IS DISTINCT FROM OLD.phone_e164 THEN NEW.phone_verified_at := NULL; END IF;
  IF NEW.address_line1 IS DISTINCT FROM OLD.address_line1 OR NEW.postal_code IS DISTINCT FROM OLD.postal_code THEN
    NEW.review_checks := NEW.review_checks - 'ADDRESS';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER stores_reset_review_facts BEFORE UPDATE ON stores FOR EACH ROW EXECUTE FUNCTION stores_reset_review_facts();

ALTER TABLE auth_challenges DROP CONSTRAINT auth_challenges_purpose_check;
ALTER TABLE auth_challenges ADD CONSTRAINT auth_challenges_purpose_check CHECK (purpose IN ('SIGN_IN', 'STEP_UP', 'SIGN_UP', 'STORE_PHONE'));

-- SMS costs money: cap store-phone codes per person, whatever numbers they type (SMS pumping). app_rw cannot read
-- other challenges, so it gets a count only.
CREATE FUNCTION store_phone_code_count(p_user uuid, p_since timestamptz) RETURNS int LANGUAGE sql STABLE SECURITY DEFINER
  SET search_path = public, pg_temp
  AS $$ SELECT count(*)::int FROM auth_challenges WHERE user_id = p_user AND purpose = 'STORE_PHONE' AND created_at >= p_since $$;
REVOKE ALL ON FUNCTION store_phone_code_count(uuid, timestamptz) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION store_phone_code_count(uuid, timestamptz) TO app_rw, app_system;

CREATE INDEX audit_log_actor_recent ON audit_log (actor_id, occurred_at DESC); -- admin write limit (09 §12) and history

CREATE TABLE admin_totp (
  user_id         uuid PRIMARY KEY REFERENCES users(id),
  secret_enc      bytea NOT NULL,
  confirmed_at    timestamptz,                     -- NULL until the first code is checked
  last_step       bigint NOT NULL DEFAULT 0,       -- newest accepted 30 s step; a code works once
  failed_attempts smallint NOT NULL DEFAULT 0 CHECK (failed_attempts >= 0),
  locked_until    timestamptz,
  created_at      timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE admin_totp ENABLE ROW LEVEL SECURITY;
CREATE POLICY system_all ON admin_totp TO app_system USING (true) WITH CHECK (true);
GRANT SELECT, INSERT, UPDATE ON admin_totp TO app_system;
