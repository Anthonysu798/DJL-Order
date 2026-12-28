// Sending refunds (04 §7.2 steps 4–6). createRefund.ts wrote and reserved the row; the handlers submit it with
// `refund:{id}` / `appfee-refund:{id}` keys. An unknown outcome is looked up by metadata before any resend (step 6).
import { deriveRefundDimension, settleRefund, toJsonCents } from "@maple/domain";
import type { PoolClient } from "pg";
import { creditAfterRefund } from "../credits/index.ts";
import type { Outcome, OutboxRow } from "../outbox/index.ts";
import { enqueueEffect } from "../outbox/index.ts";
import { ledgerOf, lockLedger } from "./createRefund.ts";
import { asProviderError } from "./providerError.ts";
import { addOrderEvent, inSystemTx, openException, type SystemPaymentsDeps } from "./systemDeps.ts";

/** Not settled yet: "requires_action" can still succeed, so it must keep its reservation (security review M3). */
function inFlight(status: string): boolean {
  return status === "pending" || status === "requires_action";
}

interface RefundRow { id: string; order_id: string; status: string; reason: string; amount_cents: string; fee_cents: string; repaid_undone: string; covered_back: string; pi: string; account: string }

async function loadRefund(tx: PoolClient, refundId: string): Promise<RefundRow | null> {
  const { rows } = await tx.query<RefundRow>(
    `SELECT r.id, r.order_id, r.status, r.reason, r.amount_cents, r.refund_application_fee_cents AS fee_cents, COALESCE(r.allocation->>'repaid_undone_cents', '0') AS repaid_undone, COALESCE(r.allocation->>'fee_covered_cents', '0') AS covered_back, p.payment_intent_id AS pi, p.stripe_account_id AS account
     FROM refunds r JOIN payments p ON p.id = r.payment_id AND p.order_id = r.order_id WHERE r.id = $1 FOR UPDATE OF r`, [refundId]);
  return rows[0] ?? null;
}

/** Final provider outcome → refund row, payment total and the order's derived refund dimension, in one transaction. */
export async function settleRefundRow(deps: SystemPaymentsDeps, refundId: string, outcome: "SUCCEEDED" | "FAILED", providerRefundId: string | null): Promise<void> {
  const now = deps.clock.now();
  await inSystemTx(deps.pool, async (tx) => {
    // Order first, like every request that creates a refund, so the two cannot deadlock.
    const order = (await tx.query<{ store_id: string }>("SELECT store_id FROM orders WHERE id = (SELECT order_id FROM refunds WHERE id = $1) FOR UPDATE", [refundId])).rows[0];
    const r = await loadRefund(tx, refundId);
    if (!order || !r || r.status === "SUCCEEDED" || r.status === "FAILED") return;
    const l = await lockLedger(tx, r.order_id);
    if (!l) return;
    const amount = BigInt(r.amount_cents);
    const after = settleRefund(ledgerOf(l), amount, outcome);
    await tx.query("UPDATE refunds SET status = $2, stripe_refund_id = COALESCE($3, stripe_refund_id), version = version + 1 WHERE id = $1", [r.id, outcome, providerRefundId]);
    if (outcome === "SUCCEEDED") await tx.query("UPDATE payments SET amount_refunded_cents = amount_refunded_cents + $2, version = version + 1 WHERE id = $1", [l.payment_id, amount]);
    await tx.query("UPDATE orders SET refund_status = $2, version = version + 1 WHERE id = $1", [r.order_id, deriveRefundDimension(after)]);
    if (outcome === "SUCCEEDED") {
      const trouble = await creditAfterRefund(tx, { orderId: r.order_id, storeId: order.store_id, now }, { id: r.id, repaidBackCents: BigInt(r.repaid_undone), coveredBackCents: BigInt(r.covered_back) }); // EC-254, EC-265
      if (trouble) await openException(tx, { orderId: r.order_id, storeId: order.store_id, type: trouble.type, severity: "P2", slaMinutes: 24 * 60, details: { ...trouble.details, refund_id: r.id }, now });
    }
    await addOrderEvent(tx, { orderId: r.order_id, type: `refund.${outcome.toLowerCase()}`, dimension: "REFUND", to: outcome, now, data: { refund_id: r.id } });
    if (outcome === "SUCCEEDED" && BigInt(r.fee_cents) > 0n) {
      await enqueueEffect(tx, { topic: "appfee.refund", aggregateId: r.order_id, effectKey: `appfee-refund:${r.id}`, payload: { refund_id: r.id }, availableAt: now });
    }
    // The cancel message already says the money is on its way; a failure goes to staff, never to the customer as news.
    if (outcome === "SUCCEEDED" && r.reason !== "CANCELED_AFTER_CAPTURE") {
      await enqueueEffect(tx, { topic: "notify.send", aggregateId: r.order_id, effectKey: `notify:refund:${r.id}`,
        payload: { order_id: r.order_id, audience: "CUSTOMER", template: "refund.issued", refund_id: r.id }, availableAt: now });
    }
    if (outcome === "FAILED") {
      await openException(tx, { orderId: r.order_id, storeId: order.store_id, type: "REFUND_FAILED", severity: "P1", slaMinutes: 60, details: { refund_id: r.id }, now });
    }
  });
}

