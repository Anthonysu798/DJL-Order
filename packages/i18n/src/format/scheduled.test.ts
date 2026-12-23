import { expect, it } from "vitest";
import { formatScheduled } from "./time.ts";

it("puts the time zone last in every language", () => {
  const at = new Date("2026-12-21T21:53:00Z");
  expect(formatScheduled(at, "en-CA", "America/Toronto")).toMatch(/4:53 p\.m\. EST$/);
  for (const zh of ["zh-Hans", "zh-Hant"] as const) expect(formatScheduled(at, zh, "America/Toronto")).toMatch(/^12月21日.*4:53 (GMT-5|EST)$|^12月21日.*16:53 (GMT-5|EST)$/);
  expect(formatScheduled("nonsense", "zh-Hans", "America/Toronto")).toBe("—");
});
