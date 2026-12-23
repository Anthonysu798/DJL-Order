import { describe, expect, it } from "vitest";
import { normalizePostalCode, postalFsa, postalMatchesProvince } from "./postal.ts";

describe("postal codes (05 §3.1)", () => {
  it("normalizes and rejects letters Canada Post never uses", () => {
    expect(normalizePostalCode(" m5v-2t6 ")).toBe("M5V 2T6");
    expect(() => normalizePostalCode("D5V 2T6")).toThrow();
    expect(() => normalizePostalCode("M5V 2T")).toThrow();
  });
  it("matches the province by first letter; cross-province is refused", () => {
    expect(postalMatchesProvince("M5V 2T6", "ON")).toBe(true);
    expect(postalMatchesProvince("H2X 1Y4", "QC")).toBe(true);
    expect(postalMatchesProvince("H2X 1Y4", "ON")).toBe(false);
    expect(postalMatchesProvince("X0A 0H0", "NU")).toBe(true);
    expect(postalFsa("m5v 2t6")).toBe("M5V");
  });
});

describe("address text (05 §3.2)", async () => {
  const { cleanAddressText } = await import("./addressText.ts");
  it("keeps digits, strips markup and invisible characters, caps length", () => {
    expect(cleanAddressText("Unit 1203 4501\u200B Main St <b>", 120)).toBe("Unit 1203 4501 Main St b");
    expect(cleanAddressText("   ", 40)).toBeNull();
    expect(cleanAddressText("x".repeat(50), 40)).toHaveLength(40);
  });
});
