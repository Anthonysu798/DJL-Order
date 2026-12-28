// next/image refuses an address outside images.localPatterns: the page crashes in development and the picture is missing
// in production. A narrower list once left out the staff console's pictures, so every address written in a page is held to it.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { hasLocalMatch } from "next/dist/shared/lib/match-local-pattern";
import { describe, expect, it } from "vitest";
import { nextConfig } from "./next.config.ts";

const IMAGE_SRC = /<Image\b[^>]*?\bsrc=(?:"(\/[^"]+)"|\{`(\/[^`]+)`\})/g;

const pictures = ["app", "src"].flatMap((folder) =>
  readdirSync(join(import.meta.dirname, folder), { recursive: true, encoding: "utf8" })
    .filter((file) => file.endsWith(".tsx") && !file.endsWith(".test.tsx"))
    .flatMap((file) => [...readFileSync(join(import.meta.dirname, folder, file), "utf8").matchAll(IMAGE_SRC)]
      .map((m) => ({ file: join(folder, file), src: (m[1] ?? m[2] ?? "").replace(/\$\{[^}]*\}/g, "name") }))));

describe("next.config.ts images.localPatterns", () => {
  it("allows every picture of our own that a page draws", () => {
    expect(pictures.map((p) => p.src)).toContain("/console/food.webp"); // the search finds them
    expect(pictures.filter((p) => !hasLocalMatch(nextConfig.images?.localPatterns, p.src))).toEqual([]);
  });

  it("allows nothing else of our own", () => {
    for (const src of ["/v1/admin/stores", "/console/food.svg", "/console/deep/food.webp", "/console/food.webp?w=9999", "/m/icon.png"]) {
      expect(hasLocalMatch(nextConfig.images?.localPatterns, src), src).toBe(false);
    }
  });
});
