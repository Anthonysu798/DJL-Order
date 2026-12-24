// The invitation link (M11 §4.4). A person with one finished order has one; a new person can use one, once in their life
// (EC-257: the first link counts, and the database allows no second).
import { AppError } from "@maple/contracts";
import { uuidv7 } from "@maple/db";
import { joinRefusal } from "@maple/domain";
import { randomInt } from "node:crypto";
import type { PoolClient } from "pg";
import { ensureCreditAccount } from "../credits/index.ts";
import { inSystemTx } from "../payments/index.ts";
import { currentTerms, earningOn, type GrowthDeps } from "./growthDeps.ts";

/** Without 0, O, 1 and I, which people mix up when they read a code aloud. */
const LETTERS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
export const INVITE_CODE = /^[A-HJ-NP-Z2-9]{8}$/;
const newCode = (): string => Array.from({ length: 8 }, () => LETTERS[randomInt(LETTERS.length)]).join("");

const KEPT = "o.fulfillment_status = 'COMPLETED' AND o.payment_status = 'CAPTURED'";
const NEVER_MADE = "('REJECTED','EXPIRED','CANCELED')";

/** The person's own code, made the first time they may have one. Null: no finished order yet, or they may not earn. */
export async function inviteCodeOf(tx: PoolClient, userId: string, testOrders: boolean, now: Date): Promise<string | null> {
  const mine = await tx.query<{ code: string }>("SELECT code FROM referral_codes WHERE user_id = $1", [userId]);
  if (mine.rows[0]) return mine.rows[0].code;
  const { rows } = await tx.query<{ ok: boolean }>(`SELECT EXISTS (SELECT 1 FROM orders o WHERE o.user_id = $1 AND ${KEPT} AND (o.livemode OR $2)) AS ok`, [userId, testOrders]);
  if (!rows[0]?.ok) return null;
  for (let i = 0; i < 5; i++) {
    const made = await tx.query("INSERT INTO referral_codes (user_id, code, created_at) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING", [userId, newCode(), now]);
    const got = await tx.query<{ code: string }>("SELECT code FROM referral_codes WHERE user_id = $1", [userId]);
    if (made.rowCount || got.rows[0]) return got.rows[0]?.code ?? null;
  }
  throw new Error("no free invitation code");
}

interface Inviter { id: string; stopped: boolean; paid: number }
async function inviterOf(tx: PoolClient, code: string): Promise<Inviter | null> {
  const { rows } = await tx.query<Inviter>(
    `SELECT u.id, COALESCE(a.earning_stopped_at IS NOT NULL, false) AS stopped, (SELECT count(*)::int FROM referrals r WHERE r.inviter_id = u.id AND r.status IN ('ORDERED','REVIEW','QUEUED','PAID')) AS paid
     FROM referral_codes c JOIN users u ON u.id = c.user_id AND u.status = 'ACTIVE' LEFT JOIN credit_accounts a ON a.user_id = u.id WHERE c.code = $1`, [code]);
  return rows[0] ?? null;
}

const REFUSED: Readonly<Record<string, string>> = {
  UNKNOWN_LINK: "This invitation link doesn't work any more.", YOURSELF: "This is your own invitation link. Send it to a friend.",
  ALREADY_CUSTOMER: "Invitations are for people who are new here.", PAUSED: "Invitations are paused right now.",
};

/** Bound at the first sign-in after opening the link. A repeat with any link answers with the one that counts. */
export async function joinReferral(deps: GrowthDeps, userId: string, code: string): Promise<{ joined: boolean }> {
  const now = deps.clock.now();
  return inSystemTx(deps.pool, async (tx) => {
    const me = (await tx.query<{ created_at: Date; status: string }>("SELECT created_at, status FROM users WHERE id = $1 FOR UPDATE", [userId])).rows[0];
    if (!me || me.status !== "ACTIVE") throw new AppError("NOT_FOUND", "Account not found");
    if ((await tx.query("SELECT 1 FROM referrals WHERE friend_id = $1", [userId])).rowCount) return { joined: false };
    const terms = await currentTerms(tx, now);
    const inviter = INVITE_CODE.test(code) ? await inviterOf(tx, code) : null;
    const ordered = await tx.query(`SELECT 1 FROM orders WHERE user_id = $1 AND fulfillment_status NOT IN ${NEVER_MADE} LIMIT 1`, [userId]);
    const refusal = !(await earningOn(tx)) || terms.referral_each_cents === 0 ? "PAUSED" : joinRefusal({
      inviterId: inviter?.id ?? null, inviterMayEarn: inviter !== null && !inviter.stopped && inviter.paid < terms.lifetime_max,
      friendId: userId, friendSince: me.created_at, friendHasOrdered: (ordered.rowCount ?? 0) > 0, now,
    });
    if (refusal || !inviter) throw new AppError("INVALID_TRANSITION", REFUSED[refusal ?? "UNKNOWN_LINK"] ?? "", { reason: refusal ?? "UNKNOWN_LINK" });
    await ensureCreditAccount(tx, userId);
    await tx.query("INSERT INTO referrals (id, inviter_id, friend_id, terms_id, joined_at) VALUES ($1, $2, $3, $4, $5) ON CONFLICT (friend_id) DO NOTHING",
      [uuidv7(now.getTime()), inviter.id, userId, terms.id, now]);
    return { joined: true };
  });
}
