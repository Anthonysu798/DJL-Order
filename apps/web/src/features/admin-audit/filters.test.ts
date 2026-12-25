import { describe, expect, it } from "vitest";
import { auditFilters, auditSearch, endsBeforeStart, isDay } from "./filters.ts";

describe("audit filters", () => {
  it("keeps only what the API takes", () => {
    expect(auditFilters({ action: " store ", target: ["a", "b"], actor: "ops@test.maple", before: "12x", other: "x" })).toEqual({ action: "store", actor: "ops@test.maple" });
    expect(auditFilters({ action: "a&b=<c>", before: "812" })).toEqual({ action: "abc", before: "812" });
  });
  it("takes whole days, and never a last day before the first", () => {
    expect(auditFilters({ from: "2026-12-01", to: "2026-12-24" })).toEqual({ from: "2026-12-01", to: "2026-12-24" });
    expect(auditFilters({ from: "2026-12-24", to: "2026-12-24" })).toEqual({ from: "2026-12-24", to: "2026-12-24" });
    expect(auditFilters({ from: "2026-12-24", to: "2026-12-01" })).toEqual({ from: "2026-12-24" });
    expect(auditFilters({ from: "2026-02-31", to: "yesterday", action: "staff" })).toEqual({ action: "staff" });
    expect(auditFilters({ from: "2026-12-24T09:00:00-05:00", to: "" })).toEqual({});
    expect(isDay("2026-13-01")).toBe(false);
    expect(endsBeforeStart("2026-12-24", "2026-12-23")).toBe(true);
    expect(endsBeforeStart("2026-12-24", "")).toBe(false);
  });
  it("writes them back into an address", () => {
    expect(auditSearch({})).toBe("");
    expect(auditSearch({ actor: "ops@test.maple", before: "9" })).toBe("?actor=ops%40test.maple&before=9");
  });
});
