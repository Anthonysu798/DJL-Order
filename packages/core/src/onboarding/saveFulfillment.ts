// Step 7 "Pickup & delivery" (08 §3): pickup on/off + instructions, prep time, accept timer, min order, delivery mode
// and one radius zone. DJL Order couriers can be chosen anywhere; where DJL Order has none switched on, the owner is told
// (notice MAPLE_COURIERS_OFF) and no delivery is offered until it does (courierEnabled fails closed).
import { AppError, type FulfillmentStep, type OnboardingStatus } from "@maple/contracts";
import { screenMerchantText } from "@maple/domain";
import { requireRole, type MerchantActor } from "../access/index.ts";
import { checkDeliveryTerms, replaceZones, STORE_DELIVERY_MODE } from "../stores/index.ts";
import { lockDraftStore, ownerDbContext } from "./ownerScope.ts";
import type { OnboardingDeps, StepOptions, StepResult } from "./ports.ts";
import { runStep } from "./readStatus.ts";
import { FULFILLMENT_STEP } from "./status.ts";

function pickupText(value: string | null): string | null {
  if (value === null || value.trim() === "") return null;
  const r = screenMerchantText("PICKUP_INSTRUCTIONS", value);
  if (r.status !== "OK") throw new AppError("UNSAFE_TEXT", "These instructions can't be used. Remove links, contact details or instructions to AI.", { fields: [{ path: "pickup_instructions", code: r.status }] });
  return r.text;
}

export async function saveFulfillment(
  deps: Pick<OnboardingDeps, "pool" | "clock">, actor: MerchantActor, input: FulfillmentStep, options: StepOptions = {},
): Promise<StepResult<OnboardingStatus>> {
  requireRole(actor, input.store_id, "OWNER");
  checkDeliveryTerms(input.delivery);
  const instructions = pickupText(input.pickup_instructions);
  const ctx = { ...ownerDbContext(actor), userId: actor.userId, actorKey: `user:${actor.userId}` };
  return runStep(deps, ctx, { operation: "fulfillment", request: input, options }, async (tx, now) => {
    await lockDraftStore(tx, input.store_id, actor.userId, input.expected_version);
    await tx.query(
      `UPDATE stores SET accepts_pickup = $2, pickup_instructions = $3, prep_time_minutes = $4, accept_timeout_seconds = $5,
         min_order_cents = $6, accepts_delivery = $7, delivery_mode = coalesce($8, delivery_mode),
         onboarding_steps = ARRAY(SELECT DISTINCT x FROM unnest(onboarding_steps || $9::smallint) AS x ORDER BY x), version = version + 1
       WHERE id = $1`,
      [input.store_id, input.accepts_pickup, instructions, input.prep_time_minutes, input.accept_timeout_seconds, input.min_order_cents,
        input.delivery.mode !== "OFF", STORE_DELIVERY_MODE[input.delivery.mode], FULFILLMENT_STEP]);
    await replaceZones(tx, input.store_id, input.delivery, now);
    return { storeId: input.store_id };
  });
}
