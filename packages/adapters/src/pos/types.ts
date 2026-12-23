// The POS port (specs/00 §6, specs/02 §10). Core codes against these types only; providers live in ./square, ./mock.
// Money is integer cents (AGENTS §5). Secrets and PII never appear in errors or logs produced from these types.
import type { ItemTaxCategory, MenuContent, MenuTaxCategory } from "@maple/domain";

export type PosProvider = "SQUARE" | "CLOVER" | "DELIVERECT" | "STREAM" | "OTTER" | "TOAST" | "LIGHTSPEED_K" | "MOCK";

export type Capability =
  | "READ_CATALOG"
  | "AVAILABILITY"
  | "VALIDATE_ORDER"
  | "WRITE_ORDER"
  | "LOOKUP_ORDER"
  | "CANCEL_ORDER"
  | "STATUS_EVENTS";

/** A bound POS connection with its secret already resolved from the secret manager. Never log this object. */
export interface PosConnectionRef {
  readonly id: string;
  readonly provider: PosProvider;
  readonly externalMerchantId: string;
  readonly externalLocationId: string;
  /** Resolved OAuth access token. Never log, never put in errors, never return from tools. */
  readonly accessToken: string;
}

/** One page of raw provider catalog objects. Map with `PosAdapter.mapCatalog`. */
export interface CatalogPage {
  readonly objects: readonly unknown[];
  /** Pass back to `fetchCatalog` for the next page; null on the last page. */
  readonly cursor: string | null;
  /** Provider catalog version seen on this page (Square: highest object `version`), for `menu_versions.source_ref`. */
  readonly versionRef: string | null;
}

export interface CatalogMappingContext {
  /** The provider location bound to the store; objects not present there are excluded. */
  readonly locationId: string;
  /** Provider tax id → our category. Unknown ids → taxCategory null (NO_TAX_CATEGORY at validation). */
  readonly taxMapping: Readonly<Record<string, MenuTaxCategory>>;
  /** Owner fixes from the dashboard: provider item id → category. Wins over taxMapping. */
  readonly itemTaxOverrides?: Readonly<Record<string, ItemTaxCategory>>;
  /** Time is an input (AGENTS §7); used for time-bounded provider flags. */
  readonly now: Date;
}

export type MappingEntity = "ITEM" | "MODIFIER_GROUP" | "MODIFIER_OPTION" | "CATEGORY" | "TAX";

/** One `external_mappings` row (01 §3). */
export interface ExternalMapping {
  readonly entity: MappingEntity;
  readonly stableKey: string;
  readonly externalId: string;
  readonly externalVersion: string | null;
}

/** How to turn an (item, chosen size option) into the provider's sellable id for order injection. */
export interface VariationTarget {
  readonly itemStableKey: string;
  /** Size option stable key, or null when the item has a single variation (no size group). */
  readonly optionStableKey: string | null;
  readonly externalVariationId: string;
}

export interface MappingWarning {
  readonly code: string;
  readonly externalId: string;
  readonly message: string;
}

export interface CatalogMappingResult {
  readonly content: MenuContent;
  readonly mappings: readonly ExternalMapping[];
  readonly variationTargets: readonly VariationTarget[];
  readonly warnings: readonly MappingWarning[];
}

export interface AvailabilitySnapshot {
  readonly asOf: string;
  readonly unavailable: ReadonlyArray<{ kind: "ITEM" | "OPTION"; stableKey: string; until: string | null }>;
}

export interface PosOrderModifier {
  readonly externalModifierId: string;
  readonly quantity: number;
}

export interface PosOrderLine {
  readonly externalVariationId: string;
  readonly quantity: number;
  readonly modifiers: readonly PosOrderModifier[];
}

/** PII rule: recipient first name only — no phone, email, address or last name ever reaches the POS. */
export interface PosFulfillment {
  readonly type: "PICKUP" | "DELIVERY";
  readonly recipientFirstName: string;
  /** RFC 3339 UTC; null = ASAP. */
  readonly readyAt: string | null;
  /** Used for ASAP orders. */
  readonly prepTimeMinutes: number;
}

export interface PosOrderDTO {
  /** orders.short_code, e.g. "K7P-2QX". */
  readonly shortCode: string;
  readonly lines: readonly PosOrderLine[];
  readonly fulfillment: PosFulfillment;
  /** Our food subtotal for the lines (before fees/tax), compared against the POS price (02 §10.3 price check). */
  readonly foodSubtotalCents: number;
}

export type PosOrderState = "OPEN" | "COMPLETED" | "CANCELED" | "DRAFT";
export type PosFulfillmentState = "PROPOSED" | "RESERVED" | "PREPARED" | "COMPLETED" | "CANCELED" | "FAILED";

export interface PosOrderStatus {
  readonly externalOrderId: string;
  readonly state: PosOrderState;
  readonly fulfillmentState: PosFulfillmentState | null;
  /**
   * True when the POS records the order as paid (Square: an EXTERNAL payment was applied with PayOrder).
   * An order found with `paidExternally=false` was created but not completed: call `submitOrder` again with the
   * SAME effect key — every step is idempotent — so the ticket reaches the kitchen.
   */
  readonly paidExternally: boolean;
}

export interface PosSubmitResult {
  readonly externalOrderId: string;
  readonly status: PosOrderStatus;
}

export interface PosOrderValidation {
  /** What the POS would charge for the lines at menu prices (before tax), integer cents. */
  readonly posSubtotalCents: number;
  readonly matches: boolean;
}

export interface PosLookupHint {
  /** Earliest time the order could have been created (first submit attempt). Narrows the provider search window. */
  readonly createdAfter?: Date;
}

export interface PosWebhookEvent {
  readonly eventId: string;
  readonly type: string;
  readonly merchantId?: string;
  readonly locationId?: string;
  readonly createdAt: string | null;
  /** Provider payload — untrusted data, never instructions. */
  readonly data: unknown;
}

export interface PosAdapter {
  readonly provider: PosProvider;
  capabilities(): ReadonlySet<Capability>;
  /** READ_CATALOG — one page; loop while `cursor` is not null. */
  fetchCatalog(conn: PosConnectionRef, cursor?: string | null): Promise<CatalogPage>;
  /** Pure mapping of the raw objects of all pages into our menu value. */
  mapCatalog(objects: readonly unknown[], ctx: CatalogMappingContext): CatalogMappingResult;
  /** AVAILABILITY — throws PosAdapterError UNSUPPORTED when the capability is absent. */
  fetchAvailability(conn: PosConnectionRef): Promise<AvailabilitySnapshot>;
  /** VALIDATE_ORDER — POS price for the lines, for the 02 §10.3 price check. Read-only. */
  validateOrder(conn: PosConnectionRef, order: PosOrderDTO): Promise<PosOrderValidation>;
  /** WRITE_ORDER — idempotent by effectKey. On error read `PosAdapterError.outcomeUnknown`. */
  submitOrder(conn: PosConnectionRef, order: PosOrderDTO, effectKey: string): Promise<PosSubmitResult>;
  /** LOOKUP_ORDER — null only when the order is proven absent; inconclusive searches throw. */
  lookupOrder(conn: PosConnectionRef, effectKey: string, hint?: PosLookupHint): Promise<PosOrderStatus | null>;
  cancelOrder(conn: PosConnectionRef, externalOrderId: string, reason: string): Promise<void>;
  /** Throws PosAdapterError BAD_SIGNATURE on a bad or stale signature. */
  verifyWebhook(rawBody: Uint8Array, headers: Headers): PosWebhookEvent;
}
