// Local demos only: moves simulated couriers along, since no real one ever reports back (05 §4.5). It touches rows of the
// MOCK provider and nothing else. The courier waits at the restaurant until the food is marked ready.
import type { CourierStatus } from "@maple/adapters";
import { inSystemTx } from "../payments/index.ts";
import { applyDeliverySnapshot } from "./applySnapshot.ts";
import { lockAttempt, type DeliveryDeps } from "./deliveryDeps.ts";

const NEXT: Readonly<Record<string, CourierStatus>> = {
  REQUESTED: "ASSIGNED", ASSIGNED: "AT_PICKUP", AT_PICKUP: "PICKED_UP", PICKED_UP: "AT_DROPOFF", AT_DROPOFF: "DELIVERED",
};
/** Older ones are leftovers from earlier tests. */
const RECENT = "2 hours";

/** One step for every simulated delivery that has been at its current step for `stepSeconds`. Returns how many moved. */
export async function playMockCourier(deps: Pick<DeliveryDeps, "pool" | "clock">, stepSeconds: number): Promise<number> {
  const now = deps.clock.now();
  const { rows } = await deps.pool.query<{ id: string }>(
    `SELECT d.id FROM deliveries d JOIN orders o ON o.id = d.order_id
      WHERE d.provider = 'MOCK' AND d.status = ANY($1::text[]) AND d.created_at > $2::timestamptz - $3::interval
        AND (d.status <> 'AT_PICKUP' OR o.fulfillment_status = 'READY')
        AND COALESCE((SELECT max(e.occurred_at) FROM delivery_events e WHERE e.delivery_id = d.id), d.created_at)
          <= $2::timestamptz - make_interval(secs => $4::int)
      ORDER BY d.created_at LIMIT 20`, [Object.keys(NEXT), now, RECENT, stepSeconds]);
  let moved = 0;
  for (const { id } of rows) {
    const applied = await inSystemTx(deps.pool, async (tx) => {
      const d = await lockAttempt(tx, id);
      const status = d && NEXT[d.status];
      if (!d || !status) return false;
      return applyDeliverySnapshot(tx, d, {
        externalId: d.external_delivery_id, providerDeliveryId: `dlv_demo_${d.id}`, status, eventId: `demo_${status}`,
        courierFirstName: "Sam", courierVehicle: "Bike", trackingUrl: null, costCents: null, pickupEta: null, dropoffEta: null,
      }, now);
    });
    if (applied) moved++;
  }
  return moved;
}
