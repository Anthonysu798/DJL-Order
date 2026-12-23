-- 0008_additions: generated from specs/01-domain-model.md by packages/db/scripts/extract-ddl.mjs. Do not edit; edit 01.
-- ── from 02 Catalog & POS ──
ALTER TABLE orders ADD COLUMN pos_connection_id uuid REFERENCES pos_connections(id);
ALTER TABLE orders ADD CONSTRAINT orders_pos_status_ck CHECK (pos_status IN ('NOT_REQUIRED','PENDING','SUBMITTED','CONFIRMED','UNKNOWN','FAILED'));
ALTER TABLE menu_versions ADD COLUMN review_status text NOT NULL DEFAULT 'NONE'
  CHECK (review_status IN ('NONE','OWNER_REVIEW','ADMIN_REVIEW','APPROVED'));
ALTER TABLE menu_versions ADD COLUMN source_ref text;                 -- POS catalog version / import file id
ALTER TABLE pos_connections ADD COLUMN consecutive_failures int NOT NULL DEFAULT 0;
ALTER TABLE pos_connections ADD COLUMN degraded_since timestamptz;
ALTER TABLE pos_connections ADD COLUMN auto_publish boolean NOT NULL DEFAULT true;
CREATE TABLE srm_certified_pos (provider text PRIMARY KEY, verified_at timestamptz NOT NULL, evidence_url text NOT NULL);

-- ── from 05 Fulfillment & delivery ──
ALTER TABLE stores ADD COLUMN delivery_subsidy_cents bigint NOT NULL DEFAULT 0 CHECK (delivery_subsidy_cents BETWEEN 0 AND 2000);
ALTER TABLE stores ADD COLUMN free_delivery_threshold_cents bigint CHECK (free_delivery_threshold_cents IS NULL OR free_delivery_threshold_cents >= 1000);
CREATE TABLE store_drivers (
  id uuid PRIMARY KEY, store_id uuid NOT NULL REFERENCES stores(id),
  display_name text NOT NULL CHECK (char_length(display_name) <= 40),
  phone_e164_enc bytea NOT NULL, phone_hash bytea NOT NULL,
  status text NOT NULL DEFAULT 'INVITED' CHECK (status IN ('INVITED','ACTIVE','DEACTIVATED')),
  invited_by uuid NOT NULL REFERENCES users(id), verified_at timestamptz, created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (store_id, phone_hash)
);
ALTER TABLE deliveries ADD COLUMN driver_id uuid REFERENCES store_drivers(id);
-- driver optional for MERCHANT (staff may deliver without a registered driver profile), forbidden for courier providers
ALTER TABLE deliveries ADD CONSTRAINT deliveries_driver_ck CHECK (driver_id IS NULL OR provider = 'MERCHANT');
ALTER TABLE deliveries ADD COLUMN driver_token_hash bytea, ADD COLUMN driver_token_expires_at timestamptz;
ALTER TABLE deliveries ADD COLUMN delivery_quote_id uuid REFERENCES delivery_quotes(id);
ALTER TABLE deliveries ADD COLUMN platform_absorbed_cents bigint NOT NULL DEFAULT 0 CHECK (platform_absorbed_cents >= 0); -- price drift (≤ $1 rule in 05) + courier cancel/wait fees
ALTER TABLE deliveries ADD COLUMN pickup_ready_at timestamptz, ADD COLUMN assigned_at timestamptz, ADD COLUMN arrived_pickup_at timestamptz,
                       ADD COLUMN picked_up_at timestamptz, ADD COLUMN delivered_at timestamptz;
ALTER TABLE deliveries ADD COLUMN cancel_reason text CHECK (cancel_reason IN
  ('COURIER_CANCELED','NO_COURIER','PROVIDER_ERROR','ORDER_CANCELED','SWITCH_PROVIDER','SWITCH_TO_MERCHANT','OTHER'));
ALTER TABLE delivery_quotes ADD COLUMN mode text NOT NULL DEFAULT 'PLATFORM_COURIER_API' CHECK (mode IN ('PLATFORM_COURIER_API','MERCHANT_DRIVERS'));
ALTER TABLE delivery_quotes ADD COLUMN precision text NOT NULL DEFAULT 'EXACT' CHECK (precision IN ('EXACT','ESTIMATE'));
ALTER TABLE delivery_quotes ADD COLUMN address_hash bytea;            -- HMAC of normalized address; NULL iff precision = ESTIMATE
ALTER TABLE delivery_quotes ADD CONSTRAINT delivery_quotes_precision_ck CHECK ((precision = 'ESTIMATE') = (address_hash IS NULL));
ALTER TABLE delivery_quotes ADD COLUMN pickup_to_dropoff_seconds int;
ALTER TABLE orders ADD COLUMN dropoff_code text CHECK (dropoff_code ~ '^[0-9]{4}$');
ALTER TABLE orders ADD COLUMN dropoff_code_failures smallint NOT NULL DEFAULT 0;
ALTER TABLE orders ADD COLUMN late_attribution text CHECK (late_attribution IN ('MERCHANT','COURIER','PLATFORM','CUSTOMER','EXTERNAL','UNKNOWN'));
ALTER TABLE orders ADD COLUMN late_minutes int;
CREATE TABLE delivery_price_bands (                                   -- postal-code-only fee ranges (ESTIMATE quotes)
  city text NOT NULL, min_km numeric(4,1) NOT NULL, max_km numeric(4,1) NOT NULL,
  low_cents bigint NOT NULL, high_cents bigint NOT NULL CHECK (high_cents >= low_cents), sample_size int NOT NULL DEFAULT 0,
  refreshed_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY (city, min_km)
);
-- quotes.address_snapshot_enc JSON shape (encrypted): {line1,line2,buzzer,city,province,postal_code,lat,lng,notes,
--   leave_at_door,recipient_first_name,recipient_last_initial,phone_e164}; sole source for provider dropoff fields and the driver page.

