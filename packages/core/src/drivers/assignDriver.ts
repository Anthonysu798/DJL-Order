// "Assign driver" on the board (05 §5, 08 §4.5). One active delivery per order: assigning again before pickup keeps the
// delivery and replaces its link. An order sold as a courier delivery can be taken over only once ops was told that no
// courier will come ("Deliver ourselves", 05 §4.3); from then on it is an own-driver order and dispatch skips it.
import { AppError, type BoardOrder } from "@maple/contracts";
import { uuidv7 } from "@maple/db";
import type { MerchantActor } from "../access/index.ts";
import { onOrder, orderEvent, readBack, type ActionContext, type BoardDeps } from "../merchantOrders/index.ts";
import { enqueueEffect } from "../outbox/index.ts";
import { assertFoodMayLeave, newPickupCode } from "../payments/index.ts";
import { DRIVER_LINK_TTL_MS, driverToken, driverTokenHash } from "./driverToken.ts";

export interface AssignDeps extends BoardDeps { readonly tokenPepper: Uint8Array }
const BEFORE_PICKUP: readonly string[] = ["ACCEPTED", "PREPARING", "READY"];
const CHARGED: readonly string[] = ["CAPTURE_PENDING", "CAPTURED"];

/** Throws unless the restaurant may carry this order; returns true when it takes over from the courier service. */
async function takesOver(ctx: ActionContext): Promise<boolean> {
  const o = ctx.order;
  if (o.fulfillment_type !== "DELIVERY" || !BEFORE_PICKUP.includes(o.fulfillment_status)) {
    throw new AppError("INVALID_TRANSITION", "A driver can be assigned while a delivery order is being made or ready");
  }
  if (!CHARGED.includes(o.payment_status)) throw new AppError("INVALID_TRANSITION", "The payment for this order did not go through", { reason: "NOT_CHARGED" });
  const { rows } = await ctx.tx.query<{ own: boolean; no_courier: boolean; chosen: boolean }>(
    `SELECT delivery_mode = 'MERCHANT_DRIVERS' AS own, EXISTS (SELECT 1 FROM order_exceptions e WHERE e.order_id = o.id AND e.type = 'DELIVERY_NO_COURIER'
       AND e.status <> 'RESOLVED') AS no_courier,
       order_outcome_chosen(o.id) AS chosen FROM orders o WHERE o.id = $1`, [o.id]);
  if (rows[0]?.chosen) throw new AppError("INVALID_TRANSITION", "The customer already decided about this order", { reason: "CUSTOMER_CHOSE" });
  if (rows[0]?.own) return false;
  if (!rows[0]?.no_courier) throw new AppError("INVALID_TRANSITION", "A courier is on the way for this order", { reason: "COURIER_ORDER" });
  return true;
}

interface Active { id: string; provider: string; status: string; driver_id: string | null }

async function writeAssignment(ctx: ActionContext, deps: AssignDeps, driverId: string, active: Active | undefined): Promise<{ deliveryId: string; assignmentId: string }> {
  const deliveryId = active?.id ?? uuidv7(ctx.now.getTime());
  const assignmentId = uuidv7(ctx.now.getTime());
  const link = [driverTokenHash(driverToken(deps.tokenPepper, deliveryId, assignmentId)), new Date(ctx.now.getTime() + DRIVER_LINK_TTL_MS)];
  if (active) {
    await ctx.tx.query(
      `UPDATE deliveries SET driver_id = $2, driver_token_hash = $3, driver_token_expires_at = $4, assigned_at = $5,
         courier_first_name = (SELECT display_name FROM store_drivers WHERE id = $2), version = version + 1 WHERE id = $1`, [deliveryId, driverId, ...link, ctx.now]);
  } else {
    await ctx.tx.query(
      `INSERT INTO deliveries (id, order_id, attempt, provider, status, driver_id, courier_first_name, driver_token_hash, driver_token_expires_at, assigned_at, pickup_ready_at,
         dropoff_eta, cost_cents, created_at)
       SELECT $1, o.id, COALESCE((SELECT max(attempt) FROM deliveries WHERE order_id = o.id), 0) + 1, 'MERCHANT', 'ASSIGNED', d.id, d.display_name, $4, $5, $6,
         o.promised_ready_at, o.promised_dropoff_at, 0, $6 FROM orders o, store_drivers d WHERE o.id = $2 AND d.id = $3`,
      [deliveryId, ctx.order.id, driverId, ...link, ctx.now]);
  }
  return { deliveryId, assignmentId };
}

export async function assignDriver(deps: AssignDeps, actor: MerchantActor, input: { orderId: string; expectedVersion: number; driverId: string }): Promise<BoardOrder> {
  return onOrder(deps, actor, input.orderId, { minimum: "STAFF", expectedVersion: input.expectedVersion }, async (ctx) => {
    const takeover = await takesOver(ctx);
    // EC-243: the stop itself opened a staff item for this order (safety/stopOrders.ts), so refusing here loses nothing.
    await assertFoodMayLeave(ctx.tx, ctx.order.store_id);
    const driver = await ctx.tx.query("SELECT 1 FROM store_drivers WHERE id = $1 AND store_id = $2 AND status = 'ACTIVE' FOR SHARE", [input.driverId, ctx.order.store_id]);
    if (!driver.rowCount) throw new AppError("NOT_FOUND", "Driver not found");
    const active = (await ctx.tx.query<Active>(
      "SELECT id, provider, status, driver_id FROM deliveries WHERE order_id = $1 AND status NOT IN ('DELIVERED','CANCELED','FAILED','RETURNED') FOR UPDATE", [ctx.order.id])).rows[0];
    if (active && active.provider !== "MERCHANT") throw new AppError("INVALID_TRANSITION", "A courier is on the way for this order", { reason: "COURIER_ORDER" });
    if (active && active.status !== "ASSIGNED") throw new AppError("INVALID_TRANSITION", "The driver already picked this order up");
    const { deliveryId, assignmentId } = await writeAssignment(ctx, deps, input.driverId, active);
    await ctx.tx.query(
      `UPDATE orders SET delivery_mode = 'MERCHANT_DRIVERS', dropoff_code = COALESCE(dropoff_code, $2), version = version + 1 WHERE id = $1`, [ctx.order.id, newPickupCode()]);
    // TODO(product): on a takeover the restaurant is owed the courier fee DJL Order kept (05 §4.3). Paid by hand for now.
    await orderEvent(ctx, { type: takeover ? "delivery.taken_over" : "delivery.driver_assigned", dimension: "NOTE", data: { delivery_id: deliveryId, again: active !== undefined } });
    await enqueueEffect(ctx.tx, { topic: "driver.notify", aggregateId: ctx.order.id, effectKey: `driver-link:${assignmentId}`, availableAt: ctx.now,
      payload: { kind: "LINK", delivery_id: deliveryId, assignment_id: assignmentId } });
    if (active?.driver_id && active.driver_id !== input.driverId) {
      await enqueueEffect(ctx.tx, { topic: "driver.notify", aggregateId: ctx.order.id, effectKey: `driver-off:${assignmentId}`, availableAt: ctx.now,
        payload: { kind: "OFF", delivery_id: deliveryId, driver_id: active.driver_id } });
    }
    return readBack(ctx);
  });
}
