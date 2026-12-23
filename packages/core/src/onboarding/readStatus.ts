// Resolves which onboarding the caller is looking at and reads its status, inside one transaction. Steps share it
// so each POST answers with the same shape as GET (08 §10: "each returns next step + completion %").
import { AppError, type OnboardingStatus } from "@maple/contracts";
import { withActor, type DbActorContext } from "@maple/db";
import type { PoolClient } from "pg";
import { IDEMPOTENCY_TTL_MS, withIdempotency } from "../idempotency/index.ts";
import { readMerchantFacts, readStoreFacts } from "./facts.ts";
import { requireMerchantOwner } from "./ownerScope.ts";
import type { OnboardingDeps, StepOptions, StepResult } from "./ports.ts";
import { buildStatus } from "./status.ts";

export interface OnboardingTarget { readonly storeId?: string; readonly merchantId?: string }

/** Default target: the newest store the caller owns that is still in onboarding, else a business with no store yet. */
async function defaultTarget(tx: PoolClient, userId: string): Promise<OnboardingTarget> {
  const store = await tx.query<{ id: string }>(
    `SELECT s.id FROM stores s JOIN merchant_members m ON m.merchant_id = s.merchant_id
     WHERE m.user_id = $1 AND m.role = 'OWNER' AND m.revoked_at IS NULL AND s.status IN ('DRAFT', 'READY_FOR_REVIEW')
     ORDER BY (s.status = 'DRAFT') DESC, s.created_at DESC, s.id DESC LIMIT 1`, [userId]);
  if (store.rows[0]) return { storeId: store.rows[0].id };
  const merchant = await tx.query<{ merchant_id: string }>(
    `SELECT m.merchant_id FROM merchant_members m
     WHERE m.user_id = $1 AND m.role = 'OWNER' AND m.revoked_at IS NULL
       AND NOT EXISTS (SELECT 1 FROM stores s WHERE s.merchant_id = m.merchant_id)
     ORDER BY m.created_at DESC, m.merchant_id DESC LIMIT 1`, [userId]);
  return merchant.rows[0] ? { merchantId: merchant.rows[0].merchant_id } : {};
}

export async function readOnboardingStatus(tx: PoolClient, userId: string, target: OnboardingTarget, now: Date): Promise<OnboardingStatus> {
  const t = target.storeId || target.merchantId ? target : await defaultTarget(tx, userId);
  if (t.storeId) {
    const owner = await tx.query<{ merchant_id: string }>("SELECT merchant_id FROM stores WHERE id = $1", [t.storeId]);
    const merchantId = owner.rows[0]?.merchant_id;
    if (!merchantId) throw new AppError("NOT_FOUND", "Store not found");
    await requireMerchantOwner(tx, merchantId, userId);
    return buildStatus(await readMerchantFacts(tx, merchantId), await readStoreFacts(tx, t.storeId, now));
  }
  if (t.merchantId) {
    await requireMerchantOwner(tx, t.merchantId, userId);
    return buildStatus(await readMerchantFacts(tx, t.merchantId), null);
  }
  return buildStatus(null, null);
}

/**
 * One onboarding step: `write` runs in the transaction and names the target; the response is the fresh status.
 * With an Idempotency-Key the whole step is stored and a replay returns the first answer (AGENTS §5).
 */
export async function runStep(
  deps: Pick<OnboardingDeps, "pool" | "clock">, ctx: DbActorContext & { userId: string; actorKey: string },
  step: { operation: string; request: unknown; options: StepOptions },
  write: (tx: PoolClient, now: Date) => Promise<OnboardingTarget>,
): Promise<StepResult<OnboardingStatus>> {
  const now = deps.clock.now();
  return withActor(deps.pool, ctx, async (tx) => {
    const run = async () => ({ status: 200, body: await readOnboardingStatus(tx, ctx.userId, await write(tx, now), now) });
    const key = step.options.idempotencyKey;
    if (!key) return { body: (await run()).body, replayed: false };
    const r = await withIdempotency(tx, {
      actorKey: ctx.actorKey, operation: `onboarding.${step.operation}`, key, request: step.request, ttlMs: IDEMPOTENCY_TTL_MS.DEFAULT, now,
    }, run);
    return { body: r.body, replayed: r.replayed };
  });
}
