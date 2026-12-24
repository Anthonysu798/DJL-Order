// Cart, quote and checkout calls of the website (specs/03 §6). Every amount shown comes back from these calls.
import type { CartOperation, CartView, CreateCartResponse, CreateCheckoutResponse, QuoteView } from "@maple/contracts";
import type { Locale } from "@maple/i18n";
import { apiCall } from "../api/index.ts";
import { writeSavedCart, type Mode, type SavedCart } from "../cart-memory/index.ts";

type CartRef = Pick<SavedCart, "cartId" | "token">;
const auth = (c: CartRef): Record<string, string> => (c.token ? { "X-Cart-Token": c.token } : {});

export const cartApi = {
  create: (slug: string, fulfillment: Mode) => apiCall<CreateCartResponse>("POST", "/v1/carts", { store_slug: slug, fulfillment }),
  get: (c: CartRef) => apiCall<CartView>("GET", `/v1/carts/${c.cartId}`, undefined, auth(c)),
  update: (c: CartRef, revision: number, operations: readonly CartOperation[], key: string) =>
    apiCall<CartView>("PATCH", `/v1/carts/${c.cartId}`, { expected_revision: revision, operations }, { ...auth(c), "Idempotency-Key": key }),
  /** The revision and the open price stay as they are (S7). */
  cutlery: (c: CartRef, revision: number, cutlery: boolean) =>
    apiCall<CartView>("PATCH", `/v1/carts/${c.cartId}`, { expected_revision: revision, cutlery }, { ...auth(c), "Idempotency-Key": crypto.randomUUID() }),
  quote: (c: CartRef, revision: number, fulfillment: Mode) =>
    apiCall<QuoteView>("POST", `/v1/carts/${c.cartId}/quotes`, { expected_revision: revision, fulfillment }, auth(c)),
  checkout: (c: CartRef, quote: Pick<QuoteView, "quote_id" | "quote_hash">, locale: Locale) =>
    apiCall<CreateCheckoutResponse>("POST", `/v1/carts/${c.cartId}/checkouts`, { quote_id: quote.quote_id, quote_hash: quote.quote_hash, locale }, auth(c)),
};

/** Remembers what the server just answered, so the header, the bar and other tabs agree. */
export function remember(view: CartView, token: string | null, modes: readonly Mode[]): SavedCart {
  const saved: SavedCart = {
    cartId: view.cart_id, token, revision: view.revision, slug: view.store.slug, storeName: view.store.name, count: view.item_count, subtotalCents: view.subtotal_cents, modes,
  };
  writeSavedCart(saved);
  return saved;
}
