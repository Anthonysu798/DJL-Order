// How invitations move from the link to the credit, for the staff page (09 §6.2). A read over `referrals`, the offer each one
// started under and the credit entries: nothing is written, and nothing in the answer names a person, an order or an id.
// An invitation belongs to the period it was used in (`joined_at`), wherever it has got to since. A link that was only opened
// and a join that was refused leave no row, so joining is the first step there is.
import { FUNNEL_INVITERS_MIN, FUNNEL_REASONS, FUNNEL_STEPS, type FunnelReason, type ReferralFunnel, type ReferralFunnelQuery } from "@maple/contracts";
import { toJsonCents } from "@maple/domain";
import type { PoolClient } from "pg";
import { allowRoles, type AdminActor, type AdminDeps } from "../admin/index.ts";
import { inSystemTx } from "../payments/index.ts";
import { READERS } from "./growthPage.ts";

const DAY_MS = 86_400_000;
const TOP = 5;

/** SQL over `r`. The first order counted: only then is it written on the invitation (collectOrders.ts). */
const COUNTED = "r.order_id IS NOT NULL";
/** The week after that order is over, or was before the invitation ended. One that waits for next month's budget, or for earning to be
 *  switched on again, has had its week too, so refusing it later doesn't move it forward. A refusal carries its time in `decided_at`;
 *  one without (a deleted account, 0060) is counted as ended before the week was over. $2 is now. */
const EARNED = `(${COUNTED} AND CASE r.status WHEN 'REFUSED' THEN COALESCE(r.decided_at >= r.pay_after, false) WHEN 'ORDERED' THEN r.pay_after <= $2 WHEN 'QUEUED' THEN r.pay_after <= $2 ELSE true END)`;
const OPEN = "r.status IN ('ORDERED','QUEUED','REVIEW')"; // the order counted, and nobody was paid or refused yet
const PAID = "r.status IN ('PAID','REVERSED')";
const PERIOD = "r.joined_at > $1 AND r.joined_at <= $2";
const WORTH = "2 * t.referral_each_cents"; // both people's share, under the offer they joined with

interface Totals {
  joined: number; counted: number; earned: number; paid: number; wait_order: number; wait_week: number; wait_paid: number; wait_budget: number;
  end_order: number; end_week: number; end_paid: number; undone: number; earned_cents: string; waiting_cents: string;
}
/** A sum of cents is wider than an int4, so it leaves Postgres as text. */
const jsonCents = (sum: string | undefined): number => toJsonCents(BigInt(sum ?? "0"));
const count = (where: string, as: string) => `count(*) FILTER (WHERE ${where})::int AS ${as}`;

async function readTotals(tx: PoolClient, period: readonly Date[]): Promise<Totals> {
  const { rows } = await tx.query<Totals>(
    `SELECT count(*)::int AS joined, ${count(COUNTED, "counted")}, ${count(EARNED, "earned")}, ${count(PAID, "paid")},
       ${count("r.status = 'JOINED'", "wait_order")}, ${count(`${OPEN} AND NOT ${EARNED}`, "wait_week")}, ${count(`${OPEN} AND ${EARNED}`, "wait_paid")}, ${count("r.status = 'QUEUED'", "wait_budget")},
       ${count(`r.status = 'REFUSED' AND NOT ${COUNTED}`, "end_order")}, ${count(`r.status = 'REFUSED' AND ${COUNTED} AND NOT ${EARNED}`, "end_week")}, ${count(`r.status = 'REFUSED' AND ${EARNED}`, "end_paid")},
       ${count("r.status = 'REVERSED'", "undone")},
       COALESCE(sum(${WORTH}) FILTER (WHERE ${EARNED}), 0)::text AS earned_cents, COALESCE(sum(${WORTH}) FILTER (WHERE ${OPEN} AND ${EARNED}), 0)::text AS waiting_cents
     FROM referrals r JOIN growth_terms t ON t.id = r.terms_id WHERE ${PERIOD}`, [...period]);
  const t = rows[0];
  if (!t) throw new Error("no totals for the referral funnel");
  return t;
}

/** What the books say was given and taken back for these invitations, not what their status suggests. An entry names one invitation,
 *  so it is counted once, whichever of the two people it belongs to. */
async function readBooks(tx: PoolClient, period: readonly Date[]): Promise<{ paid_cents: number; taken_back_cents: number }> {
  const { rows } = await tx.query<{ paid: string; back: string }>(
    `SELECT COALESCE(sum(e.available_delta_cents) FILTER (WHERE e.kind = 'EARN'), 0)::text AS paid, COALESCE(-sum(e.available_delta_cents) FILTER (WHERE e.kind = 'CANCEL'), 0)::text AS back
     FROM referrals r JOIN credit_entries e ON e.user_id IN (r.inviter_id, r.friend_id) AND e.source_id = r.id AND e.source IN ('REFERRAL_INVITER','REFERRAL_FRIEND')
     WHERE ${PERIOD} AND r.paid_at IS NOT NULL`, [...period]);
  return { paid_cents: jsonCents(rows[0]?.paid), taken_back_cents: jsonCents(rows[0]?.back) };
}

