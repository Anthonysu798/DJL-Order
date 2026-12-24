// What /admin/areas shows (09 §3.4): every province, its checklist, and each city that has its own switch or a restaurant.
import { areaChecksFor, type Area, type AreaCheckKey, type AreaCity, type AreaImpact, type AreaImpactQuery, type PlaceStatus } from "@maple/contracts";
import type { PoolClient } from "pg";

type Checklist = Partial<Record<AreaCheckKey, { readonly by: string; readonly at: string }>>;
export interface AreaDbRow {
  province: Area["province"]; city_key: string; city_name: string | null; status: PlaceStatus; city_rule: Area["city_rule"] | null; checklist: Checklist;
  reason: string; changed_by: string | null; changed_at: Date; version: number;
}
interface CityCount { province: string; city_key: string; city: string; stores: number; open_carts: number }

/** The tax table charges only GST on meals there until an accountant confirms (specs/03, domain/tax/rules.ts). */
const PST_UNCONFIRMED = new Set(["BC", "SK", "MB"]);
const MAX_CITIES = 500;
const ON_PLATFORM = "s.status IN ('LIVE', 'PAUSED') AND NOT s.review_only";
/** Counted once for all stores: a cart has no index by store. */
const FILLING = "filling AS MATERIALIZED (SELECT store_id, count(*) AS n FROM carts WHERE status IN ('OPEN', 'LOCKED') AND expires_at > $1 GROUP BY store_id)";

async function cityCounts(tx: PoolClient, now: Date): Promise<CityCount[]> {
  return (await tx.query<CityCount>(
    `WITH ${FILLING}
     SELECT s.province, s.city_key, COALESCE(min(s.city) FILTER (WHERE place_key(s.city) = s.city_key), initcap(s.city_key)) AS city,
            count(*) FILTER (WHERE ${ON_PLATFORM})::int AS stores, COALESCE(sum(f.n) FILTER (WHERE ${ON_PLATFORM}), 0)::int AS open_carts
       FROM stores s LEFT JOIN filling f ON f.store_id = s.id WHERE NOT s.review_only
      GROUP BY s.province, s.city_key ORDER BY stores DESC, city`, [now])).rows;
}

async function staffNames(tx: PoolClient, rows: readonly AreaDbRow[]): Promise<ReadonlyMap<string, string>> {
  const ids = new Set(rows.flatMap((r) => [...(r.changed_by ? [r.changed_by] : []), ...Object.values(r.checklist).map((c) => c.by)]));
  const { rows: people } = await tx.query<{ id: string; email: string | null }>("SELECT id, email FROM users WHERE id = ANY ($1::uuid[])", [[...ids]]);
  return new Map(people.map((p) => [p.id, p.email ?? p.id]));
}

function cityView(p: AreaDbRow, row: AreaDbRow | undefined, count: CityCount | undefined, names: ReadonlyMap<string, string>): AreaCity {
  return {
    city_key: row?.city_key ?? count?.city_key ?? "", city: row?.city_name ?? count?.city ?? "",
    open: p.status === "OPEN" && (row ? row.status === "OPEN" : p.city_rule === "ALL"), // as place_open says
    status: row?.status ?? null, reason: row?.reason ?? null, changed_at: row?.changed_at.toISOString() ?? null,
    changed_by: row?.changed_by ? names.get(row.changed_by) ?? row.changed_by : null, version: row?.version ?? 0,
    stores: count?.stores ?? 0, open_carts: count?.open_carts ?? 0,
  };
}

