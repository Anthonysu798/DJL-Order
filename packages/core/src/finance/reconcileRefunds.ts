// The other half of finance.daily (04 §11): the part of our fee we gave back, at Stripe against our refunds, for every fee of the last
// five weeks. A refund somebody made in Stripe's own dashboard, or one of ours that never arrived, shows up here. Read-only.
import { uuidv7 } from "@maple/db";
import { inSystemTx, type SweepReport, type SystemPaymentsDeps } from "../payments/index.ts";
import { booksDay } from "./reconcileFees.ts";

const WEEKS_MS = 35 * 86_400_000;
const SETTLES_MS = 6 * 3_600_000; // the fee goes back in a second call, after the refund itself

export async function reconcileRefundedFees(deps: SystemPaymentsDeps): Promise<SweepReport> {
  const now = deps.clock.now();
  const all = deps.payments.provider === "mock";
  const fees = (await deps.payments.listApplicationFees({ from: new Date(now.getTime() - WEEKS_MS), to: now })).filter((f) => f.paymentIntentId !== null && (all || f.livemode));
  if (fees.length === 0) return { checked: 0, changed: 0, failed: 0 };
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
      // By the day of the fee: the same difference is one line, however often it is found.
      const res = await tx.query(
        `INSERT INTO reconciliation_items (id, run_date, kind, order_id, external_ref, expected_cents, actual_cents, note) VALUES ($1, $2::date, 'REFUND_UNMATCHED', $3, $4, $5::bigint, $6::bigint, $7)
         ON CONFLICT (run_date, kind, order_id, external_ref) DO NOTHING`,
        [uuidv7(now.getTime()), booksDay(f.createdAt).runDate, o.order_id, f.feeId, o.returned, String(f.refundedCents), "Fee given back at Stripe differs from our refunds"]);
      changed += res.rowCount ?? 0;
    }
    return { checked: fees.length, changed, failed: 0 };
  });
}
