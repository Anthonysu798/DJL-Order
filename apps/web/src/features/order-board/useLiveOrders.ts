// One live store on screen: the snapshot, the actions, the alert and the open sheet, shared by the board and Today.
"use client";
import type { BoardOrder, BoardResponse } from "@maple/contracts";
import { useCallback, useMemo, useState } from "react";
import { useNow } from "../clock/index.ts";
import { useDevicePresence, type Shift } from "../store-devices/index.ts";
import { storesById, type BoardScope, type BoardStores } from "./boardModel.ts";
import type { OpenSheet } from "./BoardSheets.tsx";
import type { SheetKind } from "./CardActions.tsx";
import { useBoardActions, type BoardActions } from "./useBoardActions.ts";
import { useBoardFeed, type BoardFeed } from "./useBoardFeed.ts";
import { useNewOrderAlert, type NewOrderAlert } from "./useNewOrderAlert.ts";

export interface LiveOrders {
  readonly stores: BoardStores;
  readonly feed: BoardFeed;
  readonly actions: BoardActions;
  readonly alert: NewOrderAlert;
  /** This screen as an order screen: heartbeats while open; a shift keeps it awake (08 §4.4). */
  readonly shift: Shift;
  readonly orders: readonly BoardOrder[];
  readonly nowMs: number;
  readonly sheet: OpenSheet | null;
  readonly setSheet: (next: OpenSheet | null) => void;
  readonly openSheet: (order: BoardOrder, kind: SheetKind) => void;
}

const NONE: readonly BoardOrder[] = [];

/** `scope` widens the orders to all stores; the screen itself still counts for `storeId`. */
export function useLiveOrders(storeId: string, initial: BoardResponse | null, serverNowMs: number, scope: BoardScope = storeId): LiveOrders {
  const feed = useBoardFeed(scope, initial);
  const actions = useBoardActions(scope, feed);
  const nowMs = useNow(serverNowMs) + feed.clockOffsetMs;
  const alert = useNewOrderAlert(feed.data?.orders, nowMs);
  const shift = useDevicePresence(storeId);
  const stores = useMemo(() => storesById(feed.data?.stores), [feed.data?.stores]);
  const [sheet, setSheet] = useState<OpenSheet | null>(null);
  const openSheet = useCallback((order: BoardOrder, kind: SheetKind) => setSheet({ kind, order }), []);
  return { stores, feed, actions, alert, shift, orders: feed.data?.orders ?? NONE, nowMs, sheet, setSheet, openSheet };
}
