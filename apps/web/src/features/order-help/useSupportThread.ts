// What the customer reported about this order and our answers. Read once, then every minute while the page is in front.
"use client";
import type { OrderSupportThread } from "@maple/contracts";
import { useCallback, useEffect, useState } from "react";
import { trackingApi } from "../order-tracking/index.ts";

const EVERY_MS = 60_000;
export interface SupportThreadState { /** null = first read still running. */ readonly cases: OrderSupportThread["cases"] | null; readonly show: (t: OrderSupportThread) => void }

export function useSupportThread(orderId: string, token: string | null): SupportThreadState {
  const [cases, setCases] = useState<OrderSupportThread["cases"] | null>(null);
  const show = useCallback((t: OrderSupportThread) => setCases(t.cases), []);
  useEffect(() => {
    let mine = true;
    const read = () => {
      if (document.visibilityState !== "visible") return;
      // Reporting a problem must always work, so a failed first read falls through to the form.
      trackingApi.support(orderId, token).then((t) => { if (mine) setCases(t.cases); }, () => { if (mine) setCases((c) => c ?? []); });
    };
    read();
    const id = setInterval(read, EVERY_MS);
    document.addEventListener("visibilitychange", read);
    return () => { mine = false; clearInterval(id); document.removeEventListener("visibilitychange", read); };
  }, [orderId, token]);
  return { cases, show };
}
