// Loads the delivery and keeps it fresh: every 20 s and whenever the phone wakes, so "ready", a cancellation or a
// take-over shows without a reload. A 404 at any moment means the link is over. Writes return the new state.
"use client";
import type { DriverDelivery } from "@maple/contracts";
import { useCallback, useEffect, useRef, useState } from "react";
import { ApiFailure } from "../api/index.ts";
import { browserLinkEnv, forgetDriverToken, takeDriverToken } from "./driverLink.ts";
import { driverApi } from "./driverApi.ts";

export const POLL_MS = 20_000;
export type DriverState = { readonly kind: "loading" } | { readonly kind: "invalid" } | { readonly kind: "error" } | { readonly kind: "ready"; readonly delivery: DriverDelivery };
export type StepNotice = "failed" | "closed" | "stopped" | null;
export const isOver = (d: DriverDelivery) => d.status !== "ASSIGNED" && d.status !== "PICKED_UP";

export interface DriverPageState {
  readonly state: DriverState;
  readonly busy: boolean;
  readonly notice: StepNotice;
  readonly reload: () => void;
  /** Runs one step with the link's secret; null when it did not go through (the notice says so). */
  readonly step: <T>(work: (token: string) => Promise<T>, next: (result: T) => DriverDelivery) => Promise<T | null>;
}

export function useDriverDelivery(): DriverPageState {
  const [state, setState] = useState<DriverState>({ kind: "loading" });
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<StepNotice>(null);
  const token = useRef<string | null>(null);
  const seq = useRef(0);

  const failed = useCallback((e: unknown) => {
    if (!(e instanceof ApiFailure) || e.status !== 404) return false;
    forgetDriverToken(browserLinkEnv());
    token.current = null;
    setState({ kind: "invalid" });
    return true;
  }, []);

  const load = useCallback(async () => {
    const t = token.current;
    if (!t) return;
    const mine = ++seq.current;
    try {
      const delivery = await driverApi.get(t);
      if (mine === seq.current) setState({ kind: "ready", delivery });
    } catch (e) {
      if (mine === seq.current && !failed(e)) setState((s) => (s.kind === "ready" ? s : { kind: "error" }));
    }
  }, [failed]);

  useEffect(() => {
    const open = () => {
      token.current = takeDriverToken(browserLinkEnv());
      if (!token.current) return setState({ kind: "invalid" });
      setState({ kind: "loading" });
      void load();
    };
    open();
    const onHash = () => { if (window.location.hash.includes("t=")) open(); }; // a second text opened in the same tab
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, [load]);

  const over = state.kind === "invalid" || (state.kind === "ready" && isOver(state.delivery));
  useEffect(() => {
    if (over) return;
    const wake = () => { if (document.visibilityState === "visible") void load(); };
    const id = window.setInterval(wake, POLL_MS);
    document.addEventListener("visibilitychange", wake);
    window.addEventListener("online", wake);
    return () => { window.clearInterval(id); document.removeEventListener("visibilitychange", wake); window.removeEventListener("online", wake); };
  }, [over, load]);

  const step = useCallback(async <T,>(work: (token: string) => Promise<T>, next: (result: T) => DriverDelivery): Promise<T | null> => {
    const t = token.current;
    if (!t) return null;
    setBusy(true);
    setNotice(null);
    seq.current += 1; // a poll already on its way is older than this answer
    try {
      const result = await work(t);
      seq.current += 1;
      setState({ kind: "ready", delivery: next(result) });
      return result;
    } catch (e) {
      if (failed(e)) return null;
      const moved = e instanceof ApiFailure && e.code === "INVALID_TRANSITION";
      setNotice(!moved ? "failed" : e.details["reason"] === "SAFETY_STOP" ? "stopped" : "closed");
      if (moved) void load();
      return null;
    } finally {
      setBusy(false);
    }
  }, [failed, load]);

  return { state, busy, notice, reload: () => void load(), step };
}
