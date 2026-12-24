-- 0058 · Credits, referrals and rewards (tasks/M11-LAUNCH-PLAN.md §4.3–4.5). A credit is a discount DJL Order pays for:
-- no cash, no transfer, no purchase. Entries are only ever added; the two balances are kept by a trigger whose checks
-- make spending more than there is impossible, whatever the code above does. Forward-only.

-- ── What a person has ──
CREATE TABLE credit_accounts (
  user_id          uuid PRIMARY KEY REFERENCES users(id),
  available_cents  int NOT NULL DEFAULT 0 CHECK (available_cents >= 0),
  reserved_cents   int NOT NULL DEFAULT 0 CHECK (reserved_cents >= 0),
  earning_stopped_at timestamptz,                                            -- a refund, dispute or a person's decision ended it
  stop_reason      text CHECK (char_length(stop_reason) <= 200)
);
CREATE TABLE credit_entries (
  id                    bigserial PRIMARY KEY,
  user_id               uuid NOT NULL REFERENCES credit_accounts(user_id),
  kind                  text NOT NULL CHECK (kind IN ('EARN','RESERVE','RELEASE','SPEND','RETURN','CANCEL')),
  available_delta_cents int NOT NULL,
  reserved_delta_cents  int NOT NULL,
  source                text NOT NULL CHECK (source IN ('REFERRAL_INVITER','REFERRAL_FRIEND','REWARD','ORDER','STAFF','ACCOUNT')),
  source_id             uuid NOT NULL,                                       -- referral, reward, checkout or staff action
  effect_key            text NOT NULL UNIQUE CHECK (char_length(effect_key) <= 120),
  created_at            timestamptz NOT NULL,
  CHECK (CASE kind
    WHEN 'EARN'    THEN available_delta_cents > 0 AND reserved_delta_cents = 0
    WHEN 'RESERVE' THEN available_delta_cents < 0 AND reserved_delta_cents = -available_delta_cents
    WHEN 'RELEASE' THEN available_delta_cents > 0 AND reserved_delta_cents = -available_delta_cents
    WHEN 'SPEND'   THEN available_delta_cents = 0 AND reserved_delta_cents < 0
    WHEN 'RETURN'  THEN available_delta_cents > 0 AND reserved_delta_cents = 0
    ELSE available_delta_cents < 0 AND reserved_delta_cents = 0 END)
);
CREATE INDEX credit_entries_user ON credit_entries (user_id, id);
CREATE FUNCTION credit_entries_apply() RETURNS trigger LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
BEGIN
  UPDATE credit_accounts SET available_cents = available_cents + NEW.available_delta_cents, reserved_cents = reserved_cents + NEW.reserved_delta_cents
   WHERE user_id = NEW.user_id;
  RETURN NEW;
END $$;
CREATE TRIGGER credit_entries_apply AFTER INSERT ON credit_entries FOR EACH ROW EXECUTE FUNCTION credit_entries_apply();

-- ── A credit on an order. One per checkout; returned to the person at most once, ever. ──
CREATE TABLE order_credits (
  checkout_id      uuid PRIMARY KEY REFERENCES checkouts(id),
  user_id          uuid NOT NULL REFERENCES credit_accounts(user_id),
  store_id         uuid NOT NULL REFERENCES stores(id),
  order_id         uuid UNIQUE REFERENCES orders(id),
  reserved_cents   int NOT NULL CHECK (reserved_cents BETWEEN 1 AND 500),
  spent_cents      int NOT NULL DEFAULT 0 CHECK (spent_cents BETWEEN 0 AND 500),  -- can be less when dishes were removed
  owed_cents       int NOT NULL DEFAULT 0 CHECK (owed_cents >= 0),            -- the part our fee could not cover
  status           text NOT NULL DEFAULT 'RESERVED' CHECK (status IN ('RESERVED','SPENT','RELEASED','RETURNED','ENDED')),
  returned_from    uuid REFERENCES order_credits(checkout_id),                -- this spend used money a refund had given back
  created_at       timestamptz NOT NULL,
  updated_at       timestamptz NOT NULL,
  CHECK (spent_cents <= reserved_cents AND owed_cents <= spent_cents),
  CHECK (status NOT IN ('SPENT','RETURNED','ENDED') OR order_id IS NOT NULL)
);
CREATE INDEX order_credits_user ON order_credits (user_id, created_at);

