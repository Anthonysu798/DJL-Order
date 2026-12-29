// 04 §8: an unanswered dispute is lost. The owners hear three days and one day before the bank's last day, once each; the first email
// went out when it was opened. An answer changes the status at Stripe, and the reminders stop.
import { enqueueEffect } from "../outbox/index.ts";
import { inSystemTx, type SweepReport, type SystemPaymentsDeps } from "../payments/index.ts";

const DAY_MS = 86_400_000;
const STEPS = [1, 3] as const;

export async function remindDisputes(deps: Pick<SystemPaymentsDeps, "pool" | "clock">): Promise<SweepReport> {
  const now = deps.clock.now();
  return inSystemTx(deps.pool, async (tx) => {
    const { rows } = await tx.query<{ dispute: string; order_id: string; due: Date }>(
      `SELECT stripe_dispute_id AS dispute, order_id, evidence_due_by AS due FROM disputes
       WHERE status IN ('needs_response', 'warning_needs_response') AND evidence_due_by > $1 AND evidence_due_by <= $2 AND created_at < $3
       ORDER BY evidence_due_by LIMIT 200`, [now, new Date(now.getTime() + 3 * DAY_MS), new Date(now.getTime() - DAY_MS)]);
    let changed = 0;
    for (const d of rows) {
      const step = STEPS.find((days) => d.due.getTime() - now.getTime() <= days * DAY_MS) ?? 3;
      const queued = await enqueueEffect(tx, { topic: "merchant.notify", aggregateId: d.order_id, effectKey: `dispute.due:${d.dispute}:${step}`, availableAt: now,
        payload: { order_id: d.order_id, template: "payment.dispute_due", channel: "EMAIL", dispute_id: d.dispute } });
      if (queued) changed++;
    }
    return { checked: rows.length, changed, failed: 0 };
  });
}
