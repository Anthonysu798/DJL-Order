// In-memory POS for local dev and tests (specs/00 §6 "mock twin"). Deterministic: catalog = the synthetic Square
// fixture mapped by the real Square mapper; order ids are sequential; time comes from the injected clock.
// submitOrder is idempotent by effect key and records every call so tests can assert exactly-once (POS-003);
// failNext() scripts failures, e.g. TIMEOUT_AFTER_CREATE to exercise unknown-outcome lookup (POS-004).
import { PosAdapterError } from "../posAdapterError.ts";
import { mapSquareCatalog, squareSignature, SQUARE_SIGNATURE_HEADER, SYNTHETIC_SQUARE_CATALOG, VARIATION_KEY, verifySquareWebhook } from "../square/index.ts";
import type { SquareWebhookSecrets } from "../square/index.ts";
import type {
  AvailabilitySnapshot, Capability, CatalogMappingContext, CatalogMappingResult, CatalogPage, PosAdapter, PosCancelRequest, PosCancelResult, PosConnectionRef,
  PosLocation, PosOrderDTO, PosOrderRead, PosOrderStatus, PosOrderValidation, PosProvider, PosSubmitResult, PosTax, PosWebhookEvent,
} from "../types.ts";

export type MockFailureMode = "TIMEOUT_AFTER_CREATE" | "TIMEOUT_BEFORE_CREATE" | "UNAVAILABLE_BEFORE_CREATE" | "REJECT" | "RATE_LIMITED";

export interface MockSubmitCall {
  readonly effectKey: string;
  readonly shortCode: string;
  readonly outcome: "CREATED" | "REPLAYED" | MockFailureMode;
}

export interface MockPosAdapterOptions {
  readonly clock: { now(): Date };
  /** Added to our subtotal to simulate a POS price change (POS-005). Default 0. */
  readonly posPriceDeltaCents?: number;
  /** Stand in for a real provider in tests of connecting. Default MOCK. */
  readonly provider?: PosProvider;
  /** Tokens that work (MockPosOAuth.live). Absent: every token does. */
  readonly liveTokens?: ReadonlySet<string>;
}

/** Test-only webhook secrets. Not a real credential. */
export const MOCK_WEBHOOK_SECRETS: SquareWebhookSecrets = {
  signatureKey: "mock-webhook-signature-key-for-tests-only",
  notificationUrl: "https://mock-pos.maple.test/v1/webhooks/pos/mock",
};

const CAPABILITIES: ReadonlySet<Capability> = new Set<Capability>([
  "READ_CATALOG", "AVAILABILITY", "VALIDATE_ORDER", "WRITE_ORDER", "LOOKUP_ORDER", "CANCEL_ORDER", "STATUS_EVENTS",
]);

function failureError(mode: Exclude<MockFailureMode, "TIMEOUT_AFTER_CREATE">): PosAdapterError {
  switch (mode) {
    case "REJECT": return new PosAdapterError("REJECTED", "Mock POS rejected the order", { httpStatus: 400, providerCodes: ["INVALID_VALUE"] });
    case "RATE_LIMITED": return new PosAdapterError("RATE_LIMITED", "Mock POS rate limited", { httpStatus: 429, retryAfterMs: 1000 });
    case "TIMEOUT_BEFORE_CREATE": return new PosAdapterError("TIMEOUT", "Mock POS timed out", { outcomeUnknown: true });
    case "UNAVAILABLE_BEFORE_CREATE": return new PosAdapterError("UNAVAILABLE", "Mock POS 503", { httpStatus: 503, outcomeUnknown: true });
  }
}

