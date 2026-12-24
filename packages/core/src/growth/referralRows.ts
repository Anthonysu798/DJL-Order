// One invited friend from the link to the $5 (0058). Every change names the state it comes from, so two workers, a person in
// the console and an account deletion can't all act on the same one.
import type { PoolClient } from "pg";
import { giveBack } from "./budget.ts";
import type { Terms } from "./growthDeps.ts";

export type ReferralStatus = "JOINED" | "ORDERED" | "REVIEW" | "QUEUED" | "PAID" | "REFUSED" | "REVERSED";
export interface ReferralRow {
  readonly id: string; readonly inviter_id: string; readonly friend_id: string; readonly terms_id: string; readonly status: ReferralStatus; readonly order_id: string | null;
  /** YYYY-MM-DD */
  readonly budget_month: string | null; readonly flags: readonly string[];
}
export const REFERRAL_COLUMNS = "r.id, r.inviter_id, r.friend_id, r.terms_id, r.status, r.order_id, to_char(r.budget_month, 'YYYY-MM-DD') AS budget_month, r.flags";

/** Both people's share. */
export const costOf = (t: Pick<Terms, "referral_each_cents">): number => 2 * t.referral_each_cents;

export async function lockReferral(tx: PoolClient, id: string): Promise<ReferralRow | null> {
  return (await tx.query<ReferralRow>(`SELECT ${REFERRAL_COLUMNS} FROM referrals r WHERE r.id = $1 FOR UPDATE`, [id])).rows[0] ?? null;
}

export interface Refusal { readonly reason: string; readonly now: Date; readonly by?: string }

/** Ends an invitation that wasn't paid. Money set aside for it is free again for the same month. */
export async function refuseReferral(tx: PoolClient, r: ReferralRow, terms: Terms, why: Refusal): Promise<void> {
  if (r.budget_month) await giveBack(tx, r.budget_month, costOf(terms));
  await tx.query(
    `UPDATE referrals SET status = 'REFUSED', refuse_reason = $2, budget_month = NULL, decided_by = COALESCE($3, decided_by), decided_at = $4, version = version + 1 WHERE id = $1`,
    [r.id, why.reason, why.by ?? null, why.now]);
}