-- ── from 08 Merchant dashboard ──
CREATE TABLE merchant_devices (
  id uuid PRIMARY KEY, store_id uuid NOT NULL REFERENCES stores(id), user_id uuid NOT NULL REFERENCES users(id),
  label text, push_subscription jsonb, last_heartbeat_at timestamptz, shift_started_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(), revoked_at timestamptz
);
ALTER TABLE stores ADD COLUMN voice_escalation_enabled boolean NOT NULL DEFAULT true;
ALTER TABLE stores ADD COLUMN notify_sms_e164_enc bytea[] NOT NULL DEFAULT '{}' CHECK (cardinality(notify_sms_e164_enc) <= 3); -- PII encrypted at rest
ALTER TABLE stores ADD COLUMN busy_until timestamptz;                 -- auto-clears busy_extra_minutes
ALTER TABLE stores ADD CONSTRAINT stores_pause_reason_ck CHECK (pause_reason IS NULL OR pause_reason IN
  ('MANUAL','MISSED_ORDERS','POS_DISCONNECTED','POS_STALE','ROUTE_SWITCH','PAYMENTS_RESTRICTED','ADMIN'));
ALTER TABLE orders ADD COLUMN prep_adjustments smallint NOT NULL DEFAULT 0 CHECK (prep_adjustments <= 2);
ALTER TABLE orders ADD COLUMN pickup_code_failures smallint NOT NULL DEFAULT 0;
ALTER TABLE orders ADD COLUMN pickup_code_locked_until timestamptz;
ALTER TABLE merchant_members ADD COLUMN staff_pin_hash text, ADD COLUMN pin_failures smallint NOT NULL DEFAULT 0,
                             ADD COLUMN pin_locked_until timestamptz;   -- P1 shared-device PIN

