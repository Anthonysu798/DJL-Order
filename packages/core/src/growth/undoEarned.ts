// An order that earned something and was refunded or disputed afterwards (every minute, also while earning is switched off): what
// wasn't paid is refused, what was paid is taken back, what was already used is covered by later credits (debt.ts), and both
// people stop earning until a person has looked (EC-267). An account deletion ends open invitations itself (0060); their money is freed here (EC-259).
import type { PoolClient } from "pg";
import { lockCreditAccount } from "../credits/index.ts";
import { inSystemTx, type SweepReport } from "../payments/index.ts";
import { giveBack } from "./budget.ts";
import { takeBack } from "./debt.ts";
import { MONEY_WENT_BACK, termsById, type GrowthJobDeps } from "./growthDeps.ts";
import { lockBoth } from "./payReferral.ts";
import { costOf, lockReferral, refuseReferral } from "./referralRows.ts";

const BATCH = 200;

const stopEarning = (tx: PoolClient, userId: string, reason: string, now: Date) =>
  tx.query("UPDATE credit_accounts SET earning_stopped_at = COALESCE(earning_stopped_at, $2), stop_reason = COALESCE(stop_reason, $3) WHERE user_id = $1", [userId, now, reason]);

async function undoReferral(tx: PoolClient, id: string, now: Date): Promise<void> {
  const r = await lockReferral(tx, id);
  if (!r) return;
  const terms = await termsById(tx, r.terms_id);
  if (r.status === "ORDERED" || r.status === "REVIEW" || r.status === "QUEUED") return refuseReferral(tx, r, terms, { reason: "REFUNDED", now });
  if (r.status !== "PAID") return;
  await lockBoth(tx, r);
  await tx.query("UPDATE referrals SET status = 'REVERSED', refuse_reason = 'REFUNDED', version = version + 1 WHERE id = $1", [r.id]);
  for (const person of [r.inviter_id, r.friend_id].sort()) { await stopEarning(tx, person, "ORDER_REFUNDED", now); await takeBack(tx, person, now); }
}

async function undoStamp(tx: PoolClient, orderId: string, now: Date): Promise<void> {
  const s = (await tx.query<{ user_id: string; status: string; reward_id: string | null }>("SELECT user_id, status, reward_id FROM reward_stamps WHERE order_id = $1", [orderId])).rows[0];
  if (!s || s.status === "VOID") return;
  await lockCreditAccount(tx, s.user_id);
  const w = s.reward_id ? (await tx.query<{ id: string; status: string }>("SELECT id, status FROM rewards WHERE id = $1 FOR UPDATE", [s.reward_id])).rows[0] : undefined;
  // Not paid yet: the other nine go back on the card, and the reward without its stamps is never paid (budget.LIVE_REWARD).
  if (w?.status === "QUEUED") await tx.query("UPDATE reward_stamps SET status = 'COUNTED', reward_id = NULL WHERE reward_id = $1", [w.id]);
  await tx.query("UPDATE reward_stamps SET status = 'VOID', reward_id = NULL WHERE order_id = $1", [orderId]);
  if (w?.status === "PAID") { await stopEarning(tx, s.user_id, "ORDER_REFUNDED", now); await takeBack(tx, s.user_id, now); }
}

/** 0060 refuses a deleted person's open invitations without touching the budget. */
async function freeErased(tx: PoolClient): Promise<number> {
  const { rows } = await tx.query<{ id: string; month: string; each: number }>(
    `SELECT r.id, to_char(r.budget_month, 'YYYY-MM-DD') AS month, t.referral_each_cents AS each FROM referrals r JOIN growth_terms t ON t.id = r.terms_id
     WHERE r.status = 'REFUSED' AND r.budget_month IS NOT NULL ORDER BY r.id LIMIT $1 FOR UPDATE OF r SKIP LOCKED`, [BATCH]);
  for (const r of rows) {
    await giveBack(tx, r.month, costOf({ referral_each_cents: r.each }));
    await tx.query("UPDATE referrals SET budget_month = NULL, version = version + 1 WHERE id = $1", [r.id]);
  }
  return rows.length;
}

export async function undoEarned(deps: GrowthJobDeps): Promise<SweepReport> {
  const now = deps.clock.now();
  const freed = await inSystemTx(deps.pool, freeErased);
  const referrals = await deps.pool.query<{ id: string }>(
    `SELECT r.id FROM referrals r JOIN orders o ON o.id = r.order_id WHERE r.status IN ('ORDERED','REVIEW','QUEUED','PAID') AND ${MONEY_WENT_BACK} LIMIT $1`, [BATCH]);
  const stamps = await deps.pool.query<{ id: string }>(`SELECT o.id FROM reward_stamps s JOIN orders o ON o.id = s.order_id WHERE s.status <> 'VOID' AND ${MONEY_WENT_BACK} LIMIT $1`, [BATCH]);
  let failed = 0;
  const each = async (id: string, work: (tx: PoolClient) => Promise<void>) => {
    try { await inSystemTx(deps.pool, work); } catch (error) { failed++; deps.logger.error("growth.undo_failed", { id, err: error }); }
  };
  for (const r of referrals.rows) await each(r.id, (tx) => undoReferral(tx, r.id, now));
  for (const s of stamps.rows) await each(s.id, (tx) => undoStamp(tx, s.id, now));
  const again = await deps.pool.query<{ id: string }>("SELECT user_id AS id FROM credit_accounts WHERE debt_cents > 0 AND available_cents > 0 LIMIT $1", [BATCH]);
  for (const a of again.rows) await each(a.id, (tx) => takeBack(tx, a.id, now));
  const found = freed + referrals.rows.length + stamps.rows.length;
  return { checked: found, changed: found - failed, failed };
}
