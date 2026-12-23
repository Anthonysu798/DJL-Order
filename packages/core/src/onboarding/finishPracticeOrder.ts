// "Send me a test order" (08 §3 step 9). The practice order lives only on the owner's screen: no cart, payment or orders
// row exists, so it can never be charged, reported or mixed up with a real one. Finishing Accept → Ready → code 1234
// records practice_order_at, which the LIVE checklist reads (09 §2 #10). Doing it again changes nothing.
import { AppError, type OnboardingStatus, type PracticeOrderDone } from "@maple/contracts";
import { withActor } from "@maple/db";
import { requireRole, type MerchantActor } from "../access/index.ts";
import { ownerDbContext, requireMerchantOwner } from "./ownerScope.ts";
import type { OnboardingDeps } from "./ports.ts";
import { readOnboardingStatus } from "./readStatus.ts";

export async function finishPracticeOrder(
  deps: Pick<OnboardingDeps, "pool" | "clock">, actor: MerchantActor, input: PracticeOrderDone,
): Promise<OnboardingStatus> {
  requireRole(actor, input.store_id, "OWNER");
  const now = deps.clock.now();
  return withActor(deps.pool, ownerDbContext(actor), async (tx) => {
    const { rows } = await tx.query<{ merchant_id: string }>("SELECT merchant_id FROM stores WHERE id = $1 AND status <> 'RETIRED' FOR UPDATE", [input.store_id]);
    if (!rows[0]) throw new AppError("NOT_FOUND", "Store not found");
    await requireMerchantOwner(tx, rows[0].merchant_id, actor.userId);
    await tx.query("UPDATE stores SET practice_order_at = $2, version = version + 1 WHERE id = $1 AND practice_order_at IS NULL", [input.store_id, now]);
    return readOnboardingStatus(tx, actor.userId, { storeId: input.store_id }, now);
  });
}
