// EXACT delivery options for a known drop-off (05 §3.3 step 4, DLV-007): the restaurant's own drivers at the zone's flat
// fee, and a courier priced by the provider. Three steps so no provider call happens inside a DB transaction (AGENTS
// §5): read + gate (and write the own-driver option) → provider quote (2.5 s timeout) → insert the courier's row.
import type { DeliveryAdapter, DeliveryQuote } from "@maple/adapters";
import { AppError } from "@maple/contracts";
import { MINUTE_MS } from "@maple/domain";
import { withActor } from "@maple/db";
import type { PoolClient } from "pg";
import { customerDbContext, loadCart, loadStore, type CommerceDeps, type CustomerActor } from "../cart/index.ts";
import type { CourierChoice } from "../couriers/index.ts";
import { hitSharedLimit, type SharedLimit } from "../limits/index.ts";
import { loadDeliveryFacts, zoneCheck, type DeliveryFacts, type ZoneCheck } from "./deliveryFacts.ts";
import { cartFoodCents, deliveryWays, feeFor, type DeliveryUnavailable } from "./deliveryFee.ts";
import { insertDeliveryQuote, recentExactQuote, wayOf, type DeliveryQuoteRow, type DeliveryWay } from "./deliveryQuoteRows.ts";
import { dropoffHash, sealDropoff, type DropoffSnapshot } from "./dropoff.ts";

const PROVIDER_TIMEOUT_MS = 2_500;
const MAX_DROPOFF_MINUTES = 75;
/** An own-driver price is held as long as an order quote can live (QUOTE-003). */
const OWN_QUOTE_TTL_MS = 15 * MINUTE_MS;
/** Each new drop-off costs a provider quote: bounded per cart (cost, and probing addresses against a zone). Repeats of the
 * same address within 60 s are served from the cache and do not count (QUOTE-008). */
export const COURIER_QUOTE_LIMIT: SharedLimit = { name: "courier.quote", max: 10, windowMs: 10 * MINUTE_MS };

export interface ExactOption {
  readonly row: DeliveryQuoteRow;
  readonly way: DeliveryWay;
  readonly customerFeeCents: bigint;
  readonly etaMinRange: readonly [number, number];
}
export type ExactOptionsResult =
  | { readonly ok: true; readonly options: readonly [ExactOption, ...ExactOption[]] }
  /** `unasked`: a courier may well come, but this server can't ask the company (chat: no keys here). */
  | { readonly ok: false; readonly reason: DeliveryUnavailable; readonly unasked?: true };

interface Prepared {
  readonly facts: DeliveryFacts; readonly foodCents: bigint; readonly readyAt: Date;
  readonly own: ExactOption | null;
  /** A courier may be asked; `cached` is its answer from the last minute. */
  readonly courier: CourierChoice | null; readonly cached: DeliveryQuoteRow | null;
}

async function withTimeout<T>(work: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([work, new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error("timeout")), ms); })]);
  } finally {
    clearTimeout(timer);
  }
}

/** Street and city too, written as the booking will write them: Uber refuses a booking whose address differs from its quote. */
async function askProvider(courier: DeliveryAdapter, p: Prepared, d: DropoffSnapshot, refused: (error: unknown) => Promise<unknown>): Promise<DeliveryQuote | null> {
  try {
    return await withTimeout(courier.quote({
      pickup: { lat: p.facts.lat, lng: p.facts.lng, province: p.facts.province, postalCode: p.facts.postalCode, addressLine1: p.facts.addressLine1, city: p.facts.city },
      dropoff: { lat: d.lat, lng: d.lng, province: d.province, postalCode: d.postal_code, line1: d.line1, line2: d.line2, city: d.city },
      pickupReadyAt: p.readyAt, orderValueCents: Number(p.foodCents), // order value for provider insurance limits only
    }), PROVIDER_TIMEOUT_MS);
  } catch (error) {
    await refused(error).catch(() => undefined); // EC-260: a closed account is hidden from the next customer on
    return null; // declined, failed or slow: EC-120 NO_COURIERS (no PII in the error, nothing to log here)
  }
}

const option = (row: DeliveryQuoteRow, customerFeeCents: bigint, now: Date): ExactOption => {
  const m = row.dropoffEta ? Math.max(1, Math.round((row.dropoffEta.getTime() - now.getTime()) / MINUTE_MS)) : 45;
  return { row, way: wayOf(row.provider), customerFeeCents, etaMinRange: [m, m + 10] };
};

interface OwnArgs { readonly cartId: string; readonly terms: NonNullable<ZoneCheck["own"]>; readonly readyAt: Date; readonly hash: Buffer; readonly sealed: () => Buffer; readonly now: Date }

/** 05 §5: the zone's fee as the restaurant set it, no subsidy, and its minutes on top of the kitchen's. */
async function ownOption(tx: PoolClient, a: OwnArgs): Promise<ExactOption> {
  const recent = await recentExactQuote(tx, a.cartId, a.hash, "MERCHANT_DRIVERS", null, a.now);
  const row = recent && recent.customerFeeCents === a.terms.feeCents ? recent : await insertDeliveryQuote(tx, {
    cartId: a.cartId, provider: "MERCHANT", externalQuoteId: null, precision: "EXACT", feeCents: 0n, feeLowCents: null, customerFeeCents: a.terms.feeCents,
    pickupEta: a.readyAt, dropoffEta: new Date(a.readyAt.getTime() + a.terms.etaMinutes * MINUTE_MS), expiresAt: new Date(a.now.getTime() + OWN_QUOTE_TTL_MS),
    addressHash: a.hash, sealedDropoff: a.sealed(),
  }, a.now);
  return option(row, row.customerFeeCents, a.now);
}