/** A reason this code doesn't know is counted as OTHER: the column is free text, and a new rule must not break the page. */
async function readRefused(tx: PoolClient, period: readonly Date[]): Promise<ReferralFunnel["refused"]> {
  const { rows } = await tx.query<{ reason: FunnelReason; count: number }>(
    `SELECT CASE WHEN r.refuse_reason = ANY ($3::text[]) THEN r.refuse_reason ELSE 'OTHER' END AS reason, count(*)::int AS count
     FROM referrals r WHERE ${PERIOD} AND r.status = 'REFUSED' GROUP BY 1 ORDER BY 2 DESC, 1`, [...period, FUNNEL_REASONS.filter((r) => r !== "OTHER")]);
  return rows;
}

interface InviterRow { joined: number; counted: number; paid: number; refused: number; total: number; one: number; few: number; many: number }

/** Who brings people in, by place in the list only. The id orders people with the same numbers and never leaves this query. With only a
 *  few inviters a place is a person: the list of invitations to check, on the same page, shows their masked email. Then no row leaves. */
async function readInviters(tx: PoolClient, period: readonly Date[], joined: number): Promise<ReferralFunnel["inviters"]> {
  const { rows } = await tx.query<InviterRow>(
    `WITH per AS (SELECT r.inviter_id, count(*)::int AS joined, ${count(COUNTED, "counted")}, ${count(PAID, "paid")}, ${count("r.status = 'REFUSED'", "refused")} FROM referrals r WHERE ${PERIOD} GROUP BY r.inviter_id)
     SELECT joined, counted, paid, refused, count(*) OVER ()::int AS total, (count(*) FILTER (WHERE joined = 1) OVER ())::int AS one,
       (count(*) FILTER (WHERE joined BETWEEN 2 AND 4) OVER ())::int AS few, (count(*) FILTER (WHERE joined >= 5) OVER ())::int AS many
     FROM per ORDER BY joined DESC, paid DESC, counted DESC, refused, inviter_id LIMIT ${TOP}`, [...period]);
  const first = rows[0];
  return {
    total: first?.total ?? 0, one: first?.one ?? 0, few: first?.few ?? 0, many: first?.many ?? 0,
    top: (first?.total ?? 0) < FUNNEL_INVITERS_MIN ? [] : rows.map((r, i) => ({ rank: i + 1, joined: r.joined, counted: r.counted, paid: r.paid, refused: r.refused, share_bps: share(r.joined, joined) ?? 0 })),
  };
}

/** Hundredths of a percent, or null when there is nothing to take a share of. */
const share = (part: number, whole: number): number | null => (whole > 0 ? Math.min(10_000, Math.round((part * 10_000) / whole)) : null);

function stepsOf(t: Totals): ReferralFunnel["steps"] {
  const counts = [t.joined, t.counted, t.earned, t.paid];
  const waiting = [0, t.wait_order, t.wait_week, t.wait_paid];
  const ended = [0, t.end_order, t.end_week, t.end_paid];
  return FUNNEL_STEPS.map((step, i) => ({ step, count: counts[i] ?? 0, rate_bps: i === 0 ? null : share(counts[i] ?? 0, counts[i - 1] ?? 0), waiting: waiting[i] ?? 0, ended: ended[i] ?? 0 }));
}

export async function referralFunnel(tx: PoolClient, days: ReferralFunnel["days"], now: Date): Promise<ReferralFunnel> {
  const period = [new Date(now.getTime() - days * DAY_MS), now] as const;
  const totals = await readTotals(tx, period);
  return {
    days, from: period[0].toISOString(), to: now.toISOString(), steps: stepsOf(totals), waiting_for_budget: totals.wait_budget,
    refused: await readRefused(tx, period), undone: totals.undone,
    money: { earned_cents: jsonCents(totals.earned_cents), waiting_cents: jsonCents(totals.waiting_cents), ...await readBooks(tx, period) },
    inviters: await readInviters(tx, period, totals.joined),
  };
}

const DAYS: Readonly<Record<ReferralFunnelQuery["days"], ReferralFunnel["days"]>> = { "7": 7, "30": 30, "90": 90 };

/** Every staff role that may open the page (09 §6.1). The four reads see one moment, and the transaction can't write. */
export async function getReferralFunnel(deps: AdminDeps, actor: AdminActor, query: ReferralFunnelQuery): Promise<ReferralFunnel> {
  allowRoles(actor, READERS);
  return inSystemTx(deps.pool, async (tx) => {
    await tx.query("SET TRANSACTION ISOLATION LEVEL REPEATABLE READ, READ ONLY");
    return referralFunnel(tx, DAYS[query.days], deps.clock.now());
  });
}
