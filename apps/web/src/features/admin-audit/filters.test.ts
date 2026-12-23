import { describe, expect, it } from "vitest";
import { auditFilters, auditSearch } from "./filters.ts";

describe("audit filters", () => {
  it("keeps only what the API takes", () => {
    expect(auditFilters({ action: " store ", target: ["a", "b"], actor: "ops@test.maple", before: "12x", other: "x" })).toEqual({ action: "store", actor: "ops@test.maple" });
    expect(auditFilters({ action: "a&b=<c>", before: "812" })).toEqual({ action: "abc", before: "812" });
  });
  it("writes them back into an address", () => {
    expect(auditSearch({})).toBe("");
    expect(auditSearch({ actor: "ops@test.maple", before: "9" })).toBe("?actor=ops%40test.maple&before=9");
  });
});
