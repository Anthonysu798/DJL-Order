// What the end of a payment means for its credit (EC-252, EC-266). Money first: a credit is spent, and the restaurant is
// owed, only once the card is really charged; anything else gives the credit back and undoes the repayment.
import { feeBeforeCredit, splitCredit, toJsonCents } from "@maple/domain";
import type { PoolClient } from "pg";
import { addCreditEntry, addStoreEntry, lockCreditAccount } from "./entries.ts";
import { repaidNet } from "./repayStore.ts";

/** Whether exactly this credit is set aside for the checkout. Without it a payment never becomes an order: nobody would pay the rest. */
export async function creditIsHeld(tx: PoolClient, checkoutId: string, creditCents: number | undefined): Promise<boolean> {
  if (!creditCents) return true;
  const { rows } = await tx.query<{ reserved: number }>("SELECT reserved_cents AS reserved FROM order_credits WHERE checkout_id = $1 AND status = 'RESERVED' AND order_id IS NULL FOR UPDATE", [checkoutId]);
  return rows[0]?.reserved === creditCents;
}

/** The order exists: its credit no longer goes back by itself when the checkout moves on. */
export async function attachCredit(tx: PoolClient, checkoutId: string, orderId: string, now: Date): Promise<void> {
  await tx.query("UPDATE order_credits SET order_id = $2, updated_at = $3 WHERE checkout_id = $1 AND status = 'RESERVED' AND order_id IS NULL", [checkoutId, orderId, now]);
}

/** Something a person has to look at. The caller opens the staff case. */
export interface CreditTrouble { readonly type: "CREDIT_MISMATCH" | "CREDIT_REPEAT"; readonly details: Record<string, unknown> }

export interface SettledPayment {
  readonly orderId: string; readonly storeId: string; readonly to: "CAPTURED" | "VOIDED" | "CAPTURE_FAILED";
  /** What the fee sent with the capture had been lowered by; 0 when nothing was captured. */
  readonly repaidCents: bigint;
  readonly now: Date;
}

interface CreditRow {
  checkout_id: string; user_id: string; status: string; reserved: number; credit: number; total: string; fee: number; quoted: number; owed: number;
}

async function lockCredit(tx: PoolClient, orderId: string): Promise<CreditRow | null> {
  const { rows } = await tx.query<CreditRow>(
    `SELECT c.checkout_id, c.user_id, c.status, c.reserved_cents AS reserved, o.credit_cents AS credit, o.total_cents AS total, q.application_fee_cents::int AS fee,
       q.credit_cents AS quoted, COALESCE((q.body->>'credit_owed_cents')::int, 0) AS owed
     FROM order_credits c JOIN orders o ON o.id = c.order_id JOIN quotes q ON q.id = o.quote_id WHERE c.order_id = $1 FOR UPDATE OF c`, [orderId]);
  return rows[0] ?? null;
}

async function spend(tx: PoolClient, p: SettledPayment, c: CreditRow): Promise<CreditTrouble | null> {
  const entry = { userId: c.user_id, source: "ORDER", sourceId: c.checkout_id, now: p.now } as const;
  let short = 0;
  if (c.status === "RELEASED") {
    // The charge was called failed and the credit given back; now the provider says it went through. Take it again.
    const take = Math.min(await lockCreditAccount(tx, c.user_id), c.credit);
    short = c.credit - take;
    await addCreditEntry(tx, { ...entry, kind: "RESERVE", cents: take, key: `reserve-again:${p.orderId}` });
    await addCreditEntry(tx, { ...entry, kind: "SPEND", cents: take, key: `spend:${p.orderId}` });
  } else {
    await addCreditEntry(tx, { ...entry, kind: "SPEND", cents: c.credit, key: `spend:${p.orderId}` });
    await addCreditEntry(tx, { ...entry, kind: "RELEASE", cents: c.reserved - c.credit, key: `release:${c.checkout_id}:rest` }); // EC-253
  }
  if (c.credit === 0) {
    await tx.query("UPDATE order_credits SET status = 'RELEASED', updated_at = $2 WHERE checkout_id = $1", [c.checkout_id, p.now]);
    return null;
  }
  const { owedCents } = splitCredit({
    fullTotalCents: BigInt(c.total) + BigInt(c.credit), creditCents: BigInt(c.credit),
    fullFeeCents: feeBeforeCredit({ feeCents: BigInt(c.fee), creditCents: BigInt(c.quoted), owedCents: BigInt(c.owed) }),
  });
  await tx.query("UPDATE order_credits SET status = 'SPENT', spent_cents = $2, owed_cents = $3, updated_at = $4 WHERE checkout_id = $1", [c.checkout_id, c.credit, toJsonCents(owedCents), p.now]);
  await addStoreEntry(tx, { storeId: p.storeId, kind: "OWED", cents: owedCents, orderId: p.orderId, key: `owed:${p.orderId}`, now: p.now });
  return short > 0 ? { type: "CREDIT_MISMATCH", details: { what: "SPENT_AFTER_RELEASE", short_cents: short } } : null;
}

/** Caller holds the order and its payment, and calls this in the transaction that writes the outcome. */
export async function settleCredit(tx: PoolClient, p: SettledPayment): Promise<CreditTrouble | null> {
  const c = await lockCredit(tx, p.orderId);
  const repaid = await repaidNet(tx, p.orderId);
  if (p.to !== "CAPTURED") {
    if (c?.status === "RESERVED") {
      await addCreditEntry(tx, { userId: c.user_id, kind: "RELEASE", cents: c.reserved, source: "ORDER", sourceId: c.checkout_id, key: `release:${c.checkout_id}:order`, now: p.now });
      await tx.query("UPDATE order_credits SET status = 'RELEASED', updated_at = $2 WHERE checkout_id = $1", [c.checkout_id, p.now]);
    }
    await addStoreEntry(tx, { storeId: p.storeId, kind: "REPAID_UNDONE", cents: repaid, orderId: p.orderId, key: `repaid-undone:${p.orderId}:payment`, now: p.now });
    return null;
  }
  const trouble = c && (c.status === "RESERVED" || c.status === "RELEASED") ? await spend(tx, p, c) : null;
  // Called failed first, charged after all: the smaller fee did reach the restaurant.
  await addStoreEntry(tx, { storeId: p.storeId, kind: "REPAID", cents: p.repaidCents - repaid, orderId: p.orderId, key: `repaid-again:${p.orderId}`, now: p.now });
  return trouble;
}

