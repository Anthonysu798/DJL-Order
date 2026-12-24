// Deterministic courier twin (05 §4, M6 W5.1). In memory, ids from a counter, time from the injected clock. Tests and
// local dev drive it with `advance` (the courier's progress) and `failNext` (timeouts and refusals), so every DLV
// scenario — lost create, courier cancel, return — runs without a provider sandbox.
import {
  DeliveryAdapterError, type CourierStatus, type DeliveryAdapter, type DeliveryCreateRequest, type DeliveryQuote, type DeliveryQuoteRequest, type DeliverySnapshot,
} from "./types.ts";

type Failure = "TIMEOUT_AFTER_CREATE" | "TIMEOUT_BEFORE_CREATE" | "REJECT";
type QuoteFailure = "NO_COURIER" | "TIMEOUT";
const QUOTE_TTL_MS = 15 * 60_000;
// Public-pricing shape from 05 §3.3: 0–5 / 5–10 / 10–15 km, plus the ON/BC regulatory surcharge (EC-129).
const BANDS: readonly (readonly [number, number])[] = [[5, 689], [10, 896], [15, 1103]];
const SURCHARGE_PROVINCES = new Set(["ON", "BC"]);

/** Straight-line km (haversine); the mock prices by it, real providers by road distance. */
export function straightLineKm(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const rad = (d: number) => (d * Math.PI) / 180;
  const h = Math.sin(rad(b.lat - a.lat) / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(rad(b.lng - a.lng) / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(h));
}
const PICKED: readonly CourierStatus[] = ["PICKED_UP", "AT_DROPOFF", "DELIVERED", "RETURNED"];

export class MockDeliveryAdapter implements DeliveryAdapter {
  readonly provider = "MOCK" as const;
  readonly created: DeliveryCreateRequest[] = [];
  readonly cancelReasons: string[] = [];
  readonly #byExternal = new Map<string, DeliverySnapshot>();
  readonly #now: () => Date;
  #seq = 0;
  #failures: Failure[] = [];
  #quoteFailures: QuoteFailure[] = [];
  readonly #quotes = new Map<string, DeliveryQuote>();
  /** Added to every quote from now on: drives price drift at dispatch (EC-121). */
  priceDriftCents = 0;
  /** The restaurant's account was closed or its keys changed (EC-260). */
  refuseKeys = false;

  constructor(options: { readonly clock?: () => Date } = {}) {
    this.#now = options.clock ?? (() => new Date());
  }

  async check(): Promise<void> {
    if (this.refuseKeys) throw new DeliveryAdapterError("REJECTED", "customer_suspended");
  }

  /** The next create call fails this way (queued, one per call). */
  failNext(failure: Failure): void {
    this.#failures.push(failure);
  }

  failNextQuote(failure: QuoteFailure): void {
    this.#quoteFailures.push(failure);
  }

  async quote(req: DeliveryQuoteRequest): Promise<DeliveryQuote> {
    const failure = this.#quoteFailures.shift();
    if (failure === "NO_COURIER") throw new DeliveryAdapterError("REJECTED", "no_courier_available");
    if (failure === "TIMEOUT") throw new DeliveryAdapterError("UNKNOWN_OUTCOME", "timeout");
    const km = straightLineKm(req.pickup, req.dropoff);
    const band = BANDS.find(([max]) => km <= max);
    if (!band) throw new DeliveryAdapterError("REJECTED", "distance_too_far");
    const now = this.#now();
    const fee = band[1] + (SURCHARGE_PROVINCES.has(req.dropoff.province) ? 200 : 0) + this.priceDriftCents;
    const pickupEta = new Date(Math.max(req.pickupReadyAt.getTime(), now.getTime()));
    const q: DeliveryQuote = {
      externalQuoteId: `dqt_mock_${++this.#seq}`, feeCents: fee, pickupEta,
      dropoffEta: new Date(pickupEta.getTime() + Math.round(10 + km * 3) * 60_000), expiresAt: new Date(now.getTime() + QUOTE_TTL_MS),
    };
    this.#quotes.set(q.externalQuoteId, q);
    return q;
  }

  async create(req: DeliveryCreateRequest): Promise<DeliverySnapshot> {
    const existing = this.#byExternal.get(req.externalId);
    if (existing) return existing; // duplicate external id → the same delivery, like the providers
    const failure = this.#failures.shift();
    if (failure === "REJECT") throw new DeliveryAdapterError("REJECTED", "address_undeliverable");
    if (failure === "TIMEOUT_BEFORE_CREATE") throw new DeliveryAdapterError("UNKNOWN_OUTCOME", "timeout");
    const now = this.#now();
    const snap: DeliverySnapshot = {
      externalId: req.externalId, providerDeliveryId: `dlv_mock_${++this.#seq}`, status: "REQUESTED", eventId: `evt_mock_${++this.#seq}`,
      courierFirstName: null, courierVehicle: null, trackingUrl: null, costCents: req.quoteId ? this.#quotes.get(req.quoteId)?.feeCents ?? null : 799, // a quote from another process: not known here
      pickupEta: req.pickupReadyAt, dropoffEta: new Date(Math.max(req.pickupReadyAt.getTime(), now.getTime()) + 20 * 60_000),
    };
    this.#byExternal.set(req.externalId, snap);
    this.created.push(req);
    if (failure === "TIMEOUT_AFTER_CREATE") throw new DeliveryAdapterError("UNKNOWN_OUTCOME", "timeout");
    return snap;
  }

  async get(externalId: string): Promise<DeliverySnapshot | null> {
    return this.#byExternal.get(externalId) ?? null;
  }

  async cancel(externalId: string, reason: string): Promise<DeliverySnapshot> {
    const d = this.#byExternal.get(externalId);
    if (!d) throw new DeliveryAdapterError("REJECTED", "not_found");
    if (PICKED.includes(d.status) || d.status === "CANCELED") throw new DeliveryAdapterError("REJECTED", "not_cancelable");
    this.cancelReasons.push(reason);
    return this.advance(externalId, "CANCELED");
  }

  /** Simulates the courier (or the provider) moving the delivery to `status`. */
  advance(externalId: string, status: CourierStatus): DeliverySnapshot {
    const d = this.#byExternal.get(externalId);
    if (!d) throw new Error(`mock delivery ${externalId} not found`);
    const assigned = status !== "REQUESTED" && status !== "CANCELED" && status !== "FAILED";
    const next: DeliverySnapshot = {
      ...d, status, eventId: `evt_mock_${++this.#seq}`,
      courierFirstName: assigned ? "Sam" : d.courierFirstName, courierVehicle: assigned ? "Bike" : d.courierVehicle,
    };
    this.#byExternal.set(externalId, next);
    return next;
  }
}
