// delivery.refresh {account_id, external_id, provider_delivery_id}: a courier company called (05 §4.6). Its words are not
// used: the delivery is read again on the account the call came to, and only a delivery booked on that account is touched.
// If the read fails the poller asks within minutes, so this never becomes a stuck item.
import type { DeliverySnapshot } from "@maple/adapters";
import type { Outcome, OutboxRow } from "../outbox/index.ts";
import { inSystemTx } from "../payments/index.ts";
import { applyDeliverySnapshot } from "./applySnapshot.ts";
import { courierOf, DELIVERY_COLUMNS, hintOf, lockAttempt, type DeliveryDeps, type DeliveryRow } from "./deliveryDeps.ts";
import { withProviderTimeout } from "./providerTimeout.ts";

const TRIES = 3;

export async function refreshDelivery(deps: DeliveryDeps, row: OutboxRow): Promise<Outcome> {
  const { account_id: accountId, external_id: externalId, provider_delivery_id: providerId } = row.payload;
  const { rows } = await deps.pool.query<DeliveryRow>(
    `SELECT ${DELIVERY_COLUMNS} FROM deliveries d JOIN orders o ON o.id = d.order_id
     WHERE d.courier_account_id = $1 AND (d.external_delivery_id = $2 OR d.provider_delivery_id = $3) AND d.status NOT IN ('DELIVERED','CANCELED','FAILED','RETURNED') LIMIT 1`,
    [accountId, externalId ?? null, providerId ?? null]);
  const d = rows[0];
  const adapter = d ? await courierOf(deps, d) : null;
  if (!d || !adapter) return { kind: "DONE" }; // not ours, already over, or a store's other deliveries on the same account
  let snap: DeliverySnapshot | null;
  try {
    snap = await withProviderTimeout(adapter.get(d.external_delivery_id, hintOf(d)));
  } catch {
    return row.attempts < TRIES ? { kind: "RETRY", error: "read failed" } : { kind: "DONE" };
  }
  if (!snap) return { kind: "DONE" };
  const found = snap;
  await inSystemTx(deps.pool, async (tx) => {
    const locked = await lockAttempt(tx, d.id);
    if (locked) await applyDeliverySnapshot(tx, locked, found, deps.clock.now());
  });
  return { kind: "DONE" };
}
