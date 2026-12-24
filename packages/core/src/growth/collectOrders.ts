// Looks at finished orders (every minute): a friend's first one, and the stamp each kept order earns (M11 §4.4, §4.5). A sweep
// rather than a hook in every place that can finish an order; each order is counted once by the tables' own keys. One
// transaction per order, so one that fails never holds up the others.
import { BUDGET_ZONE, holdEnds, judgeReferral, localParts, provenHandover, type HandoverProof } from "@maple/domain";
import type { PoolClient } from "pg";
import { ensureCreditAccount, lockCreditAccount } from "../credits/index.ts";
import { inSystemTx, type SweepReport } from "../payments/index.ts";
import { setAside, somebodyWaits } from "./budget.ts";
import { currentTerms, earningOn, HANDOVER, MONEY_WENT_BACK, termsById, worksThere, type GrowthJobDeps } from "./growthDeps.ts";
import { costOf, lockReferral, refuseReferral } from "./referralRows.ts";

const BATCH = 200;
const DAY_MS = 86_400_000;
/** A stamp is given within days of the order; older ones without a stamp didn't earn one. */
const STAMP_WINDOW_MS = 3 * DAY_MS;

interface FirstOrder {
  order_id: string; store_id: string; food: string; completed_at: Date; proof: HandoverProof; money_back: boolean; works_there: boolean; first: boolean; phone_hash: Buffer | null; phone_owner: string | null;
  stopped: boolean; paid_month: number; paid_ever: number; same_address: boolean; others_at_store: number; card: boolean;
}

/** Everything the rules ask about, read at one moment. $1 the referral, $2 the order, $3 the start of this month, $4 30 days ago. */
async function factsOf(tx: PoolClient, referralId: string, orderId: string, now: Date): Promise<FirstOrder | null> {
  const month = `${localParts(now, BUDGET_ZONE).date.slice(0, 7)}-01`;
  const { rows } = await tx.query<FirstOrder>(
    `SELECT o.id AS order_id, o.store_id, (o.subtotal_cents - o.discount_cents)::text AS food, o.completed_at, ${HANDOVER} AS proof, ${MONEY_WENT_BACK} AS money_back,
       ${worksThere("r.inviter_id")} OR ${worksThere("r.friend_id")} AS works_there,
       NOT EXISTS (SELECT 1 FROM orders b WHERE b.user_id = r.friend_id AND b.id <> o.id AND b.fulfillment_status = 'COMPLETED' AND b.completed_at < o.completed_at) AS first,
       u.phone_hash, (SELECT g.user_id FROM growth_identities g WHERE g.kind = 'PHONE' AND g.hash = u.phone_hash) AS phone_owner,
       EXISTS (SELECT 1 FROM credit_accounts a WHERE a.user_id IN (r.inviter_id, r.friend_id) AND a.earning_stopped_at IS NOT NULL) AS stopped,
       (SELECT count(*)::int FROM referrals p WHERE p.inviter_id = r.inviter_id AND (p.status IN ('ORDERED','REVIEW','QUEUED')
          OR (p.status = 'PAID' AND p.paid_at AT TIME ZONE '${BUDGET_ZONE}' >= $3::date))) AS paid_month,
       (SELECT count(*)::int FROM referrals p WHERE p.inviter_id = r.inviter_id AND p.status IN ('ORDERED','REVIEW','QUEUED','PAID')) AS paid_ever,
       EXISTS (SELECT 1 FROM delivery_quotes mine JOIN quotes q ON q.delivery_quote_id = mine.id JOIN delivery_quotes theirs ON theirs.address_hash = mine.address_hash
         JOIN carts k ON k.id = theirs.cart_id AND k.user_id = r.inviter_id WHERE q.id = o.quote_id AND mine.address_hash IS NOT NULL) AS same_address,
       (SELECT count(*)::int FROM referrals p JOIN orders x ON x.id = p.order_id WHERE x.store_id = o.store_id AND p.id <> r.id AND x.completed_at > $4) AS others_at_store,
       EXISTS (SELECT 1 FROM growth_identities g WHERE g.kind = 'CARD' AND g.user_id = r.friend_id) AS card
     FROM referrals r JOIN users u ON u.id = r.friend_id JOIN orders o ON o.id = $2 WHERE r.id = $1`, [referralId, orderId, month, new Date(now.getTime() - 30 * DAY_MS)]);
  return rows[0] ?? null;
}

