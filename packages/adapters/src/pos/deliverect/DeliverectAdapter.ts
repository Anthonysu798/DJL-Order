// Deliverect behind the POS port (specs/02 §10.5): one connection to many tills. It differs from Square in three ways:
// - the menu is pushed to us, so nothing is read (`pushedTaxes`; core maps the last menu that came);
// - an order is answered with "received" only; what the till did comes later as a status (readDeliverectHook.ts);
// - no order can be looked up. GET /my-orders exists, but in their Store API, for which a channel isn't given a scope in the
//   docs, and which doesn't promise a search by our id. An unknown send is repeated with the same id instead, which they drop
//   when they already have it. LOOKUP_ORDER stays off until a partner login shows more.
import { PosAdapterError } from "../posAdapterError.ts";
import type {
  AvailabilitySnapshot, Capability, CatalogMappingContext, CatalogMappingResult, CatalogPage, PosAdapter, PosCancelRequest, PosCancelResult, PosConnectionRef, PosLocation,
  PosOrderDTO, PosOrderRead, PosOrderStatus, PosOrderValidation, PosSubmitResult, PosTax, PosWebhookEvent,
} from "../types.ts";
import { buildDeliverectCancel, buildDeliverectOrder, channelOrderIdOf } from "./buildDeliverectOrder.ts";
import { createDeliverectHttp, type DeliverectHttp, type DeliverectHttpConfig } from "./deliverectHttp.ts";
import { pluOfOption } from "./deliverectText.ts";
import { deliverectTaxes, mapDeliverectMenu } from "./mapDeliverectMenu.ts";

export interface DeliverectAdapterConfig extends DeliverectHttpConfig {
  /** The "scope" Deliverect gives us: part of the address of every order, lowercase. */
  readonly channelName: string;
}

export const DELIVERECT_CAPABILITIES: ReadonlySet<Capability> = new Set<Capability>(["AVAILABILITY", "WRITE_ORDER", "CANCEL_ORDER", "STATUS_EVENTS"]);

const unsupported = (what: string): PosAdapterError => new PosAdapterError("UNSUPPORTED", `Deliverect has no ${what} for a channel`);

export class DeliverectAdapter implements PosAdapter {
  readonly provider = "DELIVERECT" as const;
  readonly #http: DeliverectHttp;
  readonly #channel: string;

  constructor(config: DeliverectAdapterConfig) {
    this.#http = createDeliverectHttp(config);
    this.#channel = config.channelName;
  }

  #orders(conn: PosConnectionRef): string { return `/${encodeURIComponent(this.#channel)}/order/${encodeURIComponent(conn.externalLocationId)}`; }

  capabilities(): ReadonlySet<Capability> { return DELIVERECT_CAPABILITIES; }
  mapCatalog(objects: readonly unknown[], ctx: CatalogMappingContext): CatalogMappingResult { return mapDeliverectMenu(objects, ctx); }
  pushedTaxes(menus: readonly unknown[]): readonly PosTax[] { return deliverectTaxes(menus); }
  soldOutId(entity: "ITEM" | "MODIFIER_OPTION", externalId: string): string | null { return entity === "ITEM" ? externalId : pluOfOption(externalId); }
  /** Sizes are ordinary choices there: the dish keeps its own PLU. */
  isVariationOption(): boolean { return false; }

  async submitOrder(conn: PosConnectionRef, order: PosOrderDTO, effectKey: string): Promise<PosSubmitResult> {
    await this.#http.post(this.#orders(conn), buildDeliverectOrder(order, effectKey, this.#channel));
    const externalOrderId = channelOrderIdOf(effectKey);
    return { externalOrderId, status: { externalOrderId, state: "OPEN", fulfillmentState: "PROPOSED", paidExternally: true } };
  }

  /** Sent again it asks for the same thing. "Received" is all we hear here: CANCELED (110) or refused (126) comes as a status. */
  async cancelOrder(conn: PosConnectionRef, c: PosCancelRequest): Promise<PosCancelResult> {
    await this.#http.post(this.#orders(conn), buildDeliverectCancel(c.externalOrderId, c.shortCode));
    return { confirmed: false };
  }

  /** No location is listed; this only asks whether our own keys work. */
  async listLocations(): Promise<readonly PosLocation[]> { await this.#http.checkKeys(); return []; }

  fetchCatalog(): Promise<CatalogPage> { return Promise.reject(unsupported("menu to read")); }
  listTaxes(): Promise<readonly PosTax[]> { return Promise.reject(unsupported("taxes to read")); }
  fetchAvailability(): Promise<AvailabilitySnapshot> { return Promise.reject(unsupported("availability to read")); }
  validateOrder(): Promise<PosOrderValidation> { return Promise.reject(unsupported("price check")); }
  lookupOrder(): Promise<PosOrderStatus | null> { return Promise.reject(unsupported("order lookup")); }
  readOrder(): Promise<PosOrderRead | null> { return Promise.reject(unsupported("order lookup")); }
  /** Which message it is depends on the address it came to: readDeliverectHook. */
  verifyWebhook(): PosWebhookEvent { throw unsupported("single webhook"); }
}
