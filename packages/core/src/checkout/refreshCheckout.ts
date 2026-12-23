// POST /v1/checkouts/{id}/refresh, /tip and /address (03 §5.2 steps 3–4, CHK-004, QUOTE-007). A new quote is priced for
// the same cart revision and bound to the checkout (version + 1); the response carries the diff so the page can ask the
// customer to confirm any increase. An unpaid provider session for the old version is expired first (CHK-002).
// Delivery: a FINAL quote keeps its address; an expired delivery option is re-quoted for the same drop-off (05 §3.5).
import { AppError, type RefreshCheckoutResponse, type TipInput } from "@maple/contracts";
import { withActor } from "@maple/db";
import { diffQuotes, quoteKind } from "@maple/domain";
import { customerDbContext, loadCart, type CommerceDeps, type CustomerActor } from "../cart/index.ts";
import { loadCartDeliveryQuote, openDropoff, quoteExactOptions, refuseDelivery, wayOf } from "../fulfillment/index.ts";
import { loadQuote, priceCartAsQuote, type QuoteRecord } from "../quote/index.ts";
import { loadCheckout } from "./checkoutRows.ts";
import { buildReview } from "./checkoutSession.ts";
import { checkoutExpiry } from "./createCheckout.ts";
import { expireOpenSession } from "./expireOpenSession.ts";

const MIN_OPTION_LIFE_MS = 60_000;

/** The delivery option a FINAL delivery quote can carry into its replacement; re-quoted when it is about to expire. */
async function carriedOption(deps: CommerceDeps, actor: CustomerActor, quote: QuoteRecord): Promise<string | undefined> {
  const id = quote.body.delivery_quote_id;
  if (quote.body.fulfillment !== "DELIVERY" || quoteKind(quote.body) !== "FINAL" || !id) return undefined;
  const now = deps.clock.now();
  const row = await withActor(deps.pool, customerDbContext(actor), (tx) => loadCartDeliveryQuote(tx, quote.cartId, id));
  if (!row?.sealedDropoff) return undefined; // nothing to carry: the page asks for the address again
  if (row.expiresAt.getTime() > now.getTime() + MIN_OPTION_LIFE_MS) return row.id;
  const again = await quoteExactOptions(deps, actor, quote.cartId, openDropoff(deps.piiKey, row.sealedDropoff));
  if (!again.ok) refuseDelivery(again.reason);
  const same = again.options.find((o) => o.way === wayOf(row.provider)); // keep who delivers when they still can
  return (same ?? again.options[0]).row.id;
}

export async function refreshCheckout(
  deps: CommerceDeps, actor: CustomerActor, checkoutId: string, tip?: TipInput, deliveryOptionId?: string,
): Promise<RefreshCheckoutResponse> {
  const ctx = customerDbContext(actor);
  const current = await withActor(deps.pool, ctx, (tx) => loadCheckout(tx, checkoutId));
  if (current.status === "AWAITING_PAYMENT") await expireOpenSession(deps, actor, current);
  const optionId = deliveryOptionId ?? await carriedOption(deps, actor, await withActor(deps.pool, ctx, (tx) => loadQuote(tx, current.quoteId)));
  const courierProvider = deps.fulfillment?.courier?.provider ?? null;
  const now = deps.clock.now();
  return withActor(deps.pool, ctx, async (tx) => {
    const checkout = await loadCheckout(tx, checkoutId, true);
    if (checkout.status !== "OPEN" && checkout.status !== "SUPERSEDED") {
      throw new AppError("INVALID_TRANSITION", "This checkout can't be refreshed", { status: checkout.status });
    }
    if (checkout.expiresAt <= now) throw new AppError("CHECKOUT_EXPIRED", "This checkout has expired. Ask the assistant for a new link.");
    const before = await loadQuote(tx, checkout.quoteId);
    const cart = await loadCart(tx, checkout.cartId);
    // Keep the earlier tip only when there was one: a pickup quote has none, and a zero tip is not a tip (03 §5.2).
    const nextTip = tip ?? (before.body.tip_cents > 0 ? { amount_cents: before.body.tip_cents } : undefined);
    const body = {
      expected_revision: cart.revision, fulfillment: before.body.fulfillment, tip: nextTip, ...(optionId ? { delivery_option_id: optionId } : {}),
    };
    const { quote } = await priceCartAsQuote(tx, cart.id, body, now, { forCheckout: true, courierProvider });
    if (quote.id !== checkout.quoteId || checkout.status !== "OPEN") {
      await tx.query(
        `UPDATE checkouts SET quote_id = $2, status = 'OPEN', expires_at = $3, stripe_checkout_session_id = NULL, stripe_payment_intent_id = NULL,
           payment_started_at = NULL, last_payment_error = NULL, payment_attempt = payment_attempt + 1, version = version + 1
         WHERE id = $1`,
        [checkout.id, quote.id, checkoutExpiry(quote, now)]);
    }
    const d = diffQuotes(before.body, quote.body);
    return {
      review: await buildReview(tx, checkout.id, now, deps.piiKey),
      diff: { changed: d.changed, increased: d.increased, total_before_cents: d.totalBeforeCents, total_after_cents: d.totalAfterCents, fields: [...d.fields] },
    };
  });
}
