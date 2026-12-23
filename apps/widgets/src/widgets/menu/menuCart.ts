// The cart the menu widget is filling, reduced to what it needs: the reference for later calls and the mini-cart
// figures. Saved with the host's widget state so a re-render keeps adding to the same cart.
import type { SavedState } from "../../host/index.ts";
import type { Cart, CartRef } from "../../payloads/index.ts";

export interface MenuCartSummary {
  readonly ref: CartRef;
  readonly storeSlug: string;
  readonly revision: number;
  readonly itemCount: number;
  readonly subtotalCents: number;
}

export function summarize(cart: Cart, ref: CartRef): MenuCartSummary {
  return { ref, storeSlug: cart.store_slug, revision: cart.revision, itemCount: cart.item_count, subtotalCents: cart.subtotal_cents };
}

const int = (v: unknown): v is number => typeof v === "number" && Number.isSafeInteger(v);

/** Restores a saved summary for this store only; a cart from another store (or a malformed state) is ignored. */
export function restoreSummary(saved: SavedState | null, storeSlug: string): MenuCartSummary | null {
  if (!saved) return null;
  const { cart_id, store_slug, revision, item_count, subtotal_cents } = saved.visible;
  if (typeof cart_id !== "string" || store_slug !== storeSlug || !int(revision) || !int(item_count) || !int(subtotal_cents)) return null;
  const token = saved.hidden.cart_token;
  const ref: CartRef = typeof token === "string" ? { cart_id, cart_token: token } : { cart_id };
  return { ref, storeSlug, revision, itemCount: item_count, subtotalCents: subtotal_cents };
}

export function toSavedState(s: MenuCartSummary): SavedState {
  return {
    visible: { cart_id: s.ref.cart_id, store_slug: s.storeSlug, revision: s.revision, item_count: s.itemCount, subtotal_cents: s.subtotalCents },
    hidden: s.ref.cart_token ? { cart_token: s.ref.cart_token } : {},
  };
}

/**
 * What the model needs to keep working with a cart the widget created (ui/update-model-context). The guest
 * cart_token is included on purpose: the agent must pass it to get_cart/quote_order, exactly as if it had called
 * create_cart itself (contracts CreateCartOutput returns it to the agent).
 */
export function modelContext(s: MenuCartSummary): Readonly<Record<string, unknown>> {
  return { cart_id: s.ref.cart_id, ...(s.ref.cart_token ? { cart_token: s.ref.cart_token } : {}), store_slug: s.storeSlug, revision: s.revision, item_count: s.itemCount };
}
