import { describe, expect, it } from "vitest";
import { slugify, toE164, toGst, toPostal } from "./normalize.ts";

describe("onboarding input normalizers", () => {
  it("accepts Canadian phone numbers in common shapes", () => {
    expect(toE164("(416) 555-0199")).toBe("+14165550199");
    expect(toE164("+1 604 555 0100")).toBe("+16045550100");
    expect(toE164("555-0199")).toBeNull();
    expect(toE164("116 555 0199")).toBeNull();
  });
  it("formats postal codes", () => {
    expect(toPostal("m5v2t6")).toBe("M5V 2T6");
    expect(toPostal("M5V 2T")).toBeNull();
  });
  it("checks the GST/HST shape and allows blank", () => {
    expect(toGst("123456789 RT 0001")).toBe("123456789RT0001");
    expect(toGst("")).toBeNull();
    expect(toGst("12345RT0001")).toBe("invalid");
  });
  it("builds a web address from the store name", () => {
    expect(slugify("Café Délice — Plateau")).toBe("cafe-delice-plateau");
  });
});
