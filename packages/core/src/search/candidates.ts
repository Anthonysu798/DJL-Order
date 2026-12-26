// Candidate stores near a point (PostGIS), with text rank and the delivery zone covering the point.
// Hard filters that only SQL can do cheaply live here (also: the place is open, EC-242); time-based filters (open, paused) run in searchStores.
import { dishSearchText, PICKUP_RADIUS_KM } from "@maple/domain";
import type { ClientBase } from "pg";

export interface CandidateRow {
  id: string; merchant_id: string; slug: string; name: string; cuisine_tags: string[]; city: string; timezone: string;
  status: "LIVE" | "PAUSED"; paused_until: Date | null; busy_extra_minutes: number; busy_until: Date | null;
  prep_time_minutes: number; accepts_pickup: boolean; accepts_delivery: boolean; price_level: number | null;
  rating_avg: number | null; rating_count: number; order_source: "DIRECT" | "POS"; joined_via: "DIRECT" | "PARTNER"; created_at: Date;
  distance_km: number; text_rank: number | null; text_hit: boolean; can_order: boolean;
  zone_mode: "PLATFORM_COURIER_API" | "MERCHANT_DRIVERS" | null; zone_fee_cents: string | null; zone_eta_minutes: number | null;
  /** As the restaurant gave them: data, shown only after publicPhotoUrl (searchStores). */
  hero_image_url: string | null; logo_url: string | null;
}

export interface CandidateQuery {
  readonly lat: number; readonly lng: number; readonly query: string | null; readonly reviewMode: boolean;
  readonly maxPriceLevel: number | null; readonly dietary: readonly string[] | null;
  readonly at: Date;
}

const MAX_CANDIDATES = 200;

