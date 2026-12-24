// Two people for money (09 §6.1): a new offer, and an e-Transfer to a restaurant that is written down. One asks, somebody else
// decides, and one of the two is an ADMIN. The database refuses either without a second person (0063). An e-Transfer has
// already left the bank when it is written down here, so its Interac number is asked for and the restaurant is told.
import { AppError, GrowthTerms, type AdminGrowth } from "@maple/contracts";
import { uuidv7 } from "@maple/db";
import { budgetMonth, hasContactDetails } from "@maple/domain";
import type { PoolClient } from "pg";
import { allowRoles, assertNotOwnBusiness, writeAudit, type AdminActor, type AdminDeps, type PlatformRole } from "../admin/index.ts";
import { addStoreEntry, lockStoreDebt } from "../credits/index.ts";
import { enqueueEffect } from "../outbox/index.ts";
import { currentTerms } from "./growthDeps.ts";
import { changeGrowth, PAYERS } from "./growthPage.ts";

const refuse = (message: string, reason: string) => new AppError("INVALID_TRANSITION", message, { reason });
const lockOffers = (tx: PoolClient) => tx.query("SELECT pg_advisory_xact_lock(hashtext('growth_terms'))");

interface Proposal { id: string; kind: "TERMS" | "PAID_OUT"; status: string; terms: unknown; terms_seen: string | null; store_id: string | null; amount_cents: string | null; reference: string | null; reason: string; proposed_by: string }

export async function proposeTerms(deps: AdminDeps, actor: AdminActor, input: { readonly terms: GrowthTerms; readonly expected_id: string; readonly reason: string }): Promise<AdminGrowth> {
  return changeGrowth(deps, actor, PAYERS, async (tx, now) => {
    await lockOffers(tx);
    const before = await currentTerms(tx, now);
    if (before.id !== input.expected_id) throw new AppError("REVISION_CONFLICT", "The offer changed. Reload and try again.");
    if ((await tx.query("SELECT 1 FROM growth_proposals WHERE kind = 'TERMS' AND status = 'PENDING'")).rowCount) throw refuse("Another change to the offer is waiting. Decide about that one first.", "ALREADY_WAITING");
    const id = uuidv7(now.getTime());
    await tx.query("INSERT INTO growth_proposals (id, kind, terms, terms_seen, reason, proposed_by, proposed_at) VALUES ($1, 'TERMS', $2, $3, $4, $5, $6)",
      [id, JSON.stringify(input.terms), before.id, input.reason, actor.userId, now]);
    await writeAudit(tx, actor, { action: "growth.terms_ask", targetKind: "growth_proposal", targetId: id, before, after: input.terms, reason: input.reason, now });
  });
}

export interface PaidOutInput { readonly amount_cents: number; readonly reference: string; readonly note: string }

/** EC-264. At most what we owe; until it is decided, fees don't pay the same money back (credits/repayStore.ts). */
export async function proposePaidOut(deps: AdminDeps, actor: AdminActor, storeId: string, input: PaidOutInput): Promise<AdminGrowth> {
  return changeGrowth(deps, actor, PAYERS, async (tx, now) => {
    if ((await tx.query("SELECT 1 FROM stores WHERE id = $1", [storeId])).rowCount === 0) throw new AppError("NOT_FOUND", "Store not found");
    await assertNotOwnBusiness(tx, actor, storeId);
    // The restaurant reads this note: no names of staff, addresses or numbers in it.
    if (hasContactDetails(input.note)) throw new AppError("VALIDATION_FAILED", "Leave names, emails and phone numbers out. The restaurant can read this note.", { fields: [{ path: "note", code: "contact_details" }] });
    const owed = await lockStoreDebt(tx, storeId);
    if (BigInt(input.amount_cents) > owed) throw new AppError("VALIDATION_FAILED", "That is more than we owe this restaurant.", { reason: "TOO_MUCH", fields: [{ path: "amount_cents", code: "too_big" }] });
    const twice = await tx.query<{ same: boolean }>("SELECT reference = $2 AS same FROM growth_proposals WHERE (reference = $2 AND status <> 'REJECTED') OR (store_id = $1 AND status = 'PENDING') ORDER BY 1 DESC LIMIT 1", [storeId, input.reference]);
    if (twice.rows[0]) throw twice.rows[0].same ? refuse("This Interac number was already written down.", "REFERENCE_USED") : refuse("An e-Transfer to this restaurant is waiting. Decide about that one first.", "ALREADY_WAITING");
    const id = uuidv7(now.getTime());
    await tx.query("INSERT INTO growth_proposals (id, kind, store_id, amount_cents, reference, reason, proposed_by, proposed_at) VALUES ($1, 'PAID_OUT', $2, $3, $4, $5, $6, $7)",
      [id, storeId, input.amount_cents, input.reference, input.note, actor.userId, now]);
    await writeAudit(tx, actor, { action: "store_credit.paid_out_ask", targetKind: "growth_proposal", targetId: id, before: { owed_cents: owed.toString() }, after: { store_id: storeId, amount_cents: input.amount_cents, reference: input.reference }, reason: input.note, now });
  });
}

/** Somebody else, and one of the two is an ADMIN. Both must be allowed today, whatever they were when it was asked: a request by
 *  somebody who left, or who joined that restaurant since, is asked again. */
