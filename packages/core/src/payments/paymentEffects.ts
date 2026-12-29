// Outbox handlers that move money on an existing authorization (04 §6, ADR-007): capture on acceptance, void on
// reject/timeout/cancel, plus the accept-deadline timer. The outbox effect key is the provider idempotency key, so a
// retry after a timeout replays the same request and can never capture twice (scenario 8). A definitive refusal is
// recorded and raised as an exception; an unknown outcome is retried with the same key, then settled by a PI read.
import type { PaymentIntentState } from "@maple/adapters";
import { toJsonCents, transitionOrder, type OrderStatus } from "@maple/domain";
import type { PoolClient } from "pg";
import { chargedFee, settleCredit } from "../credits/index.ts";
import type { Outcome, OutboxRow } from "../outbox/index.ts";
import { enqueueEffect } from "../outbox/index.ts";
import { asProviderError } from "./providerError.ts";
import { pauseAfterMissedOrders } from "./missedOrders.ts";
import { releaseHold } from "./releaseHold.ts";
import { addOrderEvent, CAPTURED_FEE, inSystemTx, openException, type SystemPaymentsDeps } from "./systemDeps.ts";

interface PaymentRow { id: string; order_id: string; store_id: string; status: string; stripe_account_id: string; payment_intent_id: string; fee: string; accepted: boolean; ended: boolean; total: string; authorized: string }

/** Order first, then payment: every writer takes the two in this order, or a refund and a capture can deadlock. */
async function lockPayment(tx: PoolClient, orderId: string): Promise<PaymentRow | null> {
  await tx.query("SELECT 1 FROM orders WHERE id = $1 FOR UPDATE", [orderId]);
  const { rows } = await tx.query<PaymentRow>(
    `SELECT p.id, p.order_id, o.store_id, p.status, p.stripe_account_id, p.payment_intent_id, p.application_fee_cents AS fee, o.accepted_at IS NOT NULL AS accepted,
       o.fulfillment_status IN ('REJECTED', 'EXPIRED', 'CANCELED') AS ended, o.total_cents AS total, p.amount_authorized_cents AS authorized
     FROM payments p JOIN orders o ON o.id = p.order_id WHERE p.order_id = $1 FOR UPDATE OF p`, [orderId]);
  return rows[0] ?? null;
}

export async function settlePayment(deps: SystemPaymentsDeps, orderId: string, to: "CAPTURED" | "VOIDED" | "CAPTURE_FAILED", capturedCents: number): Promise<void> {
  const now = deps.clock.now();
  await inSystemTx(deps.pool, async (tx) => {
    const p = await lockPayment(tx, orderId);
    if (!p || p.status === to) return;
    await tx.query(
      `UPDATE payments SET status = $2, amount_captured_cents = CASE WHEN $2 = 'CAPTURED' THEN $3 ELSE amount_captured_cents END,
         application_fee_cents = CASE WHEN $2 = 'CAPTURED' THEN ${CAPTURED_FEE} ELSE application_fee_cents END, version = version + 1
       WHERE id = $1`, [p.id, to, capturedCents]);
    await tx.query("UPDATE orders SET payment_status = $2, version = version + 1 WHERE id = $1", [orderId, to]);
    await addOrderEvent(tx, { orderId, type: `payment.${to.toLowerCase()}`, dimension: "PAYMENT", from: p.status, to, now });
    await settleOrderCredit(tx, { orderId, storeId: p.store_id, to, now });
    if (to === "CAPTURE_FAILED") {
      await openException(tx, { orderId, storeId: p.store_id, type: "CAPTURE_FAILED", severity: "P0", slaMinutes: 15, details: {}, now });
    }
    if (to === "CAPTURED") await afterCapture(tx, orderId, now);
  });
}

/** What a charge sets off: the receipt and the first courier. Called by whoever writes CAPTURED first, our own call or Stripe's
 *  message about it; the effect keys keep each to one. */
export async function afterCapture(tx: PoolClient, orderId: string, now: Date): Promise<void> {
  await enqueueEffect(tx, { topic: "customer.receipt", aggregateId: orderId, effectKey: `receipt:${orderId}`, payload: { order_id: orderId }, availableAt: now });
  await queueCourier(tx, orderId, now);
}

