// POST /v1/carts/{id}/quotes (03 §2, §4). Prices only through @maple/domain (AGENTS §5 Money); stores the canonical
// body + SHA-256 hash. QUOTE-006: same revision and inputs → the same unexpired quote. 20 quotes/min/cart.
import type { CourierProvider } from "@maple/adapters";
import { AppError, type CreateQuoteBody, type QuoteView, type TipInput } from "@maple/contracts";
import { uuidv7, withActor } from "@maple/db";
import {
  taxRulesAt, MINUTE_MS, minimumOrderCents, buildQuoteBody, priceCart, quoteExpiry, quoteLines, type FeePolicy, type Province, type QuoteBody,
  toJsonCents, type ServiceFeePayer, type TipInput as DomainTip,
} from "@maple/domain";
import type { PoolClient } from "pg";
import {
  assertCartLive, customerDbContext, loadCart, loadCartMenu, loadSellingStore, mappingDomainErrors, type CommerceDeps, type CustomerActor, type StoreFacts,
} from "../cart/index.ts";
import { priceWithCredit } from "../credits/index.ts";
import { cartFoodCents, deliveryForQuote, type QuoteDelivery } from "../fulfillment/index.ts";
import { assertOrderable } from "./orderable.ts";
import { insertQuote, liveQuotesFor, quotesInLastMinute, quoteView, type QuoteRecord } from "./quoteRows.ts";

const QUOTES_PER_MINUTE = 20;

interface FeeChoice { readonly id: string; readonly policy: FeePolicy; readonly payer: ServiceFeePayer }

/** The store's policy in force now, else the platform default (09 §2). NONE is modelled as a zero merchant fee. */
async function feePolicyFor(tx: PoolClient, storeId: string, now: Date): Promise<FeeChoice> {
  const { rows } = await tx.query<{ id: string; payer: "CUSTOMER" | "MERCHANT" | "NONE"; amount_cents: string }>(
    `SELECT id, payer, amount_cents FROM fee_policies
     WHERE (store_id = $1 OR store_id IS NULL) AND effective_from <= $2 AND (effective_to IS NULL OR effective_to > $2)
     ORDER BY store_id NULLS LAST LIMIT 1`, [storeId, now]);
  const r = rows[0];
  if (!r) throw new AppError("ORDERING_PAUSED", "Online ordering is paused right now"); // no fee policy = misconfigured: fail closed
  if (r.payer === "NONE") return { id: r.id, policy: { payer: "MERCHANT", amountCents: 0n }, payer: "NONE" };
  return { id: r.id, policy: { payer: r.payer, amountCents: BigInt(r.amount_cents) }, payer: r.payer === "MERCHANT" ? "RESTAURANT" : "CUSTOMER" };
}

function toDomainTip(tip: TipInput | undefined): DomainTip | undefined {
  if (!tip) return undefined;
  return "percent" in tip ? { percent: tip.percent } : { amountCents: BigInt(tip.amount_cents) };
}

/** QUOTE-006: inputs that change the price. Expiry and ready time are allowed to differ between reuses. */
function sameInputs(a: QuoteBody, b: QuoteBody): boolean {
  const pick = (q: QuoteBody) => JSON.stringify([q.fulfillment, q.fee_policy_id, q.menu_version_id, q.delivery_quote_id, q.tip_cents, q.credit_cents ?? 0, q.total_cents]);
  return pick(a) === pick(b);
}

function assertMinimum(store: StoreFacts, body: QuoteBody): void {
  const min = minimumOrderCents(store.province, store.minOrderCents);
  if (BigInt(body.subtotal_cents) < min) {
    throw new AppError("BELOW_MINIMUM", "The order is below this restaurant's minimum", { min_order_cents: toJsonCents(min) });
  }
}

export interface CreateQuoteInput {
  readonly cartId: string;
  readonly body: CreateQuoteBody;
}

export interface PriceOptions {
  /** Re-quoting from the checkout page (tip, refresh): the cart is LOCKED by that same checkout. */
  readonly forCheckout?: boolean;
  /** The configured courier (05 §3); null/absent → delivery refused with NO_COURIERS (fail closed). */
  readonly courierProvider?: CourierProvider | null;
}

