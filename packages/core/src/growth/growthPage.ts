// The staff page for credits (M11 §4.4, 09 §6.1): the offer and its budget, invitations waiting for a person, people whose
// earning was stopped or who owe a credit, what we owe restaurants, and money changes that wait for a second person.
import { GrowthTerms, type AdminGrowth } from "@maple/contracts";
import { budgetMonth } from "@maple/domain";
import type { PoolClient } from "pg";
import { capabilityEnabled } from "../access/index.ts";
import { allowRoles, assertRecentAdminAuth, type AdminActor, type AdminDeps } from "../admin/index.ts";
import { inSystemTx } from "../payments/index.ts";
import { maskEmail } from "../team/index.ts";
import { LIVE_REWARD } from "./budget.ts";
import { currentTerms, earningOn } from "./growthDeps.ts";

/** Who may ask for, and be the second person for, a new offer or a recorded e-Transfer; one of the two is an ADMIN. */
export const PAYERS: readonly AdminActor["role"][] = ["FINANCE", "ADMIN"];
export const DECIDERS: readonly AdminActor["role"][] = ["OPS", "ADMIN"];
/** Every staff role reads the page, and the funnel on top of it (09 §6.1, §6.2). */
export const READERS = ["SUPPORT", "OPS", "FINANCE", "ADMIN"] as const;
const masked = (email: string | null) => (email ? maskEmail(email) : null);

interface ReviewRow {
  id: string; version: number; flags: AdminGrowth["reviews"][number]["flags"]; joined_at: Date; pay_after: Date; order_id: string; short_code: string; store_name: string; food: number; completed_at: Date;
  each: number; note: string | null; i_email: string | null; i_since: Date; i_orders: number; i_paid: number; f_email: string | null; f_since: Date; f_orders: number;
}
const ORDERS_OF = (user: string) => `(SELECT count(*)::int FROM orders k WHERE k.user_id = ${user} AND k.fulfillment_status = 'COMPLETED')`;

async function readReviews(tx: PoolClient): Promise<Pick<AdminGrowth, "reviews" | "phone_lines_unchecked">> {
  const { rows } = await tx.query<ReviewRow>(
    `SELECT r.id, r.version, r.flags, r.joined_at, r.pay_after, r.prepared_note AS note, t.referral_each_cents::int AS each, o.id AS order_id, o.short_code, s.name AS store_name, (o.subtotal_cents - o.discount_cents)::int AS food, o.completed_at,
       i.email AS i_email, i.created_at AS i_since, ${ORDERS_OF("i.id")} AS i_orders, (SELECT count(*)::int FROM referrals p WHERE p.inviter_id = i.id AND p.status = 'PAID') AS i_paid,
       f.email AS f_email, f.created_at AS f_since, ${ORDERS_OF("f.id")} AS f_orders
     FROM referrals r JOIN growth_terms t ON t.id = r.terms_id JOIN orders o ON o.id = r.order_id JOIN stores s ON s.id = o.store_id JOIN users i ON i.id = r.inviter_id JOIN users f ON f.id = r.friend_id
     WHERE r.status = 'REVIEW' ORDER BY r.pay_after, r.id LIMIT 100`);
  // Until Twilio answers for Canadian numbers every invitation has this one, so it is said once for the page (docs/runbooks/phone-line-check.md).
  const reviews = rows.map((r) => ({
    referral_id: r.id, version: r.version, flags: r.flags.filter((f) => f !== "PHONE_TYPE_UNKNOWN"), note: r.note, each_cents: r.each, both_cents: 2 * r.each, joined_at: r.joined_at.toISOString(), waiting_since: r.pay_after.toISOString(),
    inviter: { email_masked: masked(r.i_email), since: r.i_since.toISOString(), orders: r.i_orders, paid_friends: r.i_paid },
    friend: { email_masked: masked(r.f_email), since: r.f_since.toISOString(), orders: r.f_orders },
    order: { order_id: r.order_id, short_code: r.short_code, store_name: r.store_name, food_cents: r.food, completed_at: r.completed_at.toISOString() },
  }));
  return { reviews, phone_lines_unchecked: rows.some((r) => r.flags.includes("PHONE_TYPE_UNKNOWN")) };
}

interface ProposalRow { id: string; kind: "TERMS" | "PAID_OUT"; terms: unknown; store_name: string | null; amount: number | null; reference: string | null; reason: string; proposed_by: string; proposed_at: Date }
async function readProposals(tx: PoolClient, actor: AdminActor): Promise<AdminGrowth["proposals"]> {
  const { rows } = await tx.query<ProposalRow>(
    `SELECT p.id, p.kind, p.terms, s.name AS store_name, p.amount_cents::int AS amount, p.reference, p.reason, p.proposed_by, p.proposed_at FROM growth_proposals p LEFT JOIN stores s ON s.id = p.store_id
     WHERE p.status = 'PENDING' ORDER BY p.proposed_at, p.id LIMIT 200`);
  return rows.map((r) => {
    const base = { proposal_id: r.id, reason: r.reason, proposed_at: r.proposed_at.toISOString(), by_me: r.proposed_by === actor.userId };
    return r.kind === "TERMS" ? { ...base, kind: r.kind, terms: GrowthTerms.parse(r.terms) } : { ...base, kind: r.kind, store_name: r.store_name ?? "", amount_cents: r.amount ?? 0, reference: r.reference ?? "" };
  });
}

