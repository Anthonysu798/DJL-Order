// Square implementation of the POS port (specs/00 §6, 02 §10.3). Square-Version pinned in squareHttp.ts.
// ListCatalog: https://developer.squareup.com/reference/square/catalog-api/list-catalog
//   GET /v2/catalog/list?types=…&cursor=… ; "Always specify types explicitly"; deleted objects are not returned.
// AVAILABILITY is not offered here: Square's sold-out flags (variation/modifier location_overrides.sold_out) and the
// Inventory API are out of scope for this package; core falls back to tablet 86 (02 §10.1).
import { PosAdapterError } from "../posAdapterError.ts";
import type {
  AvailabilitySnapshot, Capability, CatalogMappingContext, CatalogMappingResult, CatalogPage, PosAdapter, PosCancelRequest, PosCancelResult, PosConnectionRef,
  PosLocation, PosLookupHint, PosOrderDTO, PosOrderRead, PosOrderStatus, PosOrderValidation, PosSubmitResult, PosTax, PosWebhookEvent,
} from "../types.ts";
import { listSquareLocations, listSquareTaxes } from "./listSquareSetup.ts";
import { cancelSquareOrder } from "./cancelSquareOrder.ts";
import { lookupSquareOrder, readSquareOrder } from "./lookupSquareOrder.ts";
import { mapSquareCatalog } from "./mapSquareCatalog.ts";
import { VARIATION_KEY } from "./mapVariations.ts";
import { createSquareHttp } from "./squareHttp.ts";
import type { FetchLike, SquareEnvironment, SquareHttp } from "./squareHttp.ts";
import type { SqCatalogObject } from "./squareTypes.ts";
import { submitSquareOrder, validateSquareOrder } from "./submitSquareOrder.ts";
import { verifySquareWebhook } from "./verifySquareWebhook.ts";

export const SQUARE_CATALOG_TYPES = "ITEM,ITEM_VARIATION,MODIFIER_LIST,CATEGORY,TAX";

export interface SquareAdapterConfig {
  readonly environment: SquareEnvironment;
  /** Webhook subscription signature key (secret; never logged). */
  readonly webhookSignatureKey: string;
  /** Notification URL exactly as registered with Square. */
  readonly webhookNotificationUrl: string;
  /** Time source for webhook freshness and lookup windows (AGENTS §7). */
  readonly clock: { now(): Date };
  readonly fetch?: FetchLike;
  readonly requestTimeoutMs?: number;
  readonly squareVersion?: string;
}

const CAPABILITIES: ReadonlySet<Capability> = new Set<Capability>([
  "READ_CATALOG", "VALIDATE_ORDER", "WRITE_ORDER", "LOOKUP_ORDER", "CANCEL_ORDER", "STATUS_EVENTS",
]);

interface ListCatalogResponse { readonly objects?: readonly unknown[]; readonly cursor?: string }

function highestVersion(objects: readonly unknown[]): string | null {
  let max: number | null = null;
  for (const o of objects) {
    const v = (o as SqCatalogObject | null)?.version;
    if (typeof v === "number" && (max === null || v > max)) max = v;
  }
  return max === null ? null : String(max);
}

export class SquareAdapter implements PosAdapter {
  readonly provider = "SQUARE" as const;
  readonly #http: SquareHttp;
  readonly #config: SquareAdapterConfig;

  constructor(config: SquareAdapterConfig) {
    this.#config = config;
    this.#http = createSquareHttp({
      environment: config.environment,
      ...(config.fetch ? { fetch: config.fetch } : {}),
      ...(config.requestTimeoutMs !== undefined ? { timeoutMs: config.requestTimeoutMs } : {}),
      ...(config.squareVersion ? { squareVersion: config.squareVersion } : {}),
    });
  }

  capabilities(): ReadonlySet<Capability> {
    return CAPABILITIES;
  }

  async fetchCatalog(conn: PosConnectionRef, cursor?: string | null): Promise<CatalogPage> {
    const res = await this.#http.request<ListCatalogResponse>(conn.accessToken, {
      method: "GET",
      path: "/v2/catalog/list",
      query: { types: SQUARE_CATALOG_TYPES, ...(cursor ? { cursor } : {}) },
      mutating: false,
    });
    const objects = res.objects ?? [];
    return { objects, cursor: res.cursor ?? null, versionRef: highestVersion(objects) };
  }

  mapCatalog(objects: readonly unknown[], ctx: CatalogMappingContext): CatalogMappingResult {
    return mapSquareCatalog(objects, ctx);
  }

  isVariationOption(optionStableKey: string): boolean {
    return optionStableKey.startsWith(VARIATION_KEY);
  }

  fetchAvailability(conn: PosConnectionRef): Promise<AvailabilitySnapshot> {
    void conn;
    return Promise.reject(new PosAdapterError("UNSUPPORTED", "Square adapter does not offer AVAILABILITY yet"));
  }

  validateOrder(conn: PosConnectionRef, order: PosOrderDTO): Promise<PosOrderValidation> {
    return validateSquareOrder(this.#http, conn, order);
  }

  submitOrder(conn: PosConnectionRef, order: PosOrderDTO, effectKey: string): Promise<PosSubmitResult> {
    return submitSquareOrder(this.#http, conn, order, effectKey);
  }

  lookupOrder(conn: PosConnectionRef, effectKey: string, hint?: PosLookupHint): Promise<PosOrderStatus | null> {
    return lookupSquareOrder(this.#http, conn, effectKey, this.#config.clock.now(), hint);
  }

  readOrder(conn: PosConnectionRef, externalOrderId: string): Promise<PosOrderRead | null> {
    return readSquareOrder(this.#http, conn, externalOrderId);
  }

  listLocations(accessToken: string): Promise<readonly PosLocation[]> {
    return listSquareLocations(this.#http, accessToken);
  }

  listTaxes(conn: PosConnectionRef): Promise<readonly PosTax[]> {
    return listSquareTaxes(this.#http, conn);
  }

  cancelOrder(conn: PosConnectionRef, request: PosCancelRequest): Promise<PosCancelResult> {
    return cancelSquareOrder(this.#http, conn, request);
  }

  verifyWebhook(rawBody: Uint8Array, headers: Headers): PosWebhookEvent {
    const secrets = { signatureKey: this.#config.webhookSignatureKey, notificationUrl: this.#config.webhookNotificationUrl };
    return verifySquareWebhook(rawBody, headers, secrets, this.#config.clock.now());
  }
}
