-- 0014_team_onboarding: hand-written. Merchant team invites (08 §2, §7 Team) and self-serve onboarding (08 §3).
-- Invites never store the invitee's address: only the HMAC used for OTP challenges (0013) and a masked label.
-- An invite is claimed by the invitee's own OTP verification, which proves they control the address.

-- ── Sign-up uses the same OTP challenge (08 §3 step 1). ──
ALTER TABLE auth_challenges DROP CONSTRAINT auth_challenges_purpose_check;
ALTER TABLE auth_challenges ADD CONSTRAINT auth_challenges_purpose_check CHECK (purpose IN ('SIGN_IN', 'STEP_UP', 'SIGN_UP'));

-- ── Onboarding facts that 01 has no column for yet (deltas reported for 01 §3.3). ──
ALTER TABLE merchants ADD COLUMN business_type text CHECK (business_type IN ('CORPORATION', 'SOLE_PROPRIETORSHIP', 'PARTNERSHIP'));
ALTER TABLE merchants ADD COLUMN agreement_signed_name text CHECK (char_length(agreement_signed_name) <= 120);
ALTER TABLE stores ADD COLUMN geocode_quality text CHECK (geocode_quality IN ('ROOFTOP', 'RANGE_INTERPOLATED', 'GEOMETRIC_CENTER', 'APPROXIMATE'));
ALTER TABLE stores ADD COLUMN onboarding_steps smallint[] NOT NULL DEFAULT '{}';   -- steps the owner saved (08 §3)

-- ── Pending invites ──
CREATE TABLE merchant_invites (
  id            uuid PRIMARY KEY,
  merchant_id   uuid NOT NULL REFERENCES merchants(id),
  email_hash    bytea NOT NULL,                                   -- HMAC of the normalized email (same key as auth_challenges)
  email_masked  text NOT NULL CHECK (char_length(email_masked) <= 80), -- "o•••@chatime.test", for the team list only
  role          text NOT NULL CHECK (role IN ('OWNER', 'MANAGER', 'STAFF')),
  store_ids     uuid[],                                           -- NULL = all stores of the merchant
  invited_by    uuid NOT NULL REFERENCES users(id),
  expires_at    timestamptz NOT NULL,                             -- 72 h
  claimed_at    timestamptz,
  claimed_by    uuid REFERENCES users(id),
  revoked_at    timestamptz,
  created_at    timestamptz NOT NULL DEFAULT now(),
  CHECK ((claimed_at IS NULL) = (claimed_by IS NULL))
);
CREATE UNIQUE INDEX merchant_invites_open_uq ON merchant_invites(merchant_id, email_hash) WHERE claimed_at IS NULL AND revoked_at IS NULL;
CREATE INDEX merchant_invites_email ON merchant_invites(email_hash) WHERE claimed_at IS NULL AND revoked_at IS NULL;

ALTER TABLE merchant_invites ENABLE ROW LEVEL SECURITY;
CREATE POLICY system_all ON merchant_invites TO app_system USING (true) WITH CHECK (true);
CREATE POLICY own ON merchant_invites TO app_rw
  USING (merchant_id = ANY (app_merchant_ids())) WITH CHECK (merchant_id = ANY (app_merchant_ids()));
GRANT SELECT, INSERT, UPDATE ON merchant_invites TO app_rw;
GRANT SELECT, INSERT, UPDATE, DELETE ON merchant_invites TO app_system;

CREATE FUNCTION mask_email(p_email text) RETURNS text LANGUAGE sql IMMUTABLE
  AS $$ SELECT CASE WHEN p_email IS NULL OR position('@' IN p_email) < 2 THEN '•••'
                    ELSE left(p_email, 1) || '•••@' || split_part(p_email, '@', 2) END $$;

-- Team list: users rows are private to their owner under RLS, so co-members are read here, limited to a merchant
-- the caller is an active member of. Returns a masked email only.
CREATE FUNCTION team_members(p_merchant uuid)
  RETURNS TABLE (user_id uuid, display_name text, email_masked text, role text, store_ids uuid[], joined_at timestamptz, last_active_at timestamptz)
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp
  AS $$
    SELECT m.user_id, u.display_name, mask_email(u.email), m.role, m.store_ids, m.created_at,
           (SELECT max(s.last_seen_at) FROM web_sessions s WHERE s.user_id = m.user_id)
    FROM merchant_members m JOIN users u ON u.id = m.user_id
    WHERE m.merchant_id = p_merchant AND m.revoked_at IS NULL
      AND p_merchant = ANY (app_merchant_ids())
      AND EXISTS (SELECT 1 FROM merchant_members me
                  WHERE me.merchant_id = p_merchant AND me.user_id = app_user_id() AND me.revoked_at IS NULL)
    ORDER BY m.created_at, m.user_id
  $$;

