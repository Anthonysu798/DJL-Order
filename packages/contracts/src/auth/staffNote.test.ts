import { describe, expect, it } from "vitest";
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
  it("still wants ten to five hundred characters", () => {
    expect(StaffNote.safeParse("too short").success).toBe(false);
    expect(StaffNote.safeParse("x".repeat(501)).success).toBe(false);
  });
});
