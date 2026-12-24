import { describe, expect, it } from "vitest";
import { canTransition, isTerminal } from "../state/index.ts";
import {
  ATTEMPT_MACHINE, SAVED_PAY_CHECK_MS, SAVED_PAY_MAX_CENTS, SAVED_PAY_MAX_PER_DAY, attemptOutcome, savedPayRefusal, type SavedPayFacts,
} from "./index.ts";

const now = new Date("2026-12-23T17:00:00Z");
const visa: NonNullable<SavedPayFacts["card"]> = { chatAllowed: true, expMonth: 12, expYear: 2026, checkedAt: new Date(now.getTime() - 1000) };
const ok: SavedPayFacts = { now, amountCents: 1693, addressKnown: true, paidToday: 0, declinedToday: 0, card: visa };
const card = (c: Partial<typeof visa>): SavedPayFacts => ({ ...ok, card: { ...visa, ...c } });

describe("06 §5.9b: when a saved card may pay from a chat", () => {
  it("allows an ordinary order with a checked card", () => expect(savedPayRefusal(ok)).toBeNull());
  it("no card, or one not allowed in chats", () => {
    expect(savedPayRefusal({ ...ok, card: null })).toBe("NO_CARD");
    expect(savedPayRefusal(card({ chatAllowed: false }))).toBe("NOT_ALLOWED_IN_CHAT");
  });
  it("a card works through the last day of its month and not after", () => {
    expect(savedPayRefusal({ ...card({ checkedAt: new Date("2026-12-30T00:00:00Z") }), now: new Date("2027-01-01T04:59:00Z") })).toBeNull(); // still December in Toronto
    expect(savedPayRefusal({ ...card({ checkedAt: new Date("2026-12-30T00:00:00Z") }), now: new Date("2027-01-02T00:00:00Z") })).toBe("CARD_EXPIRED");
    expect(savedPayRefusal(card({ expMonth: 11 }))).toBe("CARD_EXPIRED");
  });
  it("the card must have been typed on our page in the last 30 days", () => {
    expect(savedPayRefusal(card({ checkedAt: new Date(now.getTime() - SAVED_PAY_CHECK_MS) }))).toBeNull();
    expect(savedPayRefusal(card({ checkedAt: new Date(now.getTime() - SAVED_PAY_CHECK_MS - 1) }))).toBe("CARD_CHECK_DUE");
  });
  it("$150 passes, a cent more does not", () => {
    expect(savedPayRefusal({ ...ok, amountCents: SAVED_PAY_MAX_CENTS })).toBeNull();
    expect(savedPayRefusal({ ...ok, amountCents: 15_001 })).toBe("OVER_ORDER_LIMIT");
    for (const amountCents of [0, -1, 1.5, Number.NaN]) expect(savedPayRefusal({ ...ok, amountCents })).toBe("OVER_ORDER_LIMIT");
  });
  it("the fourth payment in a day, or after three declines, goes to our page", () => {
    expect(savedPayRefusal({ ...ok, paidToday: SAVED_PAY_MAX_PER_DAY - 1 })).toBeNull();
    expect(savedPayRefusal({ ...ok, paidToday: SAVED_PAY_MAX_PER_DAY })).toBe("DAILY_LIMIT");
    expect(savedPayRefusal({ ...ok, declinedToday: 3 })).toBe("TOO_MANY_DECLINES");
  });
  it("a delivery needs its address first", () => expect(savedPayRefusal({ ...ok, addressKnown: false })).toBe("ADDRESS_NEEDED"));
});

describe("attempt outcomes", () => {
  it("only a hold makes an attempt AUTHORIZED", () => {
    expect(attemptOutcome("requires_capture")).toBe("AUTHORIZED");
    expect(attemptOutcome("requires_action")).toBe("NEEDS_PAGE");
    expect(attemptOutcome("requires_confirmation")).toBe("NEEDS_PAGE");
    expect(attemptOutcome("requires_payment_method")).toBe("DECLINED");
    expect(attemptOutcome("canceled")).toBe("DECLINED");
    expect(attemptOutcome("processing")).toBe("UNKNOWN");
  });
  it("a finished attempt never changes, and an unclear one can still end either way", () => {
    for (const s of ["AUTHORIZED", "NEEDS_PAGE", "DECLINED"] as const) expect(isTerminal(ATTEMPT_MACHINE, s)).toBe(true);
    for (const s of ["AUTHORIZED", "NEEDS_PAGE", "DECLINED"] as const) expect(canTransition(ATTEMPT_MACHINE, "UNKNOWN", s)).toBe(true);
    expect(canTransition(ATTEMPT_MACHINE, "QUEUED", "AUTHORIZED")).toBe(false); // nothing is held before a request was sent
  });
});
