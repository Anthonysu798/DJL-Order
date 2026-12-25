// FINANCE (or an ADMIN) writes a fee change down; nothing changes until someone else approves it (09 §1, §6).
import { AppError, type FeePolicies, type FeeProposalBody } from "@maple/contracts";
import { uuidv7 } from "@maple/db";
import { MINUTE_MS } from "@maple/domain";
import { allowRoles, assertRecentAdminAuth, writeAudit, type AdminActor, type AdminDeps } from "../admin/index.ts";
import { inSystemTx } from "../payments/index.ts";
import { addStaffNotice } from "../staffNotices/index.ts";
import { listFeePolicies } from "./listFeePolicies.ts";

export async function proposeFeePolicy(deps: AdminDeps, actor: AdminActor, body: FeeProposalBody): Promise<FeePolicies> {
  allowRoles(actor, ["FINANCE", "ADMIN"]);
  const now = deps.clock.now();
  assertRecentAdminAuth(actor, now);
  const from = new Date(body.effective_from);
  if (from.getTime() < now.getTime() - 5 * MINUTE_MS) throw new AppError("VALIDATION_FAILED", "A fee can't change in the past", { field: "effective_from" });
  await inSystemTx(deps.pool, async (tx) => {
    if (body.store_id && (await tx.query("SELECT 1 FROM stores WHERE id = $1", [body.store_id])).rowCount === 0) throw new AppError("NOT_FOUND", "Store not found");
    const id = uuidv7(now.getTime());
    const added = await tx.query(
      `INSERT INTO fee_policy_proposals (id, store_id, payer, amount_cents, effective_from, effective_to, reason, proposed_by, created_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) ON CONFLICT DO NOTHING`,
      [id, body.store_id, body.payer, body.amount_cents, from, body.effective_to, body.reason, actor.userId, now]);
    if (added.rowCount === 0) throw new AppError("INVALID_TRANSITION", "A change is already waiting for a decision here", { reason: "FEE_PENDING" });
    await writeAudit(tx, actor, {
      action: "fee.propose", targetKind: "fee_policy", targetId: id, before: null, reason: body.reason, now,
      after: { store_id: body.store_id, payer: body.payer, amount_cents: body.amount_cents, effective_from: body.effective_from, effective_to: body.effective_to },
    });
    await addStaffNotice(tx, { kind: "FEE_PROPOSED", targetId: id, actorId: actor.userId, eventKey: `fee:${id}`, now }); // 09 §17: someone else has to decide
  });
  return listFeePolicies(deps, actor);
}
