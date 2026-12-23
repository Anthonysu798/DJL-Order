// Loads one order's refunds and prices the current pick on the server (debounced; late answers are dropped).
"use client";
import type { OrderRefunds, RefundPreview, RefundWantBody } from "@maple/contracts";
import { useCallback, useEffect, useRef, useState } from "react";
import { apiCall } from "../api/index.ts";

export type RefundsState = { readonly kind: "loading" } | { readonly kind: "error" } | { readonly kind: "ready"; readonly order: OrderRefunds };
const SETTLE_MS = 2_000;
const MAX_RELOADS = 15;
export type RefundPath = `/v1/${"merchant" | "admin"}/orders/${string}/refunds`;

export function useRefunds(path: RefundPath) {
  const [state, setState] = useState<RefundsState>({ kind: "loading" });
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let live = true;
    apiCall<OrderRefunds>("GET", path).then(
      (order) => { if (live) setState({ kind: "ready", order }); },
      () => { if (live) setState((s) => (s.kind === "ready" ? s : { kind: "error" })); },
    );
    return () => { live = false; };
  }, [path, attempt]);
  // A sent refund settles a moment later and changes the order's version; keep the screen on the current one.
  const settling = state.kind === "ready" && state.order.refunds.some((r) => r.status === "APPROVED" || r.status === "SUBMITTED");
  useEffect(() => {
    if (!settling || attempt >= MAX_RELOADS) return;
    const timer = window.setTimeout(() => setAttempt((a) => a + 1), SETTLE_MS);
    return () => window.clearTimeout(timer);
  }, [settling, attempt]);
  const reload = useCallback(() => setAttempt((a) => a + 1), []);
  const replace = useCallback((order: OrderRefunds) => setState({ kind: "ready", order }), []);
  return { state, reload, replace };
}

export type PricedRefund = { readonly kind: "none" | "loading" | "error" } | { readonly kind: "ready"; readonly preview: RefundPreview };
const DEBOUNCE_MS = 300;

/** `version` re-prices after the order changed under us. */
export function useRefundPreview(path: RefundPath, want: RefundWantBody | null, version: number, fault?: string): PricedRefund {
  const [state, setState] = useState<PricedRefund>({ kind: "none" });
  const latest = useRef(0);
  const body = want ? JSON.stringify({ want, ...(fault ? { fault } : {}) }) : null;
  useEffect(() => {
    const mine = ++latest.current;
    if (!body) { setState({ kind: "none" }); return; }
    setState({ kind: "loading" });
    const timer = window.setTimeout(() => {
      apiCall<RefundPreview>("POST", `${path}/preview`, JSON.parse(body)).then(
        (preview) => { if (mine === latest.current) setState({ kind: "ready", preview }); },
        () => { if (mine === latest.current) setState({ kind: "error" }); },
      );
    }, DEBOUNCE_MS);
    return () => window.clearTimeout(timer);
  }, [path, body, version]);
  return state;
}
