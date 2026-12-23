// What the customer is told about an order (specs/06 §5.10, 07 §6). Pure: derived from the order's independent status
// dimensions so every surface (MCP, web, receipts) says the same thing.
import type { OrderStatus } from "./orderTransitions.ts";
import type { PaymentStatus } from "./payment.ts";
import type { RefundDimension } from "./refund.ts";

export type CustomerStage =
  | "AWAITING_PAYMENT" | "WAITING_FOR_RESTAURANT" | "PREPARING" | "READY_FOR_PICKUP" | "COURIER_ON_THE_WAY_TO_RESTAURANT"
  | "OUT_FOR_DELIVERY" | "DELIVERED" | "COMPLETED" | "CANCELED" | "REFUNDED" | "PAYMENT_ISSUE";
export type ChargedState = "NOT_CHARGED" | "AUTHORIZED_HOLD" | "CHARGED" | "PARTIALLY_REFUNDED" | "REFUNDED";

export interface OrderDimensions {
  readonly status: OrderStatus;
  readonly fulfillment: "PICKUP" | "DELIVERY";
  readonly payment: PaymentStatus;
  readonly refund: RefundDimension;
}

const ENDED: readonly OrderStatus[] = ["CANCELED", "REJECTED", "EXPIRED"];

export function customerStage(o: OrderDimensions): CustomerStage {
  if (o.refund === "FULL") return "REFUNDED";
  if (ENDED.includes(o.status)) return "CANCELED";
  if (o.payment === "CAPTURE_FAILED") return "PAYMENT_ISSUE";
  switch (o.status) {
    case "PLACED": return "WAITING_FOR_RESTAURANT";
    case "ACCEPTED": case "PREPARING": return "PREPARING";
    case "READY": return o.fulfillment === "PICKUP" ? "READY_FOR_PICKUP" : "COURIER_ON_THE_WAY_TO_RESTAURANT";
    case "OUT_FOR_DELIVERY": case "DELIVERY_FAILED": return "OUT_FOR_DELIVERY"; // a failed drop-off is a support case, not a stage
    case "DELIVERED": return "DELIVERED";
    default: return "COMPLETED";
  }
}

export function chargedState(o: Pick<OrderDimensions, "payment" | "refund">): ChargedState {
  if (o.payment === "VOIDED" || o.payment === "CAPTURE_FAILED") return "NOT_CHARGED";
  if (o.payment !== "CAPTURED") return "AUTHORIZED_HOLD"; // AUTHORIZED, *_PENDING, UNKNOWN: money is held, not taken
  if (o.refund === "FULL") return "REFUNDED";
  if (o.refund === "PARTIAL") return "PARTIALLY_REFUNDED";
  return "CHARGED";
}

/** A customer may cancel outright only before the restaurant accepts and while the hold is intact (ADR-007). */
export function customerMayCancel(o: Pick<OrderDimensions, "status" | "payment">): boolean {
  return o.status === "PLACED" && o.payment === "AUTHORIZED";
}