-- ── What DJL Order owes a restaurant for credits. Negative = already repaid for an order that was refunded later. ──
CREATE TABLE store_credit_accounts (
  store_id    uuid PRIMARY KEY REFERENCES stores(id),
  owed_cents  bigint NOT NULL DEFAULT 0
);
CREATE TABLE store_credit_entries (
  id          bigserial PRIMARY KEY,
  store_id    uuid NOT NULL REFERENCES store_credit_accounts(store_id),
  kind        text NOT NULL CHECK (kind IN ('OWED','OWED_UNDONE','REPAID','REPAID_UNDONE','PAID_OUT')),
  delta_cents bigint NOT NULL,
  order_id    uuid REFERENCES orders(id),
  note        text CHECK (char_length(note) <= 200),
  created_by  uuid REFERENCES users(id),
  effect_key  text NOT NULL UNIQUE CHECK (char_length(effect_key) <= 120),
  created_at  timestamptz NOT NULL,
  CHECK (CASE WHEN kind IN ('OWED','REPAID_UNDONE') THEN delta_cents > 0 ELSE delta_cents < 0 END),
  CHECK (kind = 'PAID_OUT' OR order_id IS NOT NULL),
  CHECK (kind <> 'PAID_OUT' OR (created_by IS NOT NULL AND note IS NOT NULL))
);
CREATE INDEX store_credit_entries_store ON store_credit_entries (store_id, id);
CREATE INDEX store_credit_entries_order ON store_credit_entries (order_id);
CREATE FUNCTION store_credit_entries_apply() RETURNS trigger LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
BEGIN
  UPDATE store_credit_accounts SET owed_cents = owed_cents + NEW.delta_cents WHERE store_id = NEW.store_id;
  RETURN NEW;
END $$;
CREATE TRIGGER store_credit_entries_apply AFTER INSERT ON store_credit_entries FOR EACH ROW EXECUTE FUNCTION store_credit_entries_apply();

CREATE FUNCTION credit_entries_frozen() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'credit entries are only ever added' USING ERRCODE = '55000'; END $$;
CREATE TRIGGER credit_entries_frozen BEFORE UPDATE OR DELETE ON credit_entries FOR EACH ROW EXECUTE FUNCTION credit_entries_frozen();
CREATE TRIGGER store_credit_entries_frozen BEFORE UPDATE OR DELETE ON store_credit_entries FOR EACH ROW EXECUTE FUNCTION credit_entries_frozen();

-- ── The offer and the monthly budget. A new offer is a new row; people keep the terms they started under. ──
CREATE TABLE growth_terms (
  id                     uuid PRIMARY KEY,
  effective_from         timestamptz NOT NULL UNIQUE,
  monthly_budget_cents   int NOT NULL CHECK (monthly_budget_cents BETWEEN 0 AND 10000000),
  referral_each_cents    int NOT NULL CHECK (referral_each_cents BETWEEN 0 AND 500),
  referral_min_food_cents int NOT NULL CHECK (referral_min_food_cents >= 1000),
  hold_days              int NOT NULL CHECK (hold_days BETWEEN 7 AND 60),
  per_month_max          int NOT NULL CHECK (per_month_max BETWEEN 0 AND 100),
  lifetime_max           int NOT NULL CHECK (lifetime_max BETWEEN 0 AND 1000),
  review_every_referral  boolean NOT NULL,
  reward_cents           int NOT NULL CHECK (reward_cents BETWEEN 0 AND 500),
  reward_orders          int NOT NULL CHECK (reward_orders BETWEEN 2 AND 100),
  reward_min_food_cents  int NOT NULL CHECK (reward_min_food_cents >= 1000),
  reason                 text NOT NULL CHECK (char_length(reason) BETWEEN 1 AND 500),
  changed_by             uuid REFERENCES users(id),
  created_at             timestamptz NOT NULL
);
INSERT INTO growth_terms (id, effective_from, monthly_budget_cents, referral_each_cents, referral_min_food_cents, hold_days, per_month_max, lifetime_max,
  review_every_referral, reward_cents, reward_orders, reward_min_food_cents, reason, created_at)
  VALUES (gen_random_uuid(), '2026-01-01T00:00:00Z', 20000, 500, 2500, 7, 5, 20, true, 300, 10, 2500, 'Launch terms approved by the owner on 2026-12-24', now());

CREATE TABLE growth_budget_months (
  month        date PRIMARY KEY CHECK (extract(day FROM month) = 1),          -- Toronto calendar month
  limit_cents  int NOT NULL CHECK (limit_cents >= 0),
  used_cents   int NOT NULL DEFAULT 0 CHECK (used_cents >= 0),
  CHECK (used_cents <= limit_cents)
);

