// What the funnel section draws, worked out away from the screen so it can be tested: how wide each bar is, and what the
// section shows while it reads another period. Counts and shares only; every amount on the page is the server's.
import type { FunnelStepKey, ReferralFunnel } from "@maple/contracts";

export const PERIODS = [7, 30, 90] as const;
export type Period = (typeof PERIODS)[number];

export interface FunnelRow {
  readonly step: FunnelStepKey; readonly count: number;
  /** Of the first step, 0 to 100: how long the bar is. */
  readonly width: number;
  /** Of the step before, 0 to 1. Null where there is no step before, or nobody in it. */
  readonly rate: number | null;
  readonly waiting: number; readonly ended: number;
}

export function funnelRows(f: ReferralFunnel): readonly FunnelRow[] {
  const first = f.steps[0]?.count ?? 0;
  return f.steps.map((s) => ({
    step: s.step, count: s.count, width: first > 0 ? Math.min(100, (s.count / first) * 100) : 0,
    rate: s.rate_bps === null ? null : s.rate_bps / 10_000, waiting: s.waiting, ended: s.ended,
  }));
}

/** Nobody used an invitation in this time: there is nothing to draw. */
export const nobodyJoined = (f: ReferralFunnel): boolean => (f.steps[0]?.count ?? 0) === 0;

export interface FunnelState { readonly days: Period; readonly data: ReferralFunnel | null; readonly status: "ready" | "loading" | "problem" }
export type FunnelEvent =
  | { readonly type: "ask"; readonly days: Period }
  | { readonly type: "got"; readonly data: ReferralFunnel }
  | { readonly type: "failed"; readonly days: Period };

/** The page comes with the numbers for one period, or without any when that read failed. */
export function startState(initial: ReferralFunnel | null, days: Period): FunnelState {
  return initial ? { days: initial.days, data: initial, status: "ready" } : { days, data: null, status: "problem" };
}

/** Numbers of another period are never shown under this one's name, and an answer that comes back late for a period
 *  nobody is looking at any more is dropped. */
export function funnelReducer(s: FunnelState, e: FunnelEvent): FunnelState {
  if (e.type === "ask") return { days: e.days, data: e.days === s.days ? s.data : null, status: "loading" };
  if (e.type === "got") return e.data.days === s.days ? { days: s.days, data: e.data, status: "ready" } : s;
  return e.days === s.days ? { days: s.days, data: null, status: "problem" } : s;
}
