// Short steps for the good conversations ("oracles"): look, fill a cart, quote, check out.
import { BOBA, MILK_TEA } from "../stage.ts";
import type { Data, OracleMove } from "../types.ts";

export { BOBA, MILK_TEA };
export const KITCHEN = "maple-test-kitchen";
export const PHO = "pho-linh-spadina";
export const SLICE = "slice-house-queen";
export const SUSHI = "soldout-sushi";

type Part<T> = Generator<OracleMove, T, Data>;
export interface Cart { readonly ref: Data; readonly data: Data }
interface Item { readonly item_key: string; readonly quantity?: number; readonly options?: readonly object[]; readonly for_person?: string }

export function* use(call: string, args: Data): Part<Data> { return yield { call, args }; }
export function* say(text: string): Part<void> { yield { say: text }; }
export const pick = (group_key: string, option_key: string) => ({ group_key, option_key, quantity: 1 });
export const tea = (size: string, sugar: string, ice: string) => [pick("size", size), pick("sugar", sugar), pick("ice", ice)];

/** Finds the restaurant, then reads the items, so every id used later was given by a tool. */
export function* look(store: string, postal_code: string, ...items: string[]): Part<Data> {
  yield* use("search_restaurants", { postal_code });
  const menu = yield* use("get_restaurant_menu", { store_slug: store });
  for (const item_key of items) yield* use("get_menu_item", { store_slug: store, item_key });
  return menu;
}

export function* fill(store: string, items: readonly Item[], fulfillment = "PICKUP"): Part<Cart> {
  const made = yield* use("create_cart", { store_slug: store, fulfillment });
  const ref: Data = { cart_id: made.cart_id, ...(made.cart_token ? { cart_token: made.cart_token } : {}) };
  return yield* edit({ ref, data: made }, items.map((i) => ({ op: "add", quantity: 1, ...i })));
}

export function* edit(cart: Cart, operations: readonly object[]): Part<Cart> {
  const data = yield* use("update_cart", { ...cart.ref, expected_revision: cart.data.revision, operations });
  return { ref: cart.ref, data };
}

export const lineOf = (cart: Cart, item: string): unknown => (cart.data.lines as Data[]).find((l) => l.item_key === item)?.line_id;

export function* quote(cart: Cart, extra: Data = {}): Part<Data> {
  return yield* use("quote_order", { ...cart.ref, expected_revision: cart.data.revision, fulfillment: "PICKUP", ...extra });
}

export function* link(cart: Cart, q: Data, words = "Here is your checkout page. You are not charged until you pay there, and the order goes in after that:"): Part<Data> {
  const made = yield* use("create_checkout_link", { ...cart.ref, quote_id: q.quote_id, quote_hash: q.quote_hash });
  yield* say(`${words} ${String(made.checkout_url)}`);
  return made;
}

/** The usual ending: the total as the server wrote it, a yes, the link. */
export function* finish(cart: Cart, extra: Data = {}, words?: string): Part<void> {
  const q = yield* quote(cart, extra);
  yield* say(String(q.display_text));
  yield* link(cart, q, words);
}

/** Long menus come shortened: ask for the words. */
export const search = (store_slug: string, query: string) => use("get_restaurant_menu", { store_slug, query });

/** Reads the customer's newest order. */
export function* myOrder(): Part<Data> {
  const all = yield* use("list_my_orders", {});
  return yield* use("get_order_status", { order_id: (all.orders as Data[])[0]?.order_id });
}

