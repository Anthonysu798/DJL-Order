// Every language in the menu has the whole of restaurant setup: the same keys and variables as English, and no markup (07 §8).
import { describe, expect, it } from "vitest";
import { isLocale } from "../locale/index.ts";
import { CATALOGS } from "../messages/index.ts";
import { PAGE_LANGUAGES } from "../openings/index.ts";
import { flattenCatalog, messageProblem, messageVariables } from "../translate/index.ts";
import { loadSetupWords, SETUP_LANGUAGES, SETUP_RTL } from "./index.ts";

const english = flattenCatalog({ onboarding: CATALOGS["en-CA"].onboarding });

describe("restaurant setup in more languages", () => {
  it("covers every language the site itself does not have", () => {
    expect([...SETUP_LANGUAGES].sort()).toEqual(PAGE_LANGUAGES.filter((l) => !isLocale(l.code)).map((l) => l.code).sort());
    for (const code of SETUP_RTL) expect(SETUP_LANGUAGES).toContain(code);
  });
  it.each(SETUP_LANGUAGES)("%s has every line, with the same variables", async (code) => {
    const words = await loadSetupWords(code);
    expect(words).not.toBeNull();
    expect(Object.keys(words ?? {}).sort()).toEqual(Object.keys(english).sort());
    for (const [key, text] of Object.entries(words ?? {})) {
      expect(text.trim(), `${code} ${key}`).not.toBe("");
      expect(text, `${code} ${key}`).not.toMatch(/<|https?:|\]\(/);
      expect(messageProblem(text), `${code} ${key}`).toBeNull();
      expect([...messageVariables(text)].sort(), `${code} ${key}`).toEqual([...messageVariables(english[key] ?? "")].sort());
    }
  });
  it("answers null for a language it does not have", async () => { expect(await loadSetupWords("xx")).toBeNull(); expect(await loadSetupWords("constructor")).toBeNull(); });
});