export class MockPosAdapter implements PosAdapter {
  readonly provider: PosProvider;
  /** What the till sells now; tests change it between two syncs. */
  catalog: readonly unknown[] = SYNTHETIC_SQUARE_CATALOG;
  locations: PosLocation[] = [{ id: "SYNTH_LOC_MAIN", name: "Main", city: "Toronto", active: true, country: "CA", currency: "CAD" }];
  taxes: PosTax[] = [{ id: "SYNTH_TAX_HST_DRINK", name: "HST (drinks)", percentage: "13.0" }, { id: "SYNTH_TAX_HST_FOOD", name: "HST (food)", percentage: "13.0" }];
  posPriceDeltaCents: number;
  /** Every call fails as if the provider were down. */
  down = false;
  readonly submitCalls: MockSubmitCall[] = [];
  readonly #orders = new Map<string, PosOrderStatus>();
  readonly #failures: MockFailureMode[] = [];
  readonly #unavailable: Array<{ kind: "ITEM" | "OPTION"; stableKey: string; until: string | null }> = [];
  readonly #options: MockPosAdapterOptions;

  constructor(options: MockPosAdapterOptions) {
    this.#options = options;
    this.provider = options.provider ?? "MOCK";
    this.posPriceDeltaCents = options.posPriceDeltaCents ?? 0;
  }

  #check(accessToken: string): void {
    if (this.down) throw new PosAdapterError("UNAVAILABLE", "Mock POS 503", { httpStatus: 503 });
    if (this.#options.liveTokens && !this.#options.liveTokens.has(accessToken)) throw new PosAdapterError("UNAUTHORIZED", "Mock token refused", { httpStatus: 401 });
  }

  /** Queue `mode` for the next `times` submitOrder calls. */
  failNext(mode: MockFailureMode, times = 1): void {
    for (let i = 0; i < times; i++) this.#failures.push(mode);
  }

  markUnavailable(kind: "ITEM" | "OPTION", stableKey: string, until: string | null = null): void {
    this.#unavailable.push({ kind, stableKey, until });
  }

