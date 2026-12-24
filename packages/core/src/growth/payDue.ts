// What the week's wait is for (every five minutes): stamps start to count, ten of them become a reward, those waiting for a
// new month get their money first, and invitations whose week is over are paid or shown to a person (M11 §4.4, §4.5).
import type { PoolClient } from "pg";
import { uuidv7 } from "@maple/db";
import { addCreditEntry, lockCreditAccount } from "../credits/index.ts";
import { inSystemTx, type SweepReport } from "../payments/index.ts";
import { LIVE_REWARD, setAside, somebodyWaits } from "./budget.ts";
import { takeBack } from "./debt.ts";
import { currentTerms, earningOn, termsById, type GrowthJobDeps } from "./growthDeps.ts";
import { payReferral } from "./payReferral.ts";
import { costOf, lockReferral } from "./referralRows.ts";

const BATCH = 200;

interface RewardRow { id: string; user_id: string; amount_cents: number }

async function payReward(tx: PoolClient, w: RewardRow, month: string, now: Date): Promise<void> {
  await tx.query("UPDATE rewards SET status = 'PAID', budget_month = $2::date, paid_at = $3 WHERE id = $1", [w.id, month, now]);
  await addCreditEntry(tx, { userId: w.user_id, kind: "EARN", cents: w.amount_cents, source: "REWARD", sourceId: w.id, key: `reward:${w.id}`, now });
  await takeBack(tx, w.user_id, now);
}

/** Oldest first, and nobody overtakes: when the first one doesn't fit, everybody waits. True: somebody got money. */
async function fundNext(tx: PoolClient, now: Date): Promise<boolean> {
  const { rows } = await tx.query<{ kind: "REFERRAL" | "REWARD"; id: string }>(
    `SELECT 'REFERRAL' AS kind, id, pay_after AS at FROM referrals WHERE status = 'QUEUED' UNION ALL SELECT 'REWARD', w.id, w.created_at FROM rewards w WHERE ${LIVE_REWARD} ORDER BY at, id LIMIT 1`);
  const first = rows[0];
  if (!first) return false;
  const terms = await currentTerms(tx, now);
  if (first.kind === "REFERRAL") {
    const r = await lockReferral(tx, first.id);
    if (!r || r.status !== "QUEUED") return false;
    const month = await setAside(tx, terms, costOf(await termsById(tx, r.terms_id)), now);
    if (month) await tx.query("UPDATE referrals SET status = 'ORDERED', budget_month = $2::date, version = version + 1 WHERE id = $1", [r.id, month]);
    return month !== null;
  }
  // Person before reward, as everywhere: an order refunded at this moment takes the same two.
  const owner = (await tx.query<{ user_id: string }>("SELECT user_id FROM rewards WHERE id = $1", [first.id])).rows[0];
  if (owner) await lockCreditAccount(tx, owner.user_id);
  const w = (await tx.query<RewardRow>(`SELECT w.id, w.user_id, w.amount_cents FROM rewards w WHERE w.id = $1 AND ${LIVE_REWARD} FOR UPDATE`, [first.id])).rows[0];
  if (!w) return false;
  const month = await setAside(tx, terms, w.amount_cents, now);
  if (month) await payReward(tx, w, month, now);
  return month !== null;
}

/** Ten counted stamps of one deal become one reward. The person's account row keeps two workers from using a stamp twice. */
async function makeReward(tx: PoolClient, userId: string, termsId: string, now: Date): Promise<boolean> {
  await lockCreditAccount(tx, userId);
  const terms = await termsById(tx, termsId);
  const { rows } = await tx.query<{ order_id: string }>(
    `SELECT s.order_id FROM reward_stamps s JOIN credit_accounts a ON a.user_id = s.user_id AND a.earning_stopped_at IS NULL
     WHERE s.user_id = $1 AND s.terms_id = $2 AND s.status = 'COUNTED' ORDER BY s.counts_at, s.order_id LIMIT $3 FOR UPDATE OF s`, [userId, termsId, terms.reward_orders]);
  if (rows.length < terms.reward_orders) return false;
  const w: RewardRow = { id: uuidv7(now.getTime()), user_id: userId, amount_cents: terms.reward_cents };
  const month = await somebodyWaits(tx) ? null : await setAside(tx, await currentTerms(tx, now), w.amount_cents, now);
  await tx.query("INSERT INTO rewards (id, user_id, terms_id, amount_cents, status, created_at) VALUES ($1, $2, $3, $4, 'QUEUED', $5)", [w.id, userId, termsId, w.amount_cents, now]);
  await tx.query("UPDATE reward_stamps SET status = 'USED', reward_id = $2 WHERE order_id = ANY ($1::uuid[])", [rows.map((r) => r.order_id), w.id]);
  if (month) await payReward(tx, w, month, now);
  return true;
}

async function dueReferral(tx: PoolClient, id: string, now: Date): Promise<boolean> {
  const r = await lockReferral(tx, id);
  if (!r || r.status !== "ORDERED" || !r.budget_month) return false;
  const terms = await termsById(tx, r.terms_id);
  if (terms.review_every_referral || r.flags.length > 0) {
    await tx.query("UPDATE referrals SET status = 'REVIEW', version = version + 1 WHERE id = $1", [r.id]);
    return true;
  }
  await payReferral(tx, r, now, null);
  return true;
}

export async function payWhatIsDue(deps: GrowthJobDeps): Promise<SweepReport> {
  const now = deps.clock.now();
  if (!(await inSystemTx(deps.pool, earningOn))) return { checked: 0, changed: 0, failed: 0 };
  const report = { checked: 0, changed: 0, failed: 0 };
  const run = async (what: string, id: string, work: (tx: PoolClient) => Promise<boolean>): Promise<boolean> => {
    report.checked++;
    try {
      const done = await inSystemTx(deps.pool, work);
      if (done) report.changed++;
      return done;
    } catch (error) {
      report.failed++;
      deps.logger.error("growth.due_failed", { what, id, err: error });
      return false;
    }
  };
  await deps.pool.query("UPDATE reward_stamps SET status = 'COUNTED' WHERE status = 'WAITING' AND counts_at <= $1", [now]);
  for (let i = 0; i < BATCH; i++) if (!(await run("queue", "next", (tx) => fundNext(tx, now)))) break;
  const cards = await deps.pool.query<{ user_id: string; terms_id: string }>(
    `SELECT s.user_id, s.terms_id FROM reward_stamps s JOIN growth_terms t ON t.id = s.terms_id JOIN credit_accounts a ON a.user_id = s.user_id AND a.earning_stopped_at IS NULL
     WHERE s.status = 'COUNTED' GROUP BY s.user_id, s.terms_id, t.reward_orders HAVING count(*) >= t.reward_orders ORDER BY max(s.counts_at) LIMIT $1`, [BATCH]);
  for (const c of cards.rows) await run("reward", c.user_id, (tx) => makeReward(tx, c.user_id, c.terms_id, now));
  const due = await deps.pool.query<{ id: string }>("SELECT id FROM referrals WHERE status = 'ORDERED' AND pay_after <= $1 ORDER BY pay_after LIMIT $2", [now, BATCH]);
  for (const r of due.rows) await run("referral", r.id, (tx) => dueReferral(tx, r.id, now));
  return report;
}
