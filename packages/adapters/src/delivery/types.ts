// Last-mile courier port (specs/00 §6, 05 §4): Uber Direct, DoorDash Drive and the mock sit behind it. The external id
// we send is the effect key `mpl-{order_id}-{attempt}` (05 §4.4), so a create can be found again after a timeout.
export type CourierStatus = "REQUESTED" | "ASSIGNED" | "AT_PICKUP" | "PICKED_UP" | "AT_DROPOFF" | "DELIVERED" | "CANCELED" | "FAILED" | "RETURNED";
export type CourierProvider = "UBER_DIRECT" | "DOORDASH_DRIVE" | "MOCK";

/** Price check before ordering (05 §3.3). No names or phone numbers. The mock prices by the two points; Uber Direct and
 *  DoorDash Drive need the street and city too (they answer REJECTED `address_required` without them), and Uber refuses
 *  a create whose address differs from its quote, so pass exactly what `create` will get. */
export interface DeliveryQuoteRequest {
  readonly pickup: { readonly lat: number; readonly lng: number; readonly province: string; readonly postalCode: string; readonly addressLine1?: string; readonly city?: string };
  readonly dropoff: { readonly lat: number; readonly lng: number; readonly province: string; readonly postalCode: string; readonly line1?: string; readonly line2?: string | null; readonly city?: string };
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
  readonly pickup: { readonly name: string; readonly addressLine1: string; readonly city: string; readonly province: string; readonly postalCode: string; readonly phone: string; readonly instructions: string | null; readonly lat?: number; readonly lng?: number };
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

/** What we already know about a delivery. Optional, but without it a provider that cannot search by our id (Uber Direct)
 *  has to read through its list, and can never prove that a delivery does not exist. */
export interface DeliveryLookupHint {
  /** The provider's own id, from an earlier snapshot. */
  readonly providerDeliveryId?: string | null;
  /** When the create was last sent. "Not there" counts as proof only once that request must have ended. */
  readonly requestedAt?: Date | null;
}

export interface DeliveryAdapter {
  readonly provider: CourierProvider;
  /** Are the keys and the account good? One read that books, changes and costs nothing. Throws REJECTED when the company
   *  refuses them, TRANSIENT when it could not be asked. */
  check(): Promise<void>;
  /** Read-only price check. REJECTED = no courier for this trip (NO_COURIERS); TRANSIENT/UNKNOWN_OUTCOME = try later. */
  quote(req: DeliveryQuoteRequest): Promise<DeliveryQuote>;
  /** Idempotent on externalId. Throws DeliveryAdapterError; UNKNOWN_OUTCOME means "may exist — look it up". */
  create(req: DeliveryCreateRequest): Promise<DeliverySnapshot>;
  /** null = the provider proves no delivery has this external id (safe to create again with the same id). Never throws
   *  REJECTED: a refused lookup says nothing about the delivery. */
  get(externalId: string, known?: DeliveryLookupHint): Promise<DeliverySnapshot | null>;
  /** Allowed before pickup; REJECTED after. */
  cancel(externalId: string, reason: string, known?: DeliveryLookupHint): Promise<DeliverySnapshot>;
}

export interface UberDirectCredentials {
  readonly clientId: string;
  readonly clientSecret: string;
}

export interface DoorDashDriveCredentials {
  readonly developerId: string;
  readonly keyId: string;
  readonly signingSecret: string;
}

interface CourierAccount<P extends CourierProvider, C> {
  readonly provider: P;
  /** Uber Direct: customer id (organization). DoorDash Drive: external_business_id, used only with a store id. */
  readonly externalCustomerId: string;
  /** Uber Direct: our name for the store on Uber's bill. DoorDash Drive: external_store_id. */
  readonly externalStoreId: string | null;
  /** false = the provider's test mode. Uber: a robot courier is asked for. */
  readonly livemode: boolean;
  /** Secret. Never log this object, store it unsealed or put it in an error. */
  readonly credentials: C;
}

/** The restaurant's own courier account (M11 plan §4.6). */
export type UberDirectAccountRef = CourierAccount<"UBER_DIRECT", UberDirectCredentials>;
export type DoorDashDriveAccountRef = CourierAccount<"DOORDASH_DRIVE", DoorDashDriveCredentials>;
export type CourierAccountRef = UberDirectAccountRef | DoorDashDriveAccountRef;

/** Build once per process, call once per account: the Uber token cache lives inside. */
export type CourierAdapterFactory<A extends CourierAccountRef = CourierAccountRef> = (account: A) => DeliveryAdapter;

/** A verified courier webhook, reduced to ids: no names, phones, addresses or positions. It is a nudge, not the truth:
 *  dedupe on `eventId`, check the account, then `get()` the delivery and apply that snapshot (05 §4.6). */
export interface CourierWebhookEvent {
  readonly provider: Exclude<CourierProvider, "MOCK">;
  readonly eventId: string;
  /** Our effect key, null when the provider left it out. */
  readonly externalId: string | null;
  readonly providerDeliveryId: string | null;
  /** The provider's account the event says it is about (Uber customer_id, DoorDash external_business_id). */
  readonly externalCustomerId: string | null;
  /** null = the provider does not say. */
  readonly livemode: boolean | null;
  readonly status: CourierStatus;
  readonly occurredAt: Date;
}

/** SIGNATURE and STALE → 401, MALFORMED → 400, IGNORED (genuine, but nothing for us) → 200. */
export type CourierWebhookRefusal = "SIGNATURE" | "STALE" | "MALFORMED" | "IGNORED";
export type CourierWebhookResult =
  | { readonly ok: true; readonly event: CourierWebhookEvent }
  | { readonly ok: false; readonly reason: CourierWebhookRefusal };
export type CourierWebhookHeaders = Readonly<Record<string, string | undefined>>;
export type VerifyCourierWebhook = (rawBody: string | Uint8Array, headers: CourierWebhookHeaders, secret: string, now: Date) => CourierWebhookResult;
