-- 0002_merchants_stores: generated from specs/01-domain-model.md by packages/db/scripts/extract-ddl.mjs. Do not edit; edit 01.
-- ───────────── Merchants & stores ─────────────
CREATE TABLE merchants (
  id              uuid PRIMARY KEY,
  legal_name      text NOT NULL,
  operating_name  text NOT NULL,
  business_number text,                                     -- CRA BN (9 digits) — optional at signup, required before LIVE
  gst_hst_number  text,                                     -- e.g. 123456789RT0001; NULL if small supplier (flag!)
  qst_number      text,                                     -- Quebec only
  contact_email   text NOT NULL,
  contact_phone_e164 text NOT NULL,
  agreement_version text,                                   -- merchant terms accepted
  agreement_accepted_at timestamptz,
  agreement_accepted_by uuid REFERENCES users(id),
  status          text NOT NULL DEFAULT 'ONBOARDING' CHECK (status IN ('ONBOARDING','ACTIVE','SUSPENDED','OFFBOARDED')),
  created_at      timestamptz NOT NULL DEFAULT now(),
  version         int NOT NULL DEFAULT 0
);

CREATE TABLE merchant_members (
  merchant_id     uuid NOT NULL REFERENCES merchants(id),
  user_id         uuid NOT NULL REFERENCES users(id),
  role            text NOT NULL CHECK (role IN ('OWNER','MANAGER','STAFF')),
  store_ids       uuid[] ,                                  -- NULL = all stores of merchant
  invited_by      uuid REFERENCES users(id),
  created_at      timestamptz NOT NULL DEFAULT now(),
  revoked_at      timestamptz,
  PRIMARY KEY (merchant_id, user_id)
);

