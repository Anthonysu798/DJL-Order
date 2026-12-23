-- 0039 · Passkeys (WebAuthn): sign-in for restaurant people (SEC-014) and the staff second factor (SEC-015, 09 §1). Forward-only.
-- The two never mix: a passkey made on an ordinary account must not open the staff console, so each row has one scope.
CREATE TABLE passkeys (
  id             uuid PRIMARY KEY,
  user_id        uuid NOT NULL REFERENCES users(id),
  scope          text NOT NULL CHECK (scope IN ('SIGN_IN', 'STAFF')),
  credential_id  text NOT NULL UNIQUE CHECK (char_length(credential_id) BETWEEN 16 AND 1400),   -- base64url, chosen by the device
  public_key     bytea NOT NULL CHECK (octet_length(public_key) <= 4096),                       -- COSE; not a secret
  sign_count     bigint NOT NULL DEFAULT 0 CHECK (sign_count >= 0),                             -- going backwards means a copied key
  transports     text[] NOT NULL DEFAULT '{}',
  label          text NOT NULL CHECK (char_length(label) BETWEEN 1 AND 40),
  created_at     timestamptz NOT NULL,
  last_used_at   timestamptz
);
CREATE INDEX passkeys_user_idx ON passkeys (user_id, scope);
ALTER TABLE passkeys ENABLE ROW LEVEL SECURITY;
CREATE POLICY system_all ON passkeys TO app_system USING (true) WITH CHECK (true);
-- People see and change their own sign-in passkeys. Staff ones exist only for the audited admin services.
CREATE POLICY own ON passkeys TO app_rw USING (user_id = app_user_id() AND scope = 'SIGN_IN') WITH CHECK (user_id = app_user_id() AND scope = 'SIGN_IN');
GRANT SELECT, INSERT, UPDATE, DELETE ON passkeys TO app_rw, app_system;

-- Challenges are signed by the server and stored nowhere until they are answered; then they can't be answered again.
CREATE TABLE passkey_challenges_used (
  challenge   text PRIMARY KEY CHECK (char_length(challenge) <= 200),
  expires_at  timestamptz NOT NULL
);
ALTER TABLE passkey_challenges_used ENABLE ROW LEVEL SECURITY;
CREATE POLICY system_all ON passkey_challenges_used TO app_system USING (true) WITH CHECK (true);
GRANT SELECT, INSERT, DELETE ON passkey_challenges_used TO app_system;

-- True once per challenge.
CREATE FUNCTION passkey_challenge_use(p_challenge text, p_expires timestamptz) RETURNS boolean
  LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path = public, pg_temp
  AS $$
    WITH ins AS (INSERT INTO passkey_challenges_used (challenge, expires_at) VALUES (p_challenge, p_expires) ON CONFLICT DO NOTHING RETURNING 1)
    SELECT EXISTS (SELECT 1 FROM ins)
  $$;
-- Sign-in must find the key before it knows the person. Returns the public half only, for active accounts.
CREATE FUNCTION passkey_for_sign_in(p_credential text)
  RETURNS TABLE (id uuid, user_id uuid, public_key bytea, sign_count bigint, transports text[])
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp
  AS $$
    SELECT k.id, k.user_id, k.public_key, k.sign_count, k.transports FROM passkeys k JOIN users u ON u.id = k.user_id
     WHERE k.credential_id = p_credential AND k.scope = 'SIGN_IN' AND u.status = 'ACTIVE'
  $$;
REVOKE ALL ON FUNCTION passkey_challenge_use(text, timestamptz), passkey_for_sign_in(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION passkey_challenge_use(text, timestamptz), passkey_for_sign_in(text) TO app_rw, app_system;
