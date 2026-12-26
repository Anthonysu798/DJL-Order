// Everything the order needs on screen, shared by the panel beside a menu and the /cart page: the cart and its price
// (useCart), the organizer's group order on it, and the Pickup/Delivery switch of the top bar kept in step with the cart.
"use client";
import type { CartLineView } from "@maple/contracts";
import { useEffect } from "react";
import { useSavedCart, type Mode } from "../cart-memory/index.ts";
import { useHostedGroup } from "../group-host/index.ts";
import { takeModeMove, useShopMode } from "../shop-shell/index.ts";
import { useCart } from "./useCart.ts";

/** The dish whose count went up between two answers of the server, if any. `before` null: nothing was known yet. */
export function grownLine(before: readonly CartLineView[] | null, after: readonly CartLineView[]): CartLineView | null {
  if (before === null) return null;
  const had = new Map(before.map((l) => [l.line_id, l.quantity]));
  return after.find((l) => l.quantity > (had.get(l.line_id) ?? 0)) ?? null;
}

interface Step { readonly cart: Mode; readonly bar: Mode; readonly moved: boolean; readonly offered: readonly Mode[]; readonly onCartPage: boolean }
/** What brings the cart and the top bar's switch together. A press on the switch changes the order; opening a page never
 *  does, so there the switch shows what the order says. Beside another restaurant's menu it is left as it is. */
export function modeStep({ cart, bar, moved, offered, onCartPage }: Step): "changeCart" | "showCart" | null {
  if (cart === bar) return null;
  if (moved && offered.includes(bar)) return "changeCart";
  return onCartPage ? "showCart" : null;
}

export function useBag({ onCartPage = false }: { readonly onCartPage?: boolean } = {}) {
  const flow = useCart();
  const saved = useSavedCart();
  const group = useHostedGroup(saved);
  const shop = useShopMode();
  const { state, reload, busy, mode } = flow;
  const cart = state.kind === "ready" ? state.cart : null;
  const offered = state.kind === "ready" ? state.saved.modes : [];

  // A friend changed the cart: show it, and price it again. Our own change brings its own answer.
  const moved = group.group !== null && saved !== null && busy === null && group.group.cart_id === saved.cartId && group.group.cart_revision > saved.revision;
  useEffect(() => { if (moved) void reload(); }, [moved, group.group?.cart_revision, reload]);

  // The switch may have been moved on a page that shows no cart, so the move is kept until a cart is there to follow it.
  useEffect(() => {
    if (cart?.status !== "OPEN" || mode === null || busy !== null) return;
    const step = modeStep({ cart: mode, bar: shop.mode, moved: takeModeMove(), offered, onCartPage });
    if (step === "changeCart") void flow.edit({ op: "set_fulfillment", fulfillment: shop.mode });
    else if (step === "showCart") shop.followCart(mode);
  });

  /** Chosen on the order itself: the top bar shows the same. */
  const pickMode = (next: Mode) => {
    shop.followCart(next);
    void flow.edit({ op: "set_fulfillment", fulfillment: next });
  };
  return { flow, saved, group, pickMode };
}
export type Bag = ReturnType<typeof useBag>;