-- ── Referrals: one per invited person, for ever. ──
CREATE TABLE referral_codes (
  user_id     uuid PRIMARY KEY REFERENCES users(id),
  code        text NOT NULL UNIQUE CHECK (code ~ '^[A-HJ-NP-Z2-9]{8}$'),
  created_at  timestamptz NOT NULL
);
CREATE TABLE referrals (
  id             uuid PRIMARY KEY,
  inviter_id     uuid NOT NULL REFERENCES users(id),
  friend_id      uuid NOT NULL UNIQUE REFERENCES users(id),
  terms_id       uuid NOT NULL REFERENCES growth_terms(id),
  status         text NOT NULL DEFAULT 'JOINED' CHECK (status IN ('JOINED','ORDERED','REVIEW','QUEUED','PAID','REFUSED','REVERSED')),
  order_id       uuid UNIQUE REFERENCES orders(id),
  budget_month   date REFERENCES growth_budget_months(month),                 -- set when the money was set aside
  pay_after      timestamptz,
  flags          text[] NOT NULL DEFAULT '{}',
  refuse_reason  text CHECK (char_length(refuse_reason) <= 60),
  decided_by     uuid REFERENCES users(id),
  decided_at     timestamptz,
  joined_at      timestamptz NOT NULL,
  paid_at        timestamptz,
  version        int NOT NULL DEFAULT 0,
  CHECK (inviter_id <> friend_id),
  CHECK (status NOT IN ('ORDERED','REVIEW','QUEUED','PAID','REVERSED') OR (order_id IS NOT NULL AND pay_after IS NOT NULL)),
  CHECK (status <> 'PAID' OR (paid_at IS NOT NULL AND budget_month IS NOT NULL))
);
CREATE INDEX referrals_inviter ON referrals (inviter_id, joined_at);
CREATE INDEX referrals_due ON referrals (pay_after) WHERE status IN ('ORDERED','REVIEW','QUEUED');

-- A phone, email or card counts as new once. Kept after an account is deleted: only the hash, only for this.
CREATE TABLE growth_identities (
  kind        text NOT NULL CHECK (kind IN ('PHONE','EMAIL','CARD')),
  hash        bytea NOT NULL CHECK (octet_length(hash) = 32),
  user_id     uuid NOT NULL REFERENCES users(id),
  first_at    timestamptz NOT NULL,
  PRIMARY KEY (kind, hash)
);
CREATE INDEX growth_identities_user ON growth_identities (user_id);

-- ── Rewards: one stamp per kept order, one per person per day. ──
CREATE TABLE reward_stamps (
  order_id    uuid PRIMARY KEY REFERENCES orders(id),
  user_id     uuid NOT NULL REFERENCES users(id),
  store_id    uuid NOT NULL REFERENCES stores(id),
  terms_id    uuid NOT NULL REFERENCES growth_terms(id),
  day         date NOT NULL,
  counts_at   timestamptz NOT NULL,
  status      text NOT NULL DEFAULT 'WAITING' CHECK (status IN ('WAITING','COUNTED','USED','VOID')),
  reward_id   uuid,
  UNIQUE (user_id, day),
  CHECK ((status = 'USED') = (reward_id IS NOT NULL))
);
CREATE INDEX reward_stamps_due ON reward_stamps (counts_at) WHERE status = 'WAITING';
CREATE INDEX reward_stamps_card ON reward_stamps (user_id) WHERE status = 'COUNTED';
CREATE TABLE rewards (
  id            uuid PRIMARY KEY,
  user_id       uuid NOT NULL REFERENCES users(id),
  terms_id      uuid NOT NULL REFERENCES growth_terms(id),
  amount_cents  int NOT NULL CHECK (amount_cents BETWEEN 1 AND 500),
  status        text NOT NULL CHECK (status IN ('QUEUED','PAID')),            -- QUEUED: this month's budget is used up
  budget_month  date REFERENCES growth_budget_months(month),
  created_at    timestamptz NOT NULL,
  paid_at       timestamptz,
  CHECK ((status = 'PAID') = (paid_at IS NOT NULL AND budget_month IS NOT NULL))
);
ALTER TABLE reward_stamps ADD CONSTRAINT reward_stamps_reward FOREIGN KEY (reward_id) REFERENCES rewards(id);

DO $$ DECLARE t text; BEGIN
  FOREACH t IN ARRAY ARRAY['credit_accounts','credit_entries','order_credits','store_credit_accounts','store_credit_entries','growth_terms','growth_budget_months',
    'referral_codes','referrals','growth_identities','reward_stamps','rewards'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('CREATE POLICY system_all ON %I TO app_system USING (true) WITH CHECK (true)', t);
    EXECUTE format('REVOKE ALL ON %I FROM PUBLIC', t);
    EXECUTE format('GRANT SELECT, INSERT, UPDATE ON %I TO app_system', t);
  END LOOP;
END $$;
REVOKE UPDATE ON credit_entries, store_credit_entries, growth_terms, growth_identities FROM app_system;
GRANT USAGE ON SEQUENCE credit_entries_id_seq, store_credit_entries_id_seq TO app_system;
