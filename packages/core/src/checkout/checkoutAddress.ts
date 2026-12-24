// POST /v1/checkouts/{id}/address (03 §5.2 step 3, 05 §3.2, EC-130). The page sends the address; we clean it, geocode
// it, check the zone, get the cheapest way to deliver there and re-price as a FINAL quote bound to the checkout (old quote superseded).
// The address is never echoed in errors or logs. It is saved to the account only on an explicit "Save" by a signed-in
// web session of the cart's own user: the checkout cookie alone never writes to an address book (M7 review M-1).
import { AppError, type CheckoutAddressBody, type RefreshCheckoutResponse } from "@maple/contracts";
import { withActor } from "@maple/db";
import { MINUTE_MS } from "@maple/domain";
import { cleanAddress, placeAddress, saveAddress } from "../address/index.ts";
import { customerDbContext, loadCart, type CommerceDeps, type CustomerActor } from "../cart/index.ts";
import { deliveryWays, loadDeliveryFacts, quoteExactOptions, refuseDelivery, type DropoffSnapshot } from "../fulfillment/index.ts";
import { hitSharedLimit, type SharedLimit } from "../limits/index.ts";
import { loadQuote } from "../quote/index.ts";
import { loadCheckout } from "./checkoutRows.ts";
import { refreshCheckout } from "./refreshCheckout.ts";

/** Every attempt costs a geocode (and can probe the zone): bounded per checkout, out-of-zone answers included. */
export const ADDRESS_ATTEMPT_LIMIT: SharedLimit = { name: "checkout.address", max: 15, windowMs: 10 * MINUTE_MS };

/** `sessionUserId`: the signed-in web session's user, or null. Only it can turn on "Save to my addresses". */
export async function setCheckoutAddress(
  deps: CommerceDeps, actor: CustomerActor, checkoutId: string, body: CheckoutAddressBody, sessionUserId: string | null = null,
): Promise<RefreshCheckoutResponse> {
  const geocode = deps.fulfillment?.geocodeAddress;
  if (!geocode) throw new AppError("FULFILLMENT_UNAVAILABLE", "Delivery is not available right now", { reason: "NO_GEOCODER" });
  const a = await cleanAddress(body);
  const now = deps.clock.now();
  const { cartId, userId } = await withActor(deps.pool, customerDbContext(actor), async (tx) => {
    const checkout = await loadCheckout(tx, checkoutId);
    if (checkout.status === "COMPLETED" || checkout.status === "EXPIRED" || checkout.status === "ABANDONED" || checkout.expiresAt <= now) {
      throw new AppError("INVALID_TRANSITION", "The address can't change now", { status: checkout.status }); // EC-127
    }
    if ((await loadQuote(tx, checkout.quoteId)).body.fulfillment !== "DELIVERY") {
      throw new AppError("VALIDATION_FAILED", "This order is for pickup", { field: "fulfillment" });
    }
    const cart = await loadCart(tx, checkout.cartId);
    const ways = await deliveryWays(tx, await loadDeliveryFacts(tx, cart.storeId, now), deps.fulfillment?.courier?.provider ?? null);
    if (typeof ways === "string") refuseDelivery(ways); // before any geocode: delivery off ⇒ no paid lookups (review L-1)
    return { cartId: checkout.cartId, userId: cart.userId };
  });
  const retry = await hitSharedLimit({ pool: deps.pool }, ADDRESS_ATTEMPT_LIMIT, checkoutId); // after RLS proved the checkout
  if (retry !== null) throw new AppError("RATE_LIMITED", "Too many address attempts. Wait a few minutes and try again.", { retry_after_s: retry });
  const placed = await placeAddress(geocode, a);
  const dropoff: DropoffSnapshot = { ...placed.address, leave_at_door: body.leave_at_door };
  const quoted = await quoteExactOptions(deps, actor, cartId, dropoff);
  if (!quoted.ok) refuseDelivery(quoted.reason);
  if (body.save && userId !== null && sessionUserId === userId) await saveAddress(deps, userId, { ...placed, label: null });
  return refreshCheckout(deps, actor, checkoutId, undefined, quoted.options[0].row.id);
}
