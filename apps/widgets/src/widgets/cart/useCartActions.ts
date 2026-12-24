// Cart widget actions through the host bridge: steppers/remove → update_cart, "Get total" → quote_order,
// "Checkout" → create_checkout_link then ui/open-link. REVISION_CONFLICT re-reads the cart (get_cart) and shows the error.
import type { Locale } from "@maple/i18n/agent";
import { useCallback, type Dispatch } from "react";
import { newIdempotencyKey, type HostBridge, type ToolOutcome, type WidgetError } from "../../host/index.ts";
import { isCart, isCheckoutLink, isQuote, readSavedPayOffer, type CartLine } from "../../payloads/index.ts";
import type { CartAction, CartWidgetState } from "./cartState.ts";

const UNEXPECTED: WidgetError = { code: "UNEXPECTED_RESULT", message: "" };

export function useCartActions(bridge: HostBridge, state: CartWidgetState, dispatch: Dispatch<CartAction>, locale: Locale) {
  const { cart, ref, quote } = state;

  const fail = useCallback(async (res: ToolOutcome) => {
    const error = res.error ?? UNEXPECTED;
    if (error.code !== "REVISION_CONFLICT" || !ref) return dispatch({ type: "error", error });
    const fresh = await bridge.callTool("get_cart", { ...ref });
    dispatch({ type: "error", error, cart: fresh.ok && isCart(fresh.data) ? fresh.data : null });
  }, [bridge, dispatch, ref]);

  const update = useCallback(async (operation: Readonly<Record<string, unknown>>) => {
    if (!cart || !ref) return;
    dispatch({ type: "busy", busy: "update" });
    const res = await bridge.callTool("update_cart", {
      ...ref, expected_revision: cart.revision, operations: [operation], idempotency_key: newIdempotencyKey("uc"),
    });
    if (res.ok && isCart(res.data)) dispatch({ type: "cart", cart: res.data });
    else await fail(res);
  }, [bridge, cart, dispatch, fail, ref]);

  /** S7: the revision stays, so an open total stays good. The latest cart is shown whatever the answer. */
  const setCutlery = useCallback(async (cutlery: boolean) => {
    if (!cart || !ref) return;
    dispatch({ type: "busy", busy: "update" });
    const res = await bridge.callTool("update_cart", { ...ref, expected_revision: cart.revision, cutlery });
    if (res.ok && isCart(res.data)) dispatch({ type: "cart", cart: res.data });
    else await fail(res);
  }, [bridge, cart, dispatch, fail, ref]);

  const setQuantity = useCallback((line: CartLine, quantity: number) => update({ op: "set_quantity", line_id: line.line_id, quantity }), [update]);
  const remove = useCallback((line: CartLine) => update({ op: "remove", line_id: line.line_id }), [update]);

  /** After a refused payment: shows which dish is gone, and gets the revision the next total needs. */
  const reread = useCallback(async () => {
    if (!cart || !ref) return;
    dispatch({ type: "busy", busy: "update" });
    const res = await bridge.callTool("get_cart", { ...ref });
    dispatch({ type: "cart", cart: res.ok && isCart(res.data) ? res.data : cart });
  }, [bridge, cart, dispatch, ref]);

  const getTotal = useCallback(async () => {
    if (!cart || !ref) return;
    dispatch({ type: "busy", busy: "quote" });
    const res = await bridge.callTool("quote_order", {
      ...ref, expected_revision: cart.revision, fulfillment: cart.fulfillment ?? "PICKUP", locale, idempotency_key: newIdempotencyKey("qo"),
    });
    if (!res.ok || !isQuote(res.data)) return fail(res);
    const quoted = res.meta["maple/cart"];
    dispatch({
      type: "quote", quote: res.data, revision: isCart(quoted) ? quoted.revision : cart.revision, cart: isCart(quoted) ? quoted : null,
      offer: readSavedPayOffer(res.meta["maple/saved_pay"]),
    });
  }, [bridge, cart, dispatch, fail, locale, ref]);

  const checkout = useCallback(async () => {
    if (!ref || !quote) return;
    dispatch({ type: "busy", busy: "checkout" });
    const res = await bridge.callTool("create_checkout_link", {
      ...ref, quote_id: quote.quote.quote_id, quote_hash: quote.quote.quote_hash, idempotency_key: newIdempotencyKey("ck"),
    });
    if (!res.ok || !isCheckoutLink(res.data)) return fail(res);
    dispatch({ type: "checkout", url: res.data.checkout_url });
    if (!(await bridge.openLink(res.data.checkout_url))) dispatch({ type: "error", error: { code: "OPEN_LINK_FAILED", message: "" } });
  }, [bridge, dispatch, fail, quote, ref]);

  const reopen = useCallback(async () => {
    if (state.checkoutUrl && !(await bridge.openLink(state.checkoutUrl))) dispatch({ type: "error", error: { code: "OPEN_LINK_FAILED", message: "" } });
  }, [bridge, dispatch, state.checkoutUrl]);

  /** A follow-up message in the person's name; some chat apps refuse those. */
  const say = useCallback(async (message: string) => {
    if (!(await bridge.sendMessage(message))) dispatch({ type: "error", error: { code: "MESSAGE_FAILED", message: "" } });
  }, [bridge, dispatch]);

  return { setCutlery, setQuantity, remove, reread, getTotal, checkout, reopen, say };
}
