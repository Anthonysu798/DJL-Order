// Ops "Re-query Stripe" (09 §4 PAYMENT_UNKNOWN runbook): read the PaymentIntent and apply what the provider says.
// Never captures or voids with a new key; when the provider is still waiting, the stuck effect is re-armed with its
// original effect key, so a retry can only repeat the same request (AGENTS §5, ADR-007).
import type { PoolClient } from "pg";
import { settlePayment } from "./paymentEffects.ts";
import { inSystemTx, type SystemPaymentsDeps } from "./systemDeps.ts";

export interface RequeryOutcome {
  readonly providerStatus: string;
  readonly paymentStatus: string;
  readonly applied: "SETTLED" | "REARMED" | "NO_CHANGE";
}

async function rearm(tx: PoolClient, orderId: string, topic: string, now: Date): Promise<boolean> {
  const res = await tx.query(
    "UPDATE outbox SET status = 'PENDING', attempts = 0, available_at = $3, last_error = NULL WHERE aggregate_id = $1 AND topic = $2 AND status IN ('DEAD','UNKNOWN')",
    [orderId, topic, now]);
  return (res.rowCount ?? 0) > 0;
}

export async function requeryPayment(deps: SystemPaymentsDeps, orderId: string): Promise<RequeryOutcome> {
  const { rows } = await deps.pool.query<{ status: string; payment_intent_id: string; stripe_account_id: string }>(
    "SELECT status, payment_intent_id, stripe_account_id FROM payments WHERE order_id = $1", [orderId]);
  const p = rows[0];
  if (!p) return { providerStatus: "none", paymentStatus: "NONE", applied: "NO_CHANGE" };
  const pi = await deps.payments.retrievePaymentIntent(p.payment_intent_id, p.stripe_account_id);
  const now = deps.clock.now();
  if (pi.status === "succeeded" && p.status !== "CAPTURED" && !p.status.startsWith("REFUND")) {
    await settlePayment(deps, orderId, "CAPTURED", pi.amountReceivedCents);
    // An approved cancel that gave up while the capture was unknown can now refund (same effect key).
    await inSystemTx(deps.pool, (tx) => rearm(tx, orderId, "order.cancel_approved", now));
    return { providerStatus: pi.status, paymentStatus: "CAPTURED", applied: "SETTLED" };
  }
  if (pi.status === "canceled" && p.status !== "VOIDED") {
    await settlePayment(deps, orderId, "VOIDED", 0);
    await inSystemTx(deps.pool, (tx) => rearm(tx, orderId, "order.cancel_approved", now));
    return { providerStatus: pi.status, paymentStatus: "VOIDED", applied: "SETTLED" };
  }
  if (pi.status === "requires_capture" && (p.status === "CAPTURE_PENDING" || p.status === "VOID_PENDING")) {
    const topic = p.status === "CAPTURE_PENDING" ? "payment.capture" : "payment.void";
    const rearmed = await inSystemTx(deps.pool, (tx) => rearm(tx, orderId, topic, now));
    return { providerStatus: pi.status, paymentStatus: p.status, applied: rearmed ? "REARMED" : "NO_CHANGE" };
  }
  return { providerStatus: pi.status, paymentStatus: p.status, applied: "NO_CHANGE" };
}
