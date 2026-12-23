// Loads and keeps the order status fresh (05 §9.1 fallback transport): poll every 15 s while the order can still
// change, pause while the tab is hidden, refetch on focus / when the tab shows / when the browser comes back
// online, and stop once the order is final. A failed refresh keeps the last status on screen, marked stale.
"use client";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { ApiFailure } from "../api/index.ts";
import { useOnline } from "../connectivity/index.ts";
import { stillOpening } from "../page-start/index.ts";
import { trackingApi } from "./trackingApi.ts";
import { isFinal, nextPollDelay, type TrackedOrder } from "./trackingModel.ts";
import { browserTokenEnv, forgetTrackingToken, takeTrackingToken } from "./trackingToken.ts";

export type TrackState =
  | { readonly kind: "loading" }
  | { readonly kind: "invalid" }
  | { readonly kind: "error" }
  | { readonly kind: "ready"; readonly order: TrackedOrder; readonly updatedAtMs: number; readonly stale: boolean };

export interface Tracking {
  readonly state: TrackState;
  /** The link's capability for this order; null when there is none and the signed-in session is the proof. */
  readonly token: string | null;
  readonly reload: () => void;
  /** The link stopped working mid-visit (a 404 on cancel): forget the token and show the invalid state. */
  readonly gone: () => void;
}

const subscribeVisibility = (cb: () => void) => {
  document.addEventListener("visibilitychange", cb);
  return () => document.removeEventListener("visibilitychange", cb);
};

function useHidden(): boolean {
  return useSyncExternalStore(subscribeVisibility, () => document.visibilityState === "hidden", () => false);
}

/** `first`: the order as the server just read it (features/quick-open), so the page starts with it on screen. */
export function useTracking(orderId: string, first: TrackedOrder | null): Tracking {
  const online = useOnline();
  const hidden = useHidden();
  const [token, setToken] = useState<string | null | undefined>(undefined);
  const [state, setState] = useState<TrackState>(() => (first ? { kind: "ready", order: first, updatedAtMs: Date.now(), stale: false } : { kind: "loading" }));
  const seq = useRef(0);

  // Read (and strip) the fragment once on the client. No token: the API decides by the session, or answers 404.
  useEffect(() => {
    void stillOpening().then(() => { setToken(takeTrackingToken(browserTokenEnv(), orderId)); });
  }, [orderId]);

  const gone = useCallback(() => {
    seq.current += 1; // drop any read still in flight
    forgetTrackingToken(browserTokenEnv(), orderId);
    setState({ kind: "invalid" });
  }, [orderId]);

  const load = useCallback(async () => {
    if (token === undefined) return;
    const mine = ++seq.current;
    try {
      const order = await trackingApi.get(orderId, token);
      if (mine === seq.current) setState({ kind: "ready", order, updatedAtMs: Date.now(), stale: false });
    } catch (err) {
      if (mine !== seq.current) return; // a newer read is on its way; never show an older outcome over it
      if (err instanceof ApiFailure && err.status === 404) {
        if (token === null) { gone(); return; }
        forgetTrackingToken(browserTokenEnv(), orderId); // an old link: the person may still be signed in
        setToken(null);
        return;
      }
      setState((prev) => (prev.kind === "ready" ? { ...prev, stale: true } : { kind: "error" }));
    }
  }, [orderId, token, gone]);

  useEffect(() => { void load(); }, [load]);

  // One timer per state: every load produces a new state object, which schedules the next poll.
  useEffect(() => {
    if (token === undefined || state.kind === "invalid") return;
    const delay = nextPollDelay(state.kind === "ready" ? state.order : null, hidden);
    if (delay === null) return;
    const id = window.setTimeout(() => void load(), delay);
    return () => window.clearTimeout(id);
  }, [token, state, hidden, load]);

  const latest = useRef(state);
  useEffect(() => { latest.current = state; }, [state]);
  const wake = useCallback(() => {
    const s = latest.current;
    if (document.visibilityState !== "visible" || s.kind === "invalid") return;
    if (s.kind === "ready" && isFinal(s.order)) return;
    void load();
  }, [load]);

  useEffect(() => {
    window.addEventListener("focus", wake);
    document.addEventListener("visibilitychange", wake);
    return () => { window.removeEventListener("focus", wake); document.removeEventListener("visibilitychange", wake); };
  }, [wake]);
  const wasOnline = useRef(online);
  useEffect(() => {
    if (online && !wasOnline.current) wake(); // back online: refresh now instead of waiting for the next tick
    wasOnline.current = online;
  }, [online, wake]);

  return { state, token: token ?? null, reload: () => void load(), gone };
}
