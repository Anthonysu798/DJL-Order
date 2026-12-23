// Square Order → PosOrderStatus, and deterministic derived idempotency keys for the follow-up calls of one submit.
import { createHash } from "node:crypto";
import type { PosFulfillmentState, PosOrderState, PosOrderStatus } from "../types.ts";
import type { SqOrder } from "./squareTypes.ts";

const ORDER_STATES: ReadonlySet<string> = new Set<PosOrderState>(["OPEN", "COMPLETED", "CANCELED", "DRAFT"]);
const FULFILLMENT_STATES: ReadonlySet<string> = new Set<PosFulfillmentState>(["PROPOSED", "RESERVED", "PREPARED", "COMPLETED", "CANCELED", "FAILED"]);

export function toOrderStatus(order: SqOrder & { id: string }): PosOrderStatus {
  const fState = order.fulfillments?.[0]?.state;
  return {
    externalOrderId: order.id,
    // An unknown future state is reported as OPEN: the order exists, which is what the unknown-outcome flow needs.
    state: order.state && ORDER_STATES.has(order.state) ? (order.state as PosOrderState) : "OPEN",
    fulfillmentState: fState && FULFILLMENT_STATES.has(fState) ? (fState as PosFulfillmentState) : null,
    paidExternally: (order.tenders?.length ?? 0) > 0,
  };
}

/**
 * Same input → same key, so a retried submit replays each step instead of duplicating it. ≤ 45 chars because
 * CreatePayment caps idempotency_key at 45 (https://developer.squareup.com/reference/square/payments-api/create-payment).
 */
export function derivedKey(step: "pay" | "payorder" | "cancel", source: string): string {
  const digest = createHash("sha256").update(`${step}\u0000${source}`).digest("base64url");
  return `${step}-${digest}`.slice(0, 45);
}
