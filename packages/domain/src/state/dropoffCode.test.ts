import { describe, expect, it } from "vitest";
import { DROPOFF_MAX_FAILURES, verifyDropoffCode } from "./dropoffCode.ts";

describe("DLV-017 drop-off code", () => {
  it("accepts the right code, with spaces around it", () => {
    expect(verifyDropoffCode("0427", " 0427 ", 0)).toEqual({ result: "VERIFIED" });
    expect(verifyDropoffCode("0427", "0427", DROPOFF_MAX_FAILURES - 1)).toEqual({ result: "VERIFIED" });
  });
  it("counts misses down to zero attempts", () => {
    expect(verifyDropoffCode("0427", "0428", 0)).toEqual({ result: "WRONG_CODE", failures: 1, attemptsLeft: 4 });
    expect(verifyDropoffCode("0427", "427", 4)).toEqual({ result: "WRONG_CODE", failures: 5, attemptsLeft: 0 });
  });
  it("stays closed after five misses, even for the right code", () => {
    expect(verifyDropoffCode("0427", "0427", DROPOFF_MAX_FAILURES)).toEqual({ result: "LOCKED" });
  });
});
