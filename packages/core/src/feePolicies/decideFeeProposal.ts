// An ADMIN tells the restaurants, approves or rejects (ADM-011). Approval never comes from the person who proposed, never
// reaches back in time, and leaves quotes already made on their own terms (EC-042: a quote names its policy row).
import { AppError, type FeeDecision, type FeePolicies } from "@maple/contracts";
import { uuidv7 } from "@maple/db";
import { assertFeeNotice, DomainError, FEE_NOTICE_MS } from "@maple/domain";
import type { PoolClient } from "pg";
import { allowRoles, assertRecentAdminAuth, writeAudit, type AdminActor, type AdminDeps } from "../admin/index.ts";
import { enqueueEffect } from "../outbox/index.ts";
import { inSystemTx } from "../payments/index.ts";
import { affectedStores, needsNotice, type PolicyDbRow, type ProposalDbRow } from "./feeRows.ts";
import { listFeePolicies } from "./listFeePolicies.ts";

const refuse = (message: string, reason: string) => new AppError("INVALID_TRANSITION", message, { reason });

async function tellRestaurants(tx: PoolClient, p: ProposalDbRow, template: string): Promise<number> {
  const stores = await affectedStores(tx, p);
  for (const id of stores) {
    await enqueueEffect(tx, { topic: "merchant.notify", aggregateId: id, effectKey: `${template}:${p.id}:${id}`, payload: { template, store_id: id, channel: "EMAIL", fee_proposal_id: p.id } });
  }
  return stores.length;
}

async function notify(tx: PoolClient, p: ProposalDbRow, now: Date): Promise<unknown> {
  if (p.merchant_notified_at) throw refuse("The restaurants were already told", "ALREADY_NOTIFIED");
  if (!await needsNotice(tx, p)) throw refuse("This change needs no notice", "NO_NOTICE_NEEDED");
  if (p.effective_from.getTime() - now.getTime() < FEE_NOTICE_MS) throw refuse("It starts in less than 14 days. Reject it and propose a later date.", "NOTICE_TOO_LATE");
  await tx.query("UPDATE fee_policy_proposals SET merchant_notified_at = $2 WHERE id = $1", [p.id, now]);
  return { stores: await tellRestaurants(tx, p, "fee.change") };
}

/** Ends the terms in force where the new ones start. A temporary change puts the old terms back when it ends. */
async function putInForce(tx: PoolClient, p: ProposalDbRow, actor: AdminActor, from: Date, now: Date): Promise<string> {
  const { rows } = await tx.query<PolicyDbRow>(
    `SELECT id, payer, amount_cents, effective_from, effective_to, merchant_notified_at FROM fee_policies
      WHERE store_id IS NOT DISTINCT FROM $1 AND tstzrange(effective_from, effective_to) && tstzrange($2, $3) ORDER BY effective_from FOR UPDATE`, [p.store_id, from, p.effective_to]);
  if (rows.some((r) => r.effective_from >= from)) throw refuse("Another change is already planned for that time", "FEE_SCHEDULED");
  const add = async (r: { payer: string; amount_cents: string; notified: Date | null }, start: Date, end: Date | null) => {
    const id = uuidv7(now.getTime());
    await tx.query("INSERT INTO fee_policies (id, store_id, payer, amount_cents, effective_from, effective_to, approved_by, merchant_notified_at, created_at) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)",
      [id, p.store_id, r.payer, r.amount_cents, start, end, actor.userId, r.notified, now]);
    return id;
  };
  const old = rows[0];
  if (old) await tx.query("UPDATE fee_policies SET effective_to = $2 WHERE id = $1", [old.id, from]);
  const id = await add({ payer: p.payer, amount_cents: p.amount_cents, notified: p.merchant_notified_at }, from, p.effective_to);
  if (old && p.effective_to && (!old.effective_to || old.effective_to > p.effective_to)) {
    await add({ payer: old.payer, amount_cents: old.amount_cents, notified: old.merchant_notified_at }, p.effective_to, old.effective_to);
  }
  return id;
}

async function approve(tx: PoolClient, p: ProposalDbRow, actor: AdminActor, now: Date): Promise<unknown> {
  if (p.proposed_by === actor.userId) throw refuse("A second person has to approve this change.", "COSIGN_REQUIRED");
  try {
    assertFeeNotice(await needsNotice(tx, p), p.merchant_notified_at, p.effective_from);
  } catch (error) {
    if (error instanceof DomainError) throw refuse(error.message, "NOTICE_REQUIRED");
    throw error;
  }
  const from = p.effective_from > now ? p.effective_from : now; // never retroactive
  if (p.effective_to && p.effective_to <= from) throw refuse("This change would already be over", "FEE_OVER");
  const policyId = await putInForce(tx, p, actor, from, now);
  await tx.query("UPDATE fee_policy_proposals SET status = 'APPROVED', decided_by = $2, decided_at = $3, policy_id = $4 WHERE id = $1", [p.id, actor.userId, now, policyId]);
  return { policy_id: policyId, effective_from: from.toISOString() };
}

async function reject(tx: PoolClient, p: ProposalDbRow, actor: AdminActor, now: Date): Promise<unknown> {
  await tx.query("UPDATE fee_policy_proposals SET status = 'REJECTED', decided_by = $2, decided_at = $3 WHERE id = $1", [p.id, actor.userId, now]);
  return { told_again: p.merchant_notified_at ? await tellRestaurants(tx, p, "fee.change_off") : 0 };
}

export async function decideFeeProposal(deps: AdminDeps, actor: AdminActor, id: string, d: FeeDecision): Promise<FeePolicies> {
  allowRoles(actor, d.action === "reject" ? ["FINANCE", "ADMIN"] : ["ADMIN"]);
  const now = deps.clock.now();
  assertRecentAdminAuth(actor, now);
  await inSystemTx(deps.pool, async (tx) => {
    const p = (await tx.query<ProposalDbRow>("SELECT * FROM fee_policy_proposals WHERE id = $1 FOR UPDATE", [id])).rows[0];
    if (!p) throw new AppError("NOT_FOUND", "Fee change not found");
    if (p.status !== "PENDING") throw refuse("This change was already decided", "DECIDED");
    if (actor.role === "FINANCE" && p.proposed_by !== actor.userId) throw new AppError("ROLE_NOT_ALLOWED", "You can only take back your own proposal");
    await tx.query("SELECT pg_advisory_xact_lock(hashtext($1))", [`fee:${p.store_id ?? "default"}`]);
    const after = d.action === "notify" ? await notify(tx, p, now) : d.action === "approve" ? await approve(tx, p, actor, now) : await reject(tx, p, actor, now);
    await writeAudit(tx, actor, { action: `fee.${d.action}`, targetKind: "fee_policy", targetId: p.id, before: { status: p.status }, after, reason: d.reason, now });
  });
  return listFeePolicies(deps, actor);
}
