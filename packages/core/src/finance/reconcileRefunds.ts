// The other half of finance.daily (04 §11): the part of our fee we gave back, at Stripe against our refunds, for every fee of the last
// five weeks. A refund somebody made in Stripe's own dashboard, or one of ours that never arrived, shows up here. Read-only.
import type { ApplicationFeeRecord } from "@maple/adapters";
import { uuidv7 } from "@maple/db";
import { inSystemTx, type SweepReport, type SystemPaymentsDeps } from "../payments/index.ts";
import { booksDay } from "./reconcileFees.ts";

const DAYS = 35;
const SETTLES_MS = 6 * 3_600_000; // the fee goes back in a second call, after the refund itself

async function compareDay(deps: SystemPaymentsDeps, day: ReturnType<typeof booksDay>, fees: readonly ApplicationFeeRecord[], now: Date): Promise<number> {
  return inSystemTx(deps.pool, async (tx) => {
    const { rows } = await tx.query<{ pi: string; order_id: string; returned: string }>(
      `SELECT p.payment_intent_id AS pi, p.order_id, COALESCE(sum(r.refund_application_fee_cents) FILTER (WHERE r.status = 'SUCCEEDED'), 0)::text AS returned
         FROM payments p LEFT JOIN refunds r ON r.payment_id = p.id WHERE p.payment_intent_id = ANY ($1)
        GROUP BY p.id HAVING NOT COALESCE(bool_or(r.created_at > $2 OR r.status IN ('REQUESTED', 'APPROVED', 'SUBMITTED', 'UNKNOWN')), false)`, [fees.map((f) => f.paymentIntentId), new Date(now.getTime() - SETTLES_MS)]);
    const ours = new Map(rows.map((r) => [r.pi, r]));
    let changed = 0;
    for (const f of fees) {
      const o = ours.get(f.paymentIntentId ?? "");
      if (!o || BigInt(o.returned) === BigInt(f.refundedCents)) continue;
      // By the day of the fee: the same difference is one line, however often it is found. Other amounts make it a new question, also
      // when somebody has already explained the old one (that answer stays on the audit log).
      const res = await tx.query(
        `INSERT INTO reconciliation_items (id, run_date, kind, order_id, external_ref, expected_cents, actual_cents, note) VALUES ($1, $2::date, 'REFUND_UNMATCHED', $3, $4, $5::bigint, $6::bigint, $7)
         ON CONFLICT (run_date, kind, order_id, external_ref) DO UPDATE SET expected_cents = EXCLUDED.expected_cents, actual_cents = EXCLUDED.actual_cents, status = 'OPEN', resolution_code = NULL, resolved_by = NULL
           WHERE (reconciliation_items.expected_cents, reconciliation_items.actual_cents) IS DISTINCT FROM (EXCLUDED.expected_cents, EXCLUDED.actual_cents)`,
        [uuidv7(now.getTime()), day.runDate, o.order_id, f.feeId, o.returned, String(f.refundedCents), "Fee given back at Stripe differs from our refunds"]);
      changed += res.rowCount ?? 0;
    }
    return changed;
  });
}

/** One day after the other: a day that can't be read is said and tried again tomorrow, and never hides the others. */
export async function reconcileRefundedFees(deps: SystemPaymentsDeps): Promise<SweepReport> {
  const now = deps.clock.now();
  const all = deps.payments.provider === "mock";
  const report = { checked: 0, changed: 0, failed: 0 };
  let day = booksDay(now);
  for (let i = 0; i < DAYS; i++, day = booksDay(new Date(day.from.getTime() - 1))) {
    try {
      const fees = (await deps.payments.listApplicationFees({ from: day.from, to: day.to })).filter((f) => f.paymentIntentId !== null && (all || f.livemode));
      if (fees.length === 0) continue;
      report.checked += fees.length;
      report.changed += await compareDay(deps, day, fees, now);
    } catch (error) {
      report.failed += 1;
      deps.logger.error("finance.refunds.day_failed", { day: day.runDate, err: error });
    }
  }
  return report;
}