CREATE TABLE stripe_accounts (
  merchant_id     uuid PRIMARY KEY REFERENCES merchants(id),
  account_id      text NOT NULL UNIQUE,                     -- acct_...
  card_payments_status text NOT NULL DEFAULT 'inactive' CHECK (card_payments_status IN ('active','pending','inactive','restricted')),
  requirements_due jsonb NOT NULL DEFAULT '[]',
  apple_pay_domain_registered boolean NOT NULL DEFAULT false,
  updated_at      timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE stores (
  id              uuid PRIMARY KEY,
  merchant_id     uuid NOT NULL REFERENCES merchants(id),
  slug            text NOT NULL UNIQUE CHECK (slug ~ '^[a-z0-9-]{3,60}$'),
  name            text NOT NULL,
  name_i18n       jsonb NOT NULL DEFAULT '{}',              -- {"fr-CA": "...", "zh-Hans": "..."}
  description     text,
  cuisine_tags    text[] NOT NULL DEFAULT '{}',             -- controlled vocabulary (see 02-catalog §6)
  price_level     smallint CHECK (price_level BETWEEN 1 AND 4),
  phone_e164      text NOT NULL,
  address_line1   text NOT NULL,
  city            text NOT NULL,
  province        text NOT NULL,
  postal_code     text NOT NULL,
  location        geography(Point,4326) NOT NULL,
  timezone        text NOT NULL DEFAULT 'America/Toronto',
  pickup_instructions text,
  hero_image_url  text,
  logo_url        text,
  status          text NOT NULL DEFAULT 'DRAFT' CHECK (status IN ('DRAFT','READY_FOR_REVIEW','LIVE','PAUSED','SUSPENDED','RETIRED')),
  pause_reason    text,
  paused_until    timestamptz,                              -- "busy" pause auto-resumes
  accepts_pickup  boolean NOT NULL DEFAULT true,
  accepts_delivery boolean NOT NULL DEFAULT false,
  delivery_mode   text NOT NULL DEFAULT 'PLATFORM_COURIER_API' CHECK (delivery_mode IN ('PLATFORM_COURIER_API','MERCHANT_DRIVERS','BOTH')),
  prep_time_minutes smallint NOT NULL DEFAULT 15 CHECK (prep_time_minutes BETWEEN 3 AND 120),
  busy_extra_minutes smallint NOT NULL DEFAULT 0 CHECK (busy_extra_minutes BETWEEN 0 AND 90),
  accept_timeout_seconds smallint NOT NULL DEFAULT 180 CHECK (accept_timeout_seconds BETWEEN 60 AND 600),
  auto_accept     boolean NOT NULL DEFAULT false,           -- allowed only when POS confirms acceptance or owner opts in
  min_order_cents bigint NOT NULL DEFAULT 0 CHECK (min_order_cents >= 0),
  max_order_cents bigint NOT NULL DEFAULT 50000 CHECK (max_order_cents BETWEEN 1000 AND 500000),
  order_source    text NOT NULL DEFAULT 'DIRECT' CHECK (order_source IN ('DIRECT','POS')), -- where orders are sent
  active_menu_version_id uuid,                              -- FK added below
  rating_avg      numeric(3,2), rating_count int NOT NULL DEFAULT 0,  -- P1
  search_doc      tsvector,                                 -- maintained by trigger: name + cuisines + top items
  created_at      timestamptz NOT NULL DEFAULT now(),
  live_at         timestamptz,
  version         int NOT NULL DEFAULT 0
);
CREATE INDEX stores_location_gix ON stores USING gist(location);
CREATE INDEX stores_search_gin ON stores USING gin(search_doc);
CREATE INDEX stores_name_trgm ON stores USING gin(name gin_trgm_ops);

CREATE TABLE store_hours (                                  -- weekly schedule, store-local time
  store_id   uuid NOT NULL REFERENCES stores(id),
  weekday    smallint NOT NULL CHECK (weekday BETWEEN 1 AND 7),  -- ISO: 1=Mon
  opens_at   time NOT NULL,
  closes_at  time NOT NULL,                                  -- may be < opens_at → closes after midnight
  service    text NOT NULL DEFAULT 'ALL' CHECK (service IN ('ALL','PICKUP','DELIVERY')),
  PRIMARY KEY (store_id, weekday, opens_at, service)
);
CREATE TABLE store_hours_overrides (                        -- holidays, special closures
  id uuid PRIMARY KEY, store_id uuid NOT NULL REFERENCES stores(id),
  date date NOT NULL, closed boolean NOT NULL, opens_at time, closes_at time, note text
);

CREATE TABLE delivery_zones (
  id         uuid PRIMARY KEY,
  store_id   uuid NOT NULL REFERENCES stores(id),
  kind       text NOT NULL CHECK (kind IN ('RADIUS','POLYGON')),
  radius_m   int CHECK (radius_m BETWEEN 500 AND 15000),
  polygon    geography(Polygon,4326),
  mode       text NOT NULL CHECK (mode IN ('PLATFORM_COURIER_API','MERCHANT_DRIVERS')),
  merchant_delivery_fee_cents bigint CHECK (merchant_delivery_fee_cents BETWEEN 0 AND 3000), -- for MERCHANT_DRIVERS
  merchant_delivery_eta_minutes smallint,
  active     boolean NOT NULL DEFAULT true
);

CREATE TABLE fee_policies (
  id            uuid PRIMARY KEY,
  store_id      uuid REFERENCES stores(id),                 -- NULL = platform default
  payer         text NOT NULL CHECK (payer IN ('CUSTOMER','MERCHANT','NONE')),
  amount_cents  bigint NOT NULL CHECK (amount_cents BETWEEN 0 AND 500),
  effective_from timestamptz NOT NULL,
  effective_to   timestamptz,
  approved_by   uuid NOT NULL REFERENCES users(id),
  merchant_notified_at timestamptz,                         -- ≥ 14 days before effective_from for increases
  created_at    timestamptz NOT NULL DEFAULT now(),
  CHECK (payer <> 'NONE' OR amount_cents = 0),
  EXCLUDE USING gist (coalesce(store_id,'00000000-0000-0000-0000-000000000000'::uuid) WITH =,
                      tstzrange(effective_from, effective_to) WITH &&)   -- no overlapping policies (needs btree_gist)
);

-- ───────────── POS ─────────────
CREATE TABLE pos_connections (
  id            uuid PRIMARY KEY,
  store_id      uuid NOT NULL REFERENCES stores(id),
  provider      text NOT NULL CHECK (provider IN ('SQUARE','CLOVER','DELIVERECT','STREAM','OTTER','TOAST','LIGHTSPEED_K','MOCK')),
  external_merchant_id text NOT NULL,
  external_location_id text NOT NULL,
  credentials_secret_ref text NOT NULL,                     -- pointer into secret manager; tokens never in DB
  scopes        text[] NOT NULL,
  capabilities  text[] NOT NULL,
  status        text NOT NULL CHECK (status IN ('PENDING','ACTIVE','DEGRADED','REVOKED')),
  last_catalog_sync_at timestamptz,
  last_error    text,
  created_at    timestamptz NOT NULL DEFAULT now(),
  UNIQUE (provider, external_location_id)                   -- one external location ↔ one store
);
CREATE UNIQUE INDEX pos_one_active_per_store ON pos_connections(store_id) WHERE status IN ('PENDING','ACTIVE','DEGRADED');
