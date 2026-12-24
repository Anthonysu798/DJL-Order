// Store search ranking v2 (specs/06 §5.1): 0.45·text + 0.25·proximity + 0.20·fulfillment fit + 0.10·quality, + 0.05 for a
// restaurant that joined directly.
// Deterministic (ties broken by store id) and paid placement is impossible: no input carries money from the merchant.

export const RANKING_VERSION = "rank-v2";
/** M11 §4.8: a restaurant that joined us directly goes ahead of one a partner brought when the two are about equally good. */
export const DIRECT_MARGIN = 0.05;
export const PICKUP_RADIUS_KM = 15;
/** Bayesian prior for ratings: a store with few ratings is pulled toward the network mean. */
export const RATING_PRIOR = { mean: 4.2, weight: 20 } as const;

export interface RankInput {
  readonly storeId: string;
  /** 0..1, already normalised; null when the search had no text query. */
  readonly textMatch: number | null;
  readonly distanceKm: number;
  /** Minutes until the order could be ready (pickup) or arrive (delivery); null when the requested mode is unavailable. */
  readonly readyInMinutes: number | null;
  readonly ratingAvg: number | null;
  readonly ratingCount: number;
  /** Joined DJL Order itself (stores.joined_via), not through a partner. Never something a restaurant can pay for. */
  readonly direct: boolean;
}

export interface RankedStore { readonly storeId: string; readonly score: number }

const clamp01 = (n: number): number => Math.min(1, Math.max(0, n));

export function proximityScore(distanceKm: number): number {
  return clamp01(1 - distanceKm / PICKUP_RADIUS_KM);
}

/** Ready in 0 min → 1, 60+ min → 0.5; unavailable → 0. */
export function fulfillmentScore(readyInMinutes: number | null): number {
  if (readyInMinutes === null) return 0;
  return 1 - 0.5 * clamp01(readyInMinutes / 60);
}

export function qualityScore(avg: number | null, count: number): number {
  const n = Math.max(0, count);
  const sum = avg === null ? 0 : avg * n;
  const bayes = (RATING_PRIOR.mean * RATING_PRIOR.weight + sum) / (RATING_PRIOR.weight + n);
  return clamp01(bayes / 5);
}

export function scoreStore(r: RankInput): number {
  const text = r.textMatch === null ? 1 : clamp01(r.textMatch);
  return 0.45 * text + 0.25 * proximityScore(r.distanceKm) + 0.2 * fulfillmentScore(r.readyInMinutes) + 0.1 * qualityScore(r.ratingAvg, r.ratingCount);
}

/** EC-009: a chain shows its two nearest places, not five of the same name. `brandOf` is the business behind the store. */
export const MAX_PER_BRAND = 2;
export function nearestPerBrand<T extends { readonly distanceKm: number; readonly storeId: string }>(stores: readonly T[], brandOf: (s: T) => string): T[] {
  const taken = new Map<string, number>();
  const kept = new Set([...stores].sort((a, b) => a.distanceKm - b.distanceKm || (a.storeId < b.storeId ? -1 : 1)).filter((s) => {
    const n = taken.get(brandOf(s)) ?? 0;
    taken.set(brandOf(s), n + 1);
    return n < MAX_PER_BRAND;
  }));
  return stores.filter((s) => kept.has(s));
}

export function rankStores(inputs: readonly RankInput[]): RankedStore[] {
  return inputs
    // The margin is added once per store rather than compared per pair, so the order stays the same whatever is in the list.
    .map((r) => ({ storeId: r.storeId, score: Math.round((scoreStore(r) + (r.direct ? DIRECT_MARGIN : 0)) * 1e6) / 1e6 }))
    .sort((a, b) => b.score - a.score || (a.storeId < b.storeId ? -1 : a.storeId > b.storeId ? 1 : 0));
}
