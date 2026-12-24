// The customer's side: the credit in a price, and setting it aside when they tap Pay (EC-251). Both run in the customer's
// own transaction through the two calls of 0062; the tables themselves are out of reach here.
import { AppError } from "@maple/contracts";
import { applyCredit, usableCredit, type PricedQuote } from "@maple/domain";
import type { ClientBase } from "pg";
import { capabilityEnabled } from "../access/index.ts";

export interface CreditCart { readonly id: string; readonly userId: string | null }
export interface CreditStore { readonly id: string; readonly province: string; readonly city: string; readonly reviewOnly: boolean }

const spendingOn = (tx: ClientBase, s: CreditStore): Promise<boolean> => capabilityEnabled(tx, "growth.spend", { storeId: s.id, province: s.province, city: s.city });

/** Guests, the reviewers' test store and a switched-off `growth.spend` get the plain price. */
export async function priceWithCredit(tx: ClientBase, cart: CreditCart, store: CreditStore, priced: PricedQuote): Promise<PricedQuote> {
  if (cart.userId === null || store.reviewOnly || !(await spendingOn(tx, store))) return priced;
  const { rows } = await tx.query<{ cents: number }>("SELECT cart_credit_available($1) AS cents", [cart.id]);
  return applyCredit(priced, usableCredit({
    availableCents: BigInt(rows[0]?.cents ?? 0), foodCents: priced.subtotalCents - priced.discountCents, fullTotalCents: priced.totalCents,
  }));
}

/**
 * In the transaction that starts the payment, on our page and from a chat alike. The checkout is already AWAITING_PAYMENT.
 * Too little left, switched off or an account that ended meanwhile: the price is out of date and the customer gets a new one.
 */
export async function reserveCredit(tx: ClientBase, checkoutId: string, creditCents: number | undefined, store: CreditStore, now: Date): Promise<void> {
  if (!creditCents) return;
  const ok = await spendingOn(tx, store)
    && (await tx.query<{ ok: boolean }>("SELECT reserve_checkout_credit($1, $2) AS ok", [checkoutId, now])).rows[0]?.ok === true;
  if (!ok) throw new AppError("QUOTE_MISMATCH", "Your DJL credit changed, so this price is out of date", { reason: "CREDIT_CHANGED" });
}