/** The bank takes its time, and that is no failure: the refund event or the sweep finishes the row (pendingRefunds.ts). */
async function waiting(deps: SystemPaymentsDeps, refundId: string): Promise<Outcome> {
  await deps.pool.query("UPDATE refunds SET status = 'SUBMITTED', version = version + 1 WHERE id = $1 AND status = 'UNKNOWN'", [refundId]);
  return { kind: "DONE" };
}

/** payment.refund {refund_id} */
export async function submitRefund(deps: SystemPaymentsDeps, row: OutboxRow): Promise<Outcome> {
  const refundId = String(row.payload["refund_id"]);
  const r = await inSystemTx(deps.pool, async (tx) => {
    const found = await loadRefund(tx, refundId);
    if (found?.status === "APPROVED") await tx.query("UPDATE refunds SET status = 'SUBMITTED', version = version + 1 WHERE id = $1", [refundId]);
    return found;
  });
  if (!r) return { kind: "DEAD", error: "no such refund" };
  if (r.status === "SUCCEEDED" || r.status === "FAILED") return { kind: "DONE" };
  if (r.status === "REQUESTED" || r.status === "REJECTED") return { kind: "DEAD", error: `refund is ${r.status}` }; // never approved
  if (r.status === "UNKNOWN") {
    const seen = (await deps.payments.listRefunds(r.pi, r.account)).find((x) => x.refundId === r.id);
    if (seen && !inFlight(seen.status)) {
      await settleRefundRow(deps, r.id, seen.status === "succeeded" ? "SUCCEEDED" : "FAILED", seen.providerRefundId);
      return { kind: "DONE" };
    }
    if (seen) return waiting(deps, r.id);
  }
  try {
    const result = await deps.payments.refund({ paymentIntentId: r.pi, accountId: r.account, amountCents: toJsonCents(BigInt(r.amount_cents)), refundId: r.id, reason: null }, row.effectKey);
    if (inFlight(result.status)) return waiting(deps, r.id);
    await settleRefundRow(deps, r.id, result.status === "succeeded" ? "SUCCEEDED" : "FAILED", result.providerRefundId);
    return { kind: "DONE" };
  } catch (error) {
    const provider = asProviderError(error);
    if (!provider) throw error;
    if (provider.kind === "UNKNOWN_OUTCOME" || provider.kind === "RATE_LIMITED") {
      await deps.pool.query("UPDATE refunds SET status = 'UNKNOWN', version = version + 1 WHERE id = $1 AND status = 'SUBMITTED'", [r.id]);
      return { kind: "RETRY", error: provider.kind };
    }
    await settleRefundRow(deps, r.id, "FAILED", null);
    return { kind: "DONE" };
  }
}

/** appfee.refund {refund_id}: the platform returns its share. The fee id is read from the PI (null right after capture). */
export async function refundPlatformFee(deps: SystemPaymentsDeps, row: OutboxRow): Promise<Outcome> {
  const r = await inSystemTx(deps.pool, (tx) => loadRefund(tx, String(row.payload["refund_id"])));
  if (!r) return { kind: "DEAD", error: "no such refund" };
  const pi = await deps.payments.retrievePaymentIntent(r.pi, r.account);
  if (!pi.applicationFeeId) return { kind: "RETRY", error: "application fee not yet available" };
  try {
    await deps.payments.refundApplicationFee({ applicationFeeId: pi.applicationFeeId, amountCents: toJsonCents(BigInt(r.fee_cents)), refundId: r.id }, row.effectKey);
    return { kind: "DONE" };
  } catch (error) {
    const provider = asProviderError(error);
    if (!provider) throw error;
    return provider.kind === "UNKNOWN_OUTCOME" || provider.kind === "RATE_LIMITED" ? { kind: "RETRY", error: provider.kind } : { kind: "DEAD", error: provider.kind };
  }
}
