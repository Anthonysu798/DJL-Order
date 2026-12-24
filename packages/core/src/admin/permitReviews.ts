// Staff check a permit the owner handed in (09 §2, EC-245). Checking a new one retires the old one in the same step, so a
// store is never without a licence in between. Whoever handed it in can't check it (0053 enforces it too).
import { AppError, type AdminStoreDetail, type PermitReviewBody } from "@maple/contracts";
import { enqueueEffect } from "../outbox/index.ts";
import { inSystemTx } from "../payments/index.ts";
import { allowRoles, assertNotOwnBusiness, assertRecentAdminAuth, writeAudit, type AdminActor, type AdminDeps } from "./adminAccess.ts";
import { readAdminStore } from "./storeQueue.ts";

const TEMPLATE = { FOOD_PREMISES: "permit.food_refused", DRIVER_INSURANCE: "permit.insurance_refused" } as const;

export async function reviewPermit(deps: AdminDeps, actor: AdminActor, permitId: string, body: PermitReviewBody): Promise<AdminStoreDetail> {
  allowRoles(actor, ["OPS", "ADMIN"]);
  const now = deps.clock.now();
  assertRecentAdminAuth(actor, now); // a checked licence is what lets a store sell
  return inSystemTx(deps.pool, async (tx) => {
    const p = (await tx.query<{ store_id: string; kind: keyof typeof TEMPLATE; status: string; submitted_by: string; ended: boolean }>(
      `SELECT p.store_id, p.kind, p.status, p.submitted_by, p.expires_on < ($2::timestamptz AT TIME ZONE s.timezone)::date AS ended
       FROM store_permits p JOIN stores s ON s.id = p.store_id WHERE p.id = $1 FOR UPDATE OF s, p`, [permitId, now])).rows[0];
    if (!p) throw new AppError("NOT_FOUND", "Permit not found");
    if (p.status !== "SUBMITTED") throw new AppError("INVALID_TRANSITION", "This permit was already checked", { reason: "DECIDED" });
    if (p.submitted_by === actor.userId) throw new AppError("INVALID_TRANSITION", "Someone else has to check this one", { reason: "COSIGN_REQUIRED" });
    await assertNotOwnBusiness(tx, actor, p.store_id);
    const verify = body.action === "verify";
    if (verify && p.ended) throw new AppError("INVALID_TRANSITION", "This permit has already run out");
    if (verify) await tx.query("UPDATE store_permits SET status = 'REPLACED' WHERE store_id = $1 AND kind = $2 AND status = 'VERIFIED'", [p.store_id, p.kind]);
    await tx.query("UPDATE store_permits SET status = $2, reviewed_by = $3, reviewed_at = $4, review_note = $5 WHERE id = $1",
      [permitId, verify ? "VERIFIED" : "REJECTED", actor.userId, now, body.note]);
    if (!verify) {
      await enqueueEffect(tx, { topic: "merchant.notify", aggregateId: p.store_id, effectKey: `permit-refused:${permitId}`, availableAt: now,
        payload: { template: TEMPLATE[p.kind], store_id: p.store_id, channel: "EMAIL", permit_id: permitId } });
    }
    await writeAudit(tx, actor, { action: `permit.${body.action}`, targetKind: "store", targetId: p.store_id, before: { permit_id: permitId, kind: p.kind }, after: { status: verify ? "VERIFIED" : "REJECTED" }, reason: body.note, now });
    return readAdminStore(tx, deps, actor, p.store_id);
  });
}
