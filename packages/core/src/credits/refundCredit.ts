// Refunds and lost disputes of an order that had a credit or repaid a debt (EC-254, EC-265). Runs when the money really went
// back. Our debt shrinks by the same share; the credit returns once in its life, and only for a full refund.
import { borneByRestaurant, owedUndone, type CourierBilledTo, type RefundResponsibility } from "@maple/domain";
import type { PoolClient } from "pg";
import { addCreditEntry, addStoreEntry, lockCreditAccount } from "./entries.ts";
import type { CreditTrouble } from "./settleCredit.ts";

export interface RefundedOrder { readonly orderId: string; readonly storeId: string; readonly now: Date }

interface Row { checkout_id: string; user_id: string; status: string; spent: number; owed: number; again: boolean; active: boolean; captured: string; refunded: string; billed_to: CourierBilledTo }

async function lockSpent(tx: PoolClient, orderId: string): Promise<Row | null> {
  const { rows } = await tx.query<Row>(
    `SELECT c.checkout_id, c.user_id, c.status, c.spent_cents AS spent, c.owed_cents AS owed, c.returned_from IS NOT NULL AS again, (u.status = 'ACTIVE' AND NOT EXISTS (SELECT 1 FROM credit_accounts a WHERE a.user_id = u.id AND a.earning_stopped_at IS NOT NULL)) AS active,
       p.amount_captured_cents AS captured, p.amount_refunded_cents AS refunded, COALESCE(q.body->'delivery'->>'billed_to', 'PLATFORM') AS billed_to
     FROM order_credits c JOIN users u ON u.id = c.user_id JOIN payments p ON p.order_id = c.order_id JOIN orders o ON o.id = c.order_id JOIN quotes q ON q.id = o.quote_id
     WHERE c.order_id = $1 FOR UPDATE OF c`, [orderId]);
  return rows[0] ?? null;
}

/** Everything the customer got back at the restaurant's cost: refunds it pays for, and money the bank took back. */
async function returnedByRestaurant(tx: PoolClient, orderId: string, billedTo: CourierBilledTo): Promise<bigint> {
  const refunds = await tx.query<{ amount: string; responsibility: RefundResponsibility }>("SELECT amount_cents AS amount, responsibility FROM refunds WHERE order_id = $1 AND status = 'SUCCEEDED'", [orderId]);
  const lost = await tx.query<{ amount: string }>("SELECT COALESCE(sum(amount_cents), 0) AS amount FROM disputes WHERE order_id = $1 AND status = 'lost'", [orderId]);
  return refunds.rows.filter((r) => borneByRestaurant(r.responsibility, billedTo)).reduce((n, r) => n + BigInt(r.amount), BigInt(lost.rows[0]?.amount ?? 0));
}

async function shrinkDebt(tx: PoolClient, o: RefundedOrder, c: Row, cause: string): Promise<void> {
  const undone = await tx.query<{ cents: string }>("SELECT COALESCE(-sum(delta_cents), 0) AS cents FROM store_credit_entries WHERE order_id = $1 AND kind = 'OWED_UNDONE'", [o.orderId]);
  const cents = owedUndone({
    owedCents: BigInt(c.owed), capturedCents: BigInt(c.captured), returnedCents: await returnedByRestaurant(tx, o.orderId, c.billed_to), alreadyUndoneCents: BigInt(undone.rows[0]?.cents ?? 0),
  });
  await addStoreEntry(tx, { storeId: o.storeId, kind: "OWED_UNDONE", cents, orderId: o.orderId, key: `owed-undone:${cause}`, now: o.now });
}

const finish = (tx: PoolClient, c: Row, status: "RETURNED" | "ENDED", now: Date) =>
  tx.query("UPDATE order_credits SET status = $2, updated_at = $3 WHERE checkout_id = $1", [c.checkout_id, status, now]);

/** After a refund's row and the payment total were written, in the same transaction. `repaidUndoneCents` was fixed when it was created. */
export async function creditAfterRefund(tx: PoolClient, o: RefundedOrder, refund: { readonly id: string; readonly repaidUndoneCents: bigint }): Promise<CreditTrouble | null> {
  const c = await lockSpent(tx, o.orderId);
  if (c) await lockCreditAccount(tx, c.user_id); // person before store, everywhere, or a refund and a capture can deadlock
  await addStoreEntry(tx, { storeId: o.storeId, kind: "REPAID_UNDONE", cents: refund.repaidUndoneCents, orderId: o.orderId, key: `repaid-undone:${refund.id}`, now: o.now });
  if (!c || c.spent === 0) return null;
  await shrinkDebt(tx, o, c, refund.id);
  if (c.status !== "SPENT" || BigInt(c.refunded) < BigInt(c.captured)) return null;
  // `active`: a deleted account gets nothing, and neither does somebody whose credits were taken back: this one is theirs too (EC-267).
  if (c.again || !c.active) {
    await finish(tx, c, "ENDED", o.now);
    return c.again ? { type: "CREDIT_REPEAT", details: { credit_cents: c.spent } } : null;
  }
  await addCreditEntry(tx, { userId: c.user_id, kind: "RETURN", cents: c.spent, source: "ORDER", sourceId: c.checkout_id, key: `return:${o.orderId}`, now: o.now });
  await finish(tx, c, "RETURNED", o.now);
  return null;
}

/** The bank decided for the customer: they have their money, so the credit ends instead of coming back. */
export async function creditAfterDispute(tx: PoolClient, o: RefundedOrder, disputeId: string): Promise<void> {
  const c = await lockSpent(tx, o.orderId);
  if (!c || c.spent === 0) return;
  await shrinkDebt(tx, o, c, `dispute:${disputeId}`);
  if (c.status === "SPENT") await finish(tx, c, "ENDED", o.now);
}
