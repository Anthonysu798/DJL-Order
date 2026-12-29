// search_restaurants / POST /v1/search/stores (specs/06 §5.1, CAT-004, CAT-009). Anonymous, read-only.
// Hard filters → rank (domain rank-v2) → page. Empty results say why, so the agent can tell the user.
import { AppError, publicPhotoUrl, RATINGS_TO_SHOW, type SearchResult, type SearchStoresRequest, type SearchStoresResponse } from "@maple/contracts";
import { nearestPerBrand, RANKING_VERSION, rankStores, type Clock } from "@maple/domain";
import { withActor } from "@maple/db";
import type { Pool } from "pg";
import { loadSchedule } from "../storeHours/index.ts";
import { findCandidates, findMatchedItems, type CandidateRow } from "./candidates.ts";
import { decodeCursor, encodeCursor } from "./cursor.ts";
import type { Geocoder, ResolvedPlace } from "./ports.ts";
import { customerServiceFees } from "./serviceFee.ts";
import { storeOffer, type StoreOffer } from "./storeOffer.ts";

export interface SearchDeps { readonly pool: Pool; readonly clock: Clock; readonly geocoder: Geocoder }
export interface SearchOptions {
  readonly reviewMode?: boolean;
  /** The website's photo hosts (REST). Given: each result carries cover_image_url and logo_url, null unless on one of
   * them. Not given (MCP): the two fields are left out, so what the tools send stays as it was. */
  readonly photoHosts?: readonly string[];
}
type Hosts = SearchOptions["photoHosts"];

const NEW_STORE_DAYS = 30;
const round2 = (n: number): number => Math.round(n * 100) / 100;

async function resolvePlace(geo: Geocoder, loc: SearchStoresRequest["location"]): Promise<ResolvedPlace> {
  if (loc.lat !== undefined && loc.lng !== undefined) {
    // AGENTS §5: never more precise than 2 decimals (~1 km), whatever the caller sent.
    const point = { lat: round2(loc.lat), lng: round2(loc.lng) };
    const area = await geo.nearestArea(point);
    // An unnamed area has an empty label: the edge words "near you" in the user's language (M8).
    return { ...point, label: area?.label ?? "", postalPrefix: area?.postalPrefix ?? "", approximate: true };
  }
  const place = await geo.resolve({ postalCode: loc.postal_code, text: loc.text });
  if (!place) throw new AppError("LOCATION_NOT_FOUND", "That place wasn't found. Use a Canadian postal code such as M5V 2T6.");
  return place;
}

function wants(f: SearchStoresRequest["fulfillment"], o: StoreOffer): boolean {
  if (f === "PICKUP") return o.pickup.available;
  if (f === "DELIVERY") return o.delivery.available;
  return o.pickup.available || o.delivery.available;
}

function readyIn(f: SearchStoresRequest["fulfillment"], o: StoreOffer): number | null {
  const p = o.pickup.available ? o.pickup.readyInMin ?? null : null;
  const d = o.delivery.available ? o.delivery.etaRange?.[0] ?? null : null;
  if (f === "PICKUP") return p;
  if (f === "DELIVERY") return d;
  return p === null ? d : d === null ? p : Math.min(p, d);
}

const photos = (r: CandidateRow, hosts: Hosts) =>
  (hosts ? { cover_image_url: publicPhotoUrl(r.hero_image_url, hosts), logo_url: publicPhotoUrl(r.logo_url, hosts) } : {});

function toResult(r: CandidateRow, o: StoreOffer, at: Date, feeCents: number, hosts: Hosts, items?: SearchResult["matched_items"]): SearchResult {
  const isNew = at.getTime() - r.created_at.getTime() < NEW_STORE_DAYS * 86_400_000;
  return {
    store_id: r.id, slug: r.slug, name: r.name, cuisines: r.cuisine_tags, city: r.city,
    distance_km: Math.round(r.distance_km * 10) / 10, open_now: o.openNow, closes_at_local: o.closesAtLocal, opens_at_local: o.opensAtLocal,
    pickup: o.pickup.available ? { available: true, ready_in_min: o.pickup.readyInMin } : { available: false },
    delivery: o.delivery.available ? { available: true, eta_min_range: o.delivery.etaRange, fee_estimate_cents_range: o.delivery.feeRange } : { available: false },
    service_fee_cents: feeCents,
    price_level: r.price_level ?? undefined,
    rating: r.rating_avg !== null && r.rating_count >= RATINGS_TO_SHOW ? { avg: r.rating_avg, count: r.rating_count } : undefined,
    matched_items: items && items.length > 0 ? items : undefined,
    // Prices on DJL Order are the restaurant's in-store prices (PRD D3), so every store carries the badge.
    badges: isNew ? ["IN_STORE_PRICES", "NEW"] : ["IN_STORE_PRICES"],
    ...photos(r, hosts),
  };
}

