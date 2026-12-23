// ESTIMATE delivery (05 §3.3 "ESTIMATE precision", DLV-005): no street address, so no provider call. A postal code
// gives a distance band (own drivers: that zone's flat fee); nothing at all gives the whole zone's range. PROVISIONAL order quotes are priced at the top.
import type { CourierProvider } from "@maple/adapters";
import { estimateRange, zoneRange } from "@maple/domain";
import type { PoolClient } from "pg";
import { zoneCheck, type DeliveryFacts, type ZoneCheck } from "./deliveryFacts.ts";
import { feeFor, type DeliveryUnavailable, type DeliveryWays } from "./deliveryFee.ts";
import { insertDeliveryQuote, liveEstimateQuote, priceBands, type DeliveryQuoteRow, type DeliveryWay } from "./deliveryQuoteRows.ts";

const ESTIMATE_TTL_MS = 30 * 60_000; // QUOTE-003: PROVISIONAL quotes live 30 min (finalized on the page)
const DEFAULT_RADIUS_KM = 10; // UI cap for courier zones (05 §3.1)

export interface Estimate {
  readonly way: DeliveryWay;
  /** What the provider would charge us; zero for own drivers. */
  readonly providerRange: readonly [bigint, bigint];
  readonly customerRange: readonly [bigint, bigint];
  readonly etaMinRange: readonly [number, number];
}
export type EstimateResult =
  | { readonly ok: true; readonly estimates: readonly [Estimate, ...Estimate[]] }
  | { readonly ok: false; readonly reason: DeliveryUnavailable };

function ownEstimate(facts: DeliveryFacts, zone: ZoneCheck | null, prepMinutes: number): Estimate | null {
  const terms = facts.ownDrivers;
  if (!terms || (zone && !zone.own)) return null;
  const range = zone?.own ? [zone.own.feeCents, zone.own.feeCents] as const : [terms.feeLowCents, terms.feeHighCents] as const;
  const eta = prepMinutes + (zone?.own?.etaMinutes ?? terms.etaMinutes);
  return { way: "MERCHANT_DRIVERS", providerRange: [0n, 0n], customerRange: range, etaMinRange: [eta, eta + 10] };
}

async function courierEstimate(tx: PoolClient, facts: DeliveryFacts, zone: ZoneCheck | null, foodCents: bigint, prepMinutes: number): Promise<Estimate | null> {
  if (zone && !zone.courier) return null;
  const bands = await priceBands(tx, facts.city);
  const range = zone ? estimateRange(bands, zone.km) : zoneRange(bands, (facts.courierRadiusM ?? DEFAULT_RADIUS_KM * 1000) / 1000);
  return range && {
    way: "PLATFORM_COURIER_API", providerRange: [range.lowCents, range.highCents],
    customerRange: [feeFor(facts, range.lowCents, foodCents).customerFeeCents, feeFor(facts, range.highCents, foodCents).customerFeeCents],
    etaMinRange: [prepMinutes + 20, prepMinutes + 45],
  };
}

/** Fee ranges for a coarse point (postal-code centroid) or, with no point, for anywhere in the store's zones. */
export async function estimateDelivery(
  tx: PoolClient, facts: DeliveryFacts, ways: DeliveryWays, foodCents: bigint, prepMinutes: number, point: { lat: number; lng: number } | null,
): Promise<EstimateResult> {
  const zone = point ? await zoneCheck(tx, facts.storeId, point) : null;
  const [first, ...rest] = [
    ways.own ? ownEstimate(facts, zone, prepMinutes) : null, ways.courier ? await courierEstimate(tx, facts, zone, foodCents, prepMinutes) : null,
  ].filter((e) => e !== null);
  return first ? { ok: true, estimates: [first, ...rest] } : { ok: false, reason: "OUT_OF_ZONE" };
}

/** The ESTIMATE row a PROVISIONAL quote points at (quotes CHECK: delivery ⇔ delivery_quote_id). Reused while live. With
 *  both ways on offer it is priced as a courier; the page then picks the cheaper one for the real address. */
export async function ensureEstimateRow(
  tx: PoolClient, cartId: string, provider: CourierProvider | null, facts: DeliveryFacts, ways: DeliveryWays, foodCents: bigint, now: Date,
): Promise<DeliveryQuoteRow | DeliveryUnavailable> {
  const live = await liveEstimateQuote(tx, cartId, ways.courier ? "PLATFORM_COURIER_API" : "MERCHANT_DRIVERS", now);
  if (live) return live;
  const est = await estimateDelivery(tx, facts, { courier: ways.courier, own: ways.own && !ways.courier }, foodCents, 0, null);
  if (!est.ok) return est.reason;
  const [e] = est.estimates;
  return insertDeliveryQuote(tx, {
    cartId, provider: ways.courier && provider ? provider : "MERCHANT", externalQuoteId: null, precision: "ESTIMATE", feeCents: e.providerRange[1], feeLowCents: e.providerRange[0],
    customerFeeCents: e.customerRange[1], pickupEta: null, dropoffEta: null, expiresAt: new Date(now.getTime() + ESTIMATE_TTL_MS),
    addressHash: null, sealedDropoff: null,
  }, now);
}
