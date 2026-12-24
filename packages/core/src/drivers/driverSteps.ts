// The driver's buttons (05 §5): Picked up → Delivered, or Problem. Every step answers with the page as it now is, and a
// repeated tap is a no-op, because phones lose signal in elevators.
import { AppError, type DriverDeliverBody, type DriverDeliverResult, type DriverDelivery, type DriverProblem } from "@maple/contracts";
import { uuidv7 } from "@maple/db";
import { verifyDropoffCode } from "@maple/domain";
import { moveOrder } from "../delivery/index.ts";
import { enqueueEffect } from "../outbox/index.ts";
import { assertFoodMayLeave } from "../payments/index.ts";
import { onDriverLink, type DriverContext, type DriverDeps } from "./driverDelivery.ts";
import { DRIVER_LINK_AFTER_MS } from "./driverToken.ts";
import { driverView, loadDropoff } from "./driverView.ts";

const BEFORE_PICKUP: readonly string[] = ["ACCEPTED", "PREPARING", "READY"];
const inHand = (ctx: DriverContext) => ctx.d.status === "PICKED_UP" || ctx.d.status === "AT_DROPOFF";
const driver = { kind: "MERCHANT", id: null } as const;

async function logStep(ctx: DriverContext, status: string, key: string, data: Record<string, unknown> = {}): Promise<boolean> {
  const r = await ctx.tx.query(
    `INSERT INTO delivery_events (delivery_id, provider_event_id, status, data, occurred_at) VALUES ($1, $2, $3, $4, $5) ON CONFLICT (delivery_id, provider_event_id) DO NOTHING`,
    [ctx.d.id, key, status, JSON.stringify(data), ctx.now]);
  return r.rowCount === 1;
}

const viewAgain = (deps: DriverDeps, token: string | undefined): Promise<DriverDelivery> => onDriverLink(deps, token, (ctx) => driverView(ctx, deps.piiKey));

export async function driverPickedUp(deps: DriverDeps, token: string | undefined): Promise<DriverDelivery> {
  await onDriverLink(deps, token, async (ctx) => {
    const { d, tx, now } = ctx;
    if (inHand(ctx)) return;
    if (d.status !== "ASSIGNED" || !BEFORE_PICKUP.includes(d.order_status)) throw new AppError("INVALID_TRANSITION", "This delivery is closed. Call the restaurant.");
    if (d.payment_status !== "CAPTURED" && d.payment_status !== "CAPTURE_PENDING") throw new AppError("INVALID_TRANSITION", "Check with the restaurant before you take this order.", { reason: "NOT_CHARGED" });
    await assertFoodMayLeave(tx, d.store_id); // EC-243
    await tx.query("UPDATE deliveries SET status = 'PICKED_UP', picked_up_at = $2, version = version + 1 WHERE id = $1", [d.id, now]);
    await logStep(ctx, "PICKED_UP", "picked_up");
    await moveOrder(tx, { orderId: d.order_id, from: d.order_status, to: "OUT_FOR_DELIVERY", now, own: true, actor: driver });
  });
  return viewAgain(deps, token);
}

async function finish(ctx: DriverContext, via: "CODE" | "LEFT_AT_DOOR" | "NO_CODE", reason: string | null): Promise<void> {
  const { d, tx, now } = ctx;
  const proof = { type: via === "CODE" ? "PIN" : via, verified: via === "CODE", ...(reason ? { reason } : {}) };
  await tx.query(
    `UPDATE deliveries SET status = 'DELIVERED', delivered_at = $2, proof = $3, driver_token_expires_at = $4, version = version + 1 WHERE id = $1`,
    [d.id, now, JSON.stringify(proof), new Date(now.getTime() + DRIVER_LINK_AFTER_MS)]);
  await logStep(ctx, "DELIVERED", "delivered", proof);
  // `flagged`: no code and no leave-at-door wish; a dispute on such an order is the restaurant's (04 §7.1).
  await moveOrder(tx, { orderId: d.order_id, from: d.order_status, to: "DELIVERED", now, own: true, actor: driver, data: { via, ...(reason ? { reason } : {}), flagged: via === "NO_CODE" } });
}

