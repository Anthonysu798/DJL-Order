// Board calls to apps/api (specs/08 §10), same-origin through the /v1 rewrite. apiData adds the CSRF header and an
// Idempotency-Key; callers pass a stable key so a retried tap replays instead of repeating (AGENTS §5).
import type { BoardOrder, BoardResponse, ChangesPreview, StoreOrderMessages, VerifyPickupResponse } from "@maple/contracts";
import { apiData } from "../api/index.ts";
import { ALL_STORES, type AddMinutes, type BoardScope, type BoardView, type PrepMinutes } from "./boardModel.ts";
import type { Removal } from "./changesModel.ts";

export type RejectReason = "TOO_BUSY" | "ITEM_UNAVAILABLE" | "CLOSING_SOON" | "CANT_DELIVER_THERE" | "OTHER";
export const REJECT_REASONS: readonly RejectReason[] = ["TOO_BUSY", "ITEM_UNAVAILABLE", "CLOSING_SOON", "CANT_DELIVER_THERE", "OTHER"];

/** Every order write the board can make, with the body the contract expects (packages/contracts merchantOrders). */
export type BoardAction =
  | { readonly kind: "accept"; readonly prep_minutes: PrepMinutes }
  | { readonly kind: "accept-with-changes"; readonly prep_minutes: PrepMinutes; readonly removals: readonly Removal[] }
  | { readonly kind: "reject"; readonly reason: RejectReason; readonly detail?: string }
  | { readonly kind: "preparing" }
  | { readonly kind: "ready" }
  | { readonly kind: "adjust-prep"; readonly add_minutes: AddMinutes }
  | { readonly kind: "handover-override"; readonly reason: string }
  | { readonly kind: "cancel-request"; readonly approve: boolean }
  | { readonly kind: "assign-driver"; readonly driver_id: string }
  | { readonly kind: "book-courier"; readonly price_rise_cents: number }
  | { readonly kind: "delivery-result"; readonly result: "DELIVERED" | "NOT_DELIVERED" };

export function fetchBoard(scope: BoardScope, view: BoardView): Promise<BoardResponse> {
  const q = new URLSearchParams(scope === ALL_STORES ? { view } : { store_id: scope, view });
  return apiData<BoardResponse>("GET", `/v1/merchant/orders?${q.toString()}`);
}

/** The ticket of an order that is off was canceled by hand at the till. */
export function markCanceledAtTill(orderId: string): Promise<{ order_id: string }> {
  return apiData<{ order_id: string }>("POST", `/v1/merchant/orders/${orderId}/pos-canceled`);
}

export function postAction(order: Pick<BoardOrder, "order_id" | "version">, action: BoardAction, idempotencyKey: string): Promise<BoardOrder> {
  const { kind, ...rest } = action;
  return apiData<BoardOrder>("POST", `/v1/merchant/orders/${order.order_id}/${kind}`, { expected_version: order.version, ...rest }, idempotencyKey);
}

/** What DJL Order's support team wrote to the restaurant about this order (09 §5), newest first. */
export function fetchMessages(orderId: string): Promise<StoreOrderMessages> {
  return apiData<StoreOrderMessages>("GET", `/v1/merchant/orders/${orderId}/messages`);
}

export function previewChanges(orderId: string, removals: readonly Removal[]): Promise<ChangesPreview> {
  return apiData<ChangesPreview>("POST", `/v1/merchant/orders/${orderId}/changes-preview`, { removals });
}

export function verifyPickup(orderId: string, code: string, idempotencyKey: string): Promise<VerifyPickupResponse> {
  return apiData<VerifyPickupResponse>("POST", `/v1/merchant/orders/${orderId}/verify-pickup`, { code }, idempotencyKey);
}
