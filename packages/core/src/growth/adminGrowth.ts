// The staff page for credits (M11 §4.4, 09 §6.1): the offer and its budget, invitations waiting for a person, people whose
// earning was stopped, and what we owe restaurants. Every change needs a fresh proof of the person and is audited.
import { AppError, type AdminGrowth, type GrowthTerms } from "@maple/contracts";
import { budgetMonth, hasContactDetails } from "@maple/domain";
import { uuidv7 } from "@maple/db";
import type { PoolClient } from "pg";
import { capabilityEnabled } from "../access/index.ts";
import { allowRoles, assertNotOwnBusiness, assertRecentAdminAuth, writeAudit, type AdminActor, type AdminDeps } from "../admin/index.ts";
import { addStoreEntry, lockCreditAccount, lockStoreDebt } from "../credits/index.ts";
import { inSystemTx } from "../payments/index.ts";
import { maskEmail } from "../team/index.ts";
import { LIVE_REWARD } from "./budget.ts";
import { currentTerms, earningOn, termsById } from "./growthDeps.ts";
import { payReferral } from "./payReferral.ts";
import { lockReferral, refuseReferral } from "./referralRows.ts";

const READERS = ["SUPPORT", "OPS", "FINANCE", "ADMIN"] as const;
const masked = (email: string | null) => (email ? maskEmail(email) : null);

interface ReviewRow {
  id: string; version: number; flags: AdminGrowth["reviews"][number]["flags"]; joined_at: Date; pay_after: Date; order_id: string; short_code: string; store_name: string; food: number; completed_at: Date;
  i_email: string | null; i_since: Date; i_orders: number; i_paid: number; f_email: string | null; f_since: Date; f_orders: number;
}
const ORDERS_OF = (user: string) => `(SELECT count(*)::int FROM orders k WHERE k.user_id = ${user} AND k.fulfillment_status = 'COMPLETED')`;

async function readReviews(tx: PoolClient): Promise<AdminGrowth["reviews"]> {
  const { rows } = await tx.query<ReviewRow>(
    `SELECT r.id, r.version, r.flags, r.joined_at, r.pay_after, o.id AS order_id, o.short_code, s.name AS store_name, (o.subtotal_cents - o.discount_cents)::int AS food, o.completed_at,
       i.email AS i_email, i.created_at AS i_since, ${ORDERS_OF("i.id")} AS i_orders, (SELECT count(*)::int FROM referrals p WHERE p.inviter_id = i.id AND p.status = 'PAID') AS i_paid,
       f.email AS f_email, f.created_at AS f_since, ${ORDERS_OF("f.id")} AS f_orders
     FROM referrals r JOIN orders o ON o.id = r.order_id JOIN stores s ON s.id = o.store_id JOIN users i ON i.id = r.inviter_id JOIN users f ON f.id = r.friend_id
     WHERE r.status = 'REVIEW' ORDER BY r.pay_after, r.id LIMIT 100`);
  return rows.map((r) => ({
    referral_id: r.id, version: r.version, flags: r.flags, joined_at: r.joined_at.toISOString(), waiting_since: r.pay_after.toISOString(),
    inviter: { email_masked: masked(r.i_email), since: r.i_since.toISOString(), orders: r.i_orders, paid_friends: r.i_paid },
    friend: { email_masked: masked(r.f_email), since: r.f_since.toISOString(), orders: r.f_orders },
    order: { order_id: r.order_id, short_code: r.short_code, store_name: r.store_name, food_cents: r.food, completed_at: r.completed_at.toISOString() },
  }));
}

async function readStores(tx: PoolClient): Promise<AdminGrowth["stores"]> {
  const { rows } = await tx.query<{ id: string; name: string; owed: number; paid: Date | null; left: boolean }>(
    `SELECT s.id, s.name, a.owed_cents::int AS owed, s.status IN ('RETIRED') AS left, (SELECT max(e.created_at) FROM store_credit_entries e WHERE e.store_id = s.id AND e.kind = 'PAID_OUT') AS paid
     FROM store_credit_accounts a JOIN stores s ON s.id = a.store_id WHERE a.owed_cents <> 0 ORDER BY a.owed_cents DESC, s.name LIMIT 200`);
  return rows.map((r) => ({ store_id: r.id, store_name: r.name, owed_cents: r.owed, last_paid_at: r.paid?.toISOString() ?? null, left: r.left }));
}