export async function priceCartAsQuote(
  tx: PoolClient, cartId: string, body: CreateQuoteBody, now: Date, options: PriceOptions = {},
): Promise<{ store: StoreFacts; quote: QuoteRecord }> {
  const cart = await loadCart(tx, cartId, true);
  assertCartLive(cart, now);
  const allowed = options.forCheckout ? cart.status === "LOCKED" : cart.status === "OPEN";
  if (!allowed) throw new AppError("CART_LOCKED", "This cart is already in checkout", { status: cart.status });
  if (cart.revision !== body.expected_revision) throw new AppError("REVISION_CONFLICT", "The cart changed; read it again", { revision: cart.revision });
  const store = await loadSellingStore(tx, cart, now);
  const orderable = await assertOrderable(tx, store, body.fulfillment, cart.channel, now);
  if ((await quotesInLastMinute(tx, cart.id, now)) >= QUOTES_PER_MINUTE) {
    throw new AppError("RATE_LIMITED", "Too many price checks for this cart; wait a minute", { retry_after_s: 60 });
  }
  const { menu } = await loadCartMenu(tx, store, now);
  const fee = await feePolicyFor(tx, store.id, now);
  const delivery: QuoteDelivery | null = body.fulfillment === "DELIVERY"
    ? await deliveryForQuote(tx, {
      cartId: cart.id, storeId: store.id, optionId: body.delivery_option_id, provider: options.courierProvider ?? null,
      foodCents: await cartFoodCents(tx, cart, store, now), now,
    })
    : null;
  if (body.fulfillment !== "DELIVERY" && body.delivery_option_id) {
    throw new AppError("VALIDATION_FAILED", "A delivery option only applies to delivery", { field: "delivery_option_id" });
  }
  const quoteBody = await mappingDomainErrors(async () => {
    const lines = quoteLines(menu, cart.draft.lines);
    const tip = toDomainTip(body.tip);
    const priced = await priceWithCredit(tx, cart, store, priceCart({
      lines: lines.priced, feePolicy: fee.policy, taxRules: taxRulesAt(now), province: store.province as Province, fulfillment: body.fulfillment,
      ...(tip ? { tip } : {}),
      ...(delivery ? { delivery: { customerFeeCents: delivery.customerFeeCents, mode: delivery.way, billedTo: delivery.billedTo, restaurantSubsidyCents: delivery.parts.restaurantSubsidyCents } } : {}),
    }));
    const prep = store.prepMinutes + store.busyExtraMinutes;
    const expiry = quoteExpiry({ now, closesAt: orderable.closesAt, prepMinutes: prep, deliveryQuoteExpiresAt: delivery?.row.expiresAt ?? null });
    if (expiry.closingSoon) throw new AppError("STORE_CLOSED", "This restaurant is about to close", { reason: "STORE_CLOSING_SOON" });
    return buildQuoteBody({
      cartId: cart.id, cartRevision: cart.revision, storeId: store.id, menuVersionId: store.activeMenuVersionId, fulfillment: body.fulfillment,
      feePolicyId: fee.id, serviceFeePayer: fee.payer, deliveryQuoteId: delivery?.row.id ?? null, delivery: delivery?.parts ?? null,
      lines: lines.display, priced,
      expiresAt: expiry.expiresAt, estimatedReadyAt: new Date(now.getTime() + prep * MINUTE_MS),
    });
  });
  assertMinimum(store, quoteBody);
  const reusable = (await liveQuotesFor(tx, cart.id, cart.revision, now)).find((q) => sameInputs(q.body, quoteBody));
  return { store, quote: reusable ?? await insertQuote(tx, uuidv7(now.getTime()), quoteBody, now, delivery?.row.sealedDropoff ?? null) };
}

export async function createQuote(deps: CommerceDeps, actor: CustomerActor, input: CreateQuoteInput): Promise<QuoteView> {
  const now = deps.clock.now();
  const courierProvider = deps.fulfillment?.courier?.provider ?? null;
  return withActor(deps.pool, customerDbContext(actor), async (tx) => quoteView((await priceCartAsQuote(tx, input.cartId, input.body, now, { courierProvider })).quote));
}
