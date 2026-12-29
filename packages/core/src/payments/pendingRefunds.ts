// A refund the bank finishes later (04 §7: "pending", days for some cards). Stripe says so with a refund event, and a sweep asks
// again in case that event is lost. Only reads: the request itself is never sent a second time, because after a day Stripe has
// forgotten its key and would pay the customer twice.
import { asProviderError } from "./providerError.ts";
import type { SweepReport } from "./reconcile.ts";
import { settleRefundRow } from "./refunds.ts";
import type { SystemPaymentsDeps } from "./systemDeps.ts";

const LOOK_BACK_DAYS = 60;

/** `accountId`: only this restaurant's, when its event came. */
export async function settlePendingRefunds(deps: SystemPaymentsDeps, accountId: string | null = null): Promise<SweepReport> {
  const now = deps.clock.now();
  const { rows } = await deps.pool.query<{ id: string; pi: string; account: string }>(
    `SELECT r.id, p.payment_intent_id AS pi, p.stripe_account_id AS account FROM refunds r JOIN payments p ON p.id = r.payment_id
     WHERE r.status IN ('SUBMITTED','UNKNOWN') AND r.created_at > $1 AND ($2::text IS NULL OR p.stripe_account_id = $2)
       AND NOT EXISTS (SELECT 1 FROM outbox o WHERE o.aggregate_id = p.order_id AND o.topic = 'payment.refund' AND o.status IN ('PENDING','IN_FLIGHT'))
     ORDER BY md5(r.id::text || $3) LIMIT 100`, // another order every hour: ones Stripe never shows can't crowd out the rest
    [new Date(now.getTime() - LOOK_BACK_DAYS * 86_400_000), accountId, now.toISOString().slice(0, 13)]);
  let changed = 0;
  let failed = 0;
  for (const r of rows) {
    try {
      const seen = (await deps.payments.listRefunds(r.pi, r.account)).find((x) => x.refundId === r.id);
      if (!seen || (seen.status !== "succeeded" && seen.status !== "failed" && seen.status !== "canceled")) continue;
      await settleRefundRow(deps, r.id, seen.status === "succeeded" ? "SUCCEEDED" : "FAILED", seen.providerRefundId);
      changed++;
    } catch (error) {
      if (!asProviderError(error)) throw error;
      failed++;
    }
  }
  return { checked: rows.length, changed, failed };
}
