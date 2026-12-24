// EC-245: the owner hears 30 days, 7 days and on the last day before a permit runs out, once each (the effect key is the
// permit and the step). A worker that was down for a day still sends the step it missed, and never an earlier one.
import { enqueueEffect } from "../outbox/index.ts";
import { inSystemTx, type SweepReport, type SystemPaymentsDeps } from "../payments/index.ts";

const STEPS = [0, 7, 30] as const;
/** After this many days the restaurant has long noticed; a mail about it would only confuse. */
const TOO_LATE_DAYS = -3;

export async function warnExpiringPermits(deps: Pick<SystemPaymentsDeps, "pool" | "clock">): Promise<SweepReport> {
  const now = deps.clock.now();
  return inSystemTx(deps.pool, async (tx) => {
    const { rows } = await tx.query<{ id: string; store_id: string; kind: string; days: number }>(
      `SELECT * FROM (SELECT p.id, p.store_id, p.kind, p.expires_on - ($1::timestamptz AT TIME ZONE s.timezone)::date AS days
         FROM store_permits p JOIN stores s ON s.id = p.store_id WHERE p.status = 'VERIFIED' AND s.status <> 'RETIRED' AND p.expires_on < ($1::timestamptz)::date + 32) x
       WHERE days BETWEEN $2 AND 30`, [now, TOO_LATE_DAYS]);
    let changed = 0;
    for (const p of rows) {
      const step = STEPS.find((d) => p.days <= d) ?? 30;
      const queued = await enqueueEffect(tx, {
        topic: "merchant.notify", aggregateId: p.store_id, effectKey: `permit-ending:${p.id}:${step}`, availableAt: now,
        payload: { template: p.kind === "FOOD_PREMISES" ? "permit.food_ending" : "permit.insurance_ending", store_id: p.store_id, channel: "EMAIL", permit_id: p.id },
      });
      if (queued) changed++;
    }
    return { checked: rows.length, changed, failed: 0 };
  });
}
