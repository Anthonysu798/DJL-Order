// CANCEL_ORDER for Square. "You cannot set order.state to CANCELED if a completed payment exists on the order", and every
// ticket we finish carries one, because Square shows it to the kitchen only once it is paid (submitSquareOrder.ts). So a
// paid ticket is taken back by canceling its fulfillment, which is what the kitchen's screen follows; an unpaid one (we
// stopped half way) is canceled whole. The sale of a paid one stays in the restaurant's Square report as "paid elsewhere".
// Docs: https://developer.squareup.com/docs/orders-api/fulfillments ("Cancel a fulfillment", "you cannot set order.state…")
//       https://developer.squareup.com/docs/orders-api/manage-orders/update-orders (version, a new idempotency key per change)
import { PosAdapterError } from "../posAdapterError.ts";
import type { PosCancelRequest, PosCancelResult, PosConnectionRef } from "../types.ts";
import { derivedKey } from "./orderStatus.ts";
import type { SquareHttp } from "./squareHttp.ts";
import type { SqOrder } from "./squareTypes.ts";

interface OrderResponse { readonly order?: SqOrder }
const DONE = { confirmed: true } as const;
const CANCEL_REASON = "Canceled on DJL Order"; // Square cap: 100 characters
const settled = (state: string | undefined): boolean => state === "CANCELED" || state === "FAILED";
const isTakenBack = (o: SqOrder): boolean => o.state === "CANCELED" || ((o.fulfillments?.length ?? 0) > 0 && (o.fulfillments ?? []).every((f) => settled(f.state)));

export async function cancelSquareOrder(http: SquareHttp, conn: PosConnectionRef, request: PosCancelRequest): Promise<PosCancelResult> {
  const path = `/v2/orders/${encodeURIComponent(request.externalOrderId)}`;
  const { order } = await http.request<OrderResponse>(conn.accessToken, { method: "GET", path, mutating: false });
  if (!order) throw new PosAdapterError("REJECTED", "Square order not found", { httpStatus: 404 });
  if (isTakenBack(order)) return DONE;
  if (order.state === "COMPLETED" || order.fulfillments?.some((f) => f.state === "COMPLETED")) throw new PosAdapterError("REJECTED", "Square order already handed over; it can't be canceled");
  const paid = (order.tenders?.length ?? 0) > 0;
  const fulfillments = (order.fulfillments ?? []).filter((f) => typeof f.uid === "string" && !settled(f.state))
    .map((f) => ({ uid: f.uid, state: "CANCELED", ...(f.type === "PICKUP" ? { pickup_details: { cancel_reason: CANCEL_REASON } } : {}) }));
  const res = await http.request<OrderResponse>(conn.accessToken, {
    method: "PUT", path, mutating: true,
    body: {
      // The version is part of the key: after somebody else changed the order, this is another request to Square.
      idempotency_key: derivedKey("cancel", `${request.externalOrderId}:${order.version ?? 0}`),
      order: { location_id: conn.externalLocationId, version: order.version, ...(paid ? {} : { state: "CANCELED" }), ...(fulfillments.length > 0 ? { fulfillments } : {}) },
    },
  });
  // "You get a 200 response but the returned order doesn't reflect any of your updates": only the order itself counts.
  if (!res.order || !isTakenBack(res.order)) throw new PosAdapterError("UNAVAILABLE", "Square didn't take the ticket back yet", { outcomeUnknown: true });
  return DONE;
}
