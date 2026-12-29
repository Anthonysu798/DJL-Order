// A hold that never became an order because the store may not sell any more (EC-242, EC-243). The checkout ends in the same
// transaction that queues the release; the worker cancels the hold after commit, with one key per hold, and only then opens
// the cart again (01 §4.6: a cart stays locked while its money is held).
import { endCheckout, type CheckoutStatus } from "@maple/domain";
import type { PoolClient } from "pg";
import { enqueueEffect, type Outcome, type OutboxRow } from "../outbox/index.ts";
import { asProviderError } from "./providerError.ts";
import type { SaleStop } from "./storeStop.ts";
import { inSystemTx, openException, type SystemPaymentsDeps } from "./systemDeps.ts";

const releaseKey = (paymentIntentId: string) => `void-stopped:${paymentIntentId}`;

/** The same hold is announced more than once (two events, a sweep, a retry): it was dealt with the first time. */
export async function alreadyReleased(tx: PoolClient, paymentIntentId: string): Promise<boolean> {
  return ((await tx.query("SELECT 1 FROM outbox WHERE effect_key = $1", [releaseKey(paymentIntentId)])).rowCount ?? 0) > 0;
}

/** Caller holds the checkout and its cart. ABANDONED is the state the page answers with "Nothing was charged". */
export async function refuseHold(
  tx: PoolClient, c: { readonly id: string; readonly status: CheckoutStatus }, pi: { readonly id: string; readonly accountId: string }, why: SaleStop, now: Date,
): Promise<void> {
  await tx.query(
    "UPDATE checkouts SET status = $2, stripe_payment_intent_id = $3, last_payment_error = 'STORE_STOPPED', version = version + 1 WHERE id = $1",
    [c.id, endCheckout(c.status, "ABANDONED"), pi.id]);
  await enqueueEffect(tx, {
    topic: "payment.void", aggregateId: c.id, effectKey: releaseKey(pi.id), availableAt: now,
    payload: { checkout_id: c.id, payment_intent_id: pi.id, account_id: pi.accountId, reason: why },
  });
}

async function openCart(deps: SystemPaymentsDeps, checkoutId: string): Promise<void> {
  await deps.pool.query(
    `UPDATE carts k SET status = 'OPEN', revision = k.revision + 1, updated_at = $2 FROM checkouts c
      WHERE c.id = $1 AND c.status = 'ABANDONED' AND k.id = c.cart_id AND k.status = 'LOCKED'`, [checkoutId, deps.clock.now()]);
}

/** payment.void {checkout_id, payment_intent_id, account_id}: a hold without an order. */
export async function releaseHold(deps: SystemPaymentsDeps, row: OutboxRow): Promise<Outcome> {
  const checkoutId = String(row.payload["checkout_id"]);
  const paymentIntentId = String(row.payload["payment_intent_id"]);
  const accountId = String(row.payload["account_id"]);
  try {
    await deps.payments.cancelAuthorization({ paymentIntentId, accountId, reason: "abandoned" }, row.effectKey);
  } catch (error) {
    const provider = asProviderError(error);
    if (!provider) throw error;
    if (provider.kind === "UNKNOWN_OUTCOME" || provider.kind === "RATE_LIMITED") return { kind: "RETRY", error: provider.kind };
    // A refusal can also mean "already released": the provider's own state decides.
    const pi = await deps.payments.retrievePaymentIntent(paymentIntentId, accountId);
    if (pi.status !== "canceled") return { kind: "DEAD", error: `release refused; PI is ${pi.status}` };
  }
  await openCart(deps, checkoutId);
  return { kind: "DONE" };
}

/** A release that gave up, lost its answer or kept failing for 10 minutes: the customer's money may still be held. */
export async function raiseStuckReleases(deps: SystemPaymentsDeps): Promise<number> {
  const now = deps.clock.now();
  return inSystemTx(deps.pool, async (tx) => {
    const { rows } = await tx.query<{ id: string; checkout_id: string; store_id: string; pi: string; status: string }>(
      `SELECT ob.id::text, c.id AS checkout_id, q.store_id, ob.payload->>'payment_intent_id' AS pi, ob.status
         FROM outbox ob JOIN checkouts c ON c.id = ob.aggregate_id JOIN quotes q ON q.id = c.quote_id
        WHERE ob.topic = 'payment.void' AND ob.payload ? 'checkout_id'
          AND (ob.status IN ('DEAD','UNKNOWN') OR (ob.status = 'PENDING' AND ob.attempts >= 4 AND ob.created_at < $1))
          AND NOT EXISTS (SELECT 1 FROM order_exceptions x WHERE x.type = 'PAYMENT_UNKNOWN' AND x.details ? 'outbox_id' AND x.details->>'outbox_id' = ob.id::text) LIMIT 100`,
      [new Date(now.getTime() - 10 * 60_000)]);
    for (const r of rows) {
      await openException(tx, {
        orderId: null, storeId: r.store_id, type: "PAYMENT_UNKNOWN", severity: "P1", slaMinutes: 15, now,
        details: { outbox_id: r.id, topic: "payment.void", outbox_status: r.status, checkout_id: r.checkout_id, payment_intent_id: r.pi },
      });
    }
    return rows.length;
  });
}
