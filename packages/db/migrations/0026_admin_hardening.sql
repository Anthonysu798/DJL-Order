-- 0026 · Security review of M9 (specs/DECISIONS-LOG.md). Forward-only.
-- 1. The reviewer-facts guard of 0024 compared current_user with the group name app_rw. Deployed logins are members of
--    that group with names of their own, so it would never have fired there: test membership instead.
-- 2. Each new lock of the admin second factor lasts longer than the one before.

CREATE OR REPLACE FUNCTION stores_reset_review_facts() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  -- Only app_system (audited admin services) writes reviewer facts; a merchant transaction can never tick its own review.
  IF pg_has_role(current_user, 'app_rw', 'MEMBER') AND NOT pg_has_role(current_user, 'app_system', 'MEMBER')
     AND (NEW.review_checks IS DISTINCT FROM OLD.review_checks OR NEW.reapply_after IS DISTINCT FROM OLD.reapply_after) THEN
    RAISE EXCEPTION 'review facts are written by reviewers only' USING ERRCODE = '42501';
  END IF;
  IF NEW.phone_e164 IS DISTINCT FROM OLD.phone_e164 THEN NEW.phone_verified_at := NULL; END IF;
  IF NEW.address_line1 IS DISTINCT FROM OLD.address_line1 OR NEW.postal_code IS DISTINCT FROM OLD.postal_code THEN
    NEW.review_checks := NEW.review_checks - 'ADDRESS';
  END IF;
  RETURN NEW;
END $$;

ALTER TABLE admin_totp ADD COLUMN locks_in_a_row smallint NOT NULL DEFAULT 0 CHECK (locks_in_a_row >= 0); -- back to 0 on a right code
