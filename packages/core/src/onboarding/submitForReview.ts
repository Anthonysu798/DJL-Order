// Step 9 "Submit for review" (08 §3): DRAFT → READY_FOR_REVIEW through the store machine (01 §4.8). The required
// steps must be saved; LIVE blockers are returned for the owner and re-checked by the reviewer (09 §2), not enforced
// here, because the machine needs LIVE facts only for → LIVE. Emails the owners "We're reviewing {store}".
import { AppError, type OnboardingStatus, type SubmitStep } from "@maple/contracts";
import { DomainError, transitionStore, type StoreStatus } from "@maple/domain";
import { requireRole, type MerchantActor } from "../access/index.ts";
import { enqueueEffect } from "../outbox/index.ts";
import { addStaffNotice } from "../staffNotices/index.ts";
import { lockDraftStore, ownerDbContext } from "./ownerScope.ts";
import type { OnboardingDeps, StepOptions, StepResult } from "./ports.ts";
import { readOnboardingStatus, runStep } from "./readStatus.ts";
import { missingForSubmit } from "./status.ts";

function nextStatus(): StoreStatus {
  try {
    return transitionStore({ from: "DRAFT", to: "READY_FOR_REVIEW", actor: "OWNER" });
  } catch (error) {
    if (error instanceof DomainError) throw new AppError("INVALID_TRANSITION", error.message, { ...error.details });
    throw error;
  }
}

export async function submitForReview(
  deps: Pick<OnboardingDeps, "pool" | "clock">, actor: MerchantActor, input: SubmitStep, options: StepOptions = {},
): Promise<StepResult<OnboardingStatus>> {
  requireRole(actor, input.store_id, "OWNER");
  const ctx = { ...ownerDbContext(actor), userId: actor.userId, actorKey: `user:${actor.userId}` };
  return runStep(deps, ctx, { operation: "submit", request: input, options }, async (tx, now) => {
    const store = await lockDraftStore(tx, input.store_id, actor.userId, input.expected_version);
    if (store.reapplyAfter && store.reapplyAfter > now) {
      throw new AppError("INVALID_TRANSITION", "This store can be submitted again later.", { reapply_after: store.reapplyAfter.toISOString() });
    }
    const missing = missingForSubmit(await readOnboardingStatus(tx, actor.userId, { storeId: store.id }, now));
    if (missing.length > 0) throw new AppError("INVALID_TRANSITION", "Finish the remaining steps before submitting.", { missing_steps: missing });
    await tx.query("UPDATE stores SET status = $2, submitted_at = $3, review_note = NULL, version = version + 1 WHERE id = $1", [store.id, nextStatus(), now]);
    await enqueueEffect(tx, {
      topic: "merchant.notify", aggregateId: store.id, effectKey: `store-in-review:${store.id}:${store.version + 1}`,
      payload: { template: "merchant.store_in_review", store_id: store.id, channel: "EMAIL" },
    });
    // 09 §17: the reviewers' bell. Written as the owner, who may announce their own store and nothing else (0067).
    await addStaffNotice(tx, { kind: "STORE_SUBMITTED", targetId: store.id, eventKey: `store-submitted:${store.id}:${store.version + 1}`, now });
    return { storeId: store.id };
  });
}
