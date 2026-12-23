// cancel_order (specs/06 §5.13, ADR-007). Before the restaurant accepts, the customer's cancel is final: the order is
// CANCELED and the card hold is voided after commit through the outbox (never inside the transaction). After
// acceptance it becomes a request the restaurant decides on (recorded on the order timeline for the order board).
import { AppError, type CancelOrderOutput } from "@maple/contracts";
import { customerMayCancel, customerStage, transitionOrder } from "@maple/domain";
import { withActor } from "@maple/db";
import type { ClientBase } from "pg";
import { actorKey, customerDbContext, mappingDomainErrors, type CommerceDeps, type CustomerActor } from "../cart/index.ts";
import { enqueueEffect } from "../outbox/index.ts";
import type { CustomerOrderRow } from "./customerOrderRows.ts";
import { visibleOrder, type OrderLookup } from "./orderStatus.ts";

export type CustomerCancelReason = "CHANGED_MIND" | "ORDERED_BY_MISTAKE" | "TOO_SLOW" | "OTHER";
type Result = Pick<CancelOrderOutput, "result" | "stage">;

const REQUESTABLE = new Set(["ACCEPTED", "PREPARING"]);

async function event(tx: ClientBase, o: CustomerOrderRow, e: { type: string; dimension: string; to: string | null; actor: string; reason: string; now: Date }) {
  await tx.query(
    `INSERT INTO order_events (order_id, type, dimension, from_status, to_status, actor_kind, actor_id, data, occurred_at)
     VALUES ($1, $2, $3, $4, $5, 'CUSTOMER', $6, $7, $8)`,
    [o.id, e.type, e.dimension, o.fulfillment_status, e.to, e.actor, JSON.stringify({ reason: e.reason }), e.now]);
}

function stage(o: CustomerOrderRow, status = o.fulfillment_status) {
  return customerStage({ status, fulfillment: o.fulfillment_type, payment: o.payment_status, refund: o.refund_status });
}

async function cancelPlaced(tx: ClientBase, o: CustomerOrderRow, actor: string, reason: CustomerCancelReason, now: Date): Promise<Result> {
  await mappingDomainErrors(async () => transitionOrder({
    from: o.fulfillment_status, to: "CANCELED", actor: "CUSTOMER", fulfillment: o.fulfillment_type, now,
    acceptDeadlineAt: o.accept_deadline_at, paymentAuthorized: o.payment_status === "AUTHORIZED",
  }));
  const updated = await tx.query(
    `UPDATE orders SET fulfillment_status = 'CANCELED', canceled_at = $2, cancel_reason = 'CUSTOMER_REQUEST', version = version + 1
      WHERE id = $1 AND fulfillment_status = 'PLACED'`, [o.id, now]);
  if (updated.rowCount !== 1) throw new AppError("INVALID_TRANSITION", "The order changed; check its status again");
  await event(tx, o, { type: "order.canceled", dimension: "FULFILLMENT", to: "CANCELED", actor, reason, now });
  // ADR-007: release the hold. Same key as the accept-timeout void, so a racing timeout can never void twice.
  await enqueueEffect(tx, { topic: "payment.void", aggregateId: o.id, effectKey: `void:${o.id}`, payload: { order_id: o.id, reason: "CUSTOMER_REQUEST" } });
  return { result: "CANCELED_NOT_CHARGED", stage: stage(o, "CANCELED") };
}

export async function cancelOrder(
  deps: CommerceDeps, actor: CustomerActor, lookup: OrderLookup, reason: CustomerCancelReason,
): Promise<Result> {
  const now = deps.clock.now();
  return withActor(deps.pool, customerDbContext(actor), async (tx) => {
    const order = await visibleOrder(tx, actor, lookup, now, true);
    const who = actorKey(actor);
    if (order.fulfillment_status === "CANCELED" && order.payment_status !== "CAPTURED") {
      return { result: "CANCELED_NOT_CHARGED", stage: stage(order) }; // a retried cancel replays the first answer
    }
    if (customerMayCancel({ status: order.fulfillment_status, payment: order.payment_status })) {
      return cancelPlaced(tx, order, who, reason, now);
    }
    if (REQUESTABLE.has(order.fulfillment_status)) {
      await event(tx, order, { type: "order.cancel_requested", dimension: "NOTE", to: null, actor: who, reason, now });
      return { result: "CANCEL_REQUESTED", stage: stage(order) };
    }
    return { result: "TOO_LATE", stage: stage(order) };
  });
}
