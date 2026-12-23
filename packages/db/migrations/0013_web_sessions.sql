-- 0013_web_sessions: hand-written. SEC-013/SEC-014 (specs/10): passwordless OTP sign-in and server-side web sessions
-- (httpOnly cookie holds a random token; only its HMAC is stored, so a DB read never yields a usable session).
-- Rows are reachable by app_rw only through the request's own token/challenge (RLS keyed on transaction settings).

CREATE TABLE auth_challenges (
  id               uuid PRIMARY KEY,
  channel          text NOT NULL CHECK (channel IN ('EMAIL', 'SMS')),
  destination_hash bytea NOT NULL,                -- HMAC of the normalized email/phone; never the address itself
  user_id          uuid REFERENCES users(id),     -- NULL when no account matches: we answer the same way (no enumeration)
  purpose          text NOT NULL CHECK (purpose IN ('SIGN_IN', 'STEP_UP')),
  code_hash        bytea NOT NULL,                -- HMAC of the 6-digit code
  attempts         smallint NOT NULL DEFAULT 0 CHECK (attempts BETWEEN 0 AND 5),
  expires_at       timestamptz NOT NULL,
  consumed_at      timestamptz,
  created_at       timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX auth_challenges_destination ON auth_challenges(destination_hash, created_at);

CREATE TABLE web_sessions (
  id             uuid PRIMARY KEY,
  token_hash     bytea NOT NULL UNIQUE,
  user_id        uuid NOT NULL REFERENCES users(id),
  kind           text NOT NULL CHECK (kind IN ('CUSTOMER', 'MERCHANT', 'ADMIN', 'DEVICE')),
  device_id      uuid REFERENCES merchant_devices(id),
  recent_auth_at timestamptz NOT NULL,             -- last OTP verification (step-up window, 08 §2)
  last_seen_at   timestamptz NOT NULL,
  expires_at     timestamptz NOT NULL,             -- sliding: 12 h merchant, 30 d customer, 8 h admin (SEC-013)
  revoked_at     timestamptz,
  created_at     timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX web_sessions_user ON web_sessions(user_id) WHERE revoked_at IS NULL;

CREATE FUNCTION app_session_hash() RETURNS bytea LANGUAGE sql STABLE
  AS $$ SELECT decode(nullif(current_setting('app.session_hash', true), ''), 'hex') $$;
CREATE FUNCTION app_challenge_id() RETURNS uuid LANGUAGE sql STABLE
  AS $$ SELECT nullif(current_setting('app.challenge_id', true), '')::uuid $$;

ALTER TABLE auth_challenges ENABLE ROW LEVEL SECURITY;
ALTER TABLE web_sessions ENABLE ROW LEVEL SECURITY;
CREATE POLICY system_all ON auth_challenges TO app_system USING (true) WITH CHECK (true);
CREATE POLICY system_all ON web_sessions TO app_system USING (true) WITH CHECK (true);

-- Anyone may start a challenge; only the request naming that challenge id may read or spend it.
CREATE POLICY start ON auth_challenges FOR INSERT TO app_rw WITH CHECK (consumed_at IS NULL AND attempts = 0);
CREATE POLICY own ON auth_challenges FOR SELECT TO app_rw USING (id = app_challenge_id());
CREATE POLICY spend ON auth_challenges FOR UPDATE TO app_rw USING (id = app_challenge_id()) WITH CHECK (id = app_challenge_id());

-- A session is visible to the request presenting its token, and to its signed-in user (sign out everywhere, devices list).
CREATE POLICY by_token ON web_sessions FOR SELECT TO app_rw USING (token_hash = app_session_hash() OR user_id = app_user_id());
CREATE POLICY start ON web_sessions FOR INSERT TO app_rw WITH CHECK (user_id = app_user_id());
CREATE POLICY touch ON web_sessions FOR UPDATE TO app_rw
  USING (token_hash = app_session_hash() OR user_id = app_user_id()) WITH CHECK (user_id = app_user_id() OR token_hash = app_session_hash());

GRANT SELECT, INSERT, UPDATE ON auth_challenges, web_sessions TO app_rw;
GRANT SELECT, INSERT, UPDATE, DELETE ON auth_challenges, web_sessions TO app_system;

-- Sign-in must find a user before any user context exists. These return only an id or a count, nothing else.
CREATE FUNCTION auth_user_id_for_email(p_email text) RETURNS uuid LANGUAGE sql STABLE SECURITY DEFINER
  SET search_path = public, pg_temp
  AS $$ SELECT id FROM users WHERE email = lower(p_email) AND status = 'ACTIVE' $$;
CREATE FUNCTION auth_recent_challenge_count(p_destination bytea, p_since timestamptz) RETURNS int LANGUAGE sql STABLE SECURITY DEFINER
  SET search_path = public, pg_temp
  AS $$ SELECT count(*)::int FROM auth_challenges WHERE destination_hash = p_destination AND created_at >= p_since $$;
REVOKE ALL ON FUNCTION auth_user_id_for_email(text), auth_recent_challenge_count(bytea, timestamptz) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION auth_user_id_for_email(text), auth_recent_challenge_count(bytea, timestamptz) TO app_rw, app_system;
