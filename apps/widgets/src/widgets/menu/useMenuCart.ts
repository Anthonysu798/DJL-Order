// "Add" in the menu widget: create the cart on first add (create_cart), then update_cart with the revision we hold.
// A REVISION_CONFLICT re-reads the cart (get_cart) and shows the server's message; the user taps Add again.
import { useCallback, useRef, useState } from "react";
import { newIdempotencyKey, type HostBridge, type ToolOutcome, type WidgetError } from "../../host/index.ts";
import { isCart, readCartRef } from "../../payloads/index.ts";
import { modelContext, restoreSummary, summarize, toSavedState, type MenuCartSummary } from "./menuCart.ts";
import type { CartOptionChoice } from "./optionSelection.ts";

export interface AddRequest {
  readonly itemKey: string;
  readonly quantity: number;
  readonly options: readonly CartOptionChoice[];
}

export interface MenuCartState {
  readonly summary: MenuCartSummary | null;
  readonly busy: boolean;
  readonly error: WidgetError | null;
}

const UNEXPECTED: WidgetError = { code: "UNEXPECTED_RESULT", message: "" };
/** The held cart can no longer take items (checked out, expired, not ours): the next Add starts a new cart. */
const DEAD_CART = new Set(["NOT_FOUND", "CART_LOCKED"]);

export function useMenuCart(bridge: HostBridge, storeSlug: string) {
  const [state, setState] = useState<MenuCartState>(() => ({ summary: restoreSummary(bridge.loadState(), storeSlug), busy: false, error: null }));
  const inFlight = useRef(false);

  const keep = useCallback((summary: MenuCartSummary) => {
    bridge.saveState(toSavedState(summary));
    void bridge.shareContext(modelContext(summary));
  }, [bridge]);

  const ensureCart = useCallback(async (current: MenuCartSummary | null): Promise<MenuCartSummary | WidgetError> => {
    if (current) return current;
    const created = await bridge.callTool("create_cart", { store_slug: storeSlug, idempotency_key: newIdempotencyKey("cc") });
    if (!created.ok) return created.error ?? UNEXPECTED;
    if (!isCart(created.data)) return UNEXPECTED;
    return summarize(created.data, readCartRef(created.data, created.data, created.meta["maple/cart_token"]));
  }, [bridge, storeSlug]);

  const refresh = useCallback(async (summary: MenuCartSummary): Promise<MenuCartSummary> => {
    const res: ToolOutcome = await bridge.callTool("get_cart", { ...summary.ref });
    return res.ok && isCart(res.data) ? summarize(res.data, summary.ref) : summary;
  }, [bridge]);

  const add = useCallback(async (req: AddRequest): Promise<boolean> => {
    if (inFlight.current) return false;
    inFlight.current = true;
    setState((s) => ({ ...s, busy: true, error: null }));
    const cart = await ensureCart(state.summary);
    let next: MenuCartState;
    if ("code" in cart) {
      next = { summary: state.summary, busy: false, error: cart };
    } else {
      const res = await bridge.callTool("update_cart", {
        ...cart.ref, expected_revision: cart.revision, idempotency_key: newIdempotencyKey("uc"),
        operations: [{ op: "add", item_key: req.itemKey, quantity: req.quantity, options: req.options }],
      });
      if (res.ok && isCart(res.data)) next = { summary: summarize(res.data, cart.ref), busy: false, error: null };
      else if (res.error?.code === "REVISION_CONFLICT") next = { summary: await refresh(cart), busy: false, error: res.error };
      else if (res.error && DEAD_CART.has(res.error.code)) next = { summary: null, busy: false, error: res.error };
      else next = { summary: cart, busy: false, error: res.error ?? UNEXPECTED };
    }
    if (next.summary && next.summary !== state.summary) keep(next.summary);
    if (!next.summary && state.summary) bridge.saveState({ visible: {}, hidden: {} });
    setState(next);
    inFlight.current = false;
    return next.error === null;
  }, [bridge, ensureCart, keep, refresh, state.summary]);

  return { state, add };
}
