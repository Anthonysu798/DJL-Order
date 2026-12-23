// AGENTS §5 / M8: every customer- or merchant-visible string goes through @maple/i18n. This scan fails on English text
// written straight into JSX (text between tags, or aria-label/title/placeholder/alt literals) in the shipped UIs.
// Gallery pages, samples and tests are design fixtures and are skipped.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = join(import.meta.dirname, "../../..");
const SCAN = ["apps/web/app", "apps/web/src", "apps/widgets/src", "packages/ui/src"];
const SKIP = /(\.test\.tsx?$|\/gallery\/|\/samples\/|\/node_modules\/)/;
const JSX_TEXT = /(?<![=-])>\s*([A-Za-z][A-Za-z ,.!?'’]{2,})\s*<\//g;
const ATTR = /\b(aria-label|title|placeholder|alt)="([A-Za-z][^"]{2,})"/g;
/** Brand and format tokens that are the same in every language. */
const ALLOWED = new Set(["DJL Order"]);

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (SKIP.test(path)) return [];
    if (statSync(path).isDirectory()) return files(path);
    return path.endsWith(".tsx") ? [path] : [];
  });
}

describe("no hard-coded UI text (M8)", () => {
  it("JSX text and accessible-name attributes come from the catalogs", () => {
    const found: string[] = [];
    for (const file of SCAN.flatMap((d) => files(join(ROOT, d)))) {
      const src = readFileSync(file, "utf8");
      for (const re of [JSX_TEXT, ATTR]) {
        for (const m of src.matchAll(re)) {
          const text = (m[2] ?? m[1] ?? "").trim();
          if (!ALLOWED.has(text)) found.push(`${relative(ROOT, file)}: ${text}`);
        }
      }
    }
    expect(found).toEqual([]);
  });

  it("the scan itself catches what it should", () => {
    expect("<p>Add to cart</p>".match(JSX_TEXT)).not.toBeNull();
    expect('<button aria-label="Close menu">'.match(ATTR)).not.toBeNull();
    expect("const f = (x) => Promise<void>".match(JSX_TEXT)).toBeNull();
  });
});
