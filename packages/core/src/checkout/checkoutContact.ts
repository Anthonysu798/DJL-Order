// POST /v1/checkouts/{id}/contact (03 §5.2 step 2, CHK-007). Email and phone are encrypted at rest; only a masked email
// and the pickup name are ever shown back. Marketing consent is a separate, unchecked-by-default choice with a timestamp.
import { AppError, type CheckoutContactBody, type CheckoutReview } from "@maple/contracts";
import { withActor } from "@maple/db";
import { cleanCustomerText } from "@maple/domain";
import { customerDbContext, type CommerceDeps, type CustomerActor } from "../cart/index.ts";
import { loadCheckout } from "./checkoutRows.ts";
import { buildReview } from "./checkoutSession.ts";
import { encryptPii } from "../pii/index.ts";
import { maskEmail } from "../team/index.ts";

export async function setCheckoutContact(
  deps: CommerceDeps, actor: CustomerActor, checkoutId: string, body: CheckoutContactBody,
): Promise<CheckoutReview> {
  const now = deps.clock.now();
  const email = deps.normalizeEmail(body.email);
  if (!email) throw new AppError("VALIDATION_FAILED", "Enter a valid email address", { field: "email" });
  const firstName = cleanCustomerText(body.first_name, 40).text ?? "";
  if (firstName.length === 0) throw new AppError("VALIDATION_FAILED", "Enter your first name", { field: "first_name" });
  return withActor(deps.pool, customerDbContext(actor), async (tx) => {
    const checkout = await loadCheckout(tx, checkoutId, true);
    // Contact feeds the provider session (receipt email); once payment has started it is frozen for that version.
    if (checkout.status !== "OPEN") throw new AppError("INVALID_TRANSITION", "Contact details can't change now", { status: checkout.status });
    await tx.query(
      `UPDATE checkouts SET contact_email_enc = $2, contact_email_hash = $3, contact_email_masked = $4, contact_phone_enc = $5,
         contact_first_name = $6, contact_last_initial = $7, marketing_opt_in = $8, marketing_consent_at = $9,
         locale = COALESCE($10, locale), version = version + 1
       WHERE id = $1`,
      [checkout.id, encryptPii(deps.piiKey, email), deps.emailHash(email), maskEmail(email),
        body.phone ? encryptPii(deps.piiKey, body.phone) : null, firstName, body.last_initial.toUpperCase(),
        body.marketing_opt_in, body.marketing_opt_in ? now : null, body.locale ?? null]);
    return buildReview(tx, checkout.id, now, deps.piiKey);
  });
}