  statusOf(effectKey: string): PosOrderStatus | undefined { return this.#orders.get(effectKey); }

  /** Orders that exist in the fake POS (what "the kitchen" would see). */
  get createdOrderCount(): number {
    return this.#orders.size;
  }

  capabilities(): ReadonlySet<Capability> {
    return CAPABILITIES;
  }

  async fetchCatalog(conn: PosConnectionRef, cursor?: string | null): Promise<CatalogPage> {
    this.#check(conn.accessToken);
    if (cursor) return { objects: [], cursor: null, versionRef: "mock-1" };
    return { objects: this.catalog, cursor: null, versionRef: "mock-1" };
  }

  mapCatalog(objects: readonly unknown[], ctx: CatalogMappingContext): CatalogMappingResult {
    return mapSquareCatalog(objects, ctx);
  }

  isVariationOption(optionStableKey: string): boolean {
    return optionStableKey.startsWith(VARIATION_KEY);
  }

  async fetchAvailability(conn: PosConnectionRef): Promise<AvailabilitySnapshot> {
    void conn;
    return { asOf: this.#options.clock.now().toISOString(), unavailable: [...this.#unavailable] };
  }

  async validateOrder(conn: PosConnectionRef, order: PosOrderDTO): Promise<PosOrderValidation> {
    this.#check(conn.accessToken);
    const posSubtotalCents = order.foodSubtotalCents + this.posPriceDeltaCents;
    return { posSubtotalCents, matches: Math.abs(posSubtotalCents - order.foodSubtotalCents) <= 1 };
  }

  async submitOrder(conn: PosConnectionRef, order: PosOrderDTO, effectKey: string): Promise<PosSubmitResult> {
    this.#check(conn.accessToken);
    // Check-and-create runs before any await, so concurrent calls with one key create exactly one order (POS-003).
    const failure = this.#failures.shift();
    const record = (outcome: MockSubmitCall["outcome"]): void => { this.submitCalls.push({ effectKey, shortCode: order.shortCode, outcome }); };
    if (failure && failure !== "TIMEOUT_AFTER_CREATE") {
      record(failure);
      throw failureError(failure);
    }
    const existing = this.#orders.get(effectKey);
    const status: PosOrderStatus = existing ?? { externalOrderId: `mock_ord_${this.#orders.size + 1}`, state: "OPEN", fulfillmentState: "PROPOSED", paidExternally: true };
    if (!existing) this.#orders.set(effectKey, status);
    if (failure === "TIMEOUT_AFTER_CREATE") {
      record(failure);
      throw new PosAdapterError("TIMEOUT", "Mock POS timed out after creating the order", { outcomeUnknown: true });
    }
    record(existing ? "REPLAYED" : "CREATED");
    return { externalOrderId: status.externalOrderId, status };
  }

  async lookupOrder(conn: PosConnectionRef, effectKey: string): Promise<PosOrderStatus | null> {
    void conn;
    return this.#orders.get(effectKey) ?? null;
  }

  async readOrder(conn: PosConnectionRef, externalOrderId: string): Promise<PosOrderRead | null> {
    this.#check(conn.accessToken);
    for (const [effectKey, status] of this.#orders) if (status.externalOrderId === externalOrderId) return { ...status, effectKey };
    return null;
  }

  async listLocations(accessToken: string): Promise<readonly PosLocation[]> {
    this.#check(accessToken);
    return this.locations;
  }

  async listTaxes(conn: PosConnectionRef): Promise<readonly PosTax[]> {
    this.#check(conn.accessToken);
    return this.taxes;
  }

  /** Test helper: the kitchen moves a ticket on. */
  moveTicket(effectKey: string, fulfillmentState: "RESERVED" | "PREPARED" | "COMPLETED" | "CANCELED"): string {
    const status = this.#orders.get(effectKey);
    if (!status) throw new Error("no such ticket");
    this.#orders.set(effectKey, { ...status, fulfillmentState });
    return status.externalOrderId;
  }

  /** Effect keys of tickets taken back, and how often each cancellation was asked for. */
  readonly cancelCalls: string[] = [];
  /** What the next cancellations do: no answer after it worked, no answer before, or a till that says no. */
  readonly cancelFailures: ("TIMEOUT_AFTER" | "TIMEOUT_BEFORE" | "REFUSED")[] = [];

  async cancelOrder(conn: PosConnectionRef, request: PosCancelRequest): Promise<PosCancelResult> {
    this.#check(conn.accessToken);
    this.cancelCalls.push(request.externalOrderId);
    const failure = this.cancelFailures.shift();
    if (failure === "REFUSED") throw new PosAdapterError("REJECTED", "Mock till won't cancel");
    if (failure === "TIMEOUT_BEFORE") throw new PosAdapterError("TIMEOUT", "Mock POS timed out", { outcomeUnknown: true });
    for (const [key, status] of this.#orders) {
      if (status.externalOrderId !== request.externalOrderId) continue;
      if (status.state === "COMPLETED" || status.fulfillmentState === "COMPLETED") throw new PosAdapterError("REJECTED", "Mock order already completed");
      this.#orders.set(key, { ...status, state: "CANCELED", fulfillmentState: "CANCELED" });
      if (failure === "TIMEOUT_AFTER") throw new PosAdapterError("TIMEOUT", "Mock POS timed out", { outcomeUnknown: true });
      return { confirmed: true };
    }
    throw new PosAdapterError("REJECTED", "Mock order not found", { httpStatus: 404 });
  }

  verifyWebhook(rawBody: Uint8Array, headers: Headers): PosWebhookEvent {
    return verifySquareWebhook(rawBody, headers, MOCK_WEBHOOK_SECRETS, this.#options.clock.now());
  }

  /** Test helper: headers carrying a valid mock signature for `rawBody`. */
  static signedHeaders(rawBody: Uint8Array, extra: Readonly<Record<string, string>> = {}): Headers {
    return new Headers({ ...extra, [SQUARE_SIGNATURE_HEADER]: squareSignature(MOCK_WEBHOOK_SECRETS, rawBody) });
  }
}
