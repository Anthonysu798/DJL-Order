import { describe, expect, it } from "vitest";
import { matchTotpStep, newTotpSecret, otpauthUri, totpAt } from "./totp.ts";

// RFC 6238 appendix B secret "12345678901234567890" in base32; expected values are the last 6 digits of its SHA-1 table.
const RFC = "GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ";

describe("ADM-001 TOTP", () => {
  it.each([[59, "287082"], [1111111109, "081804"], [1234567890, "005924"], [2000000000, "279037"]])("matches RFC 6238 at %i s", (t, code) => {
    expect(totpAt(RFC, BigInt(Math.floor(t / 30)))).toBe(code);
  });
  it("accepts one step of drift, never a used code, and only six digits", () => {
    const now = new Date(1111111109_000);
    const step = BigInt(Math.floor(1111111109 / 30));
    expect(matchTotpStep(RFC, "081804", now, 0n)).toBe(step);
    expect(matchTotpStep(RFC, totpAt(RFC, step - 1n), now, 0n)).toBe(step - 1n);
    expect(matchTotpStep(RFC, totpAt(RFC, step - 2n), now, 0n)).toBeNull();
    expect(matchTotpStep(RFC, "081804", now, step)).toBeNull();
    expect(matchTotpStep(RFC, "81804", now, 0n)).toBeNull();
  });
  it("makes 160-bit base32 secrets", () => {
    const s = newTotpSecret();
    expect(s).toMatch(/^[A-Z2-7]{32}$/);
    expect(newTotpSecret()).not.toBe(s);
    expect(otpauthUri(s)).toContain(`secret=${s}`);
  });
});
