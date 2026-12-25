// SEC-013: the wire shape of a member of staff's own sessions is closed; nothing about the cookie can ride along.
import { describe, expect, it } from "vitest";
import { StaffSession, StaffSessionEnds, StaffSessionList, StaffSessionsRevoked } from "./sessions.ts";

const row = {
  id: "01940000-0000-7000-8000-000000000001", current: true, kind: "ADMIN", created_at: "2026-12-21T15:00:00.000Z", last_seen_at: "2026-12-21T15:10:00.000Z",
  expires_at: "2026-12-21T23:00:00.000Z", user_agent: "Mozilla/5.0", ip: "2001:db8::7",
};

describe("SEC-013 staff session contracts", () => {
  it("accepts a session with or without a device record", () => {
    expect(StaffSessionList.parse({ sessions: [row, { ...row, current: false, kind: "MERCHANT", user_agent: null, ip: null }] }).sessions).toHaveLength(2);
    expect(StaffSessionsRevoked.parse({ revoked: 0 })).toEqual({ revoked: 0 });
  });

  it("rejects unknown keys, a store tablet's kind, an over-long browser name and a count that is not a whole number", () => {
    for (const bad of [{ ...row, token_hash: "ab" }, { ...row, user_id: row.id }, { ...row, kind: "DEVICE" }, { ...row, user_agent: "x".repeat(301) }, { ...row, id: "ses_1" }, { ...row, expires_at: "tomorrow" }]) {
      expect(StaffSession.safeParse(bad).success, JSON.stringify(bad).slice(0, 60)).toBe(false);
    }
    expect(StaffSessionList.safeParse({ sessions: [], next: null }).success).toBe(false);
    for (const bad of [{ revoked: -1 }, { revoked: 1.5 }, { revoked: 1, ids: [] }]) expect(StaffSessionsRevoked.safeParse(bad).success).toBe(false);
  });

  it("09 §1: when the session ends is three instants and nothing else; only the idle end may be missing", () => {
    const ends = { now: "2026-12-21T15:10:00.000Z", idle_ends_at: "2026-12-21T15:30:00.000Z", ends_at: "2026-12-21T23:00:00.000Z" };
    expect(StaffSessionEnds.parse(ends)).toEqual(ends);
    expect(StaffSessionEnds.parse({ ...ends, idle_ends_at: null }).idle_ends_at).toBeNull();
    for (const bad of [{ ...ends, ends_at: null }, { ...ends, now: "now" }, { ...ends, id: row.id }, { now: ends.now, ends_at: ends.ends_at }]) expect(StaffSessionEnds.safeParse(bad).success, JSON.stringify(bad)).toBe(false);
  });
});