async function assertSecondPerson(tx: PoolClient, requireMfa: boolean, actor: AdminActor, p: Proposal): Promise<void> {
  if (p.proposed_by === actor.userId) throw refuse("A second person has to approve this change.", "COSIGN_REQUIRED");
  const { rows: [asker] } = await tx.query<{ role: PlatformRole; own: boolean }>(
    `SELECT r.role, EXISTS (SELECT 1 FROM merchant_members m JOIN stores s ON s.merchant_id = m.merchant_id WHERE s.id = $2 AND m.user_id = r.user_id AND m.revoked_at IS NULL) AS own
       FROM platform_roles r WHERE r.user_id = $1 AND r.revoked_at IS NULL AND (NOT $3 OR r.mfa_enrolled_at IS NOT NULL)`, [p.proposed_by, p.store_id, requireMfa]);
  if (!asker || !PAYERS.includes(asker.role) || asker.own) throw refuse("The person who asked may not ask for this any more. Turn it down and ask again.", "ASKER_NOT_ALLOWED");
  if (actor.role !== "ADMIN" && asker.role !== "ADMIN") throw refuse("One of the two people has to be an admin.", "ADMIN_REQUIRED");
}

/** A new offer is a new row from this moment on; people keep the one they started under. */
async function startTerms(tx: PoolClient, actor: AdminActor, p: Proposal, now: Date): Promise<unknown> {
  await lockOffers(tx);
  if ((await currentTerms(tx, now)).id !== p.terms_seen) throw refuse("The offer changed since this was asked. Turn it down and ask again.", "STALE");
  const t = GrowthTerms.parse(p.terms);
  const id = uuidv7(now.getTime());
  await tx.query(
    `INSERT INTO growth_terms (id, effective_from, monthly_budget_cents, referral_each_cents, referral_min_food_cents, hold_days, per_month_max, lifetime_max, review_every_referral,
       reward_cents, reward_orders, reward_min_food_cents, unknown_phone, reason, changed_by, approved_by, created_at) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $2)`,
    [id, now, t.monthly_budget_cents, t.referral_each_cents, t.referral_min_food_cents, t.hold_days, t.per_month_max, t.lifetime_max, t.review_every_referral, t.reward_cents, t.reward_orders,
      t.reward_min_food_cents, t.unknown_phone, p.reason, p.proposed_by, actor.userId]);
  // This month too, but never below what is already promised.
  await tx.query("UPDATE growth_budget_months SET limit_cents = GREATEST(used_cents, $2) WHERE month = $1::date", [budgetMonth(now), t.monthly_budget_cents]);
  return { terms_id: id, ...t };
}

async function writePaidOut(tx: PoolClient, actor: AdminActor, p: Proposal, now: Date): Promise<unknown> {
  const [storeId, cents] = [p.store_id ?? "", BigInt(p.amount_cents ?? 0)];
  await assertNotOwnBusiness(tx, actor, storeId);
  // At most what we owed when it was asked, and that money has left the bank: it is written down as it was sent, also when a refund made
  // our debt smaller since. The balance then goes below zero and later credits settle it.
  await lockStoreDebt(tx, storeId);
  await addStoreEntry(tx, { storeId, kind: "PAID_OUT", cents, orderId: null, key: `paid-out:${p.id}`, now, by: { userId: p.proposed_by, approvedBy: actor.userId, note: p.reason } });
  await enqueueEffect(tx, { topic: "merchant.notify", aggregateId: storeId, effectKey: `credits.paid_out:${p.id}`, availableAt: now, payload: { store_id: storeId, template: "credits.paid_out", channel: "EMAIL", credit_payout_id: p.id } });
  return { store_id: storeId, amount_cents: cents.toString(), reference: p.reference };
}

/** Whoever asked may take it back; approving needs the second person. */
export async function decideProposal(deps: AdminDeps, actor: AdminActor, id: string, input: { readonly approve: boolean; readonly note: string }): Promise<AdminGrowth> {
  return changeGrowth(deps, actor, PAYERS, async (tx, now) => {
    const p = (await tx.query<Proposal>("SELECT id, kind, status, terms, terms_seen, store_id, amount_cents, reference, reason, proposed_by FROM growth_proposals WHERE id = $1 FOR UPDATE", [id])).rows[0];
    if (!p) throw new AppError("NOT_FOUND", "Change not found");
    if (p.status !== "PENDING") throw refuse("This change was already decided", "DECIDED");
    if (input.approve) await assertSecondPerson(tx, deps.requireMfa, actor, p);
    else if (p.proposed_by !== actor.userId) allowRoles(actor, ["ADMIN"]);
    // Decided first: the email and the entry read an approved row.
    await tx.query("UPDATE growth_proposals SET status = $2, decided_by = $3, decided_at = $4 WHERE id = $1", [id, input.approve ? "APPROVED" : "REJECTED", actor.userId, now]);
    const after = !input.approve ? null : p.kind === "TERMS" ? await startTerms(tx, actor, p, now) : await writePaidOut(tx, actor, p, now);
    const action = `${p.kind === "TERMS" ? "growth.terms" : "store_credit.paid_out"}_${input.approve ? "approve" : "refuse"}`;
    await writeAudit(tx, actor, { action, targetKind: "growth_proposal", targetId: id, before: { status: "PENDING", asked_by: p.proposed_by }, after, reason: input.note, now });
  });
}
