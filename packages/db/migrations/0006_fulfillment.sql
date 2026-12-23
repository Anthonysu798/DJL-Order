-- 0006_fulfillment: generated from specs/01-domain-model.md by packages/db/scripts/extract-ddl.mjs. Do not edit; edit 01.
-- ───────────── Delivery ─────────────
CREATE TABLE deliveries (
  id               uuid PRIMARY KEY,
  order_id         uuid NOT NULL REFERENCES orders(id),
  attempt          smallint NOT NULL DEFAULT 1,              -- re-dispatch creates attempt+1 after previous is terminal
  provider         text NOT NULL CHECK (provider IN ('UBER_DIRECT','DOORDASH_DRIVE','MERCHANT','MOCK')),
  external_delivery_id text,                                 -- = effect key sent to provider
  provider_delivery_id text,
  status           text NOT NULL CHECK (status IN ('REQUESTED','ASSIGNED','AT_PICKUP','PICKED_UP','AT_DROPOFF','DELIVERED','CANCELED','FAILED','RETURNED','UNKNOWN')),
  courier_first_name text, courier_vehicle text,            -- display only
  courier_phone_relay text,                                  -- provider masked number only
  courier_location geography(Point,4326), courier_location_at timestamptz,
  tracking_url     text,
  cost_cents       bigint,                                   -- actual provider charge (pre-tax)
  tip_cents        bigint NOT NULL DEFAULT 0,
  pickup_eta timestamptz, dropoff_eta timestamptz,
  proof            jsonb,                                    -- {type:'PHOTO'|'PIN'|'SIGNATURE', url?, verified:boolean}
  failure_reason   text,
  created_at       timestamptz NOT NULL DEFAULT now(),
  version          int NOT NULL DEFAULT 0,
  UNIQUE (order_id, attempt)
);
CREATE UNIQUE INDEX deliveries_one_active ON deliveries(order_id) WHERE status NOT IN ('DELIVERED','CANCELED','FAILED','RETURNED');

CREATE TABLE delivery_events (
  id bigserial PRIMARY KEY, delivery_id uuid NOT NULL REFERENCES deliveries(id),
  provider_event_id text, status text, data jsonb NOT NULL DEFAULT '{}', occurred_at timestamptz NOT NULL,
  UNIQUE (delivery_id, provider_event_id)
);
