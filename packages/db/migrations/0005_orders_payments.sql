-- 0005_orders_payments: generated from specs/01-domain-model.md by packages/db/scripts/extract-ddl.mjs. Do not edit; edit 01.
-- ───────────── Orders ─────────────
CREATE TABLE orders (
  id               uuid PRIMARY KEY,
  short_code       text NOT NULL,
  store_id         uuid NOT NULL REFERENCES stores(id),
  merchant_id      uuid NOT NULL REFERENCES merchants(id),
  user_id          uuid NOT NULL REFERENCES users(id),
  checkout_id      uuid NOT NULL UNIQUE REFERENCES checkouts(id),
  quote_id         uuid NOT NULL UNIQUE REFERENCES quotes(id),
  cart_id          uuid NOT NULL UNIQUE REFERENCES carts(id),
  channel          text NOT NULL,
  agent_client_id  uuid REFERENCES agent_clients(id),
  fulfillment_type text NOT NULL CHECK (fulfillment_type IN ('PICKUP','DELIVERY')),
  delivery_mode    text CHECK (delivery_mode IN ('PLATFORM_COURIER_API','MERCHANT_DRIVERS')),
  -- independent state dimensions (see §4)
  fulfillment_status text NOT NULL DEFAULT 'PLACED',
  payment_status   text NOT NULL DEFAULT 'AUTHORIZED',
  refund_status    text NOT NULL DEFAULT 'NONE',
  pos_status       text NOT NULL DEFAULT 'NOT_REQUIRED',
  exception_status text NOT NULL DEFAULT 'CLEAR' CHECK (exception_status IN ('CLEAR','OPEN')),
  -- money copied from quote (denormalized for fast reads; quote remains authority)
  subtotal_cents bigint NOT NULL, service_fee_cents bigint NOT NULL, delivery_fee_cents bigint NOT NULL,
  tax_cents bigint NOT NULL, tip_cents bigint NOT NULL, discount_cents bigint NOT NULL, total_cents bigint NOT NULL,
  -- timing
  placed_at        timestamptz NOT NULL DEFAULT now(),
  accept_deadline_at timestamptz NOT NULL,
  accepted_at timestamptz, ready_at timestamptz, picked_up_at timestamptz, delivered_at timestamptz,
  completed_at timestamptz, canceled_at timestamptz,
  promised_ready_at timestamptz, promised_dropoff_at timestamptz,
  cancel_reason    text CHECK (cancel_reason IN ('CUSTOMER_REQUEST','MERCHANT_REJECTED','ACCEPT_TIMEOUT','ITEM_UNAVAILABLE','STORE_CLOSED','DELIVERY_UNAVAILABLE','PAYMENT_FAILED','FRAUD_SUSPECTED','SUPPORT','OTHER')),
  reject_reason_detail text,
  pickup_code      text,                                    -- 4-digit, shown to customer, verified by staff (pickup)
  kitchen_notes    text,
  customer_name_for_pickup text NOT NULL,                   -- first name + last initial
  customer_phone_masked text,                               -- relay number or last 3 digits only
  livemode         boolean NOT NULL DEFAULT true,           -- excluded from finance/analytics when false
  version          int NOT NULL DEFAULT 0,
  UNIQUE (store_id, short_code, placed_at)
);
CREATE INDEX orders_store_live ON orders(store_id, placed_at DESC) WHERE fulfillment_status NOT IN ('COMPLETED','CANCELED','REJECTED','EXPIRED');
CREATE INDEX orders_user ON orders(user_id, placed_at DESC);

CREATE TABLE order_items (                                   -- snapshot, never updated
  id uuid PRIMARY KEY, order_id uuid NOT NULL REFERENCES orders(id),
  menu_item_id uuid NOT NULL, stable_key text NOT NULL, name text NOT NULL,
  quantity smallint NOT NULL, unit_price_cents bigint NOT NULL,
  options jsonb NOT NULL,                                   -- [{name, stable_key, quantity, price_delta_cents}]
  line_subtotal_cents bigint NOT NULL, line_tax_cents bigint NOT NULL,
  special_instructions text, for_person text
);