async function readStores(tx: PoolClient): Promise<AdminGrowth["stores"]> {
  const { rows } = await tx.query<{ id: string; name: string; owed: number; paid: Date | null; left: boolean }>(
    `SELECT s.id, s.name, a.owed_cents::int AS owed, s.status IN ('RETIRED') AS left, (SELECT max(e.created_at) FROM store_credit_entries e WHERE e.store_id = s.id AND e.kind = 'PAID_OUT') AS paid
     FROM store_credit_accounts a JOIN stores s ON s.id = a.store_id WHERE a.owed_cents <> 0 ORDER BY a.owed_cents DESC, s.name LIMIT 200`);
  return rows.map((r) => ({ store_id: r.id, store_name: r.name, owed_cents: r.owed, last_paid_at: r.paid?.toISOString() ?? null, left: r.left }));
}

export async function growthPage(tx: PoolClient, actor: AdminActor, now: Date): Promise<AdminGrowth> {
  const { id, ...terms } = await currentTerms(tx, now);
  const since = (await tx.query<{ at: Date }>("SELECT effective_from AS at FROM growth_terms WHERE id = $1", [id])).rows[0]?.at ?? now;
  const month = budgetMonth(now);
  const m = (await tx.query<{ limit_cents: number; used_cents: number }>("SELECT limit_cents, used_cents FROM growth_budget_months WHERE month = $1::date", [month])).rows[0];
  const sums = (await tx.query<{ available: number; held: number; waiting: number }>(
    `SELECT (SELECT COALESCE(sum(available_cents), 0) FROM credit_accounts)::int AS available, (SELECT COALESCE(sum(reserved_cents), 0) FROM credit_accounts)::int AS held,
       ((SELECT COALESCE(sum(2 * t.referral_each_cents), 0) FROM referrals r JOIN growth_terms t ON t.id = r.terms_id WHERE r.status = 'QUEUED') + (SELECT COALESCE(sum(w.amount_cents), 0) FROM rewards w WHERE ${LIVE_REWARD}))::int AS waiting`)).rows[0];
  const stopped = await tx.query<{ user_id: string; email: string | null; at: Date | null; debt: number }>(
    `SELECT a.user_id, u.email, a.earning_stopped_at AS at, a.debt_cents AS debt FROM credit_accounts a JOIN users u ON u.id = a.user_id AND u.status <> 'DELETED'
     WHERE a.earning_stopped_at IS NOT NULL OR a.debt_cents > 0 ORDER BY a.earning_stopped_at DESC NULLS LAST, a.user_id LIMIT 100`);
  return {
    terms: { ...terms, id, since: since.toISOString() },
    month: { month: month.slice(0, 7), limit_cents: m?.limit_cents ?? terms.monthly_budget_cents, used_cents: m?.used_cents ?? 0, waiting_cents: sums?.waiting ?? 0 },
    earning_on: await earningOn(tx), spending_on: await capabilityEnabled(tx, "growth.spend"), outstanding_cents: sums?.available ?? 0, held_cents: sums?.held ?? 0,
    ...await readReviews(tx), proposals: await readProposals(tx, actor), stores: await readStores(tx),
    stopped: stopped.rows.map((r) => ({ user_id: r.user_id, email_masked: masked(r.email), stopped_at: r.at?.toISOString() ?? null, owes_cents: r.debt })),
    may_ask: PAYERS.includes(actor.role), may_decide_invitations: DECIDERS.includes(actor.role),
  };
}

export async function getAdminGrowth(deps: AdminDeps, actor: AdminActor): Promise<AdminGrowth> {
  allowRoles(actor, READERS);
  return inSystemTx(deps.pool, (tx) => growthPage(tx, actor, deps.clock.now()));
}

/** Every change here: the right role, a fresh proof of the person, one transaction, and the page as it is afterwards. */
export async function changeGrowth(deps: AdminDeps, actor: AdminActor, roles: readonly AdminActor["role"][], work: (tx: PoolClient, now: Date) => Promise<void>): Promise<AdminGrowth> {
  allowRoles(actor, roles);
  const now = deps.clock.now();
  assertRecentAdminAuth(actor, now);
  return inSystemTx(deps.pool, async (tx) => { await work(tx, now); return growthPage(tx, actor, now); });
}
