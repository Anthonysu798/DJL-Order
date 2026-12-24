// The month's money for referrals and rewards together (M11 §4.5). Set aside when it is earned, so what somebody was promised
// is still there a week later (EC-258). The table itself refuses to go over its limit.
import { budgetMonth } from "@maple/domain";
import type { PoolClient } from "pg";
import type { Terms } from "./growthDeps.ts";

/** The month it was taken from, or null when this month has no room left. */
export async function setAside(tx: PoolClient, terms: Pick<Terms, "monthly_budget_cents">, cents: number, now: Date): Promise<string | null> {
  const month = budgetMonth(now);
  await tx.query("INSERT INTO growth_budget_months (month, limit_cents) VALUES ($1::date, $2) ON CONFLICT (month) DO NOTHING", [month, terms.monthly_budget_cents]);
  const took = await tx.query("UPDATE growth_budget_months SET used_cents = used_cents + $2 WHERE month = $1::date AND used_cents + $2 <= limit_cents", [month, cents]);
  return took.rowCount === 1 ? month : null;
}

export async function giveBack(tx: PoolClient, month: string, cents: number): Promise<void> {
  await tx.query("UPDATE growth_budget_months SET used_cents = used_cents - $2 WHERE month = $1::date", [month, cents]);
}

/** SQL: a reward that still has all the stamps it was made from, and whose person is still here and may earn. */
export const LIVE_REWARD = `w.status = 'QUEUED' AND EXISTS (SELECT 1 FROM users u WHERE u.id = w.user_id AND u.status = 'ACTIVE')
  AND NOT EXISTS (SELECT 1 FROM credit_accounts a WHERE a.user_id = w.user_id AND a.earning_stopped_at IS NOT NULL)
  AND (SELECT count(*) FROM reward_stamps s WHERE s.reward_id = w.id) = (SELECT t.reward_orders FROM growth_terms t WHERE t.id = w.terms_id)`;

/** Somebody is already waiting for the next month's money: new ones stand behind them. */
export async function somebodyWaits(tx: PoolClient): Promise<boolean> {
  const { rows } = await tx.query<{ yes: boolean }>(`SELECT EXISTS (SELECT 1 FROM referrals WHERE status = 'QUEUED') OR EXISTS (SELECT 1 FROM rewards w WHERE ${LIVE_REWARD}) AS yes`);
  return rows[0]?.yes ?? false;
}
