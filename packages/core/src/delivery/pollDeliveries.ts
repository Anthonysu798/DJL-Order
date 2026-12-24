// deliveries.poll (05 §4.6, every minute): webhooks are an optimisation, polling is the guarantee. Every active attempt
// quiet for > 4 min is read back from the provider, oldest poll first (so stuck rows cannot starve the rest). That
// includes attempts still UNKNOWN after 5 min: the outbox may have given up on them (DEAD, crash, lease expiry), and a
// courier the provider did create must still be tracked (review M2; AGENTS §5 "reconcile by query"). An UNKNOWN the
// provider cannot confirm goes to ops as DELIVERY_UNKNOWN (05 §4.4).
import type { DeliveryAdapter, DeliverySnapshot } from "@maple/adapters";
import type { SweepReport } from "../payments/index.ts";
import { inSystemTx, openException } from "../payments/index.ts";
import { applyDeliverySnapshot } from "./applySnapshot.ts";
import { withProviderTimeout } from "./providerTimeout.ts";
import { courierOf, DELIVERY_COLUMNS, hintOf, lockAttempt, type DeliveryDeps, type DeliveryRow } from "./deliveryDeps.ts";

const QUIET_MS = 4 * 60_000;
const UNKNOWN_MS = 5 * 60_000;
const REPOLL_MS = 90_000;
type Quiet = DeliveryRow & { readonly last_at: Date };

async function quietAttempts(deps: DeliveryDeps, now: Date, limit: number): Promise<Quiet[]> {
  const { rows } = await deps.pool.query<Quiet>(
    `SELECT * FROM (
       SELECT ${DELIVERY_COLUMNS}, d.polled_at,
         COALESCE((SELECT max(e.occurred_at) FROM delivery_events e WHERE e.delivery_id = d.id), d.created_at) AS last_at
       FROM deliveries d JOIN orders o ON o.id = d.order_id
       WHERE (d.provider = $1 OR d.courier_account_id IS NOT NULL) AND d.status NOT IN ('DELIVERED','CANCELED','FAILED','RETURNED')
         AND (d.polled_at IS NULL OR d.polled_at <= $2::timestamptz - make_interval(secs => $4::int / 1000.0))) q
     WHERE q.last_at <= $2::timestamptz - make_interval(secs => CASE WHEN q.status = 'UNKNOWN' THEN $5::int ELSE $6::int END / 1000.0)
     ORDER BY q.polled_at NULLS FIRST, q.last_at LIMIT $3`,
    [deps.delivery?.provider ?? "", now, limit, REPOLL_MS, UNKNOWN_MS, QUIET_MS]);
  return rows;
}

async function unknownToOps(deps: DeliveryDeps, d: DeliveryRow, now: Date): Promise<void> {
  await inSystemTx(deps.pool, (tx) => openException(tx, {
    orderId: d.order_id, storeId: d.store_id, type: "DELIVERY_UNKNOWN", severity: "P1", slaMinutes: 10, details: { attempt: d.attempt }, now,
  }));
}

export async function pollDeliveries(deps: DeliveryDeps, limit = 50): Promise<SweepReport> {
  const now = deps.clock.now();
  const rows = await quietAttempts(deps, now, limit);
  let changed = 0;
  let failed = 0;
  for (const d of rows) {
    await deps.pool.query("UPDATE deliveries SET polled_at = $2, version = version + 1 WHERE id = $1", [d.id, now]);
    let snap: DeliverySnapshot | null;
    try {
      const adapter: DeliveryAdapter | null = await courierOf(deps, d);
      if (!adapter) throw new Error("courier account can't be opened");
      snap = await withProviderTimeout(adapter.get(d.external_delivery_id, hintOf(d)));
    } catch {
      failed++;
      deps.logger.warn("delivery.poll_failed", { delivery_id: d.id });
      if (d.status === "UNKNOWN") await unknownToOps(deps, d, now);
      continue;
    }
    if (!snap) {
      if (d.status === "UNKNOWN") await unknownToOps(deps, d, now); // not at the provider: a human decides
      continue;
    }
    const found = snap;
    const applied = await inSystemTx(deps.pool, async (tx) => {
      const locked = await lockAttempt(tx, d.id);
      return locked ? applyDeliverySnapshot(tx, locked, found, now) : false;
    });
    if (applied) changed++;
  }
  return { checked: rows.length, changed, failed };
}
