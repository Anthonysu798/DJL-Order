// CHK-002: before a checkout moves to another quote, its unpaid provider session must be expired. Runs with no
// transaction open (AGENTS §5: no external call inside a DB transaction); the row changes only after the provider answers.
import { AppError } from "@maple/contracts";
import { withActor } from "@maple/db";
import { customerDbContext, type CommerceDeps, type CustomerActor } from "../cart/index.ts";
import type { CheckoutRecord } from "./checkoutRows.ts";

export async function expireOpenSession(deps: CommerceDeps, actor: CustomerActor, checkout: CheckoutRecord): Promise<void> {
  if (!checkout.sessionId || !checkout.stripeAccountId) {
    // /pay is between "started" and "session stored"; the outcome is not known yet. Retry shortly (reconcile settles it).
    throw new AppError("CART_LOCKED", "A payment is being set up for this cart; try again in a moment", { reason: "PAYMENT_IN_PROGRESS" });
  }
  const { status } = await deps.payments.expireCheckoutSession(checkout.sessionId, checkout.stripeAccountId);
  if (status === "complete") throw new AppError("CART_LOCKED", "This cart has already been paid for", { reason: "PAID" });
  await withActor(deps.pool, customerDbContext(actor), async (tx) => {
    await tx.query(
      "UPDATE checkouts SET status = 'SUPERSEDED', version = version + 1 WHERE id = $1 AND payment_attempt = $2 AND status = 'AWAITING_PAYMENT'",
      [checkout.id, checkout.paymentAttempt]);
  });
}
