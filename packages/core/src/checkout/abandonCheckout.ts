// POST /v1/checkouts/{id}/abandon (CART-011): the customer goes back to edit. Any unpaid provider session is expired
// first; then the checkout is ABANDONED and the cart re-opens with revision + 1 (older quotes become void).
import { AppError } from "@maple/contracts";
import { withActor } from "@maple/db";
import { endCheckout, unlockCart } from "@maple/domain";
import { customerDbContext, loadCart, mappingDomainErrors, type CommerceDeps, type CustomerActor } from "../cart/index.ts";
import { loadCheckout } from "./checkoutRows.ts";
import { expireOpenSession } from "./expireOpenSession.ts";

export async function abandonCheckout(deps: CommerceDeps, actor: CustomerActor, checkoutId: string): Promise<{ cart_id: string }> {
  const ctx = customerDbContext(actor);
  const current = await withActor(deps.pool, ctx, (tx) => loadCheckout(tx, checkoutId));
  if (current.status === "AWAITING_PAYMENT") await expireOpenSession(deps, actor, current);
  const now = deps.clock.now();
  return withActor(deps.pool, ctx, async (tx) => {
    const checkout = await loadCheckout(tx, checkoutId, true);
    if (checkout.status === "COMPLETED") throw new AppError("CART_LOCKED", "This order is already paid", { reason: "PAID" });
    const cart = await loadCart(tx, checkout.cartId, true);
    if (checkout.status === "OPEN") await mappingDomainErrors(async () => endCheckout(checkout.status, "ABANDONED"));
    const ended = await tx.query("UPDATE checkouts SET status = 'ABANDONED', version = version + 1 WHERE id = $1 AND status IN ('OPEN', 'SUPERSEDED')", [checkout.id]);
    // A payment started after the pre-read: its session is live, so the cart stays locked (security review L1).
    if (!ended.rowCount && checkout.status === "AWAITING_PAYMENT") {
      throw new AppError("CART_LOCKED", "A payment is in progress for this cart", { reason: "PAYMENT_IN_PROGRESS" });
    }
    if (cart.status === "LOCKED") {
      const next = await mappingDomainErrors(async () => unlockCart(cart.status, "ABANDONED", null));
      await tx.query("UPDATE carts SET status = $2, revision = revision + 1, updated_at = $3 WHERE id = $1", [cart.id, next, now]);
    }
    return { cart_id: cart.id };
  });
}
