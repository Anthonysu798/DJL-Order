import { describe, expect, it } from "vitest";
import { AdminStoreAction, ExceptionAction, StartStopBody } from "../index.ts";
import { StaffNote } from "./staffNote.ts";

describe("StaffNote", () => {
  it("keeps ordinary words in any of our languages, with line breaks", () => {
    for (const ok of ["Moved to the operations team", "Changement d’équipe, demandé par écrit", "调到运营团队，已书面确认过了", "First line\nSecond line\tindented"]) expect(StaffNote.safeParse(ok).success, ok).toBe(true);
    expect(StaffNote.parse("   padded on both sides   ")).toBe("padded on both sides");
  });
  it("RT-036: refuses a NUL byte, other control characters, zero-width spaces and direction overrides", () => {
    for (const bad of ["\u0000\u0000 null bytes here", "bell \u0007 in the middle", "escape \u001B[31m colour", "zero\u200Bwidth space inside", "right\u202Eto-left override", "byte order mark \uFEFF inside", "C1 control \u0085 inside it"])
      expect(StaffNote.safeParse(bad).success, JSON.stringify(bad)).toBe(false);
  });
  it("RT-037: refuses every character that draws nothing, format or not", () => {
    const hidden = ["\u00AD", "\u061C", "\u180E", "\u200D", "\u{E0041}", "\uFE01", "\u{E0100}", "\u3164", "\u034F", "\u2028", "\u2029"];
    for (const c of hidden) expect(StaffNote.safeParse(`Routine role${c} change`).success, c.codePointAt(0)?.toString(16)).toBe(false);
  });
  it("RT-037: the longer notes follow the same rule, and links stay out of the one that is emailed", () => {
    const resolve = (note: string) => ExceptionAction.safeParse({ action: "resolve", expected_version: 1, code: "OTHER", note }).success;
    const change = (note: string) => AdminStoreAction.safeParse({ action: "request_changes", expected_version: 1, note }).success;
    for (const ok of [resolve, change]) {
      expect(ok("Called the restaurant, 已确认")).toBe(true);
      for (const bad of ["Called the\u202E restaurant", "Called the restaurant\u{E0041}", "Called \u0000 the restaurant"]) expect(ok(bad), JSON.stringify(bad)).toBe(false);
    }
    expect(change("See https://example.test for more")).toBe(false);
  });
  it("RT-037: a food-safety stop is never refused for a hidden character; it is stored without it", () => {
    expect(StartStopBody.parse({ note: "Mould \u26A0\uFE0F found\u202E in the fridge\u0000", hours_back: 4 }).note).toBe("Mould \u26A0 found in the fridge");
    expect(StartStopBody.safeParse({ note: "\u200B".repeat(20), hours_back: 4 }).success).toBe(false); // nothing left to read
  });
  it("still wants ten to five hundred characters", () => {
    expect(StaffNote.safeParse("too short").success).toBe(false);
    expect(StaffNote.safeParse("x".repeat(501)).success).toBe(false);
  });
});