const NEARBY_MAX = 3;
const NEARBY_LOOKED_AT = 20;

type Tx = Parameters<typeof findCandidates>[0];

/** Nothing matched the words: the nearest places that can take an order now, nearest first. */
async function nearbyOpen(tx: Tx, near: readonly CandidateRow[], f: SearchStoresRequest["fulfillment"], at: Date, hosts: Hosts): Promise<SearchResult[]> {
  const found: SearchResult[] = [];
  const first = near.filter((n) => n.can_order).slice(0, NEARBY_LOOKED_AT);
  const fees = await customerServiceFees(tx, first.map((r) => r.id), at);
  for (const r of first) {
    const offer = storeOffer(r, await loadSchedule(tx, r.id, r.timezone), at);
    if (wants(f, offer)) found.push(toResult(r, offer, at, fees.get(r.id) ?? 0, hosts));
    if (found.length === NEARBY_MAX) break;
  }
  return found;
}

export async function searchStores(deps: SearchDeps, req: SearchStoresRequest, opts: SearchOptions = {}): Promise<SearchStoresResponse> {
  const at = req.open_at ? new Date(req.open_at) : deps.clock.now();
  const offset = req.cursor ? decodeCursor(req.cursor, RANKING_VERSION) : 0;
  const place = await resolvePlace(deps.geocoder, req.location);
  const location_resolved = { label: place.label, postal_prefix: place.postalPrefix, approximate: place.approximate };
  return withActor(deps.pool, { kind: "anonymous" }, async (tx) => {
    const nearby = await findCandidates(tx, {
      lat: place.lat, lng: place.lng, query: req.query ?? null, reviewMode: opts.reviewMode ?? false,
      maxPriceLevel: req.max_price_level ?? null, dietary: req.dietary ?? null, at,
    });
    const matched = nearby.filter((r) => r.text_hit);
    const offers = new Map<string, StoreOffer>();
    for (const r of matched) {
      const offer = storeOffer(r, await loadSchedule(tx, r.id, r.timezone), at);
      if (r.can_order && (wants(req.fulfillment, offer) || offer.opensAtLocal)) offers.set(r.id, offer);
    }
    const ok = matched.filter((r) => offers.has(r.id));
    const brands = new Map(ok.map((r) => [r.id, r.merchant_id]));
    const shown = nearestPerBrand(ok.map((r) => ({ ...r, storeId: r.id, distanceKm: r.distance_km })), (s) => brands.get(s.storeId) ?? s.storeId); // EC-009
    const ranked = rankStores(shown.map((r) => ({
      storeId: r.id, direct: r.joined_via === "DIRECT", distanceKm: r.distance_km, ratingAvg: r.rating_avg, ratingCount: r.rating_count,
      textMatch: r.text_rank === null ? null : 0.5 + 0.5 * Math.min(1, r.text_rank / 0.1),
      readyInMinutes: readyIn(req.fulfillment, offers.get(r.id) as StoreOffer),
    })));
    if (req.sort === "NEAREST") {
      const km = new Map(shown.map((r) => [r.id, r.distance_km]));
      ranked.sort((a, b) => (km.get(a.storeId) ?? 0) - (km.get(b.storeId) ?? 0) || (a.storeId < b.storeId ? -1 : 1));
    }
    const page = ranked.slice(offset, offset + req.page_size);
    const byId = new Map(ok.map((r) => [r.id, r]));
    const items = req.query ? await findMatchedItems(tx, page.map((p) => p.storeId), req.query) : [];
    const fees = await customerServiceFees(tx, page.map((p) => p.storeId), at);
    const results = page.map((p) => {
      const row = byId.get(p.storeId) as CandidateRow;
      const mine = items.filter((i) => i.store_id === p.storeId).map((i) => ({ item_id: i.id, name: i.name, price_cents: Number(i.price_cents) }));
      return toResult(row, offers.get(p.storeId) as StoreOffer, at, fees.get(p.storeId) ?? 0, opts.photoHosts, mine);
    });
    const empty_reason = ranked.length > 0 ? undefined
      : nearby.length === 0 ? "NO_LIVE_STORES_NEARBY" as const
      : matched.length === 0 ? "NO_MATCH" as const : "ALL_CLOSED" as const;
    const nearby_open = empty_reason === "NO_MATCH" ? await nearbyOpen(tx, nearby, req.fulfillment, at, opts.photoHosts) : [];
    const more = offset + req.page_size < ranked.length;
    return {
      location_resolved, results, ranking_version: RANKING_VERSION,
      ...(more ? { next_cursor: encodeCursor(offset + req.page_size, RANKING_VERSION) } : {}),
      ...(empty_reason ? { empty_reason } : {}), ...(nearby_open.length > 0 ? { nearby_open } : {}),
    };
  });
}
