-- 0004_cart_quote_checkout: generated from specs/01-domain-model.md by packages/db/scripts/extract-ddl.mjs. Do not edit; edit 01.
-- ───────────── Carts, quotes, checkouts ─────────────
CREATE TABLE carts (
  id              uuid PRIMARY KEY,
  store_id        uuid NOT NULL REFERENCES stores(id),
  user_id         uuid REFERENCES users(id),                -- NULL while guest
  guest_token_hash bytea,                                   -- HMAC of guest cart token (see 06-mcp §4)
  channel         text NOT NULL CHECK (channel IN ('CHATGPT','CLAUDE','OTHER_MCP','WEB','APP')),
  agent_client_id uuid REFERENCES agent_clients(id),
  status          text NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN','LOCKED','CONVERTED','ABANDONED','EXPIRED')),
  revision        int NOT NULL DEFAULT 0,
  menu_version_id uuid NOT NULL REFERENCES menu_versions(id),
  fulfillment_type text CHECK (fulfillment_type IN ('PICKUP','DELIVERY')),
  address_id      uuid REFERENCES addresses(id),
  delivery_address_draft_enc bytea,                         -- guest-supplied address before claim (encrypted)
  scheduled_for   timestamptz,                              -- P1 scheduled orders; NULL = ASAP
  notes_for_kitchen text CHECK (char_length(notes_for_kitchen) <= 200),
  expires_at      timestamptz NOT NULL,                     -- guest: now+2h; user: now+7d (sliding)
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now(),
  CHECK (user_id IS NOT NULL OR guest_token_hash IS NOT NULL)
);
CREATE INDEX carts_user_open ON carts(user_id) WHERE status = 'OPEN';

CREATE TABLE cart_items (
  id            uuid PRIMARY KEY,
  cart_id       uuid NOT NULL REFERENCES carts(id) ON DELETE CASCADE,
  menu_item_id  uuid NOT NULL REFERENCES menu_items(id),
  stable_key    text NOT NULL,
  quantity      smallint NOT NULL CHECK (quantity BETWEEN 1 AND 99),
  options       jsonb NOT NULL DEFAULT '[]',                -- [{group_id, option_id, quantity}]
  special_instructions text CHECK (char_length(special_instructions) <= 140),
  for_person    text CHECK (char_length(for_person) <= 40), -- group orders: "Alex"
  sort          smallint NOT NULL
);

CREATE TABLE delivery_quotes (
  id              uuid PRIMARY KEY,
  cart_id         uuid NOT NULL REFERENCES carts(id),
  provider        text NOT NULL CHECK (provider IN ('UBER_DIRECT','DOORDASH_DRIVE','MERCHANT','MOCK')),
  external_quote_id text,
  fee_cents       bigint NOT NULL CHECK (fee_cents >= 0),   -- provider cost to us (pre-tax)
  customer_fee_cents bigint NOT NULL CHECK (customer_fee_cents >= 0), -- what customer pays (pre-tax)
  pickup_eta      timestamptz, dropoff_eta timestamptz,
  expires_at      timestamptz NOT NULL,
  raw_ref         text,                                     -- provider quote reference for audit (no PII)
  created_at      timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE quotes (                                        -- IMMUTABLE after insert (trigger blocks UPDATE)
  id              uuid PRIMARY KEY,
  cart_id         uuid NOT NULL REFERENCES carts(id),
  cart_revision   int NOT NULL,
  store_id        uuid NOT NULL REFERENCES stores(id),
  menu_version_id uuid NOT NULL REFERENCES menu_versions(id),
  fulfillment_type text NOT NULL CHECK (fulfillment_type IN ('PICKUP','DELIVERY')),
  address_snapshot_enc bytea,                               -- required iff DELIVERY
  delivery_quote_id uuid REFERENCES delivery_quotes(id),    -- required iff DELIVERY
  fee_policy_id   uuid NOT NULL REFERENCES fee_policies(id),
  tax_rules_version text NOT NULL,
  lines           jsonb NOT NULL,                           -- priced lines incl. options and per-line tax
  subtotal_cents  bigint NOT NULL CHECK (subtotal_cents >= 0),
  discount_cents  bigint NOT NULL DEFAULT 0 CHECK (discount_cents >= 0),
  service_fee_cents bigint NOT NULL CHECK (service_fee_cents >= 0),
  delivery_fee_cents bigint NOT NULL DEFAULT 0 CHECK (delivery_fee_cents >= 0),
  tax_cents       bigint NOT NULL CHECK (tax_cents >= 0),
  tax_breakdown   jsonb NOT NULL,                           -- [{type:'HST', rate_bp:1300, base_cents, tax_cents}]
  tip_cents       bigint NOT NULL DEFAULT 0 CHECK (tip_cents BETWEEN 0 AND 20000),
  total_cents     bigint NOT NULL CHECK (total_cents > 0),
  currency        text NOT NULL DEFAULT 'CAD' CHECK (currency = 'CAD'),
  estimated_ready_at timestamptz, estimated_dropoff_at timestamptz,
  expires_at      timestamptz NOT NULL,                     -- min(now+15m, delivery quote expiry, store close time)
  hash            bytea NOT NULL,                           -- SHA-256 over canonical JSON of everything above
  created_at      timestamptz NOT NULL DEFAULT now(),
  CHECK (total_cents = subtotal_cents - discount_cents + service_fee_cents + delivery_fee_cents + tax_cents + tip_cents),
  CHECK ((fulfillment_type = 'DELIVERY') = (delivery_quote_id IS NOT NULL)),
  UNIQUE (cart_id, cart_revision, id)
);

CREATE TABLE checkouts (
  id              uuid PRIMARY KEY,
  cart_id         uuid NOT NULL UNIQUE REFERENCES carts(id),  -- one live checkout per cart (see §5 for re-open rule)
  quote_id        uuid NOT NULL UNIQUE REFERENCES quotes(id),
  user_id         uuid REFERENCES users(id),                  -- set when claimed/authenticated on the page
  link_token_hash bytea NOT NULL,                             -- one-time link token (see 03-cart §6)
  link_token_used_at timestamptz,
  stripe_account_id text,
  stripe_checkout_session_id text UNIQUE,
  status          text NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN','AWAITING_PAYMENT','COMPLETED','EXPIRED','ABANDONED','SUPERSEDED')),
  livemode        boolean NOT NULL DEFAULT true,              -- false only for review_mode users (Stripe test keys)
  expires_at      timestamptz NOT NULL,
  created_at      timestamptz NOT NULL DEFAULT now(),
  version         int NOT NULL DEFAULT 0
);
