// EC-075: a card hold that runs out within a day with the order still open would lose the restaurant its money. It should
// never happen for as-soon-as-possible orders, so staff get an email and decide; nothing is captured by itself.
import { HOUR_MS } from "@maple/domain";
import { enqueueEffect } from "../outbox/index.ts";
import { inSystemTx, type SweepReport, type SystemPaymentsDeps } from "../payments/index.ts";

export async function warnExpiringHolds(deps: Pick<SystemPaymentsDeps, "pool" | "clock">): Promise<SweepReport> {
  const now = deps.clock.now();
  return inSystemTx(deps.pool, async (tx) => {
    const { rows } = await tx.query<{ id: string; short_code: string; capture_before: Date }>(
      `SELECT o.id, o.short_code, p.capture_before FROM payments p JOIN orders o ON o.id = p.order_id
       WHERE p.status IN ('AUTHORIZED','CAPTURE_PENDING','UNKNOWN') AND p.capture_before < $1 LIMIT 100`, [new Date(now.getTime() + 24 * HOUR_MS)]);
    let changed = 0;
    for (const p of rows) {
      const queued = await enqueueEffect(tx, { topic: "admin.alert", aggregateId: p.id, effectKey: `hold-expiring:${p.id}`, availableAt: now,
        payload: { template: "admin.hold_expiring", key: p.short_code, scope: `${p.capture_before.toISOString().slice(0, 16).replace("T", " ")} UTC` } });
      if (queued) changed++;
    }
    return { checked: rows.length, changed, failed: 0 };
  });
}
