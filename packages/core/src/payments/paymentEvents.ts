// Snapshot-event processors other than authorization (04 §5–§9). Each re-reads the provider object and is idempotent:
// running the same event twice, or out of order, converges on the same rows.
import { DomainError, resolvePaymentFromProvider, type PaymentStatus } from "@maple/domain";
import { enqueueEffect } from "../outbox/index.ts";
import { creditAfterDispute } from "../credits/index.ts";
import { afterCapture, settleOrderCredit } from "./paymentEffects.ts";
import { disputeRate } from "./disputeRate.ts";
import { addOrderEvent, CAPTURED_FEE, inSystemTx, openException, type SystemPaymentsDeps } from "./systemDeps.ts";

/** checkout.session.expired (CART-011): the session can no longer be paid, so the checkout ends and the cart re-opens. */
export async function onSessionExpired(deps: SystemPaymentsDeps, sessionId: string, accountId: string): Promise<void> {
  const session = await deps.payments.retrieveCheckoutSession(sessionId, accountId);
  if (session.status !== "expired") return;
  const now = deps.clock.now();
  await inSystemTx(deps.pool, async (tx) => {
    const { rows } = await tx.query<{ id: string; cart_id: string }>(
      "UPDATE checkouts SET status = 'EXPIRED', version = version + 1 WHERE stripe_checkout_session_id = $1 AND status = 'AWAITING_PAYMENT' RETURNING id, cart_id", [sessionId]);
    const row = rows[0];
    if (!row) return;
    await tx.query("UPDATE carts SET status = 'OPEN', revision = revision + 1, updated_at = $2 WHERE id = $1 AND status = 'LOCKED'", [row.cart_id, now]);
  });
}

/** payment_intent.payment_failed (scenario 12): the customer stays on the page; we keep only the decline code. */
export async function onPaymentFailed(deps: SystemPaymentsDeps, paymentIntentId: string, accountId: string): Promise<void> {
  const pi = await deps.payments.retrievePaymentIntent(paymentIntentId, accountId);
  const checkoutId = pi.metadata["checkout_id"];
  if (!checkoutId || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(checkoutId)) return;
  await inSystemTx(deps.pool, async (tx) => {
    // Same account as the checkout (security review L5): metadata alone is set by whoever owns the PI.
    await tx.query(
      "UPDATE checkouts SET last_payment_error = $2, version = version + 1 WHERE id = $1 AND status = 'AWAITING_PAYMENT' AND stripe_account_id = $3",
      [checkoutId, (pi.lastErrorCode ?? "declined").slice(0, 64), pi.accountId]);
  });
}

/** payment_intent.succeeded / .canceled: brings payments.status in line with the provider (capture or void outcome). */
export async function onIntentSettled(deps: SystemPaymentsDeps, paymentIntentId: string, accountId: string): Promise<void> {
  const pi = await deps.payments.retrievePaymentIntent(paymentIntentId, accountId);
  const now = deps.clock.now();
  await inSystemTx(deps.pool, async (tx) => {
    // Order before payment, as everywhere else (paymentEffects.lockPayment).
    await tx.query("SELECT 1 FROM orders WHERE id = (SELECT order_id FROM payments WHERE payment_intent_id = $1 AND stripe_account_id = $2) FOR UPDATE", [pi.id, accountId]);
    const { rows } = await tx.query<{ id: string; order_id: string; status: PaymentStatus; amount_authorized_cents: string; store_id: string }>(
      `SELECT p.id, p.order_id, p.status, p.amount_authorized_cents, o.store_id FROM payments p JOIN orders o ON o.id = p.order_id
       WHERE p.payment_intent_id = $1 AND p.stripe_account_id = $2 FOR UPDATE OF p`, [pi.id, accountId]);
    const p = rows[0];
    if (!p || p.status === "CAPTURED" || p.status === "VOIDED") return;
    let resolution;
    try {
      resolution = resolvePaymentFromProvider(p.status,
        { piStatus: pi.status, amountCents: BigInt(pi.amountCents), currency: pi.currency, accountId: pi.accountId },
        { authorizedCents: BigInt(p.amount_authorized_cents), accountId });
    } catch (error) {
      if (error instanceof DomainError) return; // not awaiting an outcome (e.g. already settled by the effect handler)
      throw error;
    }
    if (resolution.status === p.status) return;
    await tx.query(
      `UPDATE payments SET status = $2, amount_captured_cents = CASE WHEN $2 = 'CAPTURED' THEN $3 ELSE amount_captured_cents END,
         application_fee_cents = CASE WHEN $2 = 'CAPTURED' THEN ${CAPTURED_FEE} ELSE application_fee_cents END, version = version + 1 WHERE id = $1`, [p.id, resolution.status, pi.amountReceivedCents]);
    await tx.query("UPDATE orders SET payment_status = $2, version = version + 1 WHERE id = $1", [p.order_id, resolution.status]);
    await addOrderEvent(tx, { orderId: p.order_id, type: `payment.${resolution.status.toLowerCase()}`, dimension: "PAYMENT", from: p.status, to: resolution.status, now });
    if (resolution.status === "CAPTURED" || resolution.status === "VOIDED" || resolution.status === "CAPTURE_FAILED") {
      await settleOrderCredit(tx, { orderId: p.order_id, storeId: p.store_id, to: resolution.status, now });
    }
    if (resolution.status === "CAPTURED") await afterCapture(tx, p.order_id, now);
    if (resolution.exception) {
      await openException(tx, { orderId: p.order_id, storeId: p.store_id, type: resolution.exception, severity: "P1", slaMinutes: 30, details: { payment_intent_id: pi.id }, now });
    }
  });
}

