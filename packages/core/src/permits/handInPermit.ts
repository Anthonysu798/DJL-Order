// The owner hands in a permit (onboarding and Settings). It counts only after staff checked it (0053: nobody can check
// their own). One of each kind waits at a time, so a second tap is refused instead of queued twice.
import { AppError, type HandInPermitBody, type StorePermits } from "@maple/contracts";
import { screenMerchantText } from "@maple/domain";
import { uuidv7, withActor } from "@maple/db";
import type { Pool } from "pg";
import { merchantDbContext, requireRole, type MerchantActor } from "../access/index.ts";
import { readPermits } from "./permitRows.ts";

export interface PermitDeps { readonly pool: Pool; readonly clock: { now(): Date } }

export async function getPermits(deps: PermitDeps, actor: MerchantActor, storeId: string): Promise<StorePermits> {
  requireRole(actor, storeId, "MANAGER");
  return withActor(deps.pool, merchantDbContext(actor), (tx) => readPermits(tx, storeId, deps.clock.now()));
}

export async function handInPermit(deps: PermitDeps, actor: MerchantActor, storeId: string, body: HandInPermitBody): Promise<StorePermits> {
  requireRole(actor, storeId, "OWNER");
  const issuer = screenMerchantText("STORE_NAME", body.issuer);
  if (issuer.status === "BLOCK" || issuer.text.length < 2) throw new AppError("UNSAFE_TEXT", "Please use plain words, without links", { fields: [{ path: "issuer", code: "unsafe" }] });
  const now = deps.clock.now();
  return withActor(deps.pool, merchantDbContext(actor), async (tx) => {
    const s = (await tx.query<{ retired: boolean; past: boolean; far: boolean; waiting: boolean }>(
      `SELECT status = 'RETIRED' AS retired, $2::date < ($3::timestamptz AT TIME ZONE timezone)::date AS past,
         $2::date > ($3::timestamptz AT TIME ZONE timezone)::date + interval '5 years' AS far,
         EXISTS (SELECT 1 FROM store_permits p WHERE p.store_id = stores.id AND p.kind = $4 AND p.status = 'SUBMITTED') AS waiting
       FROM stores WHERE id = $1 FOR UPDATE`, [storeId, body.expires_on, now, body.kind])).rows[0];
    if (!s) throw new AppError("NOT_FOUND", "Store not found");
    if (s.retired) throw new AppError("INVALID_TRANSITION", "This store is closed for good");
    if (s.past) throw new AppError("VALIDATION_FAILED", "This permit has already run out", { fields: [{ path: "expires_on", code: "past" }] });
    if (s.far) throw new AppError("VALIDATION_FAILED", "Check the year: permits don't run that long", { fields: [{ path: "expires_on", code: "too_far" }] });
    if (s.waiting) throw new AppError("INVALID_TRANSITION", "We are still checking the last one you sent", { reason: "PERMIT_WAITING" });
    await tx.query(
      "INSERT INTO store_permits (id, store_id, kind, number, issuer, expires_on, submitted_by, submitted_at) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)",
      [uuidv7(now.getTime()), storeId, body.kind, body.number, issuer.text, body.expires_on, actor.userId, now]);
    return readPermits(tx, storeId, now);
  });
}
