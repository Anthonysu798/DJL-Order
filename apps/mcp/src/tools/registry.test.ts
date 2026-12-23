// The registry matches specs/06 §5: every tool's access rule equals @maple/auth TOOL_ACCESS, descriptions follow the
// "Use this when…" convention, and annotations are complete.
import { TOOL_ACCESS } from "@maple/auth";
import { describe, expect, it } from "vitest";
import { TOOLS } from "./index.ts";

describe("tool registry (06 §5)", () => {
  it("registers the fifteen P0 tools once each", () => {
    const names = TOOLS.map((t) => t.name);
    expect(new Set(names).size).toBe(names.length);
    expect(names).toHaveLength(15);
    expect(names).not.toContain("pay_with_saved_method"); // P1
  });

  it.each(TOOLS.map((t) => [t.name, t] as const))("%s: access matches TOOL_ACCESS and the description starts 'Use this'", (name, tool) => {
    expect(tool.access).toBe(TOOL_ACCESS[name]);
    expect(tool.description.startsWith("Use this")).toBe(true);
  });

  it("only cancel_order is destructive; every read-only tool is idempotent", () => {
    expect(TOOLS.filter((t) => t.annotations.destructiveHint).map((t) => t.name)).toEqual(["cancel_order"]);
    for (const t of TOOLS.filter((x) => x.annotations.readOnlyHint)) expect(t.annotations.idempotentHint).toBe(true);
  });

  it("no tool input accepts a street address or precise coordinates (AGENTS §5)", () => {
    for (const t of TOOLS) {
      const keys = Object.keys(t.input.shape);
      expect(keys.filter((k) => /street|address_line|line1|lat|lng|latitude|longitude/i.test(k))).toEqual([]);
    }
  });
});
