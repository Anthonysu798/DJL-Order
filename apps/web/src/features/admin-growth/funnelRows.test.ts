import type { ReferralFunnel } from "@maple/contracts";
import { describe, expect, it } from "vitest";
import { funnelReducer, funnelRows, nobodyJoined, startState, type FunnelState } from "./funnelRows.ts";

const funnel = (days: ReferralFunnel["days"], counts: readonly [number, number, number, number]): ReferralFunnel => ({
  days, from: "2026-12-01T00:00:00.000Z", to: "2026-12-31T00:00:00.000Z",
  steps: [
    { step: "JOINED", count: counts[0], rate_bps: null, waiting: 0, ended: 0 },
    { step: "ORDER_COUNTED", count: counts[1], rate_bps: counts[0] ? Math.round((counts[1] * 10_000) / counts[0]) : null, waiting: 1, ended: counts[0] - counts[1] - 1 },
    { step: "EARNED", count: counts[2], rate_bps: counts[1] ? Math.round((counts[2] * 10_000) / counts[1]) : null, waiting: 0, ended: counts[1] - counts[2] },
    { step: "PAID", count: counts[3], rate_bps: counts[2] ? Math.round((counts[3] * 10_000) / counts[2]) : null, waiting: 0, ended: counts[2] - counts[3] },
  ],
  waiting_for_budget: 0, refused: [], undone: 0, money: { earned_cents: 0, waiting_cents: 0, paid_cents: 0, taken_back_cents: 0 },
  inviters: { total: 0, one: 0, few: 0, many: 0, top: [] },
});

describe("the funnel's rows", () => {
  it("draws every bar against the first step, and gives the share of the step before", () => {
    const rows = funnelRows(funnel(30, [8, 4, 2, 1]));
    expect(rows.map((r) => [r.step, r.count, r.width, r.rate])).toEqual([["JOINED", 8, 100, null], ["ORDER_COUNTED", 4, 50, 0.5], ["EARNED", 2, 25, 0.5], ["PAID", 1, 12.5, 0.5]]);
    expect(rows[1]).toMatchObject({ waiting: 1, ended: 3 });
  });

  it("an empty period has no bar to draw, no share to show, and says so", () => {
    const empty = funnel(7, [0, 0, 0, 0]);
    expect(nobodyJoined(empty)).toBe(true);
    expect(funnelRows(empty).map((r) => [r.width, r.rate])).toEqual([[0, null], [0, null], [0, null], [0, null]]);
    expect(nobodyJoined(funnel(7, [1, 0, 0, 0]))).toBe(false);
  });

  it("a bar is never longer than the first one, whatever the numbers say", () => {
    expect(funnelRows(funnel(30, [2, 3, 0, 0]))[1]?.width).toBe(100);
  });
});

describe("reading another period", () => {
  const ready: FunnelState = startState(funnel(30, [8, 4, 2, 1]), 30);

  it("starts with the numbers the page came with, or with a problem when that read failed", () => {
    expect(ready).toMatchObject({ days: 30, status: "ready" });
    expect(startState(null, 30)).toEqual({ days: 30, data: null, status: "problem" });
  });

  it("never shows one period's numbers under another period's name", () => {
    const asked = funnelReducer(ready, { type: "ask", days: 7 });
    expect(asked).toEqual({ days: 7, data: null, status: "loading" });
    const got = funnelReducer(asked, { type: "got", data: funnel(7, [1, 0, 0, 0]) });
    expect([got.status, got.data?.days]).toEqual(["ready", 7]);
  });

  it("keeps what is shown while the same period is read again", () => {
    expect(funnelReducer(ready, { type: "ask", days: 30 })).toMatchObject({ status: "loading", data: ready.data });
  });

  it("drops an answer, and a failure, that come back for a period nobody looks at any more", () => {
    const asked = funnelReducer(funnelReducer(ready, { type: "ask", days: 7 }), { type: "ask", days: 90 });
    expect(funnelReducer(asked, { type: "got", data: funnel(7, [1, 0, 0, 0]) })).toBe(asked);
    expect(funnelReducer(asked, { type: "failed", days: 7 })).toBe(asked);
    expect(funnelReducer(asked, { type: "failed", days: 90 })).toEqual({ days: 90, data: null, status: "problem" });
  });
});