export async function findCandidates(tx: ClientBase, q: CandidateQuery): Promise<CandidateRow[]> {
  // Compiling this query to machine code (JIT) takes Postgres 40 ms; running it as it is takes 10. This transaction only.
  await tx.query("SET LOCAL jit = off");
  const res = await tx.query<CandidateRow>(
    String.raw`WITH here AS (SELECT ST_SetSRID(ST_MakePoint($2, $1), 4326)::geography AS g),
          q AS (SELECT CASE WHEN $3::text IS NULL THEN NULL ELSE websearch_to_tsquery('simple', immutable_unaccent($9::text)) END AS tsq,
                       $3::text ~ '[\u3400-\u9FFF]' AS cjk), -- EC-008: Chinese has no spaces, so a dish name is matched as a part of the text
          near AS MATERIALIZED (
     SELECT s.id, s.province, s.city_key, s.review_only, ST_Distance(s.location, here.g) / 1000.0 AS distance_km,
            z.mode AS zone_mode, z.fee AS zone_fee_cents, z.eta AS zone_eta_minutes
     FROM stores s CROSS JOIN here
     LEFT JOIN LATERAL (
       SELECT dz.mode, dz.merchant_delivery_fee_cents AS fee, dz.merchant_delivery_eta_minutes AS eta
       FROM delivery_zones dz
       WHERE dz.store_id = s.id AND dz.active AND s.accepts_delivery
         AND s.delivery_mode IN (dz.mode, 'BOTH') -- as when quoting (loadDeliveryFacts)
         AND (dz.mode <> 'MERCHANT_DRIVERS' OR (store_has_driver(s.id) AND (s.review_only OR store_permit_valid(s.id, 'DRIVER_INSURANCE', $8)))) -- nobody insured to drive (EC-245): not offered, as when quoting
         AND (dz.mode <> 'PLATFORM_COURIER_API' OR EXISTS (SELECT 1 FROM capabilities k WHERE k.scope_kind = 'GLOBAL' AND k.enabled AND (k.key = 'delivery.mock'
           OR k.key IN (SELECT 'delivery.' || lower(c.provider) FROM store_couriers(s.id) c)) -- no courier company connected: not offered, as when quoting
           AND NOT EXISTS (SELECT 1 FROM capabilities off WHERE off.key = k.key AND NOT off.enabled AND ( -- the rule of access/capability.ts: every switch that covers the store is on
             (off.scope_kind = 'PROVINCE' AND off.scope_value = s.province) OR (off.scope_kind = 'STORE' AND off.scope_value = s.id::text)
             OR (off.scope_kind = 'CITY' AND city_key_of(s.province, off.scope_value) = s.city_key)))))
         AND ((dz.kind = 'RADIUS' AND ST_DWithin(s.location, here.g, dz.radius_m)) OR (dz.kind = 'POLYGON' AND ST_Covers(dz.polygon, here.g)))
       ORDER BY dz.mode LIMIT 1) z ON true
     WHERE s.status IN ('LIVE', 'PAUSED') AND s.active_menu_version_id IS NOT NULL
       AND s.review_only = $4::boolean
       AND ($5::int IS NULL OR s.price_level <= $5::int)
       AND (ST_DWithin(s.location, here.g, $6::float8) OR z.mode IS NOT NULL)
       AND ($7::text[] IS NULL OR EXISTS (
         SELECT 1 FROM menu_items i WHERE i.menu_version_id = s.active_menu_version_id AND i.dietary_tags @> $7::text[]))),
          places AS MATERIALIZED ( -- EC-242: each place is asked about once, however many restaurants are in it
     SELECT d.province, d.city_key FROM (SELECT DISTINCT province, city_key FROM near OFFSET 0) d WHERE place_open(d.province, d.city_key)), -- OFFSET 0 keeps the filter after DISTINCT
          picked AS MATERIALIZED (
     SELECT n.* FROM near n WHERE n.review_only OR EXISTS (SELECT 1 FROM places p WHERE p.province = n.province AND p.city_key = n.city_key)
     ORDER BY n.distance_km, n.id LIMIT ${MAX_CANDIDATES})
     SELECT s.id, s.merchant_id, s.slug, s.name, s.cuisine_tags, s.city, s.timezone, s.status, s.paused_until, s.busy_extra_minutes, s.busy_until,
            s.prep_time_minutes, s.accepts_pickup, s.accepts_delivery, s.price_level, s.rating_avg::float8 AS rating_avg,
            s.rating_count, s.order_source, s.joined_via, s.created_at, n.distance_km,
            CASE WHEN q.tsq IS NULL THEN NULL WHEN c.hit THEN 0.1 ELSE ts_rank(s.search_doc, q.tsq) END AS text_rank,
            (q.tsq IS NULL OR coalesce(s.search_doc @@ q.tsq, false) OR c.hit) AS text_hit,
            (EXISTS (SELECT 1 FROM menu_items i WHERE i.menu_version_id = s.active_menu_version_id AND i.price_cents IS NOT NULL
              AND NOT EXISTS (SELECT 1 FROM item_availability a WHERE a.store_id = s.id AND a.kind = 'ITEM' AND a.stable_key = i.stable_key
                AND (a.unavailable_until IS NULL OR a.unavailable_until > $8))) -- EC-010
              AND (s.review_only OR store_permit_valid(s.id, 'FOOD_PREMISES', $8))) AS can_order, -- EC-245: the quote would refuse it
            n.zone_mode, n.zone_fee_cents, n.zone_eta_minutes, s.hero_image_url, s.logo_url
     FROM picked n JOIN stores s ON s.id = n.id CROSS JOIN q
     CROSS JOIN LATERAL (SELECT coalesce(q.cjk, false) AND (position($3::text IN concat_ws(' ', s.name, i18n_words(s.name_i18n))) > 0 OR EXISTS (
       SELECT 1 FROM menu_items i WHERE i.menu_version_id = s.active_menu_version_id AND position($3::text IN concat_ws(' ', i.name, i18n_words(i.name_i18n))) > 0)) AS hit) c
     ORDER BY n.distance_km, n.id`,
    [q.lat, q.lng, q.query, q.reviewMode, q.maxPriceLevel, PICKUP_RADIUS_KM * 1000, q.dietary && q.dietary.length > 0 ? q.dietary : null, q.at, q.query && dishSearchText(q.query)]);
  return res.rows;
}

export interface MatchedItem { store_id: string; id: string; name: string; price_cents: string }

/** Up to 3 dishes per store whose name matches the query (06 §5.1 matched_items). */
export async function findMatchedItems(tx: ClientBase, storeIds: readonly string[], query: string): Promise<MatchedItem[]> {
  if (storeIds.length === 0) return [];
  const res = await tx.query<MatchedItem>(
    `SELECT store_id, id, name, price_cents FROM (
       SELECT s.id AS store_id, i.id, i.name, i.price_cents,
              row_number() OVER (PARTITION BY s.id ORDER BY i.popular_rank NULLS LAST, i.sort) AS n
       FROM stores s JOIN menu_items i ON i.menu_version_id = s.active_menu_version_id
       WHERE s.id = ANY($1::uuid[])
         AND (to_tsvector('simple', immutable_unaccent(concat_ws(' ', i.name, i18n_words(i.name_i18n), i.description)))
             @@ websearch_to_tsquery('simple', immutable_unaccent($3::text))
           OR position($2::text IN concat_ws(' ', i.name, i18n_words(i.name_i18n))) > 0)) m
     WHERE n <= 3`, [storeIds, query, dishSearchText(query)]);
  return res.rows;
}
