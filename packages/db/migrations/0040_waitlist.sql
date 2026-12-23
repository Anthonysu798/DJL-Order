-- 0040 · Waitlist (EC-003, 09 §3 `signup.merchants`): one email when Maple opens somewhere, or when restaurants can sign up
-- there again. CASL: asked for by the person, one message, and the address is erased after it. Forward-only.
CREATE TABLE waitlist_entries (
  id            uuid PRIMARY KEY,
  kind          text NOT NULL CHECK (kind IN ('CUSTOMER', 'RESTAURANT')),
  email_enc     bytea,                                            -- AES-GCM; NULL once the one email went out
  email_hash    bytea NOT NULL,                                   -- HMAC, same key as users.email_hash
  place         text NOT NULL CHECK (char_length(place) BETWEEN 2 AND 60),
  province      text NOT NULL CHECK (province ~ '^[A-Z]{2}$'),
  place_key     text NOT NULL CHECK (char_length(place_key) BETWEEN 2 AND 60),
  locale        text NOT NULL CHECK (locale IN ('en-CA', 'fr-CA', 'zh-Hans', 'zh-Hant')),
  text_version  text NOT NULL,                                    -- which wording the person agreed to
  created_at    timestamptz NOT NULL,
  invited_at    timestamptz,
  UNIQUE (kind, email_hash, province, place_key)
);
CREATE INDEX waitlist_places ON waitlist_entries (kind, province, place_key) WHERE invited_at IS NULL;
ALTER TABLE waitlist_entries ENABLE ROW LEVEL SECURITY;
CREATE POLICY system_all ON waitlist_entries TO app_system USING (true) WITH CHECK (true);
GRANT SELECT, INSERT, UPDATE, DELETE ON waitlist_entries TO app_system;

-- Joining is all the public side can do: it can't read the list, and it says nothing about who is on it.
CREATE FUNCTION waitlist_join(p_id uuid, p_kind text, p_email_enc bytea, p_email_hash bytea, p_place text, p_province text, p_place_key text, p_locale text, p_text_version text, p_now timestamptz) RETURNS void
  LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path = public, pg_temp
  AS $$
    INSERT INTO waitlist_entries (id, kind, email_enc, email_hash, place, province, place_key, locale, text_version, created_at)
    VALUES (p_id, p_kind, p_email_enc, p_email_hash, p_place, p_province, p_place_key, p_locale, p_text_version, p_now)
    ON CONFLICT (kind, email_hash, province, place_key) DO UPDATE
      SET id = EXCLUDED.id, email_enc = EXCLUDED.email_enc, place = EXCLUDED.place, locale = EXCLUDED.locale, text_version = EXCLUDED.text_version, created_at = EXCLUDED.created_at, invited_at = NULL
      WHERE waitlist_entries.invited_at IS NOT NULL AND waitlist_entries.email_enc IS NULL
  $$;
REVOKE ALL ON FUNCTION waitlist_join(uuid, text, bytea, bytea, text, text, text, text, text, timestamptz) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION waitlist_join(uuid, text, bytea, bytea, text, text, text, text, text, timestamptz) TO app_rw;
