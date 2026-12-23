-- 0007_platform: generated from specs/01-domain-model.md by packages/db/scripts/extract-ddl.mjs. Do not edit; edit 01.
-- ───────────── Support, notifications, reviews ─────────────
CREATE TABLE support_cases (
  id uuid PRIMARY KEY, order_id uuid REFERENCES orders(id), user_id uuid REFERENCES users(id), store_id uuid REFERENCES stores(id),
  category text NOT NULL CHECK (category IN ('MISSING_ITEM','WRONG_ITEM','QUALITY','LATE','NOT_DELIVERED','PAYMENT','ACCOUNT','ALLERGY','SAFETY','OTHER')),
  priority text NOT NULL DEFAULT 'NORMAL' CHECK (priority IN ('LOW','NORMAL','HIGH','URGENT')),
  status text NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN','WAITING_CUSTOMER','WAITING_MERCHANT','RESOLVED','CLOSED')),
  channel text NOT NULL, description text CHECK (char_length(description) <= 2000),
  photo_urls text[] NOT NULL DEFAULT '{}', resolution text, assigned_to uuid REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(), resolved_at timestamptz, version int NOT NULL DEFAULT 0
);

CREATE TABLE notifications (
  id uuid PRIMARY KEY, recipient_kind text NOT NULL, recipient_id text NOT NULL,
  channel text NOT NULL CHECK (channel IN ('SMS','EMAIL','PUSH','VOICE','IN_APP')),
  template text NOT NULL, locale text NOT NULL, order_id uuid REFERENCES orders(id),
  status text NOT NULL CHECK (status IN ('QUEUED','SENT','DELIVERED','FAILED','SUPPRESSED')),
  provider_message_id text, effect_key text NOT NULL UNIQUE, created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE reviews (                                       -- P1
  id uuid PRIMARY KEY, order_id uuid NOT NULL UNIQUE REFERENCES orders(id), user_id uuid NOT NULL REFERENCES users(id),
  store_id uuid NOT NULL REFERENCES stores(id), food_rating smallint CHECK (food_rating BETWEEN 1 AND 5),
  delivery_rating smallint CHECK (delivery_rating BETWEEN 1 AND 5), comment text CHECK (char_length(comment) <= 1000),
  status text NOT NULL DEFAULT 'PUBLISHED' CHECK (status IN ('PUBLISHED','HIDDEN','UNDER_APPEAL')),
  created_at timestamptz NOT NULL DEFAULT now()
);

-- ───────────── Platform plumbing ─────────────
CREATE TABLE capabilities (                                  -- fail-closed feature switches (see 09-admin-ops §3)
  id uuid PRIMARY KEY,
  key text NOT NULL,                                         -- e.g. 'orders.new', 'channel.chatgpt', 'delivery.uber_direct'
  scope_kind text NOT NULL CHECK (scope_kind IN ('GLOBAL','PROVINCE','CITY','STORE','CHANNEL')),
  scope_value text NOT NULL DEFAULT '*',
  enabled boolean NOT NULL,
  reason text NOT NULL, changed_by uuid NOT NULL REFERENCES users(id), changed_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (key, scope_kind, scope_value)
);

CREATE TABLE idempotency_keys (
  actor_key   text NOT NULL,                                 -- 'user:<id>' | 'guest:<cartTokenHash>' | 'merchant:<userId>' | 'system'
  operation   text NOT NULL,                                 -- 'create_cart', 'update_cart', …
  key         text NOT NULL CHECK (char_length(key) BETWEEN 8 AND 128),
  request_hash bytea NOT NULL,
  status      text NOT NULL CHECK (status IN ('IN_PROGRESS','COMPLETED')),
  response    jsonb,
  http_status smallint,
  created_at  timestamptz NOT NULL DEFAULT now(),
  expires_at  timestamptz NOT NULL,                          -- 24h; money-moving ops: 30d
  PRIMARY KEY (actor_key, operation, key)
);

CREATE TABLE outbox (
  id          bigserial PRIMARY KEY,
  topic       text NOT NULL,                                 -- 'pos.submit', 'payment.capture', 'delivery.create', 'notify.send', …
  aggregate_id uuid NOT NULL,
  effect_key  text NOT NULL UNIQUE,                          -- deterministic; sent to provider as idempotency key
  payload     jsonb NOT NULL,
  available_at timestamptz NOT NULL DEFAULT now(),
  attempts    int NOT NULL DEFAULT 0,
  status      text NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING','IN_FLIGHT','DONE','UNKNOWN','DEAD')),
  last_error  text,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX outbox_ready ON outbox(available_at) WHERE status = 'PENDING';

CREATE TABLE inbound_webhooks (
  id bigserial PRIMARY KEY,
  provider text NOT NULL, provider_event_id text NOT NULL, account_ref text,
  received_at timestamptz NOT NULL DEFAULT now(), signature_valid boolean NOT NULL,
  payload_sha256 bytea NOT NULL, payload jsonb NOT NULL,        -- PII-minimized copy; raw body not stored
  processed_at timestamptz, process_error text,
  UNIQUE (provider, provider_event_id)
);

CREATE TABLE audit_log (                                      -- append-only, no UPDATE/DELETE grants
  id bigserial PRIMARY KEY, occurred_at timestamptz NOT NULL DEFAULT now(),
  actor_kind text NOT NULL, actor_id text, actor_ip inet, channel text,
  action text NOT NULL, target_kind text NOT NULL, target_id text,
  before jsonb, after jsonb, reason text, request_id text NOT NULL
);

-- P1 ledger (double-entry, platform's own books only — never merchant funds)
CREATE TABLE ledger_journals (id uuid PRIMARY KEY, order_id uuid, kind text NOT NULL, occurred_at timestamptz NOT NULL, memo text);
CREATE TABLE ledger_lines (
  id bigserial PRIMARY KEY, journal_id uuid NOT NULL REFERENCES ledger_journals(id),
  account text NOT NULL,          -- 'platform_fee_revenue','delivery_cost','delivery_recovery','tips_payable','hst_payable','stripe_app_fee_receivable',…
  debit_cents bigint NOT NULL DEFAULT 0 CHECK (debit_cents >= 0), credit_cents bigint NOT NULL DEFAULT 0 CHECK (credit_cents >= 0),
  CHECK ((debit_cents = 0) <> (credit_cents = 0))
);
-- deferred constraint trigger: SUM(debit)=SUM(credit) per journal at COMMIT
