// finance.daily (specs/04 §11, 09 §7): match the platform's application fees at Stripe to our payment rows for one of
// our own days (Toronto, as the budgets and fee changes) and queue every difference in `reconciliation_items` for FINANCE. Read-only toward the provider; it never
// changes a payment, refund or fee — a mismatch is for a human to explain. Idempotent: re-running a day adds nothing.
import { addDays, localParts, wallToInstant } from "@maple/domain";
import { uuidv7 } from "@maple/db";
import type { ApplicationFeeRecord } from "@maple/adapters";
import { inSystemTx, type SystemPaymentsDeps } from "../payments/index.ts";
import type { SweepReport } from "../payments/index.ts";

export const BOOKS_ZONE = "America/Toronto";
const SLACK_MS = 3_600_000; // a capture at 23:59 may show a fee created at 00:00:02

type Kind = "APP_FEE_MISMATCH" | "MISSING_APP_FEE" | "ORPHAN_STRIPE_CHARGE";
interface Item { kind: Kind; orderId: string | null; externalRef: string | null; expected: bigint | null; actual: bigint | null; note: string } // cents, never Number() (AGENTS §5)
interface Captured { order_id: string; payment_intent_id: string; application_fee_cents: string }
interface Known { order_id: string; payment_intent_id: string; application_fee_cents: string }

/** The day of our books an instant falls on: 23 or 25 hours long when the clocks change. */
export function booksDay(at: Date): { from: Date; to: Date; runDate: string } {
  const runDate = localParts(at, BOOKS_ZONE).date;
  return { from: wallToInstant(runDate, 0, BOOKS_ZONE), to: wallToInstant(addDays(runDate, 1), 0, BOOKS_ZONE), runDate };
}

/** Pure matching: Stripe's fees vs our captured payments and known payment intents. */
export function compareFees(fees: readonly ApplicationFeeRecord[], captured: readonly Captured[], known: readonly Known[], day: { from: Date; to: Date }): Item[] {
  const items: Item[] = [];
  const byPi = new Map(known.map((k) => [k.payment_intent_id, k]));
  const feeByPi = new Map(fees.flatMap((f) => (f.paymentIntentId ? [[f.paymentIntentId, f] as const] : [])));
  const inDay = (f: ApplicationFeeRecord) => f.createdAt >= day.from && f.createdAt < day.to;
  for (const f of fees.filter(inDay)) {
    const ours = f.paymentIntentId ? byPi.get(f.paymentIntentId) : undefined;
    if (!ours) {
      items.push({ kind: "ORPHAN_STRIPE_CHARGE", orderId: null, externalRef: f.feeId, expected: null, actual: BigInt(f.amountCents),
        note: f.paymentIntentId ? "Fee on a charge with no DJL Order payment" : "Fee without a resolvable PaymentIntent" });
    } else if (BigInt(ours.application_fee_cents) !== BigInt(f.amountCents)) {
      items.push({ kind: "APP_FEE_MISMATCH", orderId: ours.order_id, externalRef: f.feeId, expected: BigInt(ours.application_fee_cents), actual: BigInt(f.amountCents), note: "Fee differs from the quoted fee" });
    }
  }
  for (const c of captured) {
    if (BigInt(c.application_fee_cents) > 0n && !feeByPi.has(c.payment_intent_id)) {
      items.push({ kind: "MISSING_APP_FEE", orderId: c.order_id, externalRef: c.payment_intent_id, expected: BigInt(c.application_fee_cents), actual: 0n, note: "Captured without a platform fee at Stripe" });
    }
  }
  return items;
}

export async function reconcileFeesForDay(deps: SystemPaymentsDeps, day: Date): Promise<SweepReport> {
  const d = booksDay(day);
  // EC-076: test orders never enter finance. The mock provider only makes test orders, so there they are the books.
  const all = deps.payments.provider === "mock";
  const listed = await deps.payments.listApplicationFees({ from: new Date(d.from.getTime() - SLACK_MS), to: new Date(d.to.getTime() + SLACK_MS) });
  const fees = listed.filter((f) => all || f.livemode);
  return inSystemTx(deps.pool, async (tx) => {
    const captured = await tx.query<Captured>(
      `SELECT DISTINCT p.order_id, p.payment_intent_id, p.application_fee_cents::text FROM payments p
       JOIN order_events e ON e.order_id = p.order_id AND e.dimension = 'PAYMENT' AND e.to_status = 'CAPTURED'
       WHERE e.occurred_at >= $1 AND e.occurred_at < $2 AND ($3 OR p.livemode)`, [d.from, d.to, all]);
    const pis = fees.flatMap((f) => (f.paymentIntentId ? [f.paymentIntentId] : []));
    const known = await tx.query<Known>(
      "SELECT order_id, payment_intent_id, application_fee_cents::text FROM payments WHERE payment_intent_id = ANY($1::text[])", [pis]);
    const items = compareFees(fees, captured.rows, known.rows, d);
    let changed = 0;
    for (const it of items) {
      const res = await tx.query(
        `INSERT INTO reconciliation_items (id, run_date, kind, order_id, external_ref, expected_cents, actual_cents, note)
         VALUES ($1, $2::date, $3, $4, $5, $6::bigint, $7::bigint, $8)
         ON CONFLICT (run_date, kind, order_id, external_ref) DO NOTHING`, // unique NULLS NOT DISTINCT (0020): safe under concurrent runs
        [uuidv7(), d.runDate, it.kind, it.orderId, it.externalRef, it.expected?.toString() ?? null, it.actual?.toString() ?? null, it.note]);
      changed += res.rowCount ?? 0;
    }
    if (items.length > 0) deps.logger.warn("finance.reconcile.items", { run_date: d.runDate, items: items.length, new_items: changed });
    return { checked: fees.length + captured.rows.length, changed, failed: 0 };
  });
}
