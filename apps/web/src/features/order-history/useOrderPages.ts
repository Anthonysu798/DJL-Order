// The pages of the person's order list: the first one comes with the page from the server, older ones are asked for
// with the cursor. A first page the server could not read is asked for again from here, so the page can offer a retry.
"use client";
import type { AccountOrders } from "@maple/contracts";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { ApiFailure, apiCall } from "../api/index.ts";
import type { HistoryOrder } from "./orderStages.ts";

const readOrders = (cursor?: string) => apiCall<AccountOrders>("GET", cursor ? `/v1/me/orders?cursor=${encodeURIComponent(cursor)}` : "/v1/me/orders");

export interface OrderPages {
  readonly orders: readonly HistoryOrder[];
  /** False while there is no first page to show (the server could not read it). */
  readonly ready: boolean;
  readonly hasMore: boolean;
  readonly busy: boolean;
  readonly failed: boolean;
  /** How many orders the last "show older" added, for the spoken note. */
  readonly added: number;
  /** Asks for the first page when there is none yet, otherwise for the next older one. */
  readonly load: () => Promise<void>;
}

export function useOrderPages(first: AccountOrders | null): OrderPages {
  const router = useRouter();
  const [orders, setOrders] = useState<readonly HistoryOrder[]>(first?.orders ?? []);
  const [cursor, setCursor] = useState(first?.next_cursor);
  const [ready, setReady] = useState(first !== null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [added, setAdded] = useState(0);
  const running = useRef(false);
  const load = async () => {
    if (running.current || (ready && !cursor)) return;
    running.current = true;
    setBusy(true);
    setFailed(false);
    try {
      const page = await readOrders(ready ? cursor : undefined);
      setOrders((shown) => (ready ? [...shown, ...page.orders] : page.orders));
      setAdded(ready ? page.orders.length : 0);
      setCursor(page.next_cursor);
      setReady(true);
    } catch (e) {
      // Signed out meanwhile: the server draws the sign-in form in this page's place.
      if (e instanceof ApiFailure && e.status === 401) router.refresh(); else setFailed(true);
    } finally {
      running.current = false;
      setBusy(false);
    }
  };
  return { orders, ready, hasMore: Boolean(cursor), busy, failed, added, load };
}
