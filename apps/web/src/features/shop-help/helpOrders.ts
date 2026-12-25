// The signed-in customer's newest orders, for "which order is it about?" (GET /v1/me/orders). Help with a problem is
// always tied to one order (/help/orders/<id>), so this page only helps the customer find it. Stages are the server's.
"use client";
import type { AccountOrders, OrderStage } from "@maple/contracts";
import type { MessageKey } from "@maple/i18n";
import { useCallback, useEffect, useState } from "react";
import { ApiFailure, apiCall } from "../api/index.ts";
import { useCustomer } from "../shop-shell/index.ts";

export type HelpOrder = AccountOrders["orders"][number];
export type HelpOrdersState =
  | { readonly kind: "loading" }
  | { readonly kind: "guest" }
  | { readonly kind: "failed"; readonly offline: boolean }
  | { readonly kind: "ready"; readonly orders: readonly HelpOrder[]; readonly more: boolean };

/** How far along an order that is still on its way is, out of five segments (the last fills when it is done). */
const LIVE_STEP = {
  AWAITING_PAYMENT: 0, WAITING_FOR_RESTAURANT: 1, PREPARING: 2, COURIER_ON_THE_WAY_TO_RESTAURANT: 2, READY_FOR_PICKUP: 3, OUT_FOR_DELIVERY: 3,
} as const satisfies Partial<Record<OrderStage, number>>;
export type LiveStage = keyof typeof LIVE_STEP;
export const SEGMENTS = 5;

export const isLive = (stage: OrderStage): stage is LiveStage => Object.hasOwn(LIVE_STEP, stage);
/** "d" done, "n" now, "" still to come. */
export function segmentsOf(stage: LiveStage): readonly ("d" | "n" | "")[] {
  const at = LIVE_STEP[stage];
  return Array.from<unknown, "d" | "n" | "">({ length: SEGMENTS }, (_, i) => (i < at ? "d" : i === at ? "n" : ""));
}
/** A stage in two or three words, for a pill. */
export const stageKey = (stage: OrderStage): MessageKey => (isLive(stage) ? `frame.ticket.stage.${stage}` : `help.stage.${stage}`);

/** The first order that is still on its way, if any (the list is newest first). */
export const liveOrder = (orders: readonly HelpOrder[]): (HelpOrder & { readonly stage: LiveStage }) | null => {
  const hit = orders.find((o) => isLive(o.stage));
  return hit && isLive(hit.stage) ? { ...hit, stage: hit.stage } : null;
};

/** What to show: from who is signed in and what the server said. A session that ended reads as signed out. */
export function useHelpOrders(): { readonly state: HelpOrdersState; readonly retry: () => void } {
  const customer = useCustomer();
  const signedIn = customer === undefined ? undefined : customer !== null;
  const [asked, setAsked] = useState<HelpOrdersState>({ kind: "loading" });
  const [turn, setTurn] = useState(0);
  useEffect(() => {
    if (!signedIn) return;
    let live = true;
    apiCall<AccountOrders>("GET", "/v1/me/orders").then(
      (page) => { if (live) setAsked({ kind: "ready", orders: page.orders, more: Boolean(page.next_cursor) }); },
      (error: unknown) => {
        if (!live) return;
        const failure = error instanceof ApiFailure ? error : null;
        setAsked(failure?.status === 401 ? { kind: "guest" } : { kind: "failed", offline: failure?.code === "OFFLINE" });
      },
    );
    return () => { live = false; };
  }, [signedIn, turn]);
  const retry = useCallback(() => { setAsked({ kind: "loading" }); setTurn((n) => n + 1); }, []);
  const state: HelpOrdersState = signedIn === undefined ? { kind: "loading" } : signedIn ? asked : { kind: "guest" };
  return { state, retry };
}
