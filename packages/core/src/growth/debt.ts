// What a person has to give back of credits whose order was refunded or disputed (EC-267). What is there is taken; what was already
// used stays written down and is covered by the next credits, before they can be spent. Never by money: nobody is asked
// for any. The debt is worked out from the entries each time, so running this again changes nothing.
import type { PoolClient } from "pg";
import { addCreditEntry, lockCreditAccount } from "../credits/index.ts";

interface Undone { source: "REFERRAL_INVITER" | "REFERRAL_FRIEND" | "REWARD"; source_id: string; earned: number; back: number }

/** SQL: an earned credit (`e`) whose invitation was reversed, or whose reward lost one of its stamps. */
export const NO_LONGER_EARNED = `(EXISTS (SELECT 1 FROM referrals r WHERE r.id = e.source_id AND r.status = 'REVERSED')
  OR EXISTS (SELECT 1 FROM rewards w JOIN growth_terms t ON t.id = w.terms_id WHERE w.id = e.source_id AND (SELECT count(*) FROM reward_stamps s WHERE s.reward_id = w.id) < t.reward_orders))`;

/** In the transaction that changes what somebody earned, either way. */
export async function takeBack(tx: PoolClient, userId: string, now: Date): Promise<void> {
  let have = await lockCreditAccount(tx, userId);
  const { rows } = await tx.query<Undone>(
    `SELECT e.source, e.source_id, e.available_delta_cents AS earned,
       COALESCE((SELECT -sum(c.available_delta_cents) FROM credit_entries c WHERE c.user_id = e.user_id AND c.kind = 'CANCEL' AND c.source_id = e.source_id), 0)::int AS back
     FROM credit_entries e WHERE e.user_id = $1 AND e.kind = 'EARN' AND ${NO_LONGER_EARNED} ORDER BY e.id`, [userId]);
  let debt = 0;
  for (const d of rows) {
    const cents = Math.max(0, Math.min(have, d.earned - d.back));
    await addCreditEntry(tx, { userId, kind: "CANCEL", cents, source: d.source, sourceId: d.source_id, key: `back:${d.source_id}:${userId}:${d.back}`, now });
    have -= cents;
    debt += d.earned - d.back - cents;
  }
  await tx.query("UPDATE credit_accounts SET debt_cents = $2 WHERE user_id = $1 AND debt_cents <> $2", [userId, debt]);
}
