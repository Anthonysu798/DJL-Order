// Shared reads for fee changes. Money is cents: bigint in rules, a whole number on the wire.
import { feeChangeNeedsNotice, type FeeTerms } from "@maple/domain";
import type { PoolClient } from "pg";

export interface ProposalDbRow {
  id: string; store_id: string | null; payer: FeeTerms["payer"]; amount_cents: string; effective_from: Date; effective_to: Date | null; reason: string;
  status: "PENDING" | "APPROVED" | "REJECTED"; proposed_by: string; merchant_notified_at: Date | null; created_at: Date;
}
export interface PolicyDbRow { id: string; payer: FeeTerms["payer"]; amount_cents: string; effective_from: Date; effective_to: Date | null; merchant_notified_at: Date | null }

export const termsOf = (r: { payer: FeeTerms["payer"]; amount_cents: string }): FeeTerms => ({ payer: r.payer, amountCents: BigInt(r.amount_cents) });

/** What customers of this store (or of a store without own terms) are charged at that moment. */
export async function policyAt(tx: PoolClient, storeId: string | null, at: Date): Promise<PolicyDbRow | null> {
  const { rows } = await tx.query<PolicyDbRow>(
    `SELECT id, payer, amount_cents, effective_from, effective_to, merchant_notified_at FROM fee_policies
      WHERE (store_id = $1 OR store_id IS NULL) AND effective_from <= $2 AND (effective_to IS NULL OR effective_to > $2)
      ORDER BY store_id NULLS LAST LIMIT 1`, [storeId, at]);
  return rows[0] ?? null;
}

export async function needsNotice(tx: PoolClient, p: Pick<ProposalDbRow, "store_id" | "payer" | "amount_cents" | "effective_from">): Promise<boolean> {
  if (!p.store_id && (await affectedStores(tx, p)).length === 0) return false; // only future stores get it, and they agree to it when they sign
  const now = await policyAt(tx, p.store_id, p.effective_from);
  return feeChangeNeedsNotice(now ? termsOf(now) : null, termsOf(p));
}

/** Stores the change reaches: the one named, or every open store without its own terms at that moment. */
export async function affectedStores(tx: PoolClient, p: Pick<ProposalDbRow, "store_id" | "effective_from">): Promise<string[]> {
  if (p.store_id) return [p.store_id];
  const { rows } = await tx.query<{ id: string }>(
    `SELECT s.id FROM stores s WHERE s.status NOT IN ('DRAFT', 'RETIRED') AND NOT EXISTS (
       SELECT 1 FROM fee_policies f WHERE f.store_id = s.id AND f.effective_from <= $1 AND (f.effective_to IS NULL OR f.effective_to > $1)) ORDER BY s.id`, [p.effective_from]);
  return rows.map((r) => r.id);
}
