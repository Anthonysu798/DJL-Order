// Applies one provider snapshot to a delivery attempt and its order (05 §4.5, 01 §4.5). Monotonic: stale, duplicate
// and after-terminal updates are ignored. Picked up → OUT_FOR_DELIVERY (EC-126), delivered → DELIVERED; a courier
// cancel before pickup re-dispatches (attempt + 1, EC-122); a failure after pickup is DELIVERY_FAILED for support.
import type { DeliverySnapshot } from "@maple/adapters";
import { applyDeliveryEvent, DELIVERY_TERMINAL, type DeliveryStatus, type OrderStatus } from "@maple/domain";
import type { PoolClient } from "pg";
import { enqueueEffect } from "../outbox/index.ts";
import { addOrderEvent, openException, safetyStopped } from "../payments/index.ts";
import { externalIdFor, MAX_ATTEMPTS, type DeliveryRow } from "./deliveryDeps.ts";
import { moveOrder } from "./orderDelivery.ts";

const STAMP: Partial<Record<DeliveryStatus, string>> = {
  ASSIGNED: "assigned_at", AT_PICKUP: "arrived_pickup_at", PICKED_UP: "picked_up_at", DELIVERED: "delivered_at",
};
const IN_HAND: readonly DeliveryStatus[] = ["PICKED_UP", "AT_DROPOFF"];
const LIVE_ORDER: readonly OrderStatus[] = ["ACCEPTED", "PREPARING", "READY", "OUT_FOR_DELIVERY"];

async function orderEffect(tx: PoolClient, d: DeliveryRow, before: DeliveryStatus, after: DeliveryStatus, now: Date): Promise<void> {
  const { rows } = await tx.query<{ fulfillment_status: OrderStatus }>("SELECT fulfillment_status FROM orders WHERE id = $1 FOR UPDATE", [d.order_id]);
  let status = rows[0]?.fulfillment_status;
  if (!status || !LIVE_ORDER.includes(status)) return; // support canceled or closed it: the courier no longer drives the order
  if ([...IN_HAND, "DELIVERED"].includes(after) && status !== "OUT_FOR_DELIVERY") {
    await moveOrder(tx, { orderId: d.order_id, from: status, to: "OUT_FOR_DELIVERY", now, own: false });
    // EC-243: a courier company's pickup is a fact, so it is written down; food that left a stopped kitchen needs a person.
    if (await safetyStopped(tx, d.store_id)) {
      await openException(tx, { orderId: d.order_id, storeId: d.store_id, type: "SAFETY_STOP", severity: "P0", slaMinutes: 10, details: { reason: "courier_took_it", attempt: d.attempt }, now });
    }
    status = "OUT_FOR_DELIVERY";
  }
  if (after === "DELIVERED") return moveOrder(tx, { orderId: d.order_id, from: status, to: "DELIVERED", now, own: false });
  const failed = after === "CANCELED" || after === "FAILED" || after === "RETURNED";
  if (!failed) return;
  if (after === "RETURNED" || IN_HAND.includes(before)) {
    if (status === "OUT_FOR_DELIVERY") await moveOrder(tx, { orderId: d.order_id, from: status, to: "DELIVERY_FAILED", now, own: false });
    await openException(tx, { orderId: d.order_id, storeId: d.store_id, type: "DELIVERY_FAILED", severity: "P1", slaMinutes: 15, details: { attempt: d.attempt, status: after }, now });
    return;
  }
  if (d.attempt < MAX_ATTEMPTS) {
    const next = d.attempt + 1;
    await enqueueEffect(tx, { topic: "delivery.create", aggregateId: d.order_id, effectKey: externalIdFor(d.order_id, next), payload: { order_id: d.order_id, attempt: next }, availableAt: now });
    await addOrderEvent(tx, { orderId: d.order_id, type: "delivery.redispatch", dimension: "NOTE", data: { attempt: next }, now });
    return;
  }
  await openException(tx, { orderId: d.order_id, storeId: d.store_id, type: "DELIVERY_NO_COURIER", severity: "P1", slaMinutes: 10, details: { attempts: d.attempt }, now });
}

/** Caller holds the delivery row lock (SELECT … FOR UPDATE). Returns whether anything changed. */
export async function applyDeliverySnapshot(tx: PoolClient, d: DeliveryRow, s: DeliverySnapshot, now: Date): Promise<boolean> {
  const seen = await tx.query(
    "INSERT INTO delivery_events (delivery_id, provider_event_id, status, occurred_at) VALUES ($1, $2, $3, $4) ON CONFLICT (delivery_id, provider_event_id) DO NOTHING",
    [d.id, s.eventId, s.status, now]);
  if (seen.rowCount === 0) return false;
  const before = d.status as DeliveryStatus;
  const outcome = applyDeliveryEvent(before, s.status);
  if (!outcome.applied) {
    if (outcome.ignored !== "DUPLICATE" || DELIVERY_TERMINAL.includes(before)) return false;
    // Same step, fresher facts: the courier's name and arrival times move while they drive.
    const fresh = await tx.query(
      `UPDATE deliveries SET courier_first_name = COALESCE($2, courier_first_name), courier_vehicle = COALESCE($3, courier_vehicle),
         pickup_eta = COALESCE($4, pickup_eta), dropoff_eta = COALESCE($5, dropoff_eta), version = version + 1
       WHERE id = $1 AND (courier_first_name, courier_vehicle, pickup_eta, dropoff_eta)
         IS DISTINCT FROM (COALESCE($2, courier_first_name), COALESCE($3, courier_vehicle), COALESCE($4, pickup_eta), COALESCE($5, dropoff_eta))`,
      [d.id, s.courierFirstName, s.courierVehicle, s.pickupEta, s.dropoffEta]);
    return (fresh.rowCount ?? 0) > 0;
  }
  const stamp = STAMP[s.status];
  const params: unknown[] = [d.id, s.status, s.providerDeliveryId, s.courierFirstName, s.courierVehicle, s.trackingUrl, s.pickupEta, s.dropoffEta, s.costCents];
  if (stamp) params.push(now);
  await tx.query(
    `UPDATE deliveries SET status = $2, provider_delivery_id = $3, courier_first_name = $4, courier_vehicle = $5, tracking_url = $6,
       pickup_eta = $7, dropoff_eta = $8, cost_cents = COALESCE($9, cost_cents)${stamp ? `, ${stamp} = COALESCE(${stamp}, $10)` : ""}, version = version + 1
     WHERE id = $1`, params);
  await orderEffect(tx, d, before, s.status, now);
  return true;
}
