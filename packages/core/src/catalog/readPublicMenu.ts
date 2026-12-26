// GET /v1/stores/{slug}/menu (specs/02 §12, anonymous): the active menu of a LIVE/PAUSED store with the 86 overlay.
import { AppError, publicPhotoUrl, type PublicMenuResponse, type StoreOrdering } from "@maple/contracts";
import { withActor } from "@maple/db";
import { asapCutoff, isOpenAt, nextOpening, type HoursService, type StoreSchedule } from "@maple/domain";
import type { ClientBase } from "pg";
import { readMenuContent } from "./menuRows.ts";
import { publicMenuView } from "./publicMenuView.ts";
import { mapDbError, type CatalogDeps } from "./storeScope.ts";

export interface ReadPublicMenuInput {
  readonly slug: string;
  readonly now: Date;
  /** Platform reviewers (users.review_mode) see review_only stores and nothing else (specs/12 §2 maple-test-kitchen). */
  readonly reviewer: boolean;
  /** The website's photo hosts (REST). Given: the store carries cover_image_url and logo_url, and they and every dish
   * photo are null unless on one of them. Not given (MCP, reorder): no new fields, dish photos as stored. */
  readonly photoHosts?: readonly string[];
}

interface CatalogRow {
  id: string; slug: string; name: string; city: string; province: string; timezone: string; status: "LIVE" | "PAUSED";
  accepts_pickup: boolean; accepts_delivery: boolean; prep_time_minutes: number; busy: number; active_menu_version_id: string | null; review_only: boolean; address: string | null; sells: boolean; service_fee: number;
  hero_image_url: string | null; logo_url: string | null;
}

async function schedule(tx: ClientBase, storeId: string, timeZone: string): Promise<StoreSchedule> {
  const weekly = await tx.query<{ weekday: number; opens_at: string; closes_at: string; service: HoursService }>(
    "SELECT weekday, to_char(opens_at, 'HH24:MI') AS opens_at, to_char(closes_at, 'HH24:MI') AS closes_at, service FROM store_hours WHERE store_id = $1",
    [storeId]);
  const overrides = await tx.query<{ date: string; closed: boolean; opens_at: string | null; closes_at: string | null }>(
    `SELECT to_char(date, 'YYYY-MM-DD') AS date, closed, to_char(opens_at, 'HH24:MI') AS opens_at, to_char(closes_at, 'HH24:MI') AS closes_at
     FROM store_hours_overrides WHERE store_id = $1`, [storeId]);
  return {
    timeZone,
    weekly: weekly.rows.map((r) => ({ weekday: r.weekday, opensAt: r.opens_at, closesAt: r.closes_at, service: r.service })),
    overrides: overrides.rows.map((r) => ({ date: r.date, closed: r.closed, opensAt: r.opens_at, closesAt: r.closes_at })),
  };
}

type Service = "PICKUP" | "DELIVERY";
const servicesOf = (s: CatalogRow): Service[] => [...(s.accepts_pickup ? ["PICKUP" as const] : []), ...(s.accepts_delivery ? ["DELIVERY" as const] : [])];

/** Same cutoff as the quote (CAT-008), so the page never offers an order the checkout would refuse (EC-005). */
function orderingNow(s: CatalogRow, schedule: StoreSchedule, now: Date, openNow: boolean): StoreOrdering {
  if (s.status === "PAUSED" || !s.sells) return "PAUSED"; // S5: no valid food licence reads as paused, as when quoting
  if (!openNow) return "CLOSED";
  const fits = servicesOf(s).some((service) => asapCutoff({ schedule, instant: now, service, prepMinutes: s.prep_time_minutes, busyExtraMinutes: s.busy }).ok);
  return fits ? "OPEN" : "CLOSING_SOON";
}

function opensAt(s: CatalogRow, schedule: StoreSchedule, now: Date): string | null {
  const times = servicesOf(s).flatMap((service) => nextOpening(schedule, now, service) ?? []).map((d) => d.getTime());
  return times.length > 0 ? new Date(Math.min(...times)).toISOString() : null;
}

