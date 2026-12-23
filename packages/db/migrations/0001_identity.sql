-- 0001_identity: generated from specs/01-domain-model.md by packages/db/scripts/extract-ddl.mjs. Do not edit; edit 01.
CREATE EXTENSION IF NOT EXISTS postgis;
CREATE EXTENSION IF NOT EXISTS pg_trgm;
CREATE EXTENSION IF NOT EXISTS unaccent;
CREATE EXTENSION IF NOT EXISTS btree_gist;   -- for fee_policies exclusion constraint

-- unaccent() is STABLE (it reads a dictionary), so it cannot be used in an index; pin the dictionary and mark the wrapper IMMUTABLE.
CREATE FUNCTION immutable_unaccent(text) RETURNS text
  LANGUAGE sql IMMUTABLE PARALLEL SAFE STRICT
  AS $$ SELECT public.unaccent('public.unaccent'::regdictionary, $1) $$;

-- ───────────── Identity ─────────────
CREATE TABLE users (
  id              uuid PRIMARY KEY,
  auth_subject    text NOT NULL UNIQUE,            -- subject from OAuth provider
  email           text,                            -- normalized lowercase
  email_hash      bytea,
  phone_e164_enc  bytea,
  phone_hash      bytea,
  display_name    text,
  locale          text NOT NULL DEFAULT 'en-CA' CHECK (locale IN ('en-CA','fr-CA','zh-Hans')),
  marketing_opt_in_at timestamptz,                 -- CASL express consent timestamp (null = no consent)
  marketing_consent_source text,
  status          text NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE','LOCKED','DELETION_PENDING','DELETED')),
  review_mode     boolean NOT NULL DEFAULT false,          -- platform reviewer accounts (06-mcp §12): test stores + Stripe test mode only
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now(),
  version         int NOT NULL DEFAULT 0
);
CREATE UNIQUE INDEX users_email_hash_uq ON users(email_hash) WHERE email_hash IS NOT NULL AND status <> 'DELETED';

CREATE TABLE addresses (
  id              uuid PRIMARY KEY,
  user_id         uuid NOT NULL REFERENCES users(id),
  label           text CHECK (char_length(label) <= 40),   -- "Home", "Work"
  line1_enc       bytea NOT NULL,
  line2_enc       bytea,                                    -- unit / buzzer
  city            text NOT NULL,
  province        text NOT NULL CHECK (province IN ('ON','QC','BC','AB','MB','SK','NS','NB','NL','PE','YT','NT','NU')),
  postal_code     text NOT NULL CHECK (postal_code ~ '^[A-Z][0-9][A-Z] ?[0-9][A-Z][0-9]$'),
  location        geography(Point,4326) NOT NULL,           -- geocoded rooftop/interpolated
  geocode_quality text NOT NULL CHECK (geocode_quality IN ('ROOFTOP','RANGE_INTERPOLATED','GEOMETRIC_CENTER','APPROXIMATE')),
  dropoff_notes_enc bytea,                                  -- max 280 chars before encryption
  place_id        text,                                     -- Google place id (for re-geocode)
  archived_at     timestamptz,
  created_at      timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE agent_clients (                               -- MCP hosts / OAuth clients we have seen
  id              uuid PRIMARY KEY,
  oauth_client_id text NOT NULL UNIQUE,
  host            text NOT NULL CHECK (host IN ('CHATGPT','CLAUDE','GEMINI','OTHER_MCP','FIRST_PARTY')),
  display_name    text NOT NULL,
  enabled         boolean NOT NULL DEFAULT true,
  created_at      timestamptz NOT NULL DEFAULT now()
);