-- ── from 09 Admin & ops ──
CREATE TABLE platform_roles (
  user_id uuid PRIMARY KEY REFERENCES users(id),
  role text NOT NULL CHECK (role IN ('SUPPORT','OPS','FINANCE','ADMIN')),
  mfa_enrolled_at timestamptz, granted_by uuid REFERENCES users(id), granted_at timestamptz NOT NULL DEFAULT now(), revoked_at timestamptz
);
CREATE TABLE order_exceptions (
  id uuid PRIMARY KEY, order_id uuid REFERENCES orders(id), store_id uuid REFERENCES stores(id),
  type text NOT NULL CHECK (type IN ('PAYMENT_UNKNOWN','PAYMENT_MISMATCH','CAPTURE_FAILED','POS_UNKNOWN','POS_FAILED','POS_PRICE_MISMATCH',
    'DELIVERY_NO_COURIER','DELIVERY_FAILED','DELIVERY_UNKNOWN','REFUND_UNKNOWN','DISPUTE_OPENED','LATE_ORDER','ALLERGY_REPORT')),
  severity text NOT NULL CHECK (severity IN ('P0','P1','P2','P3')),
  status text NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN','IN_PROGRESS','RESOLVED')),
  sla_due_at timestamptz NOT NULL, assigned_to uuid REFERENCES users(id),
  details jsonb NOT NULL DEFAULT '{}', resolution_code text, resolution_note text,
  created_at timestamptz NOT NULL DEFAULT now(), resolved_at timestamptz, resolved_by_kind text, resolved_by_id text,
  version int NOT NULL DEFAULT 0
);
CREATE INDEX order_exceptions_open ON order_exceptions(severity, created_at) WHERE status <> 'RESOLVED';
CREATE UNIQUE INDEX order_exceptions_one_open ON order_exceptions(order_id, type) WHERE status <> 'RESOLVED';  -- dedupe raisers
CREATE TABLE reconciliation_items (
  id uuid PRIMARY KEY, run_date date NOT NULL,
  kind text NOT NULL CHECK (kind IN ('APP_FEE_MISMATCH','MISSING_APP_FEE','ORPHAN_STRIPE_CHARGE','DELIVERY_COST_MISMATCH','DELIVERY_CHARGE_WITHOUT_ORDER','REFUND_UNMATCHED')),
  order_id uuid REFERENCES orders(id), external_ref text, expected_cents bigint, actual_cents bigint,
  status text NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN','RESOLVED')), resolution_code text, note text, evidence_url text,
  created_at timestamptz NOT NULL DEFAULT now(), resolved_by uuid REFERENCES users(id)
);
CREATE TABLE approval_requests (                                      -- refunds > role limit, store LIVE co-sign, fee policies
  id uuid PRIMARY KEY, kind text NOT NULL CHECK (kind IN ('REFUND','STORE_LIVE','FEE_POLICY')), target_id uuid NOT NULL,
  requested_by uuid NOT NULL REFERENCES users(id), approved_by uuid REFERENCES users(id),
  status text NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING','APPROVED','REJECTED','EXPIRED')),
  reason text NOT NULL, created_at timestamptz NOT NULL DEFAULT now(), decided_at timestamptz,
  CHECK (approved_by IS NULL OR approved_by <> requested_by)          -- four-eyes
);
CREATE TABLE ai_ops_runs (
  id uuid PRIMARY KEY, trigger text NOT NULL, model text NOT NULL, prompt_version text NOT NULL,
  input_refs jsonb NOT NULL, suggestion text, action text, action_status text, approved_by uuid REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE users ADD COLUMN review_mode_expires_at timestamptz;

-- ── from 07 Consumer web ──
CREATE TABLE push_subscriptions (                                     -- customers; merchant devices use merchant_devices.push_subscription
  id uuid PRIMARY KEY,
  user_id uuid REFERENCES users(id),                                  -- NULL for guest checkout (scoped to order_id)
  order_id uuid REFERENCES orders(id),                                -- guest: valid for this order only; purge 24 h after terminal state
  endpoint text NOT NULL UNIQUE, p256dh text NOT NULL, auth_secret_enc bytea NOT NULL,
  user_agent_family text, created_at timestamptz NOT NULL DEFAULT now(), last_success_at timestamptz, revoked_at timestamptz,
  CHECK (user_id IS NOT NULL OR order_id IS NOT NULL)
);
ALTER TABLE users ADD COLUMN notify_order_sms boolean NOT NULL DEFAULT true,
                  ADD COLUMN notify_order_email boolean NOT NULL DEFAULT true,
                  ADD COLUMN notify_order_push boolean NOT NULL DEFAULT true;
-- app invariant: while a user has a non-terminal order, at least one notify_order_* stays true
CREATE TABLE user_agent_grants (                                      -- mirror of auth-provider OAuth grants ("Connected apps"); provider is source of truth
  id uuid PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES users(id),
  agent_client_id uuid NOT NULL REFERENCES agent_clients(id),
  provider_grant_ref text NOT NULL UNIQUE,
  scopes text[] NOT NULL,
  connected_at timestamptz NOT NULL, last_used_at timestamptz, revoked_at timestamptz
);
CREATE INDEX user_agent_grants_user ON user_agent_grants(user_id) WHERE revoked_at IS NULL;

-- ── from 10 Security, privacy & compliance ──
CREATE TABLE consent_records (                                        -- CASL / privacy consent proof; append-only (add to §3.2 trigger 1)
  id bigserial PRIMARY KEY,
  user_id uuid REFERENCES users(id),
  subject_email_hash bytea, subject_phone_hash bytea,                 -- pre-account captures
  purpose text NOT NULL CHECK (purpose IN ('MARKETING_EMAIL','MARKETING_SMS','ANALYTICS_PROFILING','SAVED_PAYMENT_IN_CHAT')),
  granted boolean NOT NULL,
  method text NOT NULL CHECK (method IN ('CHECKBOX_WEB','CHECKBOX_CHECKOUT','ACCOUNT_SETTINGS','UNSUBSCRIBE_LINK','SMS_STOP','OAUTH_CONSENT')),
  text_version text NOT NULL, locale text NOT NULL,
  ip_country text, user_agent_family text,
  occurred_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE data_subject_requests (                                  -- PIPEDA / Law 25
  id uuid PRIMARY KEY, user_id uuid REFERENCES users(id),
  kind text NOT NULL CHECK (kind IN ('ACCESS','PORTABILITY','CORRECTION','DELETION')),
  status text NOT NULL DEFAULT 'RECEIVED' CHECK (status IN ('RECEIVED','VERIFIED','IN_PROGRESS','COMPLETED','REJECTED')),
  due_at timestamptz NOT NULL,                                        -- received + 30 days
  export_object_key text, notes text,
  created_at timestamptz NOT NULL DEFAULT now(), completed_at timestamptz
);
CREATE TABLE security_incidents (                                     -- breach register (PIPEDA 24-month record; Law 25 register)
  id uuid PRIMARY KEY, detected_at timestamptz NOT NULL, severity text NOT NULL CHECK (severity IN ('SEV1','SEV2','SEV3')),
  personal_info_involved boolean NOT NULL, rrosh boolean,             -- real risk of significant harm assessment
  description text NOT NULL, affected_count int, regulator_notified_at timestamptz, individuals_notified_at timestamptz,
  cai_notified_at timestamptz, closed_at timestamptz, postmortem_url text
);
