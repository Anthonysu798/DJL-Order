// "Add" on a menu: creates the cart on the first add, then edits it. A lost answer is sent again with the same
// Idempotency-Key, so tapping twice after a network drop never adds twice; a cart changed in another tab is retried
// once on its new revision (the first try was not applied).
"use client";
import type { CartOperation, CartView } from "@maple/contracts";
import { useRef, useState } from "react";
import { ApiFailure } from "../api/index.ts";
import { readSavedCart, writeSavedCart, type Mode, type SavedCart } from "../cart-memory/index.ts";
import { cartApi, remember } from "./cartApi.ts";
import { cartProblem, isGone, type CartProblem } from "./cartErrors.ts";

export type AddLine = Extract<CartOperation, { op: "add" }>;
interface Pending { readonly body: string; readonly key: string; readonly cartId: string; readonly revision: number }

interface Store {
  readonly slug: string;
  readonly modes: readonly Mode[];
  /** Pickup or delivery as chosen in the top bar. A restaurant that doesn't offer it gets the way it does offer. */
  readonly prefer?: Mode;
}

/** How a new cart starts. */
export const startMode = ({ prefer, modes }: Pick<Store, "prefer" | "modes">): Mode => (prefer && modes.includes(prefer) ? prefer : (modes[0] ?? "PICKUP"));

export function useAddToCart(store: Store) {
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<CartProblem | null>(null);
  const pending = useRef<Pending | null>(null);

  const open = async (): Promise<SavedCart> => {
    const held = readSavedCart();
    if (held && held.slug === store.slug) return held;
    const created = await cartApi.create(store.slug, startMode(store));
    return remember(created.cart, created.cart_token ?? null, store.modes);
  };

  const send = async (cart: SavedCart, line: AddLine): Promise<CartView> => {
    const body = JSON.stringify(line);
    const again = pending.current?.body === body && pending.current.cartId === cart.cartId ? pending.current : null;
    const attempt = again ?? { body, key: crypto.randomUUID(), cartId: cart.cartId, revision: cart.revision };
    pending.current = attempt;
    try {
      const view = await cartApi.update(cart, attempt.revision, [line], attempt.key);
      pending.current = null;
      return view;
    } catch (e) {
      const lost = e instanceof ApiFailure && (e.status === 0 || e.status >= 500);
      if (!lost) pending.current = null;
      if (!(e instanceof ApiFailure) || e.code !== "REVISION_CONFLICT") throw e;
      const fresh = await cartApi.get(cart);
      return cartApi.update(cart, fresh.revision, [line], crypto.randomUUID());
    }
  };

  /** True when the line is in the cart. */
  const add = async (line: AddLine): Promise<boolean> => {
    setBusy(true);
    setProblem(null);
    try {
      let cart = await open();
      let view: CartView;
      try {
        view = await send(cart, line);
      } catch (e) {
        if (!isGone(e)) throw e;
        writeSavedCart(null); // the old cart expired or was paid for: start a new one with this line
        cart = await open();
        view = await send(cart, line);
      }
      remember(view, cart.token, store.modes);
      return true;
    } catch (e) {
      setProblem(cartProblem(e));
      return false;
    } finally {
      setBusy(false);
    }
  };
  return { add, busy, problem, clear: () => setProblem(null) };
}