async function view(tx: PoolClient, actor: AdminActor, now: Date): Promise<AdminGrowth> {
  const { id, ...terms } = await currentTerms(tx, now);
  const since = (await tx.query<{ at: Date }>("SELECT effective_from AS at FROM growth_terms WHERE id = $1", [id])).rows[0]?.at ?? now;
  const month = budgetMonth(now);
  const m = (await tx.query<{ limit_cents: number; used_cents: number }>("SELECT limit_cents, used_cents FROM growth_budget_months WHERE month = $1::date", [month])).rows[0];
  const sums = (await tx.query<{ available: number; held: number; waiting: number }>(
    `SELECT (SELECT COALESCE(sum(available_cents), 0) FROM credit_accounts)::int AS available, (SELECT COALESCE(sum(reserved_cents), 0) FROM credit_accounts)::int AS held,
       ((SELECT COALESCE(sum(2 * t.referral_each_cents), 0) FROM referrals r JOIN growth_terms t ON t.id = r.terms_id WHERE r.status = 'QUEUED') + (SELECT COALESCE(sum(w.amount_cents), 0) FROM rewards w WHERE ${LIVE_REWARD}))::int AS waiting`)).rows[0];
  const stopped = await tx.query<{ user_id: string; email: string | null; at: Date; reason: string | null }>(
    `SELECT a.user_id, u.email, a.earning_stopped_at AS at, a.stop_reason AS reason FROM credit_accounts a JOIN users u ON u.id = a.user_id AND u.status <> 'DELETED' WHERE a.earning_stopped_at IS NOT NULL ORDER BY a.earning_stopped_at DESC LIMIT 100`);
  return {
    terms: { ...terms, id, since: since.toISOString() },
    month: { month: month.slice(0, 7), limit_cents: m?.limit_cents ?? terms.monthly_budget_cents, used_cents: m?.used_cents ?? 0, waiting_cents: sums?.waiting ?? 0 },
    earning_on: await earningOn(tx), spending_on: await capabilityEnabled(tx, "growth.spend"), outstanding_cents: sums?.available ?? 0, held_cents: sums?.held ?? 0,
    reviews: await readReviews(tx), stores: await readStores(tx),
    stopped: stopped.rows.map((r) => ({ user_id: r.user_id, email_masked: masked(r.email), stopped_at: r.at.toISOString(), reason: r.reason ?? "" })),
    may_change: actor.role === "ADMIN",
  };
}

export async function getAdminGrowth(deps: AdminDeps, actor: AdminActor): Promise<AdminGrowth> {
  allowRoles(actor, READERS);
  return inSystemTx(deps.pool, (tx) => view(tx, actor, deps.clock.now()));
}

async function change(deps: AdminDeps, actor: AdminActor, roles: readonly AdminActor["role"][], work: (tx: PoolClient, now: Date) => Promise<void>): Promise<AdminGrowth> {
  allowRoles(actor, roles);
  const now = deps.clock.now();
  assertRecentAdminAuth(actor, now);
  return inSystemTx(deps.pool, async (tx) => { await work(tx, now); return view(tx, actor, now); });
}

const termsIn = (t: GrowthTerms): GrowthTerms => ({
  monthly_budget_cents: t.monthly_budget_cents, referral_each_cents: t.referral_each_cents, referral_min_food_cents: t.referral_min_food_cents, hold_days: t.hold_days,
  per_month_max: t.per_month_max, lifetime_max: t.lifetime_max, review_every_referral: t.review_every_referral, reward_cents: t.reward_cents, reward_orders: t.reward_orders, reward_min_food_cents: t.reward_min_food_cents,
});

/** A new offer is a new row from this moment on; people keep the one they started under. */
export async function setGrowthTerms(deps: AdminDeps, actor: AdminActor, input: GrowthTerms & { readonly expected_id: string; readonly reason: string }): Promise<AdminGrowth> {
  return change(deps, actor, ["ADMIN"], async (tx, now) => {
    await tx.query("SELECT pg_advisory_xact_lock(hashtext('growth_terms'))");
    const before = await currentTerms(tx, now);
    if (before.id !== input.expected_id) throw new AppError("REVISION_CONFLICT", "The offer changed. Reload and try again.");
    const { reason } = input;
    const t = termsIn(input);
    const id = uuidv7(now.getTime());
    await tx.query(
      `INSERT INTO growth_terms (id, effective_from, monthly_budget_cents, referral_each_cents, referral_min_food_cents, hold_days, per_month_max, lifetime_max, review_every_referral,
         reward_cents, reward_orders, reward_min_food_cents, reason, changed_by, created_at) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $2)`,
      [id, now, t.monthly_budget_cents, t.referral_each_cents, t.referral_min_food_cents, t.hold_days, t.per_month_max, t.lifetime_max, t.review_every_referral, t.reward_cents, t.reward_orders,
        t.reward_min_food_cents, reason, actor.userId]);
    // This month too, but never below what is already promised.
    await tx.query("UPDATE growth_budget_months SET limit_cents = GREATEST(used_cents, $2) WHERE month = $1::date", [budgetMonth(now), t.monthly_budget_cents]);
    await writeAudit(tx, actor, { action: "growth.terms", targetKind: "growth_terms", targetId: id, before, after: t, reason, now });
  });
}

