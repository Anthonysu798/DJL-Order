// POST /v1/checkouts/{id}/cutlery (S7, 03 §5.2). Cutlery and napkins are asked for, never assumed. The answer lives on the
// cart, outside the quote and its hash, so changing it needs no new price and no new payment form.
import type { CheckoutReview } from "@maple/contracts";
import { withActor } from "@maple/db";
import { customerDbContext, setCartCutlery, type CommerceDeps, type CustomerActor } from "../cart/index.ts";
import { loadCheckout } from "./checkoutRows.ts";
import { buildReview } from "./checkoutSession.ts";

export async function setCheckoutCutlery(deps: CommerceDeps, actor: CustomerActor, checkoutId: string, cutlery: boolean): Promise<CheckoutReview> {
  const now = deps.clock.now();
  return withActor(deps.pool, customerDbContext(actor), async (tx) => {
    const checkout = await loadCheckout(tx, checkoutId);
    await setCartCutlery(tx, checkout.cartId, cutlery, now);
    return buildReview(tx, checkout.id, now, deps.piiKey);
  });
}
