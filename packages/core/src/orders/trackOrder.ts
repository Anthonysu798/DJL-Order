// Web order tracking (07 UX-007, W3.4). Two proofs open an order: the tracking token (from `/o/{id}#t=`), which acts as
// the order's guest cart, or the signed-in web session of the person who placed it. Either way status, cancel and
// problem reports run through the same RLS path and rules as the agent tools (06 §5.10, §5.13, §5.14).
import { AppError, type CancelOrderOutput, type TrackedOrderStatus } from "@maple/contracts";
import type { CommerceDeps, CustomerActor } from "../cart/index.ts";
import { cancelOrder, type CustomerCancelReason } from "./cancelOrder.ts";
import { getTrackedOrder, type OrderLookup } from "./orderStatus.ts";
import { reportOrderIssue, type IssueInput } from "./reportOrderIssue.ts";
import { readTrackingToken } from "./trackingToken.ts";

export interface TrackingProof {
  readonly token: string | undefined;
  /** The signed-in person, or null. Never a shared counter tablet (DEVICE). */
  readonly sessionUserId: string | null;
}

export function trackingActor(deps: CommerceDeps, orderId: string, proof: TrackingProof): { actor: CustomerActor; lookup: OrderLookup } {
  const cartId = proof.token ? readTrackingToken(deps.tokenPepper, orderId, proof.token) : null;
  if (cartId) return { actor: { kind: "guest_cart", cartId }, lookup: { cartId } };
  // wrong token = missing order (no oracle); a session sees only its own orders (RLS)
  if (proof.token || !proof.sessionUserId) throw new AppError("NOT_FOUND", "Order not found");
  return { actor: { kind: "user", userId: proof.sessionUserId }, lookup: { orderId } };
}

export async function trackOrder(deps: CommerceDeps, orderId: string, proof: TrackingProof): Promise<TrackedOrderStatus> {
  const { actor, lookup } = trackingActor(deps, orderId, proof);
  return getTrackedOrder(deps, actor, lookup);
}

export async function cancelTrackedOrder(
  deps: CommerceDeps, orderId: string, proof: TrackingProof, reason: CustomerCancelReason,
): Promise<Pick<CancelOrderOutput, "result" | "stage">> {
  const { actor, lookup } = trackingActor(deps, orderId, proof);
  return cancelOrder(deps, actor, lookup, reason);
}

export async function reportTrackedIssue(deps: CommerceDeps, orderId: string, proof: TrackingProof, input: Pick<IssueInput, "category" | "description">) {
  const { actor, lookup } = trackingActor(deps, orderId, proof);
  return reportOrderIssue(deps, actor, { ...input, lookup, channel: "WEB" });
}
