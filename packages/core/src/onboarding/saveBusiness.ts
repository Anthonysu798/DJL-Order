// Step 2 "Your business" (08 §3). Without merchant_id: creates the merchant (status ONBOARDING) with the caller as its
// OWNER (MRC-002); behind capability `signup.merchants`. With merchant_id: OWNER edits it while still ONBOARDING.
// A missing GST/HST number is allowed and flagged (blocker GST_HST_NUMBER, notice GST_HST_MISSING).
import { AppError, type BusinessStep, type OnboardingStatus } from "@maple/contracts";
import { screenMerchantText } from "@maple/domain";
import { uuidv7 } from "@maple/db";
import type { PoolClient } from "pg";
import type { MerchantActor } from "../access/index.ts";
import { capabilityEnabled } from "../access/index.ts";
import { ownerDbContext, requireMerchantOwner } from "./ownerScope.ts";
import type { OnboardingDeps, StepOptions, StepResult } from "./ports.ts";
import { runStep } from "./readStatus.ts";

/** Businesses one person may have in onboarding at once (abuse guard). */
export const MAX_ONBOARDING_MERCHANTS = 3;

function columns(input: BusinessStep): unknown[] {
  const name = screenMerchantText("STORE_NAME", input.operating_name);
  if (name.status !== "OK") {
    throw new AppError("UNSAFE_TEXT", "This name can't be used. Remove links, contact details or instructions.", { fields: [{ path: "operating_name", code: name.status }] });
  }
  return [input.legal_name, name.text, input.business_type, input.business_number, input.gst_hst_number, input.qst_number,
    input.contact_email.toLowerCase(), input.contact_phone_e164];
}

async function create(tx: PoolClient, merchantId: string, userId: string, values: unknown[], now: Date): Promise<void> {
  if (!(await capabilityEnabled(tx, "signup.merchants"))) throw new AppError("CHANNEL_PAUSED", "New restaurant sign-ups are paused. Try again later.");
  const open = await tx.query<{ n: number }>(
    `SELECT count(*)::int AS n FROM merchant_members mm JOIN merchants m ON m.id = mm.merchant_id
     WHERE mm.user_id = $1 AND mm.role = 'OWNER' AND mm.revoked_at IS NULL AND m.status = 'ONBOARDING'`, [userId]);
  if ((open.rows[0]?.n ?? 0) >= MAX_ONBOARDING_MERCHANTS) throw new AppError("RATE_LIMITED", "Finish setting up your other business first.");
  await tx.query(
    `INSERT INTO merchants (id, legal_name, operating_name, business_type, business_number, gst_hst_number, qst_number,
       contact_email, contact_phone_e164, created_at) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`, [merchantId, ...values, now]);
  await tx.query("INSERT INTO merchant_members (merchant_id, user_id, role, created_at) VALUES ($1, $2, 'OWNER', $3)", [merchantId, userId, now]);
}

async function update(tx: PoolClient, merchantId: string, userId: string, values: unknown[]): Promise<void> {
  await requireMerchantOwner(tx, merchantId, userId);
  const done = await tx.query(
    `UPDATE merchants SET legal_name = $2, operating_name = $3, business_type = $4, business_number = $5, gst_hst_number = $6,
       qst_number = $7, contact_email = $8, contact_phone_e164 = $9, version = version + 1
     WHERE id = $1 AND status = 'ONBOARDING'`, [merchantId, ...values]);
  if (done.rowCount === 0) throw new AppError("INVALID_TRANSITION", "Business details can be changed by support once you are live.");
}

export async function saveBusiness(
  deps: OnboardingDeps, actor: MerchantActor, input: BusinessStep, options: StepOptions = {},
): Promise<StepResult<OnboardingStatus>> {
  const values = columns(input);
  const existing = input.merchant_id;
  if (existing && !actor.merchantIds.includes(existing)) throw new AppError("NOT_FOUND", "Business not found");
  const merchantId = existing ?? uuidv7(deps.clock.now().getTime());
  const ctx = { ...ownerDbContext(actor, existing ? undefined : merchantId), userId: actor.userId, actorKey: `user:${actor.userId}` };
  return runStep(deps, ctx, { operation: "business", request: input, options }, async (tx, now) => {
    if (existing) await update(tx, merchantId, actor.userId, values);
    else await create(tx, merchantId, actor.userId, values, now);
    return { merchantId };
  });
}
