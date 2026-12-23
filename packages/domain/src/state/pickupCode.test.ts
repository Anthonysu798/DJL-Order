import { describe, expect, it } from "vitest";
import { verifyPickupCode } from "./pickupCode.ts";

const now = new Date("2027-01-15T17:00:00Z");
const fresh = { failures: 0, lockedUntil: null };

describe("verifyPickupCode (08 §4.5)", () => {
  it("matches the code and resets the count", () => {
    expect(verifyPickupCode("4821", " 4821 ", { failures: 3, lockedUntil: null }, now)).toEqual({ result: "VERIFIED", next: fresh });
  });

  it("the fifth wrong code locks for five minutes; a right code during the lock is still refused", () => {
    let state: { failures: number; lockedUntil: Date | null } = fresh;
    for (let i = 1; i <= 4; i++) {
      const v = verifyPickupCode("4821", "0000", state, now);
      expect(v).toMatchObject({ result: "WRONG_CODE", attemptsLeft: 5 - i });
      state = v.next;
    }
    const locked = verifyPickupCode("4821", "0000", state, now);
    expect(locked).toMatchObject({ result: "LOCKED", lockedUntil: new Date("2027-01-15T17:05:00Z") });
    expect(verifyPickupCode("4821", "4821", locked.next, new Date("2027-01-15T17:04:59Z")).result).toBe("LOCKED");
    expect(verifyPickupCode("4821", "4821", locked.next, new Date("2027-01-15T17:05:00Z")).result).toBe("VERIFIED");
  });

  it("codes of a different length never match", () => {
    expect(verifyPickupCode("4821", "48210", fresh, now).result).toBe("WRONG_CODE");
  });
});