CREATE TABLE order_events (                                  -- append-only timeline
  id bigserial PRIMARY KEY, order_id uuid NOT NULL REFERENCES orders(id),
  type text NOT NULL,                                        -- e.g. 'order.accepted' (see §6)
  dimension text NOT NULL CHECK (dimension IN ('FULFILLMENT','PAYMENT','REFUND','POS','DELIVERY','EXCEPTION','NOTE')),
  from_status text, to_status text,
  actor_kind text NOT NULL, actor_id text,
  data jsonb NOT NULL DEFAULT '{}',                          -- no PII
  occurred_at timestamptz NOT NULL DEFAULT now()
);

-- ───────────── Payments ─────────────
CREATE TABLE payments (
  id                uuid PRIMARY KEY,
  order_id          uuid NOT NULL UNIQUE REFERENCES orders(id),
  stripe_account_id text NOT NULL,
  payment_intent_id text NOT NULL,
  status            text NOT NULL CHECK (status IN ('AUTHORIZED','CAPTURE_PENDING','CAPTURED','CAPTURE_FAILED','VOID_PENDING','VOIDED','UNKNOWN')),
  amount_authorized_cents bigint NOT NULL CHECK (amount_authorized_cents > 0),
  amount_captured_cents   bigint NOT NULL DEFAULT 0 CHECK (amount_captured_cents >= 0),
  amount_refunded_cents   bigint NOT NULL DEFAULT 0 CHECK (amount_refunded_cents >= 0),
  application_fee_cents   bigint NOT NULL CHECK (application_fee_cents >= 0),
  capture_before    timestamptz NOT NULL,                     -- from Stripe (authorization expiry)
  payment_method_brand text, payment_method_last4 text, wallet text,  -- display only
  livemode          boolean NOT NULL DEFAULT true,
  created_at        timestamptz NOT NULL DEFAULT now(),
  version           int NOT NULL DEFAULT 0,
  UNIQUE (stripe_account_id, payment_intent_id),
  CHECK (amount_refunded_cents <= amount_captured_cents),
  CHECK (amount_captured_cents <= amount_authorized_cents)
);

CREATE TABLE refunds (
  id               uuid PRIMARY KEY,
  payment_id       uuid NOT NULL REFERENCES payments(id),
  order_id         uuid NOT NULL REFERENCES orders(id),
  amount_cents     bigint NOT NULL CHECK (amount_cents > 0),
  allocation       jsonb NOT NULL,                          -- {food_cents, tax_cents, service_fee_cents, delivery_fee_cents, tip_cents}
  refund_application_fee_cents bigint NOT NULL DEFAULT 0,
  reason           text NOT NULL CHECK (reason IN ('MISSING_ITEM','WRONG_ITEM','QUALITY','LATE','NOT_DELIVERED','CANCELED_AFTER_CAPTURE','DUPLICATE','GOODWILL','OTHER')),
  requested_by_kind text NOT NULL, requested_by_id text,
  approved_by      uuid REFERENCES users(id),               -- required above auto-approve threshold
  status           text NOT NULL CHECK (status IN ('REQUESTED','APPROVED','SUBMITTED','SUCCEEDED','FAILED','REJECTED','UNKNOWN')),
  stripe_refund_id text UNIQUE,
  effect_key       text NOT NULL UNIQUE,
  created_at       timestamptz NOT NULL DEFAULT now(),
  version          int NOT NULL DEFAULT 0
);

CREATE TABLE disputes (
  id uuid PRIMARY KEY, payment_id uuid NOT NULL REFERENCES payments(id), order_id uuid NOT NULL REFERENCES orders(id),
  stripe_dispute_id text NOT NULL UNIQUE, reason text, amount_cents bigint NOT NULL,
  status text NOT NULL, evidence_due_by timestamptz, created_at timestamptz NOT NULL DEFAULT now()
);