/** The credit and the restaurant's books in the same transaction as the outcome (EC-252, EC-266). Also for webhooks. */
export async function settleOrderCredit(tx: PoolClient, o: { orderId: string; storeId: string; to: "CAPTURED" | "VOIDED" | "CAPTURE_FAILED"; now: Date }): Promise<void> {
  const sent = o.to === "CAPTURED"
    ? await tx.query<{ repaid: string | null }>("SELECT payload->>'repaid_cents' AS repaid FROM outbox WHERE topic = 'payment.capture' AND aggregate_id = $1 ORDER BY id LIMIT 1", [o.orderId])
    : null;
  const trouble = await settleCredit(tx, { ...o, repaidCents: BigInt(sent?.rows[0]?.repaid ?? 0) });
  if (trouble) await openException(tx, { orderId: o.orderId, storeId: o.storeId, type: trouble.type, severity: "P2", slaMinutes: 24 * 60, details: trouble.details, now: o.now });
}

/** 05 §4.1: a courier is requested only once the money is captured (the restaurant accepted). Key = attempt 1's id. */
async function queueCourier(tx: PoolClient, orderId: string, now: Date): Promise<void> {
  const { rows } = await tx.query<{ fulfillment_type: string; delivery_mode: string | null }>("SELECT fulfillment_type, delivery_mode FROM orders WHERE id = $1", [orderId]);
  if (rows[0]?.fulfillment_type !== "DELIVERY" || rows[0].delivery_mode !== "PLATFORM_COURIER_API") return;
  await enqueueEffect(tx, { topic: "delivery.create", aggregateId: orderId, effectKey: `mpl-${orderId}-1`, payload: { order_id: orderId, attempt: 1 }, availableAt: now });
}

function providerOutcome(error: unknown): Outcome | "DEFINITIVE" {
  const provider = asProviderError(error);
  if (!provider) throw error;
  if (provider.kind === "UNKNOWN_OUTCOME" || provider.kind === "RATE_LIMITED") return { kind: "RETRY", error: provider.kind };
  return "DEFINITIVE";
}

/** After a refusal the provider's own state decides. When even that can't be read, the request comes back with the same key. */
async function stateAfterRefusal(deps: SystemPaymentsDeps, p: PaymentRow): Promise<PaymentIntentState | null> {
  try {
    return await deps.payments.retrievePaymentIntent(p.payment_intent_id, p.stripe_account_id);
  } catch (error) {
    if (!asProviderError(error)) throw error;
    return null;
  }
}

async function paymentFor(deps: SystemPaymentsDeps, orderId: string): Promise<PaymentRow | null> {
  return inSystemTx(deps.pool, (tx) => lockPayment(tx, orderId));
}

/**
 * The fee this capture sends: what the price said, less what we pay the restaurant back with it (04 §3.4). Written into the
 * queued request before the provider is called, so every retry and every later reader sees the same numbers.
 */
async function prepareCapture(deps: SystemPaymentsDeps, row: OutboxRow, orderId: string): Promise<{ p: PaymentRow; fee: number } | null> {
  return inSystemTx(deps.pool, async (tx) => {
    const p = await lockPayment(tx, orderId);
    if (!p) return null;
    const asked = row.payload["fee_before_repayment_cents"]; // our own note from the first try; the price itself is the order's
    const feeCents = typeof asked === "number" ? BigInt(asked) : BigInt(p.fee);
    if (p.status === "CAPTURED") return { p, fee: 0 };
    const charged = await chargedFee(tx, { orderId, storeId: p.store_id, feeCents, now: deps.clock.now() });
    await tx.query("UPDATE outbox SET payload = payload || $2::jsonb WHERE topic = 'payment.capture' AND effect_key = $1",
      [row.effectKey, JSON.stringify({ application_fee_cents: charged.feeCents, repaid_cents: charged.repaidCents, fee_before_repayment_cents: toJsonCents(feeCents) })]);
    return { p, fee: charged.feeCents };
  });
}

/** payment.capture {order_id, amount_cents?, application_fee_cents?} */
export async function capturePayment(deps: SystemPaymentsDeps, row: OutboxRow): Promise<Outcome> {
  const orderId = String(row.payload["order_id"]);
  const ready = await prepareCapture(deps, row, orderId);
  if (!ready) return { kind: "DEAD", error: "no payment for order" };
  const { p, fee } = ready;
  if (p.status === "CAPTURED") return { kind: "DONE" };
  // ADR-007, RT-021: the restaurant's yes is in the order itself. A queued row without it charges nobody.
  if (!p.accepted) return { kind: "DEAD", error: "order was never accepted" };
  // Always the order's own total, read under its lock: less than the hold when dishes were left out. A number in the queue decides nothing.
  const total = BigInt(p.total);
  if (total <= 0n || total > BigInt(p.authorized)) return { kind: "DEAD", error: "the order's total doesn't fit its hold" };
  try {
    const pi = await deps.payments.capture({
      paymentIntentId: p.payment_intent_id, accountId: p.stripe_account_id,
      ...(total < BigInt(p.authorized) ? { amountCents: toJsonCents(total) } : {}), applicationFeeCents: fee,
    }, row.effectKey);
    await settlePayment(deps, orderId, "CAPTURED", pi.amountReceivedCents);
    return { kind: "DONE" };
  } catch (error) {
    const outcome = providerOutcome(error);
    if (outcome !== "DEFINITIVE") return outcome;
    // A refusal can also mean "already captured": the provider's own state decides.
    const pi = await stateAfterRefusal(deps, p);
    if (!pi) return { kind: "RETRY", error: "refused, and the payment can't be read" };
    await settlePayment(deps, orderId, pi.status === "succeeded" ? "CAPTURED" : "CAPTURE_FAILED", pi.amountReceivedCents);
    return { kind: "DONE" };
  }
}

