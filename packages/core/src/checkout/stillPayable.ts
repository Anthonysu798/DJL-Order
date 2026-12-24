// Everything that must still be true at the moment of paying, on our page (03 §5.2) or from a chat (06 §5.9b): one list, so
// the two ways to pay can never drift apart.
import { AppError } from "@maple/contracts";
import { quoteKind, quoteLines } from "@maple/domain";
import type { PoolClient } from "pg";
import { loadCart, loadCartMenu, loadSellingStore, mappingDomainErrors, type CommerceDeps, type StoreFacts } from "../cart/index.ts";
import { assertDeliveryStillOffered } from "../fulfillment/index.ts";
import { assertCheckoutsOpen, assertOrderable, loadQuote, quoteHash, type PaymentsAccountRow, type QuoteRecord } from "../quote/index.ts";
import { needsContact, type CheckoutRecord } from "./checkoutRows.ts";

/** CHK-008 (first gate): a checkout re-priced or restarted this often is treated as abuse. Velocity gates land in M6. */
const MAX_PAYMENT_ATTEMPTS = 20;

function assertPayable(c: CheckoutRecord, now: Date): void {
  if (c.status === "COMPLETED") throw new AppError("CART_LOCKED", "This order is already paid", { reason: "PAID" });
  if (c.status !== "OPEN" && c.status !== "AWAITING_PAYMENT") throw new AppError("INVALID_TRANSITION", "This checkout is closed", { status: c.status });
  // A payment from the chat holds this checkout: paying here too would hold the money twice.
  if (c.savedAttemptId !== null) throw new AppError("CART_LOCKED", "A payment is in progress for this cart", { reason: "PAYMENT_IN_PROGRESS" });
  if (c.expiresAt <= now) throw new AppError("CHECKOUT_EXPIRED", "This checkout has expired. Ask the assistant for a new link.");
  if (c.paymentAttempt >= MAX_PAYMENT_ATTEMPTS) throw new AppError("RATE_LIMITED", "Too many attempts on this checkout; start a new one");
}

/** Everything QUOTE-004 checks, plus: quote unexpired, stored hash still matches the stored body, cart unchanged. */
export async function assertStillPayable(
  deps: CommerceDeps, tx: PoolClient, checkout: CheckoutRecord, now: Date,
): Promise<{ readonly quote: QuoteRecord; readonly account: PaymentsAccountRow; readonly store: StoreFacts }> {
  assertPayable(checkout, now);
  const quote = await loadQuote(tx, checkout.quoteId);
  if (!quoteHash(quote.body).equals(quote.hash)) throw new AppError("QUOTE_MISMATCH", "This price could not be verified; refresh it");
  if (quote.expiresAt <= now) throw new AppError("QUOTE_EXPIRED", "This price has expired; refresh it");
  const delivery = quote.body.fulfillment === "DELIVERY";
  // 06 §5.7: a PROVISIONAL (no address) quote is never payable; the page collects the address first.
  if (delivery && quoteKind(quote.body) !== "FINAL") throw new AppError("ADDRESS_REQUIRED", "Add the delivery address first");
  if (needsContact(checkout, delivery)) {
    throw new AppError("VALIDATION_FAILED", "Add your contact details first", { reason: delivery ? "PHONE_REQUIRED" : "CONTACT_REQUIRED" });
  }
  const cart = await loadCart(tx, checkout.cartId);
  if (cart.status !== "LOCKED" || cart.revision !== quote.cartRevision) throw new AppError("QUOTE_MISMATCH", "The cart changed after this price");
  const store = await loadSellingStore(tx, cart, now);
  await assertCheckoutsOpen(tx, store);
  const { account } = await assertOrderable(tx, store, quote.body.fulfillment, cart.channel, now);
  if (delivery) {
    await assertDeliveryStillOffered(tx, {
      quoteId: quote.id, cartId: cart.id, storeId: store.id, deliveryQuoteId: quote.body.delivery_quote_id,
      provider: deps.fulfillment?.courier?.provider ?? null, piiKey: deps.piiKey, now,
    });
  }
  if (account.provider !== deps.payments.provider) throw new AppError("MERCHANT_PAYMENTS_UNAVAILABLE", "Payments are not set up for this restaurant");
  const { menu } = await loadCartMenu(tx, store, now);
  await mappingDomainErrors(async () => quoteLines(menu, cart.draft.lines)); // CHK-005: sold out since the quote → refuse
  return { quote, account, store };
}
