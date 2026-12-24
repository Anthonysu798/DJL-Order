-- 0059 · The restaurant's own courier account, POS links, payout notices and how a store joined
-- (tasks/M11-LAUNCH-PLAN.md §4.6–4.9). Forward-only.

-- Keys a restaurant or a provider gave us. Sealed with their own key (CREDENTIALS_KEY_HEX); only app_system can read the
-- sealed form, and nothing ever returns it. pos_connections.credentials_secret_ref points here by id.
CREATE TABLE provider_credentials (
  id           uuid PRIMARY KEY,
  store_id     uuid NOT NULL REFERENCES stores(id),
  provider     text NOT NULL CHECK (provider IN ('UBER_DIRECT','DOORDASH_DRIVE','SQUARE','DELIVERECT')),
  sealed       bytea,                                                        -- NULL once revoked: the keys are erased
  key_version  smallint NOT NULL,
  expires_at   timestamptz,
  created_by   uuid NOT NULL REFERENCES users(id),
  created_at   timestamptz NOT NULL,
  rotated_at   timestamptz,
  revoked_at   timestamptz,
  CHECK ((revoked_at IS NULL) = (sealed IS NOT NULL))
);
CREATE INDEX provider_credentials_store ON provider_credentials (store_id, provider) WHERE revoked_at IS NULL;

CREATE TABLE courier_accounts (
  id                   uuid PRIMARY KEY,
  store_id             uuid NOT NULL REFERENCES stores(id),
  provider             text NOT NULL CHECK (provider IN ('UBER_DIRECT','DOORDASH_DRIVE','MOCK')),
  external_customer_id text NOT NULL CHECK (char_length(external_customer_id) BETWEEN 1 AND 120),
  external_store_id    text CHECK (char_length(external_store_id) <= 120),
  setup                text NOT NULL CHECK (setup IN ('PARTNER','OWN_KEYS')), -- under our parent account, or the owner's own keys
  credentials_id       uuid REFERENCES provider_credentials(id),
  status               text NOT NULL CHECK (status IN ('PENDING','ACTIVE','SUSPENDED','DISCONNECTED')),
  livemode             boolean NOT NULL,
  last_error           text CHECK (char_length(last_error) <= 200),
  connected_by         uuid NOT NULL REFERENCES users(id),
  connected_at         timestamptz NOT NULL,
  checked_at           timestamptz,
  version              int NOT NULL DEFAULT 0,
  CHECK (setup = 'PARTNER' OR status = 'DISCONNECTED' OR credentials_id IS NOT NULL)
);
CREATE UNIQUE INDEX courier_accounts_one ON courier_accounts (store_id, provider) WHERE status <> 'DISCONNECTED';

-- Who the courier company bills. Fixed when the order is priced, so changing the setting never changes an old order.
ALTER TABLE delivery_quotes ADD COLUMN billed_to text NOT NULL DEFAULT 'PLATFORM' CHECK (billed_to IN ('PLATFORM','RESTAURANT'));
ALTER TABLE delivery_quotes ADD COLUMN courier_account_id uuid REFERENCES courier_accounts(id);
ALTER TABLE delivery_quotes ADD CONSTRAINT delivery_quotes_billing CHECK (billed_to = 'PLATFORM' OR courier_account_id IS NOT NULL);
ALTER TABLE deliveries ADD COLUMN billed_to text NOT NULL DEFAULT 'PLATFORM' CHECK (billed_to IN ('PLATFORM','RESTAURANT'));
ALTER TABLE deliveries ADD COLUMN courier_account_id uuid REFERENCES courier_accounts(id);
ALTER TABLE deliveries ADD COLUMN restaurant_extra_cents bigint NOT NULL DEFAULT 0 CHECK (restaurant_extra_cents >= 0); -- price rise the restaurant agreed to

-- One-time state of an OAuth connect, so nobody can attach their account to someone else's store.
CREATE TABLE provider_connect_states (
  state_hash   bytea PRIMARY KEY CHECK (octet_length(state_hash) = 32),
  store_id     uuid NOT NULL REFERENCES stores(id),
  user_id      uuid NOT NULL REFERENCES users(id),
  provider     text NOT NULL CHECK (provider IN ('SQUARE','DELIVERECT')),
  verifier_enc bytea,
  expires_at   timestamptz NOT NULL,
  used_at      timestamptz
);

-- ── Payouts as Stripe reports them (04 §11): notices to the owner and the statement. No bank details. ──
CREATE TABLE merchant_payouts (
  id                uuid PRIMARY KEY,
  merchant_id       uuid NOT NULL REFERENCES merchants(id),
  stripe_account_id text NOT NULL,
  payout_ref        text NOT NULL,
  amount_cents      bigint NOT NULL,                                         -- negative: Stripe took money back from the bank account
  status            text NOT NULL CHECK (status IN ('pending','in_transit','paid','failed','canceled')),
  arrival_on        date,
  failure_code      text CHECK (char_length(failure_code) <= 60),
  livemode          boolean NOT NULL,
  created_at        timestamptz NOT NULL,
  updated_at        timestamptz NOT NULL,
  UNIQUE (stripe_account_id, payout_ref)
);
CREATE INDEX merchant_payouts_recent ON merchant_payouts (merchant_id, created_at DESC);

ALTER TABLE stores ADD COLUMN joined_via text NOT NULL DEFAULT 'DIRECT' CHECK (joined_via IN ('DIRECT','PARTNER'));

DO $$ DECLARE t text; BEGIN
  FOREACH t IN ARRAY ARRAY['provider_credentials','courier_accounts','provider_connect_states','merchant_payouts'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('CREATE POLICY system_all ON %I TO app_system USING (true) WITH CHECK (true)', t);
    EXECUTE format('REVOKE ALL ON %I FROM PUBLIC', t);
    EXECUTE format('GRANT SELECT, INSERT, UPDATE ON %I TO app_system', t);
  END LOOP;
END $$;
CREATE POLICY own ON merchant_payouts FOR SELECT TO app_rw USING (merchant_id = ANY (app_merchant_ids()));
GRANT SELECT ON merchant_payouts TO app_rw;
