// The $5 for both, in one transaction or not at all (M11 §4.4). Asked again at this moment: the order is still kept and paid,
// both people are still here and may earn, and the money is set aside.
import type { PoolClient } from "pg";
import { addCreditEntry, ensureCreditAccount, lockCreditAccount } from "../credits/index.ts";
import { takeBack } from "./debt.ts";
import { MONEY_WENT_BACK, termsById } from "./growthDeps.ts";
import { refuseReferral, type ReferralRow } from "./referralRows.ts";

interface Now { money_back: boolean; kept: boolean; active: boolean; stopped: boolean }

/** Every path takes the two accounts in the same order, or two referrals between the same people could deadlock. */
export async function lockBoth(tx: PoolClient, r: Pick<ReferralRow, "inviter_id" | "friend_id">): Promise<void> {
  for (const id of [r.inviter_id, r.friend_id].sort()) { await ensureCreditAccount(tx, id); await lockCreditAccount(tx, id); }
}

/** Why this one can't be paid any more, or null. */
export async function blockedNow(tx: PoolClient, r: ReferralRow): Promise<string | null> {
  const { rows } = await tx.query<Now>(
    `SELECT ${MONEY_WENT_BACK} AS money_back, o.fulfillment_status = 'COMPLETED' AS kept,
       (SELECT count(*) = 2 FROM users u WHERE u.id IN ($2, $3) AND u.status = 'ACTIVE') AS active,
       EXISTS (SELECT 1 FROM credit_accounts a WHERE a.user_id IN ($2, $3) AND a.earning_stopped_at IS NOT NULL) AS stopped
     FROM orders o WHERE o.id = $1`, [r.order_id, r.inviter_id, r.friend_id]);
  const s = rows[0];
  if (!s || s.money_back || !s.kept) return "REFUNDED";
  return !s.active ? "ACCOUNT_ENDED" : s.stopped ? "EARNING_STOPPED" : null;
}

/** The caller holds the referral and has checked its state, its week and the switch. False: it was refused instead. */
export async function payReferral(tx: PoolClient, r: ReferralRow, now: Date, by: string | null): Promise<boolean> {
  const terms = await termsById(tx, r.terms_id);
  if (!r.budget_month) throw new Error("a referral without money set aside");
  await lockBoth(tx, r);
  const blocked = await blockedNow(tx, r);
  if (blocked) {
    await refuseReferral(tx, r, terms, { reason: blocked, now, ...(by ? { by } : {}) });
    return false;
  }
  const cents = terms.referral_each_cents;
  await addCreditEntry(tx, { userId: r.inviter_id, kind: "EARN", cents, source: "REFERRAL_INVITER", sourceId: r.id, key: `referral:${r.id}:inviter`, now });
  await addCreditEntry(tx, { userId: r.friend_id, kind: "EARN", cents, source: "REFERRAL_FRIEND", sourceId: r.id, key: `referral:${r.id}:friend`, now });
  for (const person of [r.inviter_id, r.friend_id].sort()) await takeBack(tx, person, now); // an earlier one they still owe comes first (EC-267)
  await tx.query("UPDATE referrals SET status = 'PAID', paid_at = $2, decided_by = $3, decided_at = CASE WHEN $3::uuid IS NULL THEN decided_at ELSE $2 END, version = version + 1 WHERE id = $1", [r.id, now, by]);
  return true;
}
