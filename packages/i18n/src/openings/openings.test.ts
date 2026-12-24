// Every language in the menu can really be shown, and drafts hold no markup or empty lines (07 §8).
import { describe, expect, it } from "vitest";
import { isLocale } from "../locale/index.ts";
import { PAGE_LANGUAGES } from "./index.ts";
import { OPENINGS } from "./openings.ts";

describe("the opening in more languages", () => {
  it("has words for every language the site itself does not have", () => {
    expect(PAGE_LANGUAGES.filter((l) => !isLocale(l.code)).map((l) => l.code).sort()).toEqual(Object.keys(OPENINGS).sort());
    expect(new Set(PAGE_LANGUAGES.map((l) => l.code)).size).toBe(PAGE_LANGUAGES.length);
  });
  it("matches the number the page states", () => { expect(PAGE_LANGUAGES).toHaveLength(32); });
  it("has no empty lines or markup", () => {
    for (const [code, words] of Object.entries(OPENINGS)) for (const [key, text] of Object.entries(words)) {
      expect(text.trim(), `${code} ${key}`).not.toBe("");
      expect(text, `${code} ${key}`).not.toMatch(/<|https?:|\]\(/);
    }
  });
});