-- Claim open invites for the address proven by the OTP challenge this transaction just spent (verifySignIn).
-- A re-invited former member is reactivated; an active member keeps their current role (change it explicitly).
CREATE FUNCTION claim_merchant_invites(p_now timestamptz) RETURNS int LANGUAGE plpgsql SECURITY DEFINER
  SET search_path = public, pg_temp
  AS $$
DECLARE
  v_user uuid := app_user_id();
  v_hash bytea;
  v_n int := 0;
  r record;
BEGIN
  IF v_user IS NULL OR app_challenge_id() IS NULL THEN RETURN 0; END IF;
  SELECT destination_hash INTO v_hash FROM auth_challenges
   WHERE id = app_challenge_id() AND user_id = v_user AND consumed_at IS NOT NULL AND purpose IN ('SIGN_IN', 'SIGN_UP');
  IF v_hash IS NULL THEN RETURN 0; END IF;
  FOR r IN SELECT i.id, i.merchant_id, i.role, i.store_ids, i.invited_by FROM merchant_invites i
            WHERE i.email_hash = v_hash AND i.claimed_at IS NULL AND i.revoked_at IS NULL AND i.expires_at > p_now
            ORDER BY i.created_at FOR UPDATE LOOP
    INSERT INTO merchant_members (merchant_id, user_id, role, store_ids, invited_by, created_at)
      VALUES (r.merchant_id, v_user, r.role, r.store_ids, r.invited_by, p_now)
      ON CONFLICT (merchant_id, user_id) DO UPDATE
        SET role = EXCLUDED.role, store_ids = EXCLUDED.store_ids, invited_by = EXCLUDED.invited_by,
            created_at = EXCLUDED.created_at, revoked_at = NULL
        WHERE merchant_members.revoked_at IS NOT NULL;
    UPDATE merchant_invites SET claimed_at = p_now, claimed_by = v_user WHERE id = r.id;
    v_n := v_n + 1;
  END LOOP;
  RETURN v_n;
END $$;

-- Agreement step (08 §3 step 8): the owner's fee-payer choice becomes the store's fee policy at the platform
-- default amount. fee_policies stays read-only for app_rw; this is the one narrow write path, DRAFT stores only.
CREATE FUNCTION onboarding_set_fee_payer(p_id uuid, p_store uuid, p_payer text, p_now timestamptz) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER
  SET search_path = public, pg_temp
  AS $$
DECLARE
  v_user uuid := app_user_id();
  v_amount bigint;
BEGIN
  IF p_payer NOT IN ('CUSTOMER', 'MERCHANT') THEN RAISE EXCEPTION 'invalid fee payer' USING ERRCODE = '22023'; END IF;
  IF v_user IS NULL OR NOT EXISTS (
    SELECT 1 FROM stores s JOIN merchant_members m ON m.merchant_id = s.merchant_id
     WHERE s.id = p_store AND s.status = 'DRAFT' AND s.merchant_id = ANY (app_merchant_ids())
       AND m.user_id = v_user AND m.role = 'OWNER' AND m.revoked_at IS NULL
       AND (m.store_ids IS NULL OR p_store = ANY (m.store_ids))) THEN
    RAISE EXCEPTION 'fee payer change not allowed' USING ERRCODE = '42501';
  END IF;
  SELECT amount_cents INTO v_amount FROM fee_policies
   WHERE store_id IS NULL AND effective_from <= p_now AND (effective_to IS NULL OR effective_to > p_now)
   ORDER BY effective_from DESC LIMIT 1;
  IF v_amount IS NULL THEN RAISE EXCEPTION 'no platform fee policy' USING ERRCODE = 'P0002'; END IF;
  UPDATE fee_policies SET effective_to = greatest(effective_from, p_now)
   WHERE store_id = p_store AND (effective_to IS NULL OR effective_to > p_now);
  INSERT INTO fee_policies (id, store_id, payer, amount_cents, effective_from, approved_by, created_at)
    VALUES (p_id, p_store, p_payer, v_amount, p_now, v_user, p_now);
  RETURN p_id;
END $$;

REVOKE ALL ON FUNCTION team_members(uuid), claim_merchant_invites(timestamptz), onboarding_set_fee_payer(uuid, uuid, text, timestamptz) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION team_members(uuid), claim_merchant_invites(timestamptz), onboarding_set_fee_payer(uuid, uuid, text, timestamptz)
  TO app_rw, app_system;
