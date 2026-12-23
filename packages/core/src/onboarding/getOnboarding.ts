// GET /v1/merchant/onboarding (OWNER): per-step status, completion %, next step, LIVE blockers (08 §3, §10).
// Without ids it shows the caller's newest onboarding store, else their business without a store, else step 2.
import type { OnboardingStatus } from "@maple/contracts";
import { withActor } from "@maple/db";
import { merchantDbContext, requireRole, type MerchantActor } from "../access/index.ts";
import type { OnboardingDeps } from "./ports.ts";
import { readOnboardingStatus, type OnboardingTarget } from "./readStatus.ts";

export async function getOnboarding(
  deps: Pick<OnboardingDeps, "pool" | "clock">, actor: MerchantActor, target: OnboardingTarget = {},
): Promise<OnboardingStatus> {
  if (target.storeId) requireRole(actor, target.storeId, "OWNER");
  return withActor(deps.pool, merchantDbContext(actor), (tx) => readOnboardingStatus(tx, actor.userId, target, deps.clock.now()));
}