async function deliver(deps: DriverDeps, ctx: DriverContext, body: DriverDeliverBody): Promise<DriverDeliverResult["result"]> {
  const { d, tx } = ctx;
  if (d.status === "DELIVERED") return "DELIVERED";
  if (!inHand(ctx) || d.order_status !== "OUT_FOR_DELIVERY") throw new AppError("INVALID_TRANSITION", "This delivery is not on the road. Call the restaurant.");
  if (body.how === "LEFT_AT_DOOR") {
    if (!(await loadDropoff(ctx, deps.piiKey))?.address.leave_at_door) throw new AppError("VALIDATION_FAILED", "This customer did not ask to leave it at the door", { reason: "NOT_REQUESTED" });
    await finish(ctx, "LEFT_AT_DOOR", null);
    return "DELIVERED";
  }
  if (body.how === "NO_CODE") {
    await finish(ctx, "NO_CODE", body.reason);
    return "DELIVERED";
  }
  if (!d.dropoff_code) throw new AppError("INVALID_TRANSITION", "This order has no code");
  const verdict = verifyDropoffCode(d.dropoff_code, body.code, d.dropoff_code_failures);
  if (verdict.result === "VERIFIED") await finish(ctx, "CODE", null);
  // A miss is an answer, not an error, so the count commits. The code is never echoed.
  if (verdict.result === "WRONG_CODE") await tx.query("UPDATE orders SET dropoff_code_failures = $2, version = version + 1 WHERE id = $1", [d.order_id, verdict.failures]);
  return verdict.result === "VERIFIED" ? "DELIVERED" : verdict.result;
}

export async function driverDelivered(deps: DriverDeps, token: string | undefined, body: DriverDeliverBody): Promise<DriverDeliverResult> {
  const result = await onDriverLink(deps, token, (ctx) => deliver(deps, ctx, body));
  return { result, delivery: await viewAgain(deps, token) };
}

/** One report per kind. Support and the restaurant hear about it; the delivery stays open so it can still be finished. */
export async function driverProblem(deps: DriverDeps, token: string | undefined, kind: DriverProblem): Promise<DriverDelivery> {
  await onDriverLink(deps, token, async (ctx) => {
    const { d, tx, now } = ctx;
    if (d.status !== "ASSIGNED" && !inHand(ctx)) throw new AppError("INVALID_TRANSITION", "This delivery is closed. Call the restaurant.");
    if (!(await logStep(ctx, "PROBLEM", `problem:${kind}`, { kind }))) return;
    const caseId = uuidv7(now.getTime());
    await tx.query(
      `INSERT INTO support_cases (id, order_id, user_id, store_id, category, priority, status, channel, description, created_at)
       VALUES ($1, $2, NULL, $3, $4, $5, 'OPEN', 'DRIVER', $6, $7)`,
      [caseId, d.order_id, d.store_id, kind === "SAFETY" ? "SAFETY" : "NOT_DELIVERED", "HIGH", `Driver reported: ${kind}`, now]);
    await enqueueEffect(tx, { topic: "support.case", aggregateId: d.order_id, effectKey: `support.case:${caseId}`, payload: { case_id: caseId } });
    await enqueueEffect(tx, { topic: "merchant.notify", aggregateId: d.order_id, effectKey: `merchant.notify:driver-problem:${d.id}:${kind}`, availableAt: now,
      payload: { order_id: d.order_id, template: "driver.problem", channel: "SMS" } });
    await tx.query("UPDATE orders SET version = version + 1 WHERE id = $1", [d.order_id]);
    await tx.query(
      `INSERT INTO order_events (order_id, type, dimension, actor_kind, data, occurred_at) VALUES ($1, 'delivery.problem', 'NOTE', 'MERCHANT', $2, $3)`,
      [d.order_id, JSON.stringify({ kind }), now]);
  });
  return viewAgain(deps, token);
}
