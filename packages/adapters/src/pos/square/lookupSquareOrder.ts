// LOOKUP_ORDER (POS-004) and CANCEL_ORDER for Square.
// Delta from 02 §10.1/§10.3 ("search by reference_id"): SearchOrders has no reference_id filter — only state, date,
// fulfillment, source and customer filters. We search orders from source "DJL Order" created since the first attempt and
// match our private metadata entry maple_effect_key (order metadata written by an app is readable only by that app).
// "Proven absent" = every page of the window was read without a match; a page budget overrun throws instead.
// Square documents eventual consistency for offline POS orders only; even so a resubmit after "absent" reuses the
// same idempotency key, so Square returns the existing order instead of creating a second one.
// Docs: https://developer.squareup.com/docs/orders-api/manage-orders/search-orders
//       https://github.com/square/square-nodejs-sdk/blob/master/src/api/types/SearchOrdersFilter.ts
//       https://developer.squareup.com/docs/orders-api/manage-orders/update-orders (cancel = state CANCELED + version)
import { PosAdapterError } from "../posAdapterError.ts";
import type { PosConnectionRef, PosLookupHint, PosOrderStatus } from "../types.ts";
import { EFFECT_KEY_METADATA, SQUARE_SOURCE_NAME } from "./buildSquareOrder.ts";
import { derivedKey, toOrderStatus } from "./orderStatus.ts";
import type { SquareHttp } from "./squareHttp.ts";
import type { SqOrder } from "./squareTypes.ts";

export const LOOKUP_PAGE_LIMIT = 100;
export const LOOKUP_MAX_PAGES = 5;
const DEFAULT_WINDOW_MS = 24 * 60 * 60 * 1000;
const CLOCK_SKEW_MS = 10 * 60 * 1000;

interface SearchResponse { readonly orders?: readonly SqOrder[]; readonly cursor?: string }

export async function lookupSquareOrder(http: SquareHttp, conn: PosConnectionRef, effectKey: string, now: Date, hint?: PosLookupHint): Promise<PosOrderStatus | null> {
  const since = new Date((hint?.createdAfter?.getTime() ?? now.getTime() - DEFAULT_WINDOW_MS) - CLOCK_SKEW_MS);
  const query = {
    filter: {
      source_filter: { source_names: [SQUARE_SOURCE_NAME] },
      state_filter: { states: ["OPEN", "COMPLETED", "CANCELED", "DRAFT"] },
      date_time_filter: { created_at: { start_at: since.toISOString() } },
    },
    // Square requires the sort field to match the date_time_filter field.
    sort: { sort_field: "CREATED_AT", sort_order: "DESC" },
  };
  let cursor: string | undefined;
  for (let page = 0; page < LOOKUP_MAX_PAGES; page++) {
    const res = await http.request<SearchResponse>(conn.accessToken, {
      method: "POST",
      path: "/v2/orders/search",
      mutating: false,
      body: { location_ids: [conn.externalLocationId], query, limit: LOOKUP_PAGE_LIMIT, return_entries: false, ...(cursor ? { cursor } : {}) },
    });
    const match = (res.orders ?? []).find((o) => o.metadata?.[EFFECT_KEY_METADATA] === effectKey && typeof o.id === "string");
    if (match) return toOrderStatus(match as SqOrder & { id: string });
    if (!res.cursor) return null;
    cursor = res.cursor;
  }
  throw new PosAdapterError("UNAVAILABLE", `Square order lookup inconclusive after ${LOOKUP_MAX_PAGES} pages`);
}

interface OrderResponse { readonly order?: SqOrder }

export async function cancelSquareOrder(http: SquareHttp, conn: PosConnectionRef, externalOrderId: string, reason: string): Promise<void> {
  const path = `/v2/orders/${encodeURIComponent(externalOrderId)}`;
  let current: SqOrder | undefined;
  try {
    current = (await http.request<OrderResponse>(conn.accessToken, { method: "GET", path, mutating: false })).order;
  } catch (err) {
    if (err instanceof PosAdapterError && err.httpStatus === 404) throw new PosAdapterError("REJECTED", "Square order not found", { httpStatus: 404 });
    throw err;
  }
  if (!current || current.state === "CANCELED") return;
  if (current.state === "COMPLETED") throw new PosAdapterError("REJECTED", "Square order already completed; cannot cancel");
  const cancelReason = reason.slice(0, 100); // Square cap: 100 characters
  const fulfillments = (current.fulfillments ?? [])
    .filter((f) => typeof f.uid === "string")
    .map((f) => ({ uid: f.uid, state: "CANCELED", ...(f.type === "PICKUP" ? { pickup_details: { cancel_reason: cancelReason } } : {}) }));
  await http.request<OrderResponse>(conn.accessToken, {
    method: "PUT",
    path,
    mutating: true,
    body: {
      idempotency_key: derivedKey("cancel", externalOrderId),
      order: { location_id: conn.externalLocationId, version: current.version, state: "CANCELED", ...(fulfillments.length > 0 ? { fulfillments } : {}) },
    },
  });
}
