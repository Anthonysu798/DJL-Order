// The registry matches specs/06 §5: every tool's access rule equals @maple/auth TOOL_ACCESS, descriptions follow the
// "Use this when…" convention, and annotations are complete.
import { TOOL_ACCESS } from "@maple/auth";
import { describe, expect, it } from "vitest";
import { TOOLS } from "./index.ts";

describe("tool registry (06 §5)", () => {
  it("registers every tool once, and only the paying tool is hidden from the model", () => {
    const names = TOOLS.map((t) => t.name);
    expect(new Set(names).size).toBe(names.length);
    expect(names).toHaveLength(17);
    expect(TOOLS.filter((t) => t.visibility).map((t) => [t.name, t.visibility])).toEqual([["pay_with_saved_method", ["app"]]]); // 06 §5.9b
  });

  it.each(TOOLS.map((t) => [t.name, t] as const))("%s: access matches TOOL_ACCESS and the description starts 'Use this'", (name, tool) => {
    expect(tool.access).toBe(TOOL_ACCESS[name]);
    expect(tool.description.startsWith("Use this")).toBe(true);
  });

  it("only paying, cancelling and starting a group over are destructive; every read-only tool is idempotent", () => {
    expect(TOOLS.filter((t) => t.annotations.destructiveHint).map((t) => t.name)).toEqual(["start_group_order", "pay_with_saved_method", "cancel_order"]);
    for (const t of TOOLS.filter((x) => x.annotations.readOnlyHint)) expect(t.annotations.idempotentHint).toBe(true);
  });

  it("no tool input accepts a street address or precise coordinates (AGENTS §5)", () => {
    for (const t of TOOLS) {
      const keys = Object.keys(t.input.shape);
      expect(keys.filter((k) => /street|address_line|line1|lat|lng|latitude|longitude/i.test(k))).toEqual([]);
    }
  });
});
