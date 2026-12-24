// Cart widget state as a reducer over tool results. The quote is kept with the cart revision it priced; once the cart
// moves on (or the quote expires) the total is stale and checkout waits for a new quote_order (06 §8).
import type { ToolOutcome, WidgetError } from "../../host/index.ts";
import { hasPassed } from "../../format/index.ts";
import {
  isCart, isQuote, readCartRef, readChanges, readSavedPayOffer, type Cart, type CartChange, type CartRef, type Quote, type SavedPayOffer,
} from "../../payloads/index.ts";

export type CartBusy = "update" | "quote" | "checkout" | null;

export interface QuoteSnapshot {
  readonly quote: Quote;
  /** Cart revision the quote was computed for. */
  readonly revision: number;
  /** The saved card that may pay for exactly this total, when the server offered one (06 §5.9b). */
  readonly offer: SavedPayOffer | null;
}

export interface CartWidgetState {
  readonly cart: Cart | null;
  readonly ref: CartRef | null;
  readonly quote: QuoteSnapshot | null;
  readonly changes: readonly CartChange[];
  readonly busy: CartBusy;
  readonly error: WidgetError | null;
  readonly checkoutUrl: string | null;
}

export type CartAction =
  | { readonly type: "busy"; readonly busy: Exclude<CartBusy, null> }
  | { readonly type: "cart"; readonly cart: Cart }
  | { readonly type: "quote"; readonly quote: Quote; readonly revision: number; readonly cart: Cart | null; readonly offer: SavedPayOffer | null }
  | { readonly type: "checkout"; readonly url: string }
  | { readonly type: "error"; readonly error: WidgetError; readonly cart?: Cart | null };

export function initialCartState(outcome: ToolOutcome): CartWidgetState {
  const base = { quote: null, changes: readChanges(outcome.data), busy: null, error: null, checkoutUrl: null };
  const token = outcome.meta["maple/cart_token"];
  if (isQuote(outcome.data)) {
    const quoted = outcome.meta["maple/cart"];
    if (!isCart(quoted)) return { ...base, cart: null, ref: null };
    return { ...base, cart: quoted, ref: readCartRef(quoted, token), quote: { quote: outcome.data, revision: quoted.revision, offer: readSavedPayOffer(outcome.meta["maple/saved_pay"]) } };
  }
  if (isCart(outcome.data)) return { ...base, cart: outcome.data, ref: readCartRef(outcome.data, outcome.data, token) };
  return { ...base, cart: null, ref: null };
}

export function cartReducer(state: CartWidgetState, action: CartAction): CartWidgetState {
  switch (action.type) {
    case "busy":
      return { ...state, busy: action.busy, error: null };
    case "cart":
      return { ...state, cart: action.cart, busy: null, error: null };
    case "quote":
      return { ...state, cart: action.cart ?? state.cart, quote: { quote: action.quote, revision: action.revision, offer: action.offer }, busy: null, error: null };
    case "checkout":
      return { ...state, checkoutUrl: action.url, busy: null, error: null };
    case "error":
      return { ...state, cart: action.cart ?? state.cart, busy: null, error: action.error };
  }
}

export type QuoteStatus = "none" | "fresh" | "stale";

export function quoteStatus(state: CartWidgetState, nowMs: number): QuoteStatus {
  if (!state.quote || !state.cart) return "none";
  if (state.quote.revision !== state.cart.revision || hasPassed(state.quote.quote.expires_at, nowMs)) return "stale";
  return "fresh";
}

/** The Pay button shows only while the offer still stands and names the very total on show. */
export function savedCardCanPay(state: CartWidgetState, nowMs: number): boolean {
  const q = state.quote;
  if (!q?.offer || quoteStatus(state, nowMs) !== "fresh" || q.quote.quote_kind !== "FINAL") return false;
  return q.offer.amount_cents === q.quote.total_cents && !hasPassed(q.offer.expires_at, nowMs);
}

/** Lines can change only while the cart is open and no checkout link has been made for it. */
export function canEdit(state: CartWidgetState): boolean {
  return state.cart?.status === "OPEN" && state.checkoutUrl === null && state.busy === null;
}
