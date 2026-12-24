// What a person sees of their credits, invitations and stamps (M11 §4.4, §4.5). Friends are shown as steps, never by name: they
// didn't agree to be named.
import type { GrowthOffer, InviteStep, MyCredits, MyInvite } from "@maple/contracts";
import { BUDGET_ZONE, budgetMonth, CREDIT_MIN_FOOD_CENTS, CREDIT_PER_ORDER_MAX_CENTS, localParts, toJsonCents } from "@maple/domain";
import type { PoolClient } from "pg";
import { inSystemTx } from "../payments/index.ts";
import { LIVE_REWARD, somebodyWaits } from "./budget.ts";
import { currentTerms, earningOn, termsById, type GrowthDeps } from "./growthDeps.ts";
import { inviteCodeOf } from "./joinReferral.ts";
import { costOf, type ReferralStatus } from "./referralRows.ts";

export interface MyGrowthDeps extends GrowthDeps { readonly webOrigin: string }

async function offerNow(tx: PoolClient, now: Date): Promise<GrowthOffer> {
  const t = await currentTerms(tx, now);
  const m = (await tx.query<{ room: number }>("SELECT limit_cents - used_cents AS room FROM growth_budget_months WHERE month = $1::date", [budgetMonth(now)])).rows[0];
  const open = await earningOn(tx) && t.referral_each_cents > 0 && (m?.room ?? t.monthly_budget_cents) >= costOf(t) && !(await somebodyWaits(tx));
  return {
    invitations: open ? "OPEN" : "PAUSED", each_cents: t.referral_each_cents, min_food_cents: t.referral_min_food_cents, hold_days: t.hold_days, friends_per_month: t.per_month_max,
    reward_cents: t.reward_cents, reward_orders: t.reward_orders, reward_min_food_cents: t.reward_min_food_cents,
    use_min_food_cents: toJsonCents(CREDIT_MIN_FOOD_CENTS), use_max_cents: toJsonCents(CREDIT_PER_ORDER_MAX_CENTS),
  };
}

/** The only thing anybody can read before signing in. */
export const readOffer = (deps: GrowthDeps): Promise<GrowthOffer> => inSystemTx(deps.pool, (tx) => offerNow(tx, deps.clock.now()));

const EARNED = { REFERRAL_INVITER: "INVITED", REFERRAL_FRIEND: "WAS_INVITED", REWARD: "REWARD" } as const;
interface EntryRow { kind: string; source: string; available: number; reserved: number; at: Date }
function lineOf(e: EntryRow): MyCredits["lines"][number] | null {
  const at = e.at.toISOString();
  if (e.kind === "EARN") return { kind: EARNED[e.source as keyof typeof EARNED] ?? "GIVEN", cents: e.available, at };
  if (e.kind === "SPEND") return { kind: "USED", cents: e.reserved, at };
  if (e.kind === "RETURN") return { kind: "RETURNED", cents: e.available, at };
  return e.kind === "CANCEL" ? { kind: "ENDED", cents: e.available, at } : null; // setting aside and giving back cancel each other out
}

export async function readMyCredits(deps: GrowthDeps, userId: string): Promise<MyCredits> {
  const now = deps.clock.now();
  return inSystemTx(deps.pool, async (tx) => {
    const a = (await tx.query<{ available: number; reserved: number; debt: number; stopped: boolean }>(
      "SELECT GREATEST(available_cents - debt_cents, 0) AS available, debt_cents AS debt, reserved_cents AS reserved, earning_stopped_at IS NOT NULL AS stopped FROM credit_accounts WHERE user_id = $1", [userId])).rows[0];
    const entries = await tx.query<EntryRow>(
      `SELECT kind, source, available_delta_cents AS available, reserved_delta_cents AS reserved, created_at AS at FROM credit_entries
       WHERE user_id = $1 AND kind IN ('EARN','SPEND','RETURN','CANCEL') ORDER BY id DESC LIMIT 50`, [userId]);
    const s = (await tx.query<{ counted: number; waiting: number; terms_id: string | null }>(
      `SELECT count(*) FILTER (WHERE status = 'COUNTED')::int AS counted, count(*) FILTER (WHERE status = 'WAITING')::int AS waiting, (array_agg(terms_id ORDER BY counts_at))[1] AS terms_id
       FROM reward_stamps WHERE user_id = $1 AND status IN ('WAITING','COUNTED')`, [userId])).rows[0];
    const waiting = (await tx.query<{ cents: number }>(`SELECT COALESCE(sum(w.amount_cents), 0)::int AS cents FROM rewards w WHERE w.user_id = $1 AND ${LIVE_REWARD}`, [userId])).rows[0];
    const deal = s?.terms_id ? await termsById(tx, s.terms_id) : await currentTerms(tx, now);
    return {
      available_cents: a?.available ?? 0, held_cents: a?.reserved ?? 0, to_cover_cents: a?.debt ?? 0, lines: entries.rows.flatMap((e) => lineOf(e) ?? []),
      stamps: { counted: s?.counted ?? 0, waiting: s?.waiting ?? 0, needed: deal.reward_orders, reward_cents: deal.reward_cents, min_food_cents: deal.reward_min_food_cents },
      waiting_rewards_cents: waiting?.cents ?? 0, earning_stopped: a?.stopped ?? false, offer: await offerNow(tx, now),
    };
  });
}

const STEP: Readonly<Record<ReferralStatus, InviteStep>> = {
  JOINED: "JOINED", ORDERED: "ORDERED", REVIEW: "CHECKING", QUEUED: "NEXT_MONTH", PAID: "PAID", REFUSED: "NOT_COUNTED", REVERSED: "NOT_COUNTED",
};
interface FriendRow { status: ReferralStatus; joined_at: Date; pay_after: Date | null }
/** The day only: a time would tell the inviter when somebody they know signed up or ate. */
const dayOf = (at: Date): string => localParts(at, BUDGET_ZONE).date;
const paysAfter = (r: FriendRow) => (r.status === "ORDERED" && r.pay_after ? dayOf(r.pay_after) : null);

export async function readMyInvite(deps: MyGrowthDeps, userId: string): Promise<MyInvite> {
  const now = deps.clock.now();
  return inSystemTx(deps.pool, async (tx) => {
    const stopped = (await tx.query("SELECT 1 FROM credit_accounts WHERE user_id = $1 AND earning_stopped_at IS NOT NULL", [userId])).rowCount === 1;
    const code = stopped ? null : await inviteCodeOf(tx, userId, deps.testOrders, now);
    const friends = await tx.query<FriendRow>("SELECT status, joined_at, pay_after FROM referrals WHERE inviter_id = $1 ORDER BY joined_at DESC, id LIMIT 100", [userId]);
    const used = (await tx.query<FriendRow & { confirmed: boolean }>(
      "SELECT r.status, r.joined_at, r.pay_after, u.phone_hash IS NOT NULL AS confirmed FROM referrals r JOIN users u ON u.id = r.friend_id WHERE r.friend_id = $1", [userId])).rows[0];
    return {
      link: code ? `${deps.webOrigin}/invite/${code}` : null,
      friends: friends.rows.map((r) => ({ step: STEP[r.status], joined_on: dayOf(r.joined_at), pays_after: paysAfter(r) })),
      used: used ? { step: STEP[used.status], phone_confirmed: used.confirmed, pays_after: paysAfter(used) } : null,
      earning_stopped: stopped, offer: await offerNow(tx, now),
    };
  });
}