function areaView(p: AreaDbRow, cityRows: readonly AreaDbRow[], counts: readonly CityCount[], names: ReadonlyMap<string, string>): Area {
  const cities = [
    ...cityRows.map((r) => cityView(p, r, counts.find((c) => c.city_key === r.city_key), names)),
    ...counts.filter((c) => !cityRows.some((r) => r.city_key === c.city_key)).map((c) => cityView(p, undefined, c, names)),
  ];
  return {
    province: p.province, status: p.status, city_rule: p.city_rule ?? "ALL", version: p.version, reason: p.reason, changed_at: p.changed_at.toISOString(),
    changed_by: p.changed_by ? names.get(p.changed_by) ?? p.changed_by : null,
    checklist: areaChecksFor(p.province).map((key) => {
      const tick = p.checklist[key];
      return { key, done: tick !== undefined, by: tick ? names.get(tick.by) ?? tick.by : null, at: tick?.at ?? null };
    }),
    provincial_tax_unconfirmed: PST_UNCONFIRMED.has(p.province),
    stores: counts.reduce((n, c) => n + c.stores, 0), open_carts: counts.reduce((n, c) => n + c.open_carts, 0), cities: cities.slice(0, MAX_CITIES),
  };
}

export async function readAreas(tx: PoolClient, now: Date): Promise<Area[]> {
  const { rows } = await tx.query<AreaDbRow>(
    "SELECT province, city_key, city_name, status, city_rule, checklist, reason, changed_by, changed_at, version FROM service_areas ORDER BY province, city_name");
  const counts = await cityCounts(tx, now);
  const names = await staffNames(tx, rows);
  return rows.filter((r) => r.city_key === "").map((p) =>
    areaView(p, rows.filter((r) => r.province === p.province && r.city_key !== ""), counts.filter((c) => c.province === p.province), names));
}

export interface CityIdentity { readonly key: string; readonly name: string; readonly version: number }

/** Which switch a typed name belongs to: "Scarborough" is Toronto's. */
export async function identifyCity(tx: PoolClient, province: string, city: string): Promise<CityIdentity> {
  const { rows } = await tx.query<CityIdentity>(
    `SELECT k.key, COALESCE(a.city_name, CASE WHEN place_key($2) = k.key THEN $2::text END,
              (SELECT min(s.city) FROM stores s WHERE s.province = $1 AND place_key(s.city) = k.key), initcap(k.key)) AS name, COALESCE(a.version, 0) AS version
       FROM (SELECT city_key_of($1, $2) AS key) k LEFT JOIN service_areas a ON a.province = $1 AND a.city_key = k.key`, [province, city]);
  return rows[0] as CityIdentity;
}

/** What the change would do before it is made: restaurants that customers would see come or go, and carts open at them. */
export async function readImpact(tx: PoolClient, q: AreaImpactQuery, now: Date): Promise<AreaImpact> {
  const city = q.city ? await identifyCity(tx, q.province, q.city) : null;
  const { rows } = await tx.query<{ stores: number; open_carts: number }>(
    `WITH ${FILLING}, p AS (SELECT status, city_rule, CASE WHEN $3::text IS NULL THEN $4::text ELSE status END AS new_status,
                       CASE WHEN $3::text IS NULL THEN COALESCE($5::text, city_rule) ELSE city_rule END AS new_rule FROM service_areas WHERE province = $2 AND city_key = ''),
          named AS MATERIALIZED (SELECT DISTINCT city_key AS key FROM stores WHERE province = $2),
          flips AS (SELECT n.key FROM named n CROSS JOIN p LEFT JOIN service_areas c ON c.province = $2 AND c.city_key <> '' AND c.city_key = n.key
             WHERE (p.status = 'OPEN' AND COALESCE(c.status = 'OPEN', p.city_rule = 'ALL'))
                <> (p.new_status = 'OPEN' AND COALESCE(CASE WHEN n.key = $3::text THEN $4::text ELSE c.status END = 'OPEN', p.new_rule = 'ALL')))
     SELECT count(*)::int AS stores, COALESCE(sum(f.n), 0)::int AS open_carts
       FROM stores s JOIN flips x ON x.key = s.city_key LEFT JOIN filling f ON f.store_id = s.id WHERE s.province = $2 AND ${ON_PLATFORM}`, [now, q.province, city?.key ?? null, q.status, q.city_rule ?? null]);
  return { city: city?.name ?? null, city_version: city?.version ?? null, stores: rows[0]?.stores ?? 0, open_carts: rows[0]?.open_carts ?? 0 };
}