/** EC-255 to EC-258. The money for both is set aside now; when the month is used up they wait for the next one. */
async function firstOrder(deps: GrowthJobDeps, referralId: string, orderId: string): Promise<void> {
  const now = deps.clock.now();
  await inSystemTx(deps.pool, async (tx) => {
    const r = await lockReferral(tx, referralId);
    if (!r || r.status !== "JOINED") return;
    // One inviter's friends are counted one after the other, or two at once could both be the last one allowed.
    await ensureCreditAccount(tx, r.inviter_id);
    await lockCreditAccount(tx, r.inviter_id);
    const terms = await termsById(tx, r.terms_id);
    const f = await factsOf(tx, r.id, orderId, now);
    if (!f) return;
    if (f.money_back) return refuseReferral(tx, r, terms, { reason: "REFUNDED", now });
    const verdict = judgeReferral({
      phoneConfirmed: f.phone_hash !== null, foodCents: BigInt(f.food), minFoodCents: BigInt(terms.referral_min_food_cents), firstOrder: f.first,
      identityOf: f.phone_owner === null || f.phone_owner === r.friend_id ? "NEW" : f.phone_owner === r.inviter_id ? "INVITER" : "SOMEBODY",
      worksThere: f.works_there, eitherStopped: f.stopped, paidThisMonth: f.paid_month, perMonthMax: terms.per_month_max, paidEver: f.paid_ever, lifetimeMax: terms.lifetime_max,
      proof: f.proof, sameAddress: f.same_address, othersAtStore: f.others_at_store, cardCompared: f.card,
    });
    if (!verdict.ok) return refuseReferral(tx, r, terms, { reason: verdict.reason, now });
    const month = await somebodyWaits(tx) ? null : await setAside(tx, terms, costOf(terms), now);
    await tx.query(
      "UPDATE referrals SET status = $2, order_id = $3, budget_month = $4::date, pay_after = $5, flags = $6, version = version + 1 WHERE id = $1",
      [r.id, month ? "ORDERED" : "QUEUED", orderId, month, holdEnds(f.completed_at, terms.hold_days), [...new Set([...r.flags, ...verdict.flags])]]);
  });
}

interface Stampable { id: string; user_id: string; store_id: string; food: string; placed_at: Date; completed_at: Date; proof: HandoverProof; open_terms: string | null }

/** Only orders that can still earn a stamp; the few that can't are filtered here so they don't come back every minute. */
async function stampable(deps: GrowthJobDeps, now: Date): Promise<Stampable[]> {
  const { rows } = await deps.pool.query<Stampable>(
    `SELECT o.id, o.user_id, o.store_id, (o.subtotal_cents - o.discount_cents)::text AS food, o.placed_at, o.completed_at, ${HANDOVER} AS proof,
       (SELECT s.terms_id FROM reward_stamps s WHERE s.user_id = o.user_id AND s.status IN ('WAITING','COUNTED') ORDER BY s.counts_at LIMIT 1) AS open_terms
     FROM orders o JOIN users u ON u.id = o.user_id AND u.status = 'ACTIVE' JOIN stores st ON st.id = o.store_id AND NOT st.review_only LEFT JOIN credit_accounts a ON a.user_id = o.user_id
     WHERE o.fulfillment_status = 'COMPLETED' AND o.payment_status = 'CAPTURED' AND o.completed_at > $1 AND (o.livemode OR $2) AND a.earning_stopped_at IS NULL
       AND o.subtotal_cents - o.discount_cents >= (SELECT min(reward_min_food_cents) FROM growth_terms) AND NOT ${MONEY_WENT_BACK} AND NOT ${worksThere("o.user_id")} AND ${HANDOVER} IN ('CODE','DELIVERED')
       AND NOT EXISTS (SELECT 1 FROM reward_stamps s WHERE s.order_id = o.id OR (s.user_id = o.user_id AND s.day = (o.placed_at AT TIME ZONE '${BUDGET_ZONE}')::date))
     ORDER BY o.completed_at LIMIT $3`, [new Date(now.getTime() - STAMP_WINDOW_MS), deps.testOrders, BATCH]);
  return rows;
}

