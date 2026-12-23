// Step 4 "Hours" (08 §3): exactly PUT /stores/{id}/hours (replaceHours: ≥ 1 window, full replace, optimistic lock),
// limited to the OWNER of a DRAFT store. Replays are safe without an idempotency record: the version check turns a
// repeated request into REVISION_CONFLICT instead of a second write.
import type { HoursStep, OnboardingStatus } from "@maple/contracts";
import { withActor } from "@maple/db";
import { merchantDbContext, requireRole, type MerchantActor } from "../access/index.ts";
import { replaceHours } from "../stores/index.ts";
import { getOnboarding } from "./getOnboarding.ts";
import { lockDraftStore } from "./ownerScope.ts";
import type { OnboardingDeps, StepResult } from "./ports.ts";

export async function saveHours(deps: Pick<OnboardingDeps, "pool" | "clock">, actor: MerchantActor, input: HoursStep): Promise<StepResult<OnboardingStatus>> {
  requireRole(actor, input.store_id, "OWNER");
  await withActor(deps.pool, merchantDbContext(actor), (tx) => lockDraftStore(tx, input.store_id, actor.userId, input.expected_version));
  const { store_id: storeId, ...hours } = input;
  await replaceHours(deps, actor, storeId, hours);
  return { body: await getOnboarding(deps, actor, { storeId }), replayed: false };
}
