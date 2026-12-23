// Step 8 "Agreement" (08 §3): the OWNER accepts the current merchant terms with a typed-name signature and picks who
// pays the $1 DJL Order fee; that choice becomes the store's fee_policies row (0014 onboarding_set_fee_payer, platform
// default amount). Agreement and fee payer are owner money/legal actions: recent sign-in required (08 §2, MRC-016).
import { AppError, type AgreementStep, type OnboardingStatus } from "@maple/contracts";
import { uuidv7 } from "@maple/db";
import { requireRole, type MerchantActor } from "../access/index.ts";
import { lockDraftStore, ownerDbContext } from "./ownerScope.ts";
import type { OnboardingDeps, StepOptions, StepResult } from "./ports.ts";
import { runStep } from "./readStatus.ts";

/** 08 §2 says ≤ 15 min; AGENTS §5 says ≤ 10 min for money actions. The stricter one applies. */
export const AGREEMENT_RECENT_AUTH_MS = 10 * 60_000;

function feeError(error: unknown): unknown {
  const code = (error as { code?: string }).code;
  if (code === "42501") return new AppError("ROLE_NOT_ALLOWED", "Only an owner can accept the agreement");
  if (code === "P0002") return new AppError("INTERNAL", "Fee settings are unavailable. Try again later.");
  return error;
}

export async function acceptAgreement(
  deps: Pick<OnboardingDeps, "pool" | "clock">, actor: MerchantActor, input: AgreementStep, options: StepOptions = {},
): Promise<StepResult<OnboardingStatus>> {
  requireRole(actor, input.store_id, "OWNER");
  const now = deps.clock.now();
  if (!options.recentAuthAt || now.getTime() - options.recentAuthAt.getTime() > AGREEMENT_RECENT_AUTH_MS) {
    throw new AppError("STEP_UP_REQUIRED", "For your security, confirm it's you with a new code first.");
  }
  const ctx = { ...ownerDbContext(actor), userId: actor.userId, actorKey: `user:${actor.userId}` };
  return runStep(deps, ctx, { operation: "agreement", request: input, options }, async (tx, at) => {
    const store = await lockDraftStore(tx, input.store_id, actor.userId);
    await tx.query(
      `UPDATE merchants SET agreement_version = $2, agreement_accepted_at = $3, agreement_accepted_by = $4, agreement_signed_name = $5,
         version = version + 1 WHERE id = $1`,
      [store.merchantId, input.agreement_version, at, actor.userId, input.signed_name]);
    await tx.query("SELECT onboarding_set_fee_payer($1, $2, $3, $4)", [uuidv7(at.getTime()), input.store_id, input.fee_payer, at])
      .catch((error: unknown) => { throw feeError(error); });
    return { storeId: input.store_id };
  });
}
