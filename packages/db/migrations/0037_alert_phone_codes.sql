-- A number gets a restaurant's urgent texts only after its owner read back a code (MRC-009, security review): nobody can sign
-- a stranger up for texts. Same challenge table and the same daily cap per person as the other phone codes.
ALTER TABLE auth_challenges DROP CONSTRAINT auth_challenges_purpose_check;
ALTER TABLE auth_challenges ADD CONSTRAINT auth_challenges_purpose_check
  CHECK (purpose IN ('SIGN_IN', 'STEP_UP', 'SIGN_UP', 'STORE_PHONE', 'DRIVER_PHONE', 'ALERT_PHONE'));
CREATE OR REPLACE FUNCTION store_phone_code_count(p_user uuid, p_since timestamptz) RETURNS int LANGUAGE sql STABLE SECURITY DEFINER
  SET search_path = public, pg_temp
  AS $$ SELECT count(*)::int FROM auth_challenges WHERE user_id = p_user AND purpose IN ('STORE_PHONE', 'DRIVER_PHONE', 'ALERT_PHONE') AND created_at >= p_since $$;
