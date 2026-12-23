-- 0003_catalog: generated from specs/01-domain-model.md by packages/db/scripts/extract-ddl.mjs. Do not edit; edit 01.
-- ───────────── Catalog (versioned, immutable once published) ─────────────
CREATE TABLE menu_versions (
  id            uuid PRIMARY KEY,
  store_id      uuid NOT NULL REFERENCES stores(id),
  version_no    int NOT NULL,
  source        text NOT NULL CHECK (source IN ('MANUAL','POS_SYNC','IMPORT')),
  status        text NOT NULL CHECK (status IN ('DRAFT','PUBLISHED','SUPERSEDED','REJECTED')),
  validation_report jsonb NOT NULL DEFAULT '{}',
  published_at  timestamptz,
  published_by  uuid REFERENCES users(id),
  content_hash  bytea NOT NULL,
  UNIQUE (store_id, version_no)
);
ALTER TABLE stores ADD CONSTRAINT stores_active_menu_fk FOREIGN KEY (active_menu_version_id) REFERENCES menu_versions(id);

CREATE TABLE menu_categories (
  id uuid PRIMARY KEY, menu_version_id uuid NOT NULL REFERENCES menu_versions(id),
  name text NOT NULL, name_i18n jsonb NOT NULL DEFAULT '{}', sort smallint NOT NULL,
  available_windows jsonb                                   -- e.g. breakfast 07:00-11:00; null = always
);

CREATE TABLE menu_items (
  id              uuid PRIMARY KEY,
  menu_version_id uuid NOT NULL REFERENCES menu_versions(id),
  category_id     uuid NOT NULL REFERENCES menu_categories(id),
  stable_key      text NOT NULL,                            -- survives versions (POS id or generated)
  name            text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 120),
  name_i18n       jsonb NOT NULL DEFAULT '{}',
  description     text CHECK (char_length(description) <= 600),
  price_cents     bigint NOT NULL CHECK (price_cents BETWEEN 0 AND 100000),
  tax_category    text NOT NULL CHECK (tax_category IN ('PREPARED_FOOD','BEVERAGE','ZERO_RATED_GROCERY','EXEMPT','ALCOHOL','CANNABIS','TOBACCO')),
  image_url       text,
  image_rights    text CHECK (image_rights IN ('MERCHANT_OWNED','POS_SUPPLIED','LICENSED')),
  dietary_tags    text[] NOT NULL DEFAULT '{}',             -- VEGAN, VEGETARIAN, HALAL, GLUTEN_FREE_INGREDIENTS …(merchant-declared)
  allergens_declared text[],                                -- NULL = UNKNOWN (never treat as "none")
  allergen_source text CHECK (allergen_source IN ('MERCHANT','POS','NONE')),
  calories        int,                                      -- Ontario: chains ≥20 locations must display
  spice_level     smallint CHECK (spice_level BETWEEN 0 AND 3),
  popular_rank    smallint,
  max_qty_per_order smallint NOT NULL DEFAULT 20 CHECK (max_qty_per_order BETWEEN 1 AND 99),
  sort            smallint NOT NULL,
  UNIQUE (menu_version_id, stable_key)
);
CREATE INDEX menu_items_search ON menu_items USING gin (to_tsvector('simple', immutable_unaccent(name) || ' ' || coalesce(immutable_unaccent(description),'')));

CREATE TABLE modifier_groups (
  id uuid PRIMARY KEY, menu_version_id uuid NOT NULL REFERENCES menu_versions(id),
  stable_key text NOT NULL, name text NOT NULL, name_i18n jsonb NOT NULL DEFAULT '{}',
  min_select smallint NOT NULL DEFAULT 0 CHECK (min_select >= 0),
  max_select smallint NOT NULL CHECK (max_select >= 1),
  max_qty_per_option smallint NOT NULL DEFAULT 1 CHECK (max_qty_per_option BETWEEN 1 AND 10),
  CHECK (max_select >= min_select),
  UNIQUE (menu_version_id, stable_key)
);
CREATE TABLE modifier_options (
  id uuid PRIMARY KEY, group_id uuid NOT NULL REFERENCES modifier_groups(id),
  stable_key text NOT NULL, name text NOT NULL, name_i18n jsonb NOT NULL DEFAULT '{}',
  price_delta_cents bigint NOT NULL DEFAULT 0 CHECK (price_delta_cents BETWEEN -5000 AND 10000),
  is_default boolean NOT NULL DEFAULT false,
  allergens_declared text[],
  nested_group_id uuid REFERENCES modifier_groups(id),      -- P1: nested modifiers (e.g. "Combo → choose drink")
  sort smallint NOT NULL,
  UNIQUE (group_id, stable_key)
);
CREATE TABLE item_modifier_groups (
  item_id uuid NOT NULL REFERENCES menu_items(id), group_id uuid NOT NULL REFERENCES modifier_groups(id),
  sort smallint NOT NULL, PRIMARY KEY (item_id, group_id)
);

CREATE TABLE item_availability (                            -- live "86" overrides, survive menu versions via stable_key
  store_id   uuid NOT NULL REFERENCES stores(id),
  stable_key text NOT NULL,                                 -- item or option stable_key
  kind       text NOT NULL CHECK (kind IN ('ITEM','OPTION')),
  unavailable_until timestamptz,                            -- NULL = indefinitely
  reason     text,
  set_by     uuid REFERENCES users(id),
  set_at     timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (store_id, kind, stable_key)
);

CREATE TABLE external_mappings (                            -- our ids ↔ POS ids
  pos_connection_id uuid NOT NULL REFERENCES pos_connections(id),
  entity     text NOT NULL CHECK (entity IN ('ITEM','MODIFIER_GROUP','MODIFIER_OPTION','CATEGORY','TAX')),
  stable_key text NOT NULL, external_id text NOT NULL, external_version text,
  PRIMARY KEY (pos_connection_id, entity, external_id)
);