async function read(tx: ClientBase, input: ReadPublicMenuInput): Promise<PublicMenuResponse> {
  const { rows } = await tx.query<CatalogRow>(
    `SELECT id, slug, name, city, province, timezone, status, accepts_pickup, accepts_delivery, prep_time_minutes, active_menu_version_id, review_only, hero_image_url, logo_url,
       (SELECT CASE WHEN s.busy_until IS NULL OR s.busy_until > $2 THEN s.busy_extra_minutes ELSE 0 END FROM stores s WHERE s.id = public_catalog.id) AS busy,
       (SELECT concat_ws(', ', s.address_line1, s.city, s.province || ' ' || s.postal_code) FROM stores s WHERE s.id = public_catalog.id AND s.address_line1 IS NOT NULL) AS address,
       (review_only OR store_permit_valid(id, 'FOOD_PREMISES', $2)) AS sells,
       -- S4: the terms a quote would use now (quote/createQuote.ts feePolicyFor); ::int is exact, the fee is a dollar or so
       COALESCE((SELECT CASE WHEN f.payer = 'CUSTOMER' THEN f.amount_cents ELSE 0 END FROM fee_policies f
          WHERE (f.store_id = public_catalog.id OR f.store_id IS NULL) AND f.effective_from <= $2 AND (f.effective_to IS NULL OR f.effective_to > $2)
          ORDER BY f.store_id NULLS LAST LIMIT 1), 0)::int AS service_fee
     FROM public_catalog WHERE slug = $1 AND (review_only OR place_open(province, (SELECT s.city_key FROM stores s WHERE s.id = public_catalog.id)))`, [input.slug, input.now]);
  const s = rows[0];
  // Same answer for "no such store", "not live", "place closed" (EC-242), "review only" and "no menu yet": no existence oracle.
  if (!s || !s.active_menu_version_id || s.review_only !== input.reviewer) throw new AppError("NOT_FOUND", "Store not found");
  const overlay = await tx.query<{ kind: "ITEM" | "OPTION"; stable_key: string }>(
    "SELECT kind, stable_key FROM item_availability WHERE store_id = $1 AND (unavailable_until IS NULL OR unavailable_until > $2)",
    [s.id, input.now]);
  const popular = await tx.query<{ stable_key: string }>("SELECT stable_key FROM popular_dishes($1, $2)", [s.id, input.now]);
  const hours = await schedule(tx, s.id, s.timezone);
  const openBy = (service: "PICKUP" | "DELIVERY", accepts: boolean) => accepts && isOpenAt(hours, input.now, service);
  const openNow = s.status === "LIVE" && s.sells && (openBy("PICKUP", s.accepts_pickup) || openBy("DELIVERY", s.accepts_delivery));
  const menu = publicMenuView({
    store: {
      slug: s.slug, name: s.name, city: s.city, province: s.province, timezone: s.timezone, status: s.status,
      open_now: openNow, ordering: orderingNow(s, hours, input.now, openNow), opens_at: openNow ? null : opensAt(s, hours, input.now),
      accepts_pickup: s.accepts_pickup, accepts_delivery: s.accepts_delivery, prep_time_minutes: s.prep_time_minutes, service_fee_cents: s.service_fee,
      ...(s.address ? { address: s.address.slice(0, 200) } : {}),
      ...(input.photoHosts ? { cover_image_url: publicPhotoUrl(s.hero_image_url, input.photoHosts), logo_url: publicPhotoUrl(s.logo_url, input.photoHosts) } : {}),
    },
    versionId: s.active_menu_version_id,
    content: await readMenuContent(tx, s.active_menu_version_id),
    overlay: {
      items: new Set(overlay.rows.filter((r) => r.kind === "ITEM").map((r) => r.stable_key)),
      options: new Set(overlay.rows.filter((r) => r.kind === "OPTION").map((r) => r.stable_key)),
    },
    now: input.now, popular: popular.rows.map((r) => r.stable_key), ...(input.photoHosts ? { photoHosts: input.photoHosts } : {}),
  });
  const nothing = menu.store.ordering === "OPEN" && menu.categories.length > 0 && !menu.categories.some((c) => c.items.some((i) => i.available));
  return nothing ? { ...menu, store: { ...menu.store, ordering: "NOTHING_AVAILABLE" } } : menu; // EC-010
}

/** `deps.clock` is not used: the edge passes `now` so cached reads and tests agree on the instant. */
export async function readPublicMenu(deps: Pick<CatalogDeps, "pool">, input: ReadPublicMenuInput): Promise<PublicMenuResponse> {
  try {
    return await withActor(deps.pool, { kind: "anonymous" }, (tx) => read(tx, input));
  } catch (error) {
    throw mapDbError(error);
  }
}
