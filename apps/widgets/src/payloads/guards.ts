// Structural checks on tool results before a widget renders them. Tolerant on purpose (extra fields are fine, so a
// newer server does not blank the widget) but strict on what the view reads; anything else shows the error state.
import type {
  CancelResult, Cart, CartChange, CartRef, CheckoutLink, CompactMenu, FullMenu, OrderRef, OrderStatus, Quote, SearchResult,
} from "./types.ts";

type Rec = Readonly<Record<string, unknown>>;

function isRec(v: unknown): v is Rec {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}
const str = (v: unknown): v is string => typeof v === "string";
const int = (v: unknown): v is number => typeof v === "number" && Number.isSafeInteger(v);
const arr = (v: unknown): v is readonly unknown[] => Array.isArray(v);

export function isSearchResult(v: unknown): v is SearchResult {
  return isRec(v) && str(v.location_label) && arr(v.results) && v.results.every((r) => isRec(r) && str(r.name) && str(r.store_slug));
}

export function isCompactMenu(v: unknown): v is CompactMenu {
  return isRec(v) && isRec(v.store) && str(v.store.store_slug) && arr(v.categories);
}

export function isFullMenu(v: unknown): v is FullMenu {
  return isRec(v) && isRec(v.store) && arr(v.categories) && arr(v.groups)
    && v.categories.every((c) => isRec(c) && str(c.category_id) && arr(c.items));
}

export function isCart(v: unknown): v is Cart {
  return isRec(v) && str(v.cart_id) && str(v.store_slug) && int(v.revision) && arr(v.lines) && int(v.subtotal_cents) && int(v.item_count);
}

export function isQuote(v: unknown): v is Quote {
  return isRec(v) && str(v.quote_id) && str(v.quote_hash) && int(v.total_cents) && int(v.subtotal_cents) && str(v.expires_at);
}

export function isCheckoutLink(v: unknown): v is CheckoutLink {
  return isRec(v) && str(v.checkout_url) && str(v.expires_at) && int(v.total_cents) && str(v.store_name);
}

export function isOrderStatus(v: unknown): v is OrderStatus {
  return isRec(v) && str(v.stage) && str(v.charged) && str(v.store_name) && int(v.total_cents) && typeof v.can_cancel === "boolean";
}

export function isCancelResult(v: unknown): v is CancelResult {
  return isRec(v) && str(v.result) && str(v.stage) && !("charged" in v);
}

export function readOrderRef(v: unknown): OrderRef | null {
  if (!isRec(v)) return null;
  const ref = {
    ...(str(v.order_id) ? { order_id: v.order_id } : {}),
    ...(str(v.cart_id) ? { cart_id: v.cart_id } : {}),
    ...(str(v.cart_token) ? { cart_token: v.cart_token } : {}),
  };
  return ref.order_id || ref.cart_id ? ref : null;
}

/** Guest cart token: from create_cart's structuredContent or the server's `_meta["maple/cart_token"]`. */
export function readCartRef(cart: Cart, ...tokenSources: readonly unknown[]): CartRef {
  for (const source of tokenSources) {
    const token = isRec(source) ? source.cart_token : source;
    if (str(token)) return { cart_id: cart.cart_id, cart_token: token };
  }
  return { cart_id: cart.cart_id };
}

export function readChanges(v: unknown): readonly CartChange[] {
  return isRec(v) && arr(v.changes) ? v.changes.filter((c): c is CartChange => isRec(c) && str(c.item) && str(c.change)) : [];
}