/** payment.void {order_id, reason}, or a hold that never became an order (releaseHold.ts). */
export async function voidPayment(deps: SystemPaymentsDeps, row: OutboxRow): Promise<Outcome> {
  if (row.payload["order_id"] === undefined) return releaseHold(deps, row);
  const orderId = String(row.payload["order_id"]);
  const p = await paymentFor(deps, orderId);
  if (!p) return { kind: "DEAD", error: "no payment for order" };
  if (p.status === "VOIDED") return { kind: "DONE" };
  // Read under the order's lock: a hold is released only for an order that is over, or the food would go out unpaid (RT-021).
  if (!p.ended) return { kind: "DEAD", error: "order has not ended" };
  try {
    await deps.payments.cancelAuthorization({ paymentIntentId: p.payment_intent_id, accountId: p.stripe_account_id, reason: "abandoned" }, row.effectKey);
    await settlePayment(deps, orderId, "VOIDED", 0);
    return { kind: "DONE" };
  } catch (error) {
    const outcome = providerOutcome(error);
    if (outcome !== "DEFINITIVE") return outcome;
    const pi = await stateAfterRefusal(deps, p);
    if (!pi) return { kind: "RETRY", error: "refused, and the payment can't be read" };
    if (pi.status === "canceled") await settlePayment(deps, orderId, "VOIDED", 0);
    return pi.status === "canceled" ? { kind: "DONE" } : { kind: "DEAD", error: `void refused; PI is ${pi.status}` };
  }
}

/** order.deadline_timer {order_id}: nobody accepted in time → EXPIRED and void (ADR-007, EC accept timeout). */
export async function expireUnaccepted(deps: SystemPaymentsDeps, row: OutboxRow): Promise<Outcome> {
  await expireOrder(deps, String(row.payload["order_id"]));
  return { kind: "DONE" };
}

/** True when this call ended the order. */
export async function expireOrder(deps: Pick<SystemPaymentsDeps, "pool" | "clock">, orderId: string): Promise<boolean> {
  const now = deps.clock.now();
  return inSystemTx(deps.pool, async (tx) => {
    const { rows } = await tx.query<{ fulfillment_status: OrderStatus; fulfillment_type: "PICKUP" | "DELIVERY"; accept_deadline_at: Date; payment_status: string }>(
      "SELECT fulfillment_status, fulfillment_type, accept_deadline_at, payment_status FROM orders WHERE id = $1 FOR UPDATE", [orderId]);
    const o = rows[0];
    if (!o || o.fulfillment_status !== "PLACED" || now < o.accept_deadline_at) return false;
    const next = transitionOrder({
      from: "PLACED", to: "EXPIRED", actor: "SYSTEM", fulfillment: o.fulfillment_type, now,
      acceptDeadlineAt: o.accept_deadline_at, paymentAuthorized: o.payment_status === "AUTHORIZED",
    });
    await tx.query("UPDATE orders SET fulfillment_status = $2, canceled_at = $3, version = version + 1 WHERE id = $1", [orderId, next.status, now]);
    await addOrderEvent(tx, { orderId, type: "order.expired", dimension: "FULFILLMENT", from: "PLACED", to: next.status, now });
    if (next.effects.includes("VOID_PAYMENT")) {
      await enqueueEffect(tx, { topic: "payment.void", aggregateId: orderId, effectKey: `void:${orderId}`, payload: { order_id: orderId, reason: "ACCEPT_TIMEOUT" }, availableAt: now });
    }
    await enqueueEffect(tx, { topic: "notify.send", aggregateId: orderId, effectKey: `notify:${orderId}:order.expired`, payload: { order_id: orderId, audience: "CUSTOMER", template: "order.expired" }, availableAt: now });
    await enqueueEffect(tx, { topic: "merchant.notify", aggregateId: orderId, effectKey: `missed:${orderId}`, payload: { order_id: orderId, template: "order.missed", channel: "SMS" }, availableAt: now });
    await pauseAfterMissedOrders(tx, orderId, now); // 08 §3: third miss of the day
    return true;
  });
}
