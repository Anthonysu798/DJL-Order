// payout.* events of a restaurant's Stripe account (specs/04 §11). The event only says "look": the payout is read again
// from Stripe, so events in any order end in the same row. A status never moves backwards (paid → on its way), because two
// reads can be written in the other order; paid → failed is real and Stripe does it days later.
import type { PayoutState, PayoutStatus } from "@maple/adapters";
import { uuidv7 } from "@maple/db";
import type { PoolClient } from "pg";
import { enqueueEffect, type Outcome, type OutboxRow } from "../outbox/index.ts";
import { asProviderError, inSystemTx, type SweepReport, type SystemPaymentsDeps } from "../payments/index.ts";

const RANK: Readonly<Record<PayoutStatus, number>> = { pending: 0, in_transit: 1, paid: 2, canceled: 3, failed: 4 };
const FINAL = 3;

export const isPayoutEvent = (row: OutboxRow): boolean => row.payload["provider"] === "stripe" && String(row.payload["event_type"]).startsWith("payout.");

/** Whether what we just read may replace what we have. */
export function mayReplace(have: PayoutStatus, read: PayoutStatus): boolean {
  return have === read || (RANK[have] < FINAL && RANK[read] > RANK[have]);
}

async function tellOwner(tx: PoolClient, p: { readonly id: string; readonly merchantId: string; readonly ref: string; readonly template: string; readonly now: Date }): Promise<void> {
  const store = await tx.query<{ id: string }>("SELECT id FROM stores WHERE merchant_id = $1 AND status <> 'RETIRED' ORDER BY created_at, id LIMIT 1", [p.merchantId]);
  if (!store.rows[0]) return;
  await enqueueEffect(tx, {
    topic: "merchant.notify", aggregateId: store.rows[0].id, effectKey: `${p.template}:${p.ref}`, availableAt: p.now,
    payload: { store_id: store.rows[0].id, template: p.template, channel: "EMAIL", payout_id: p.id },
  });
}

interface Known { id: string; status: PayoutStatus }

async function save(tx: PoolClient, merchantId: string, accountId: string, p: PayoutState, now: Date): Promise<void> {
  const row = (await tx.query<Known>("SELECT id, status FROM merchant_payouts WHERE stripe_account_id = $1 AND payout_ref = $2", [accountId, p.id])).rows[0];
  if (row && !mayReplace(row.status, p.status)) return;
  const id = row?.id ?? uuidv7(now.getTime());
  await tx.query(
    `INSERT INTO merchant_payouts (id, merchant_id, stripe_account_id, payout_ref, amount_cents, status, arrival_on, failure_code, livemode, created_at, updated_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
     ON CONFLICT (stripe_account_id, payout_ref) DO UPDATE SET amount_cents = EXCLUDED.amount_cents, status = EXCLUDED.status, arrival_on = EXCLUDED.arrival_on,
       failure_code = EXCLUDED.failure_code, updated_at = EXCLUDED.updated_at`,
    [id, merchantId, accountId, p.id, p.amountCents, p.status, p.arrivalOn, p.failureCode?.slice(0, 60) ?? null, p.livemode, p.createdAt, now]);
  if (row?.status === p.status) return;
  if (p.status === "failed") await tellOwner(tx, { id, merchantId, ref: p.id, template: p.amountCents < 0 ? "payout.debit_failed" : "payout.failed", now });
  if (p.status !== "paid" || p.amountCents <= 0) return;
  // One "it works" email in a restaurant's life; the page lists the rest.
  const others = await tx.query("SELECT 1 FROM merchant_payouts WHERE merchant_id = $1 AND livemode = $2 AND payout_ref <> $3 AND status = 'paid' LIMIT 1", [merchantId, p.livemode, p.id]);
  if (others.rowCount === 0) await tellOwner(tx, { id, merchantId, ref: p.id, template: "payout.first_paid", now });
}

/** false: not a restaurant of ours, or not in CAD (no such account is made here). */
export async function refreshPayout(deps: SystemPaymentsDeps, payoutRef: string, accountId: string): Promise<boolean> {
  const p = await deps.payments.retrievePayout(payoutRef, accountId);
  const now = deps.clock.now();
  return inSystemTx(deps.pool, async (tx) => {
    // One at a time per restaurant, so two first payouts can't both be "the first".
    const m = (await tx.query<{ merchant_id: string }>("SELECT merchant_id FROM stripe_accounts WHERE account_id = $1 FOR UPDATE", [accountId])).rows[0];
    if (!m || p.currency !== "cad") { deps.logger.warn("payouts.ignored", { reason: m ? "currency" : "account" }); return false; }
    await save(tx, m.merchant_id, accountId, p, now);
    return true;
  });
}

/** webhook.process for payout.* (composed by the worker next to processPaymentEvent). */
export async function processPayoutEvent(deps: SystemPaymentsDeps, row: OutboxRow): Promise<Outcome> {
  const { event_id: eventId, account, object_id: ref } = row.payload as { event_id: string; account: string | null; object_id: string | null };
  if (account && ref) { // without an account it is DJL Order's own payout
    try { await refreshPayout(deps, ref, account); } catch (error) {
      const e = asProviderError(error);
      if (!e) throw error;
      return e.kind === "RATE_LIMITED" || e.kind === "UNKNOWN_OUTCOME" ? { kind: "RETRY", error: e.kind } : { kind: "DEAD", error: `${e.kind}:${e.providerCode ?? ""}` };
    }
  }
  await deps.pool.query("UPDATE inbound_webhooks SET processed_at = $2 WHERE provider = 'stripe' AND provider_event_id = $1", [eventId, deps.clock.now()]);
  return { kind: "DONE" };
}

/** The daily check: a payout that should have arrived by now but never said so is read again (a lost event). */
export async function recheckPayouts(deps: SystemPaymentsDeps): Promise<SweepReport> {
  const { rows } = await deps.pool.query<{ ref: string; account: string }>(
    `SELECT payout_ref AS ref, stripe_account_id AS account FROM merchant_payouts
     WHERE status IN ('pending','in_transit') AND COALESCE(arrival_on, created_at::date) < $1::timestamptz::date AND updated_at < $1::timestamptz - interval '20 hours' ORDER BY updated_at LIMIT 100`, [deps.clock.now()]);
  const report = { checked: rows.length, changed: 0, failed: 0 };
  for (const r of rows) {
    try { if (await refreshPayout(deps, r.ref, r.account)) report.changed++; } catch (error) {
      deps.logger.warn("payouts.recheck_failed", { payout_ref: r.ref, kind: asProviderError(error)?.kind ?? "ERROR" });
      report.failed++;
    }
    // Looked at, whatever came of it: one that can never be read goes to the end of the line instead of blocking the others.
    await deps.pool.query("UPDATE merchant_payouts SET updated_at = $3 WHERE stripe_account_id = $1 AND payout_ref = $2 AND updated_at < $3", [r.account, r.ref, deps.clock.now()]);
  }
  return report;
}
