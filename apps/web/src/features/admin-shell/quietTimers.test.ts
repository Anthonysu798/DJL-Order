// A console timer must not refresh through the server: those reads carry no background mark, so they would keep an
// untouched staff session alive past its idle limit (09 §1, found by the push security review).
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const FEATURES = join(import.meta.dirname, "..");

function sources(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? sources(join(dir, e.name)) : /\.tsx?$/.test(e.name) && !e.name.includes(".test.") ? [join(dir, e.name)] : []);
}

describe("console timers", () => {
  const files = readdirSync(FEATURES).filter((name) => name.startsWith("admin-")).flatMap((name) => sources(join(FEATURES, name)));

  it("finds the console's features", () => { expect(files.length).toBeGreaterThan(50); });

  it("no timer calls router.refresh()", () => {
    const loud = files.filter((file) => /set(Interval|Timeout)\([^\n]*router\.refresh\(/.test(readFileSync(file, "utf8")));
    expect(loud.map((file) => file.slice(FEATURES.length + 1))).toEqual([]);
  });

  it("every timed read of the API is marked as background", () => {
    const timed = files.filter((file) => /setInterval\(/.test(readFileSync(file, "utf8")));
    const unmarked = timed.filter((file) => !/BACKGROUND/.test(readFileSync(file, "utf8")));
    expect(unmarked.map((file) => file.slice(FEATURES.length + 1))).toEqual([]);
  });
});
