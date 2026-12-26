// Reads the funnel again when somebody picks another period, tries again, or decides about an invitation on this page.
// Every read here follows something a person did, so none is marked as background; there is no timer (09 §1).
"use client";
import type { ReferralFunnel } from "@maple/contracts";
import { useCallback, useEffect, useReducer, useRef } from "react";
import { apiCall } from "../api/index.ts";
import { funnelReducer, startState, type FunnelState, type Period } from "./funnelRows.ts";

export const DEFAULT_PERIOD: Period = 30;

export interface FunnelReader { readonly state: FunnelState; readonly choose: (days: Period) => void; readonly retry: () => void }

/** `changes` counts what was decided on the page since it loaded: each one can move an invitation along. */
export function useReferralFunnel(initial: ReferralFunnel | null, changes: number): FunnelReader {
  const [state, dispatch] = useReducer(funnelReducer, initial, (first) => startState(first, DEFAULT_PERIOD));
  const read = useCallback((days: Period) => {
    dispatch({ type: "ask", days });
    apiCall<ReferralFunnel>("GET", `/v1/admin/growth/funnel?days=${days}`).then((data) => dispatch({ type: "got", data }), () => dispatch({ type: "failed", days }));
  }, []);
  const seen = useRef(changes);
  useEffect(() => {
    if (seen.current === changes) return;
    seen.current = changes;
    read(state.days);
  }, [changes, read, state.days]);
  return { state, choose: (next) => { if (next !== state.days || state.status !== "ready") read(next); }, retry: () => read(state.days) };
}