const ASK_AGAIN_MAX = 5;
/** An order whose phone, email and card weren't compared yet can't count (EC-255). The comparison only reads and writes down hashes, so
 *  one that gave up is asked again: after ten minutes at first, then ever more rarely as the order gets older, and a few at a time, because
 *  captures and refunds wait in the same queue. */
const COMPARED = "EXISTS (SELECT 1 FROM outbox ob WHERE ob.effect_key = 'growth-order:' || o.id AND ob.status = 'DONE')";
const askAgain = (deps: GrowthJobDeps, now: Date) => deps.pool.query(
  `UPDATE outbox SET status = 'PENDING', attempts = 0, available_at = $1, last_error = NULL WHERE id IN (
     SELECT ob.id FROM outbox ob JOIN orders o ON o.id = ob.aggregate_id WHERE ob.topic = 'growth.order_placed' AND ob.status IN ('DEAD','UNKNOWN')
        AND ob.available_at < $1::timestamptz - GREATEST(interval '10 minutes', ($1::timestamptz - o.placed_at) / 4) ORDER BY ob.available_at LIMIT $2 FOR UPDATE OF ob SKIP LOCKED)`,
  [now, ASK_AGAIN_MAX]);

async function stamp(deps: GrowthJobDeps, o: Stampable): Promise<boolean> {
  if (!provenHandover(o.proof)) return false;
  return inSystemTx(deps.pool, async (tx) => {
    const terms = o.open_terms ? await termsById(tx, o.open_terms) : await currentTerms(tx, deps.clock.now()); // a card keeps the deal it was started under
    if (terms.reward_cents === 0 || Number(o.food) < terms.reward_min_food_cents) return false;
    await ensureCreditAccount(tx, o.user_id);
    const added = await tx.query(
      `INSERT INTO reward_stamps (order_id, user_id, store_id, terms_id, day, counts_at) VALUES ($1, $2, $3, $4, $5::date, $6) ON CONFLICT DO NOTHING`,
      [o.id, o.user_id, o.store_id, terms.id, localParts(o.placed_at, BUDGET_ZONE).date, holdEnds(o.completed_at, terms.hold_days)]);
    return added.rowCount === 1;
  });
}

export async function collectFinishedOrders(deps: GrowthJobDeps): Promise<SweepReport> {
  if (!(await inSystemTx(deps.pool, earningOn))) return { checked: 0, changed: 0, failed: 0 };
  const now = deps.clock.now();
  await askAgain(deps, now);
  const friends = await deps.pool.query<{ id: string; order_id: string }>(
    `SELECT r.id, o.id AS order_id FROM referrals r CROSS JOIN LATERAL (
       SELECT x.id, x.completed_at FROM orders x WHERE x.user_id = r.friend_id AND x.fulfillment_status = 'COMPLETED' AND x.payment_status = 'CAPTURED' AND (x.livemode OR $1)
       ORDER BY x.completed_at LIMIT 1) o WHERE r.status = 'JOINED' AND ${COMPARED} ORDER BY o.completed_at LIMIT $2`, [deps.testOrders, BATCH]);
  const report = { checked: 0, changed: 0, failed: 0 };
  const each = async (id: string, run: () => Promise<boolean>) => {
    report.checked++;
    try { if (await run()) report.changed++; } catch (error) { report.failed++; deps.logger.error("growth.order_failed", { order_id: id, err: error }); }
  };
  for (const f of friends.rows) await each(f.order_id, async () => { await firstOrder(deps, f.id, f.order_id); return true; });
  for (const o of await stampable(deps, now)) await each(o.id, () => stamp(deps, o));
  return report;
}
