// In-memory POS for local dev and tests (specs/00 §6 "mock twin"). Deterministic: catalog = the synthetic Square
// fixture mapped by the real Square mapper; order ids are sequential; time comes from the injected clock.
// submitOrder is idempotent by effect key and records every call so tests can assert exactly-once (POS-003);
// failNext() scripts failures, e.g. TIMEOUT_AFTER_CREATE to exercise unknown-outcome lookup (POS-004).
import { PosAdapterError } from "../posAdapterError.ts";
import { mapSquareCatalog, squareSignature, SQUARE_SIGNATURE_HEADER, SYNTHETIC_SQUARE_CATALOG, verifySquareWebhook } from "../square/index.ts";
import type { SquareWebhookSecrets } from "../square/index.ts";
import type {
  AvailabilitySnapshot, Capability, CatalogMappingContext, CatalogMappingResult, CatalogPage, PosAdapter, PosConnectionRef,
  PosOrderDTO, PosOrderStatus, PosOrderValidation, PosSubmitResult, PosWebhookEvent,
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
  readonly provider = "MOCK" as const;
  readonly submitCalls: MockSubmitCall[] = [];
  readonly #orders = new Map<string, PosOrderStatus>();
  readonly #failures: MockFailureMode[] = [];
  readonly #unavailable: Array<{ kind: "ITEM" | "OPTION"; stableKey: string; until: string | null }> = [];
  readonly #options: MockPosAdapterOptions;

  constructor(options: MockPosAdapterOptions) {
    this.#options = options;
  }

  /** Queue `mode` for the next `times` submitOrder calls. */
  failNext(mode: MockFailureMode, times = 1): void {
    for (let i = 0; i < times; i++) this.#failures.push(mode);
  }

  markUnavailable(kind: "ITEM" | "OPTION", stableKey: string, until: string | null = null): void {
    this.#unavailable.push({ kind, stableKey, until });
  }

  /** Orders that exist in the fake POS (what "the kitchen" would see). */
  get createdOrderCount(): number {
    return this.#orders.size;
  }

  capabilities(): ReadonlySet<Capability> {
    return CAPABILITIES;
  }

  async fetchCatalog(conn: PosConnectionRef, cursor?: string | null): Promise<CatalogPage> {
    void conn;
    if (cursor) return { objects: [], cursor: null, versionRef: "mock-1" };
    return { objects: SYNTHETIC_SQUARE_CATALOG, cursor: null, versionRef: "mock-1" };
  }

  mapCatalog(objects: readonly unknown[], ctx: CatalogMappingContext): CatalogMappingResult {
    return mapSquareCatalog(objects, ctx);
  }

  async fetchAvailability(conn: PosConnectionRef): Promise<AvailabilitySnapshot> {
    void conn;
    return { asOf: this.#options.clock.now().toISOString(), unavailable: [...this.#unavailable] };
  }

  async validateOrder(conn: PosConnectionRef, order: PosOrderDTO): Promise<PosOrderValidation> {
    void conn;
    const posSubtotalCents = order.foodSubtotalCents + (this.#options.posPriceDeltaCents ?? 0);
    return { posSubtotalCents, matches: Math.abs(posSubtotalCents - order.foodSubtotalCents) <= 1 };
  }

  async submitOrder(conn: PosConnectionRef, order: PosOrderDTO, effectKey: string): Promise<PosSubmitResult> {
    void conn;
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

  async cancelOrder(conn: PosConnectionRef, externalOrderId: string, reason: string): Promise<void> {
    void conn;
    void reason;
    for (const [key, status] of this.#orders) {
      if (status.externalOrderId !== externalOrderId) continue;
      if (status.state === "COMPLETED") throw new PosAdapterError("REJECTED", "Mock order already completed");
      this.#orders.set(key, { ...status, state: "CANCELED", fulfillmentState: "CANCELED" });
      return;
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
