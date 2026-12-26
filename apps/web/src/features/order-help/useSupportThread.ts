// What the customer reported about this order and our answers. Read once, then every minute while the page is in front.
"use client";
import type { OrderSupportThread } from "@maple/contracts";
import { useCallback, useEffect, useRef, useState } from "react";
import { trackingApi } from "../order-tracking/index.ts";

const EVERY_MS = 60_000;
export type SupportCase = OrderSupportThread["cases"][number];
export interface SupportThreadState {
  /** null = first read still running. */
  readonly cases: readonly SupportCase[] | null;
  readonly show: (t: OrderSupportThread) => void;
  /** Read again now, without waiting for the minute: a report was just sent. */
  readonly refresh: () => void;
}

export function useSupportThread(orderId: string, token: string | null): SupportThreadState {
  const [cases, setCases] = useState<readonly SupportCase[] | null>(null);
  const show = useCallback((t: OrderSupportThread) => setCases(t.cases), []);
  const reader = useRef<() => void>(() => undefined);
  useEffect(() => {
    let mine = true;
    const read = () => {
      // Reporting a problem must always work, so a failed first read falls through to the form.
      trackingApi.support(orderId, token).then((t) => { if (mine) setCases(t.cases); }, () => { if (mine) setCases((c) => c ?? []); });
    };
    const readInFront = () => { if (document.visibilityState === "visible") read(); };
    reader.current = read;
    read(); // also in a tab opened behind this one: it is ready when somebody looks
    const id = setInterval(readInFront, EVERY_MS);
    document.addEventListener("visibilitychange", readInFront);
    return () => { mine = false; clearInterval(id); document.removeEventListener("visibilitychange", readInFront); };
  }, [orderId, token]);
  const refresh = useCallback(() => reader.current(), []);
  return { cases, show, refresh };
}
