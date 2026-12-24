// The cart page's data: the server's cart, then a priced quote for exactly that revision. While a change or a price is
// in flight nothing can be bought at an old total.
"use client";
import type { CartOperation, CartView, QuoteView } from "@maple/contracts";
import { useLocale } from "@maple/i18n";
import { useCallback, useEffect, useRef, useState } from "react";
import { ApiFailure } from "../api/index.ts";
import { noteCheckout, readSavedCart, writeSavedCart, type Mode, type SavedCart } from "../cart-memory/index.ts";
import { cartApi, remember } from "./cartApi.ts";
import { cartProblem, isGone, type CartProblem } from "./cartErrors.ts";

export type CartState = { readonly kind: "loading" } | { readonly kind: "empty" } | { readonly kind: "error" } | { readonly kind: "ready"; readonly cart: CartView; readonly saved: SavedCart };
interface Priced { readonly revision: number; readonly quote: QuoteView }
const QUOTE_DELAY_MS = 350;
const REPRICE = new Set(["QUOTE_EXPIRED", "QUOTE_MISMATCH", "REVISION_CONFLICT"]);

export const modeOf = (cart: CartView, saved: SavedCart): Mode => cart.fulfillment ?? saved.modes[0] ?? "PICKUP";

type Send = (cart: CartView, saved: SavedCart) => Promise<CartView>;
/** A friend's dish moves the cart on at any moment (EC-246), so a change that came too late is sent once more on the cart as
 *  it is now. It names its own line, so nobody else's change is undone. */
async function sendOnLatest(send: Send, seen: CartView, held: SavedCart): Promise<CartView> {
  try {
    return await send(seen, held);
  } catch (e) {
    if (!(e instanceof ApiFailure) || e.code !== "REVISION_CONFLICT") throw e;
    return send(await cartApi.get(held), held);
  }
}

export function useCart() {
  const locale = useLocale();
  const [state, setState] = useState<CartState>({ kind: "loading" });
  const [priced, setPriced] = useState<Priced | null>(null);
  const [problem, setProblem] = useState<CartProblem | null>(null);
  const [repriced, setRepriced] = useState(false);
  const [busy, setBusy] = useState<"edit" | "checkout" | null>(null);
  const [round, setRound] = useState(0); // asks for a new price at the same revision
  const working = useRef(false);

  const accept = useCallback((view: CartView, held: SavedCart) => {
    if (view.status !== "OPEN" && view.status !== "LOCKED") { writeSavedCart(null); setState({ kind: "empty" }); return; }
    const saved = remember(view, held.token, held.modes);
    setState(view.lines.length === 0 ? { kind: "empty" } : { kind: "ready", cart: view, saved });
  }, []);
  const load = useCallback(async () => {
    const held = readSavedCart();
    if (!held) { setState({ kind: "empty" }); return; }
    try {
      accept(await cartApi.get(held), held);
    } catch (e) {
      if (isGone(e)) { writeSavedCart(null); setState({ kind: "empty" }); } else setState({ kind: "error" });
    }
  }, [accept]);
  useEffect(() => {
    void load();
    const back = (e: PageTransitionEvent) => { if (e.persisted) void load(); }; // back from checkout: the page came from memory
    window.addEventListener("pageshow", back);
    return () => window.removeEventListener("pageshow", back);
  }, [load]);

  const cart = state.kind === "ready" ? state.cart : null;
  const saved = state.kind === "ready" ? state.saved : null;
  const revision = cart?.revision ?? -1;
  const mode = cart && saved ? modeOf(cart, saved) : null;
  const priceable = cart !== null && cart.status === "OPEN" && cart.lines.every((l) => l.available);
  useEffect(() => {
    if (!priceable || !saved || !mode) return;
    let live = true;
    const id = setTimeout(() => {
      cartApi.quote(saved, revision, mode).then(
        (quote) => { if (live) { setPriced({ revision, quote }); setProblem(null); } },
        (e: unknown) => { if (!live) return; if (e instanceof ApiFailure && e.code === "REVISION_CONFLICT") void load(); else setProblem(cartProblem(e)); });
    }, QUOTE_DELAY_MS);
    return () => { live = false; clearTimeout(id); };
    // `saved` follows the cart; revision and mode are what a price depends on.
  }, [priceable, revision, mode, round, load]);

  const once = async (kind: "edit" | "checkout", work: () => Promise<void>) => {
    if (working.current) return;
    working.current = true;
    setBusy(kind);
    setProblem(null);
    try { await work(); } finally { working.current = false; setBusy(null); }
  };
  const change = (send: Send) => once("edit", async () => {
    if (!cart || !saved) return;
    try {
      accept(await sendOnLatest(send, cart, saved), saved);
    } catch (e) {
      if (isGone(e) || (e instanceof ApiFailure && e.code === "REVISION_CONFLICT")) await load();
      setProblem(cartProblem(e));
    }
  });
  const edit = (operation: CartOperation) => { setRepriced(false); return change((c, held) => cartApi.update(held, c.revision, [operation], crypto.randomUUID())); };
  const setCutlery = (on: boolean) => change((c, held) => cartApi.cutlery(held, c.revision, on));
  const quote = priced && priced.revision === revision && priced.quote.fulfillment === mode ? priced.quote : null;
  const checkout = () => once("checkout", async () => {
    if (!saved || !quote) return;
    try {
      const { checkout_id, checkout_url } = await cartApi.checkout(saved, quote, locale);
      noteCheckout(checkout_id, saved.cartId);
      const url = new URL(checkout_url);
      window.location.assign(url.pathname + url.hash); // the one-time key stays in the fragment, on this origin
    } catch (e) {
      if (e instanceof ApiFailure && REPRICE.has(e.code)) { setPriced(null); setRepriced(true); await load(); setRound((n) => n + 1); }
      else setProblem(cartProblem(e));
    }
  });
  return { state, quote, mode, problem, repriced, busy, edit, setCutlery, checkout, reload: load, startOver: () => { writeSavedCart(null); setState({ kind: "empty" }); } };
}
