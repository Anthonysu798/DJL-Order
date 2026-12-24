// Paying a restaurant back (M11 §4.3): we take a smaller fee from its next orders. Decided once per order, right before the
// worker asks for the money, so no tablet ever touches these books. The REPAID row is the decision: a retry reads it
// back and sends the provider the same fee under the same key.
import { repayFromFee, toJsonCents } from "@maple/domain";
import type { PoolClient } from "pg";
import { addStoreEntry, lockStoreDebt } from "./entries.ts";

export interface FeeToCharge { readonly orderId: string; readonly storeId: string; /** Our fee before a repayment. */ readonly feeCents: bigint; readonly now: Date }

const keyOf = (orderId: string) => `repaid:${orderId}`;

/** An e-Transfer that was sent and waits for the second person isn't paid back through fees as well. */
async function onItsWay(tx: PoolClient, storeId: string): Promise<bigint> {
  const { rows } = await tx.query<{ cents: string }>("SELECT COALESCE(sum(amount_cents), 0) AS cents FROM growth_proposals WHERE store_id = $1 AND kind = 'PAID_OUT' AND status = 'PENDING'", [storeId]);
  return BigInt(rows[0]?.cents ?? 0);
}

/** The caller holds the order and its payment. */
export async function chargedFee(tx: PoolClient, o: FeeToCharge): Promise<{ feeCents: number; repaidCents: number }> {
  const owedCents = await lockStoreDebt(tx, o.storeId) - await onItsWay(tx, o.storeId);
  const before = await tx.query<{ delta: string }>("SELECT delta_cents AS delta FROM store_credit_entries WHERE effect_key = $1", [keyOf(o.orderId)]);
  const repaid = before.rows[0] ? -BigInt(before.rows[0].delta) : repayFromFee({ owedCents, feeCents: o.feeCents });
  if (!before.rows[0]) await addStoreEntry(tx, { storeId: o.storeId, kind: "REPAID", cents: repaid, orderId: o.orderId, key: keyOf(o.orderId), now: o.now });
  return { feeCents: toJsonCents(o.feeCents - repaid), repaidCents: toJsonCents(repaid) };
}

/** What this order's fee has repaid so far, less what was put back. */
export async function repaidNet(tx: PoolClient, orderId: string): Promise<bigint> {
  const { rows } = await tx.query<{ net: string }>(
    "SELECT COALESCE(-sum(delta_cents), 0) AS net FROM store_credit_entries WHERE order_id = $1 AND kind IN ('REPAID', 'REPAID_UNDONE')", [orderId]);
  return BigInt(rows[0]?.net ?? 0);
}
