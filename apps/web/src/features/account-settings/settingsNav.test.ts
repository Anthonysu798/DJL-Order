import { describe, expect, it } from "vitest";
import { initialsOf, SETTINGS_TABS, whoLine } from "./settingsNav.ts";

describe("the settings menu", () => {
  it("has the six pages in the design's order, each at its own address", () => {
    expect(SETTINGS_TABS.map((tab) => [tab.key, tab.href])).toEqual([
      ["profile", "/account"], ["addresses", "/account/addresses"], ["payment", "/account/payment-methods"],
      ["language", "/account/language"], ["security", "/account/security"], ["notifications", "/account/notifications"],
    ]);
  });
});

describe("the round badge beside the title", () => {
  it("takes the first and last name's letters, else the email's first letter", () => {
    expect(initialsOf("Jordan Lee", null)).toBe("JL");
    expect(initialsOf("  jordan  van der lee ", null)).toBe("JL");
    expect(initialsOf("Cher", "c***@example.com")).toBe("C");
    expect(initialsOf(null, "j***@example.com")).toBe("J");
    expect(initialsOf("王小明", null)).toBe("王");
  });
  it("is empty when there is nothing to read a letter from (a masked email may start with a star)", () => {
    expect(initialsOf(null, null)).toBe("");
    expect(initialsOf("", "***@example.com")).toBe("");
  });
});

describe("the line under the title", () => {
  it("joins what the account has and leaves out what it has not", () => {
    expect(whoLine("Jordan L.", "j***@example.com")).toBe("Jordan L. · j***@example.com");
    expect(whoLine(null, "j***@example.com")).toBe("j***@example.com");
    expect(whoLine(" Jordan ", null)).toBe("Jordan");
    expect(whoLine(null, null)).toBe("");
  });
});