export async function decideReferral(deps: AdminDeps, actor: AdminActor, id: string, input: { approve: boolean; expected_version: number; note: string }): Promise<AdminGrowth> {
  return change(deps, actor, ["SUPPORT", "OPS", "ADMIN"], async (tx, now) => {
    const r = await lockReferral(tx, id);
    if (!r) throw new AppError("NOT_FOUND", "Invitation not found");
    const { version } = (await tx.query<{ version: number }>("SELECT version FROM referrals WHERE id = $1", [id])).rows[0] ?? { version: -1 };
    if (r.status !== "REVIEW" || version !== input.expected_version) throw new AppError("REVISION_CONFLICT", "This invitation changed. Reload and try again.");
    if (actor.userId === r.inviter_id || actor.userId === r.friend_id) throw new AppError("INVALID_TRANSITION", "You are part of this invitation. Someone else has to decide.", { reason: "COSIGN_REQUIRED" });
    let paid = false;
    if (input.approve) {
      if (!(await earningOn(tx))) throw new AppError("INVALID_TRANSITION", "Earning credits is switched off. Nothing can be paid until it is on again.", { reason: "EARNING_OFF" });
      paid = await payReferral(tx, r, now, actor.userId);
    } else await refuseReferral(tx, r, await termsById(tx, r.terms_id), { reason: "STAFF", now, by: actor.userId });
    await writeAudit(tx, actor, { action: input.approve ? "referral.approve" : "referral.refuse", targetKind: "referral", targetId: id, before: { status: "REVIEW", flags: r.flags }, after: { paid }, reason: input.note, now });
  });
}

/** EC-264: sent by hand as an Interac e-Transfer. Written down once: the balance it was sent for has to be the one now. */
export async function recordStorePaidOut(deps: AdminDeps, actor: AdminActor, storeId: string, input: { amount_cents: number; expected_owed_cents: number; note: string }, key: string): Promise<AdminGrowth> {
  return change(deps, actor, ["FINANCE", "ADMIN"], async (tx, now) => {
    if ((await tx.query("SELECT 1 FROM stores WHERE id = $1", [storeId])).rowCount === 0) throw new AppError("NOT_FOUND", "Store not found");
    await assertNotOwnBusiness(tx, actor, storeId);
    // The restaurant reads this note: no names of staff, addresses or numbers in it.
    if (hasContactDetails(input.note)) throw new AppError("VALIDATION_FAILED", "Leave names, emails and phone numbers out. The restaurant can read this note.", { fields: [{ path: "note", code: "contact_details" }] });
    const effect = `paid-out:${storeId}:${key}`.slice(0, 120);
    const owed = await lockStoreDebt(tx, storeId);
    if ((await tx.query("SELECT 1 FROM store_credit_entries WHERE effect_key = $1", [effect])).rowCount) return; // the same request again
    if (owed !== BigInt(input.expected_owed_cents)) throw new AppError("REVISION_CONFLICT", "The balance changed. Reload and check the amount.");
    if (BigInt(input.amount_cents) > owed) throw new AppError("VALIDATION_FAILED", "That is more than we owe this restaurant.", { fields: [{ path: "amount_cents", code: "too_big" }] });
    await addStoreEntry(tx, { storeId, kind: "PAID_OUT", cents: BigInt(input.amount_cents), orderId: null, key: effect, now, by: { userId: actor.userId, note: input.note } });
    await writeAudit(tx, actor, { action: "store_credit.paid_out", targetKind: "store", targetId: storeId, before: { owed_cents: owed.toString() }, after: { paid_cents: input.amount_cents }, reason: input.note, now });
  });
}

/** Somebody looked, and it was honest: this person may earn again. What was taken back stays taken back. */
export async function allowEarningAgain(deps: AdminDeps, actor: AdminActor, userId: string, note: string): Promise<AdminGrowth> {
  return change(deps, actor, ["OPS", "ADMIN"], async (tx, now) => {
    if (actor.userId === userId) throw new AppError("INVALID_TRANSITION", "Someone else has to decide about you.", { reason: "COSIGN_REQUIRED" });
    await lockCreditAccount(tx, userId);
    const was = await tx.query<{ reason: string | null }>("SELECT stop_reason AS reason FROM credit_accounts a JOIN users u ON u.id = a.user_id AND u.status = 'ACTIVE' WHERE a.user_id = $1 AND a.earning_stopped_at IS NOT NULL", [userId]);
    if (!was.rows[0]) throw new AppError("NOT_FOUND", "Nobody to allow");
    await tx.query("UPDATE credit_accounts SET earning_stopped_at = NULL, stop_reason = NULL WHERE user_id = $1", [userId]);
    await writeAudit(tx, actor, { action: "credits.allow_earning", targetKind: "user", targetId: userId, before: was.rows[0], after: { stopped: false }, reason: note, now });
  });
}
