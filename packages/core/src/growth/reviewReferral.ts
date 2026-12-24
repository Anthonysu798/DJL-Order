// A person looks at an invitation (M11 §4.4, 09 §6.1). SUPPORT writes down what they found; OPS or ADMIN decides. Never somebody who is
// part of it, whose own account shares a phone, email or card with either side, or who invited or was invited by one of them.
import { AppError, type AdminGrowth } from "@maple/contracts";
import type { PoolClient } from "pg";
import { writeAudit, type AdminActor, type AdminDeps } from "../admin/index.ts";
import { lockCreditAccount } from "../credits/index.ts";
import { earningOn, termsById } from "./growthDeps.ts";
import { changeGrowth, DECIDERS } from "./growthPage.ts";
import { payReferral } from "./payReferral.ts";
import { lockReferral, refuseReferral, type ReferralRow } from "./referralRows.ts";

async function connected(tx: PoolClient, actorId: string, people: readonly string[]): Promise<boolean> {
  if (people.includes(actorId)) return true;
  const { rows } = await tx.query<{ yes: boolean }>(
    `SELECT EXISTS (SELECT 1 FROM users me JOIN users p ON p.id = ANY ($2::uuid[]) WHERE me.id = $1 AND (me.email_hash = p.email_hash OR me.phone_hash = p.phone_hash))
       OR EXISTS (SELECT 1 FROM growth_identity_shares s WHERE (s.user_id = $1 AND s.owner_id = ANY ($2::uuid[])) OR (s.owner_id = $1 AND s.user_id = ANY ($2::uuid[])))
       OR EXISTS (SELECT 1 FROM growth_identity_shares a JOIN growth_identity_shares b ON b.owner_id = a.owner_id WHERE a.user_id = $1 AND b.user_id = ANY ($2::uuid[]))
       OR EXISTS (SELECT 1 FROM referrals r WHERE (r.inviter_id = $1 AND r.friend_id = ANY ($2::uuid[])) OR (r.friend_id = $1 AND r.inviter_id = ANY ($2::uuid[]))) AS yes`,
    [actorId, people]);
  return rows[0]?.yes ?? true;
}

async function open(tx: PoolClient, actor: AdminActor, id: string, expectedVersion: number): Promise<ReferralRow> {
  const r = await lockReferral(tx, id);
  if (!r) throw new AppError("NOT_FOUND", "Invitation not found");
  const { rows } = await tx.query<{ version: number }>("SELECT version FROM referrals WHERE id = $1", [id]);
  if (r.status !== "REVIEW" || rows[0]?.version !== expectedVersion) throw new AppError("REVISION_CONFLICT", "This invitation changed. Reload and try again.");
  if (await connected(tx, actor.userId, [r.inviter_id, r.friend_id])) throw new AppError("INVALID_TRANSITION", "You are connected to this invitation. Someone else has to look at it.", { reason: "COSIGN_REQUIRED" });
  return r;
}

export async function prepareReferral(deps: AdminDeps, actor: AdminActor, id: string, input: { readonly expected_version: number; readonly note: string }): Promise<AdminGrowth> {
  return changeGrowth(deps, actor, ["SUPPORT", ...DECIDERS], async (tx, now) => {
    await open(tx, actor, id, input.expected_version);
    await tx.query("UPDATE referrals SET prepared_note = $2, prepared_by = $3, version = version + 1 WHERE id = $1", [id, input.note, actor.userId]);
    await writeAudit(tx, actor, { action: "referral.prepare", targetKind: "referral", targetId: id, before: null, after: null, reason: input.note, now });
  });
}

export async function decideReferral(deps: AdminDeps, actor: AdminActor, id: string, input: { readonly approve: boolean; readonly expected_version: number; readonly note: string }): Promise<AdminGrowth> {
  return changeGrowth(deps, actor, DECIDERS, async (tx, now) => {
    const r = await open(tx, actor, id, input.expected_version);
    let paid = false;
    if (input.approve) {
      if (!(await earningOn(tx))) throw new AppError("INVALID_TRANSITION", "Earning credits is switched off. Nothing can be paid until it is on again.", { reason: "EARNING_OFF" });
      paid = await payReferral(tx, r, now, actor.userId);
    } else await refuseReferral(tx, r, await termsById(tx, r.terms_id), { reason: "STAFF", now, by: actor.userId });
    await writeAudit(tx, actor, { action: input.approve ? "referral.approve" : "referral.refuse", targetKind: "referral", targetId: id, before: { status: "REVIEW", flags: r.flags }, after: { paid }, reason: input.note, now });
  });
}

/** Somebody looked, and it was honest: this person may earn again. What was used is still covered by their next credits (EC-267). */
export async function allowEarningAgain(deps: AdminDeps, actor: AdminActor, userId: string, note: string): Promise<AdminGrowth> {
  return changeGrowth(deps, actor, DECIDERS, async (tx, now) => {
    if (await connected(tx, actor.userId, [userId])) throw new AppError("INVALID_TRANSITION", "You are connected to this person. Someone else has to decide.", { reason: "COSIGN_REQUIRED" });
    await lockCreditAccount(tx, userId);
    const was = await tx.query<{ reason: string | null; debt_cents: number }>("SELECT stop_reason AS reason, debt_cents FROM credit_accounts a JOIN users u ON u.id = a.user_id AND u.status = 'ACTIVE' WHERE a.user_id = $1 AND a.earning_stopped_at IS NOT NULL", [userId]);
    if (!was.rows[0]) throw new AppError("NOT_FOUND", "Nobody to allow");
    await tx.query("UPDATE credit_accounts SET earning_stopped_at = NULL, stop_reason = NULL WHERE user_id = $1", [userId]);
    await writeAudit(tx, actor, { action: "credits.allow_earning", targetKind: "user", targetId: userId, before: was.rows[0], after: { stopped: false }, reason: note, now });
  });
}
