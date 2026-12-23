// Last-mile courier port (specs/00 §6, 05 §4). Uber Direct and DoorDash Drive plug in behind this once sandbox keys
// exist (H-items); until then MockDeliveryAdapter is the only implementation. The external id we send is the effect
// key `mpl-{order_id}-{attempt}` (05 §4.4), so a create can be found again after a timeout.
export type CourierStatus = "REQUESTED" | "ASSIGNED" | "AT_PICKUP" | "PICKED_UP" | "AT_DROPOFF" | "DELIVERED" | "CANCELED" | "FAILED" | "RETURNED";
export type CourierProvider = "UBER_DIRECT" | "DOORDASH_DRIVE" | "MOCK";

/** Price check before ordering (05 §3.3). Coarse on purpose: no names or phone numbers, only the two points. */
export interface DeliveryQuoteRequest {
  readonly pickup: { readonly lat: number; readonly lng: number; readonly province: string; readonly postalCode: string };
  readonly dropoff: { readonly lat: number; readonly lng: number; readonly province: string; readonly postalCode: string };
  readonly pickupReadyAt: Date;
  readonly orderValueCents: number;
}

export interface DeliveryQuote {
  readonly externalQuoteId: string;
  /** Provider fee including regulatory surcharges, pre-tax (05 §3.4 provider_fee). */
  readonly feeCents: number;
  readonly pickupEta: Date;
  readonly dropoffEta: Date;
  readonly expiresAt: Date;
}

export interface DeliveryCreateRequest {
  readonly externalId: string;
  /** The accepted quote when it is still valid (05 §4.3 step 1). */
  readonly quoteId?: string | null;
  readonly reference: string; // orders.short_code
  readonly pickup: { readonly name: string; readonly addressLine1: string; readonly city: string; readonly province: string; readonly postalCode: string; readonly phone: string; readonly instructions: string | null };
  /** PII: never log. Contact name is first name + last initial (05 §4.2). */
  readonly dropoff: {
    readonly line1: string; readonly line2: string | null; readonly city: string; readonly province: string; readonly postalCode: string;
    readonly lat: number; readonly lng: number; readonly contactName: string; readonly contactPhone: string; readonly notes: string | null;
    /** Leave at the door (contactless; provider photo proof where supported). */
    readonly contactless: boolean;
  };
  readonly pickupReadyAt: Date;
  readonly orderValueCents: number;
  readonly tipCents: number;
  readonly items: readonly { readonly name: string; readonly quantity: number }[];
}

/** What the provider says now. `eventId` dedupes the same update arriving twice (delivery_events unique key). */
export interface DeliverySnapshot {
  readonly externalId: string;
  readonly providerDeliveryId: string;
  readonly status: CourierStatus;
  readonly eventId: string;
  readonly courierFirstName: string | null;
  readonly courierVehicle: string | null;
  readonly trackingUrl: string | null;
  readonly pickupEta: Date | null;
  readonly dropoffEta: Date | null;
  readonly costCents: number | null;
}

export type DeliveryErrorKind = "UNKNOWN_OUTCOME" | "REJECTED" | "TRANSIENT";

export class DeliveryAdapterError extends Error {
  override readonly name = "DeliveryAdapterError";
  readonly kind: DeliveryErrorKind;
  readonly providerCode: string | null;
  constructor(kind: DeliveryErrorKind, providerCode: string | null) {
    super(`delivery ${kind.toLowerCase()}${providerCode ? ` (${providerCode})` : ""}`);
    this.kind = kind;
    this.providerCode = providerCode;
  }
}

export interface DeliveryAdapter {
  readonly provider: CourierProvider;
  /** Read-only price check. REJECTED = no courier for this trip (NO_COURIERS); TRANSIENT/UNKNOWN_OUTCOME = try later. */
  quote(req: DeliveryQuoteRequest): Promise<DeliveryQuote>;
  /** Idempotent on externalId. Throws DeliveryAdapterError; UNKNOWN_OUTCOME means "may exist — look it up". */
  create(req: DeliveryCreateRequest): Promise<DeliverySnapshot>;
  /** null = the provider proves no delivery has this external id (safe to create again with the same id). */
  get(externalId: string): Promise<DeliverySnapshot | null>;
  /** Allowed before pickup; REJECTED after. */
  cancel(externalId: string, reason: string): Promise<DeliverySnapshot>;
}
