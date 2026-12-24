import { LOCALES } from "@maple/i18n";
import { getTranslator } from "@maple/i18n/server";
import { describe, expect, it } from "vitest";
import { landingFacts } from "./facts.ts";
import { ALL_QUESTIONS } from "./questions/questions.ts";

describe.each(LOCALES)("facts of the restaurants page, %s", (locale) => {
  const t = getTranslator(locale), text = JSON.stringify(landingFacts(t, locale, new URL("https://www.example.ca"), "/restaurants"));
  it("hold every question with the answer people read", () => { for (const q of ALL_QUESTIONS) { expect(text).toContain(JSON.stringify(t(`landing.qa.${q}.q`))); expect(text).toContain(JSON.stringify(t(`landing.qa.${q}.a`))); } });
  it("claim no ratings, and nothing shows as a raw key", () => { expect(text).not.toMatch(/rating|review"|"landing\./i); });
});
