// 05 §6.1, EC-121, EC-122: when no courier can be found the customer decides, without waiting for the restaurant: collect
// the order (the delivery fee, its tax and the courier's tip come back) or cancel it for a full refund. The worker does
// the money part after commit; whichever choice arrives first is the only one.
import { AppError, type NoCourierChoice } from "@maple/contracts";
import { withActor } from "@maple/db";
import { actorKey, customerDbContext, type CommerceDeps } from "../cart/index.ts";
import { enqueueEffect } from "../outbox/index.ts";
import { queueCancel } from "../payments/index.ts";
import { hasNoCourier } from "./customerOrderRows.ts";
import { visibleOrder } from "./orderStatus.ts";
import { trackingActor, type TrackingProof } from "./trackOrder.ts";

export async function chooseWithoutCourier(deps: CommerceDeps, orderId: string, proof: TrackingProof, choice: NoCourierChoice): Promise<void> {
  const { actor, lookup } = trackingActor(deps, orderId, proof);
  const now = deps.clock.now();
  await withActor(deps.pool, customerDbContext(actor), async (tx) => {
    const o = await visibleOrder(tx, actor, lookup, now, true);
    if (!(await hasNoCourier(tx, o.id))) throw new AppError("INVALID_TRANSITION", "The order changed; check its status again");
    await tx.query(
      `INSERT INTO order_events (order_id, type, dimension, actor_kind, actor_id, data, occurred_at) VALUES ($1, 'order.no_courier_choice', 'NOTE', 'CUSTOMER', $2, $3, $4)`,
      [o.id, actorKey(actor), JSON.stringify({ choice }), now]);
    // One waiting choice at most (0038): the order is locked above, so a second tap finds the first and is refused.
    if (choice === "CANCEL") await queueCancel(tx, { orderId: o.id, why: "DELIVERY_UNAVAILABLE", by: { kind: "CUSTOMER", id: null }, now });
    else await enqueueEffect(tx, { topic: "order.pickup_instead", aggregateId: o.id, effectKey: `pickup-instead:${o.id}:${now.getTime()}`, payload: { order_id: o.id }, availableAt: now });
  });
}
