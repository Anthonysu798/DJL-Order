// The countdown to the end of a console session (09 §1), with the clock passed in.
import { describe, expect, it } from "vitest";
import { ASK_EVERY_MS, ASK_EVERY_NEAR_MS, endsHere, noticeAt, sameNotice, shouldAsk, WARN_BEFORE_MS, type Ends } from "./sessionEnd.ts";

const MINUTE = 60_000;
const T0 = Date.parse("2026-12-21T15:00:00.000Z");
const iso = (ms: number) => new Date(ms).toISOString();
/** Signed in at T0 and last active then: idle at +30 min, over at +8 h. */
const fresh: Ends = { idleAt: T0 + 30 * MINUTE, endAt: T0 + 480 * MINUTE };

describe("endsHere", () => {
  it("moves the server's instants onto this device's clock, whichever way it is off", () => {
    const wire = { now: iso(T0), idle_ends_at: iso(T0 + 30 * MINUTE), ends_at: iso(T0 + 480 * MINUTE) };
    expect(endsHere(wire, T0)).toEqual(fresh);
    const fast = T0 + 7 * MINUTE; // this device is seven minutes ahead
    expect(endsHere(wire, fast)).toEqual({ idleAt: fast + 30 * MINUTE, endAt: fast + 480 * MINUTE });
    const slow = T0 - 3 * 3_600_000;
    expect(noticeAt(endsHere(wire, slow), slow + 26 * MINUTE)).toEqual({ kind: "idle", minutes: 4 });
  });

  it("keeps a session without an idle limit without one", () => {
    expect(endsHere({ now: iso(T0), idle_ends_at: null, ends_at: iso(T0 + MINUTE) }, T0)).toEqual({ idleAt: null, endAt: T0 + MINUTE });
  });
});

describe("noticeAt", () => {
  it("says nothing before the answer has come, and nothing until five minutes before the idle end", () => {
    expect(noticeAt(null, T0)).toEqual({ kind: "none" });
    expect(noticeAt(fresh, T0)).toEqual({ kind: "none" });
    expect(noticeAt(fresh, T0 + 25 * MINUTE - 1)).toEqual({ kind: "none" });
    expect(WARN_BEFORE_MS).toBe(5 * MINUTE);
  });

  it("counts the idle end down in whole minutes, rounded up, and is over at the end", () => {
    expect(noticeAt(fresh, T0 + 25 * MINUTE)).toEqual({ kind: "idle", minutes: 5 });
    expect(noticeAt(fresh, T0 + 25 * MINUTE + 1)).toEqual({ kind: "idle", minutes: 5 });
    expect(noticeAt(fresh, T0 + 26 * MINUTE)).toEqual({ kind: "idle", minutes: 4 });
    expect(noticeAt(fresh, T0 + 29 * MINUTE + 59_000)).toEqual({ kind: "idle", minutes: 1 });
    expect(noticeAt(fresh, T0 + 30 * MINUTE)).toEqual({ kind: "over" });
    expect(noticeAt(fresh, T0 + 300 * MINUTE)).toEqual({ kind: "over" });
  });

  it("after staying signed in the notice is gone until the new end is near", () => {
    const stayed: Ends = { idleAt: T0 + 58 * MINUTE, endAt: fresh.endAt };
    expect(noticeAt(stayed, T0 + 28 * MINUTE)).toEqual({ kind: "none" });
    expect(noticeAt(stayed, T0 + 54 * MINUTE)).toEqual({ kind: "idle", minutes: 4 });
  });

  it("near the 8 hours it is the limit that counts: staying signed in cannot move it", () => {
    const late: Ends = { idleAt: T0 + 500 * MINUTE, endAt: T0 + 480 * MINUTE };
    expect(noticeAt(late, T0 + 474 * MINUTE)).toEqual({ kind: "none" });
    expect(noticeAt(late, T0 + 477 * MINUTE)).toEqual({ kind: "limit", minutes: 3 });
    expect(noticeAt(late, T0 + 480 * MINUTE)).toEqual({ kind: "over" });
    // Idle first, then the limit: the idle notice comes first and can be answered.
    expect(noticeAt({ idleAt: T0 + 478 * MINUTE, endAt: T0 + 480 * MINUTE }, T0 + 476 * MINUTE)).toEqual({ kind: "idle", minutes: 2 });
    expect(noticeAt({ idleAt: null, endAt: T0 + 480 * MINUTE }, T0 + 479 * MINUTE)).toEqual({ kind: "limit", minutes: 1 });
  });
});

describe("sameNotice", () => {
  it("is true only for the same words on screen", () => {
    expect(sameNotice({ kind: "none" }, { kind: "none" })).toBe(true);
    expect(sameNotice({ kind: "idle", minutes: 3 }, { kind: "idle", minutes: 3 })).toBe(true);
    expect(sameNotice({ kind: "idle", minutes: 3 }, { kind: "idle", minutes: 2 })).toBe(false);
    expect(sameNotice({ kind: "idle", minutes: 3 }, { kind: "limit", minutes: 3 })).toBe(false);
    expect(sameNotice({ kind: "over" }, { kind: "none" })).toBe(false);
    expect(sameNotice({ kind: "over" }, { kind: "over" })).toBe(true);
  });
});

describe("shouldAsk", () => {
  it("asks at once, then once a minute while the end is far", () => {
    expect(shouldAsk(null, T0, null)).toBe(true);
    expect(shouldAsk(fresh, T0 + ASK_EVERY_MS - 1, T0)).toBe(false);
    expect(shouldAsk(fresh, T0 + ASK_EVERY_MS, T0)).toBe(true);
    expect(shouldAsk(null, T0 + ASK_EVERY_MS - 1, T0)).toBe(false); // the first answer was lost: not a storm of retries
  });

  it("asks every fifteen seconds from just before the notice shows, and keeps asking once the end has passed", () => {
    const near = T0 + 25 * MINUTE - ASK_EVERY_NEAR_MS;
    expect(shouldAsk(fresh, near - 1, near - 1 - ASK_EVERY_NEAR_MS)).toBe(false);
    expect(shouldAsk(fresh, near, near - ASK_EVERY_NEAR_MS)).toBe(true);
    expect(shouldAsk(fresh, near, near - ASK_EVERY_NEAR_MS + 1)).toBe(false);
    expect(shouldAsk(fresh, T0 + 31 * MINUTE, T0 + 31 * MINUTE - ASK_EVERY_NEAR_MS)).toBe(true);
  });
});