async function prepare(deps: CommerceDeps, tx: PoolClient, cartId: string, dropoff: DropoffSnapshot, hash: Buffer, now: Date): Promise<Prepared | DeliveryUnavailable> {
  const cart = await loadCart(tx, cartId);
  const store = await loadStore(tx, { id: cart.storeId }, now, "ANY");
  const facts = await loadDeliveryFacts(tx, store.id, now);
  const ways = await deliveryWays(tx, facts, deps.fulfillment?.courier?.provider ?? null);
  if (typeof ways === "string") return ways;
  const zone = await zoneCheck(tx, store.id, dropoff);
  const courier = zone.courier ? ways.by : null;
  const terms = ways.own ? zone.own : null;
  if (dropoff.province !== facts.province || (!courier && !terms)) return "OUT_OF_ZONE"; // DLV-004
  const readyAt = new Date(now.getTime() + (store.prepMinutes + store.busyExtraMinutes) * MINUTE_MS);
  const own = terms ? await ownOption(tx, { cartId: cart.id, terms, readyAt, hash, sealed: () => sealDropoff(deps.piiKey, dropoff), now }) : null;
  return {
    facts, readyAt, own, courier, foodCents: await cartFoodCents(tx, cart, store, now),
    cached: courier ? await recentExactQuote(tx, cart.id, hash, "PLATFORM_COURIER_API", courier.accountId, now) : null,
  };
}

/** The adapter for the chosen account. "UNASKED": the restaurant's own, on a server without keys. */
async function adapterOf(deps: CommerceDeps, storeId: string, by: CourierChoice): Promise<DeliveryAdapter | "UNASKED" | null> {
  if (by.accountId === null) return deps.fulfillment?.courier ?? null;
  const own = deps.fulfillment?.ownCourier;
  return own ? own.open(storeId, by.accountId) : "UNASKED";
}

async function courierOption(
  deps: CommerceDeps, actor: CustomerActor, cartId: string, dropoff: DropoffSnapshot, hash: Buffer, pre: Prepared, now: Date,
): Promise<ExactOption | "UNASKED" | null> {
  if (!pre.courier) return null;
  if (pre.cached) return option(pre.cached, feeFor(pre.facts, pre.cached.feeCents, pre.foodCents).customerFeeCents, now);
  const { accountId } = pre.courier;
  const { storeId } = pre.facts;
  const courier = await adapterOf(deps, storeId, pre.courier);
  if (!courier || courier === "UNASKED") return courier;
  const retry = await hitSharedLimit({ pool: deps.pool }, COURIER_QUOTE_LIMIT, cartId); // after RLS proved the cart is the actor's
  if (retry !== null && pre.own) return null; // the restaurant's drivers still can
  if (retry !== null) throw new AppError("RATE_LIMITED", "Too many address checks. Wait a few minutes and try again.", { retry_after_s: retry });
  const quote = await askProvider(courier, pre, dropoff,
    async (error) => (accountId ? deps.fulfillment?.ownCourier?.refused({ storeId, accountId, adapter: courier, error }) : undefined));
  if (!quote || quote.dropoffEta.getTime() - now.getTime() > MAX_DROPOFF_MINUTES * MINUTE_MS) return null;
  const fee = feeFor(pre.facts, BigInt(quote.feeCents), pre.foodCents);
  const row = await withActor(deps.pool, customerDbContext(actor), (tx) => insertDeliveryQuote(tx, {
    cartId, provider: courier.provider, courierAccountId: accountId, externalQuoteId: quote.externalQuoteId, precision: "EXACT", feeCents: BigInt(quote.feeCents), feeLowCents: null,
    customerFeeCents: fee.customerFeeCents, pickupEta: quote.pickupEta, dropoffEta: quote.dropoffEta, expiresAt: quote.expiresAt,
    addressHash: hash, sealedDropoff: sealDropoff(deps.piiKey, dropoff),
  }, deps.clock.now()));
  return option(row, fee.customerFeeCents, now);
}

/** Every way this drop-off can be reached now, cheapest for the customer first (own drivers win a tie). */
export async function quoteExactOptions(deps: CommerceDeps, actor: CustomerActor, cartId: string, dropoff: DropoffSnapshot): Promise<ExactOptionsResult> {
  const now = deps.clock.now();
  const hash = dropoffHash(deps.tokenPepper, dropoff);
  const pre = await withActor(deps.pool, customerDbContext(actor), (tx) => prepare(deps, tx, cartId, dropoff, hash, now));
  if (typeof pre === "string") return { ok: false, reason: pre };
  const courier = await courierOption(deps, actor, cartId, dropoff, hash, pre, now);
  const [first, ...rest] = [pre.own, courier].filter((o) => o !== null && o !== "UNASKED")
    .sort((a, b) => (a.customerFeeCents < b.customerFeeCents ? -1 : a.customerFeeCents > b.customerFeeCents ? 1 : 0));
  if (first) return { ok: true, options: [first, ...rest] };
  return { ok: false, reason: "NO_COURIERS", ...(courier === "UNASKED" ? { unasked: true as const } : {}) }; // EC-120
}