/** The bank sided with the restaurant, or the question ended without a claim: nothing is left to do. */
const SETTLED = new Set(["won", "warning_closed"]);

/** charge.dispute.* (scenario 10): record the dispute; reserveRefund refuses refunds while one is open. The staff case and
 *  the owners' email (04 §8, 08 §9) come with the first news only: later news never opens a case somebody closed. */
export async function onDispute(deps: SystemPaymentsDeps, disputeId: string, paymentIntentId: string | null, accountId: string,
  details: { amountCents: number; reason: string | null; status: string; evidenceDueBy: Date | null }): Promise<"RECORDED" | "NO_ORDER"> {
  const now = deps.clock.now();
  return inSystemTx(deps.pool, async (tx) => {
    const { rows } = await tx.query<{ id: string; order_id: string; store_id: string }>(
      `SELECT p.id, p.order_id, o.store_id FROM payments p JOIN orders o ON o.id = p.order_id
       WHERE p.payment_intent_id = $1 AND p.stripe_account_id = $2`, [paymentIntentId, accountId]);
    const p = rows[0];
    if (!p) return "NO_ORDER";
    const known = await tx.query("SELECT 1 FROM disputes WHERE stripe_dispute_id = $1", [disputeId]);
    await tx.query(
      `INSERT INTO disputes (id, payment_id, order_id, stripe_dispute_id, reason, amount_cents, status, evidence_due_by, created_at)
       VALUES (gen_random_uuid(), $1, $2, $3, $4, $5, $6, $7, $8)
       ON CONFLICT (stripe_dispute_id) DO UPDATE SET status = EXCLUDED.status, evidence_due_by = EXCLUDED.evidence_due_by`,
      [p.id, p.order_id, disputeId, details.reason, details.amountCents, details.status, details.evidenceDueBy, now]);
    if (details.status === "lost") await creditAfterDispute(tx, { orderId: p.order_id, storeId: p.store_id, now }, disputeId); // EC-254
    if (known.rowCount || SETTLED.has(details.status)) return "RECORDED";
    await openException(tx, { orderId: p.order_id, storeId: p.store_id, type: "DISPUTE_OPENED", severity: "P1", slaMinutes: 24 * 60, details: { dispute_id: disputeId, ...await disputeRate(tx, p.store_id, now) }, now });
    await enqueueEffect(tx, { topic: "merchant.notify", aggregateId: p.order_id, effectKey: `dispute.opened:${disputeId}`, availableAt: now,
      payload: { order_id: p.order_id, template: "payment.disputed", channel: "EMAIL", dispute_id: disputeId } });
    return "RECORDED";
  });
}

/** Nobody here knows this payment, also after waiting: money is moving at a restaurant's account and a person has to find out why. */
export async function disputeWithoutOrder(deps: SystemPaymentsDeps, d: { disputeId: string; paymentIntentId: string | null; accountId: string; status: string }): Promise<void> {
  const now = deps.clock.now();
  await inSystemTx(deps.pool, async (tx) => {
    const { rows } = await tx.query<{ store_id: string | null; known: boolean }>(
      `SELECT (SELECT s.id FROM stripe_accounts a JOIN stores s ON s.merchant_id = a.merchant_id WHERE a.account_id = $1 ORDER BY s.created_at LIMIT 1) AS store_id,
              EXISTS (SELECT 1 FROM order_exceptions x WHERE x.type = 'DISPUTE_OPENED' AND x.details->>'dispute_id' = $2) AS known`, [d.accountId, d.disputeId]);
    if (rows[0]?.known) return; // its later news
    await openException(tx, { orderId: null, storeId: rows[0]?.store_id ?? null, type: "DISPUTE_OPENED", severity: "P1", slaMinutes: 24 * 60, now,
      details: { dispute_id: d.disputeId, payment_intent_id: d.paymentIntentId, account_id: d.accountId, dispute_status: d.status, no_order: true } });
  });
}
