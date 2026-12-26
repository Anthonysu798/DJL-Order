// The signed-in person's past orders for the feed's "Order again" row, and the tap that fills a cart from one of them.
// The server refills the cart from today's menu at today's prices (06 §5.12): nothing changed → straight to the cart;
// otherwise what changed is said first. The same rules as "Order again" on the account's order list.
"use client";
import type { AccountOrders, WebReorderResult } from "@maple/contracts";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { apiCall } from "../api/index.ts";
import { remember } from "../shop-cart/index.ts";
import { recentStores, type PastOrder } from "./feedModel.ts";

/** One order per restaurant, newest first. Empty for a visitor, while loading, and when the list could not be read:
 * the row is an extra, so it is simply not shown. */
export function useRecentOrders(signedIn: boolean): readonly PastOrder[] {
  const [orders, setOrders] = useState<readonly PastOrder[]>([]);
  useEffect(() => {
    if (!signedIn) { setOrders([]); return; }
    let live = true;
    apiCall<AccountOrders>("GET", "/v1/me/orders").then((page) => { if (live) setOrders(recentStores(page.orders)); }, () => undefined);
    return () => { live = false; };
  }, [signedIn]);
  return orders;
}

export type ReorderState = { readonly kind: "idle" | "busy" | "failed" } | { readonly kind: "changed"; readonly result: WebReorderResult };

export function useReorder(orderId: string) {
  const router = useRouter();
  const [state, setState] = useState<ReorderState>({ kind: "idle" });
  // Held across retries, so a second tap after a lost answer finds the same cart instead of filling another.
  const idem = useRef<string | null>(null);
  const start = async () => {
    if (state.kind === "busy") return;
    setState({ kind: "busy" });
    idem.current ??= crypto.randomUUID();
    try {
      const result = await apiCall<WebReorderResult>("POST", `/v1/me/orders/${encodeURIComponent(orderId)}/reorder`, undefined, { "Idempotency-Key": idem.current });
      idem.current = null;
      if (result.cart.lines.length > 0) remember(result.cart, null, result.modes);
      if (result.changes.length === 0) { router.push("/cart"); return; }
      setState({ kind: "changed", result });
    } catch {
      setState({ kind: "failed" });
    }
  };
  return { state, start };
}
