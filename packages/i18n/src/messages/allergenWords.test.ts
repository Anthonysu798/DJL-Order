// What the website and the chat cards say about allergens, in every language (CAT-010, S3): never "safe", never a flat "contains
// none", and an answer nobody gave always points to the restaurant.
import { describe, expect, it } from "vitest";
import { LOCALES } from "../locale/index.ts";
import { messagesFor } from "./getTranslator.ts";

const SAFE = /\bsafe|allergen-free|sans danger|sans allerg|sécuritaire|\bsûr|安全|放心|不含|無過敏|无过敏/i;
const SHOP = ["allergens", "allergensNone", "allergensUnknown", "allergensPartly", "allergensByChoice", "allergensGroupUnknown", "allergensOptionNone", "allergenNote"].map((k) => `shop.store.${k}`);
const CHAT = ["contains", "containsPartly", "noAllergens", "allergensUnknown", "allergensByChoice", "groupAllergensUnknown", "optionNoAllergens", "allergenNote"].map((k) => `agent.widget.${k}`);
const RESTAURANT = { "en-CA": /restaurant/, "fr-CA": /restaurant/, "zh-Hans": /餐厅/, "zh-Hant": /餐廳/ } as const;
/** "Lists none of the 12": a statement about the list, not about the food. */
const LISTED = { "en-CA": /list(s|ed)/, "fr-CA": /indiqu/, "zh-Hans": /没有列出/, "zh-Hant": /沒有列出/ } as const;

describe.each(LOCALES)("allergen words in %s", (locale) => {
  const words = (key: string): string => {
    const text = messagesFor(locale)[key];
    if (!text) throw new Error(`no words for ${key}`);
    return text;
  };
  it("never call a dish safe or free of allergens", () => {
    for (const key of [...SHOP, ...CHAT]) expect(words(key), key).not.toMatch(SAFE);
  });
  it("say 'none' only about what the restaurant listed, out of all 12", () => {
    for (const key of ["shop.store.allergensNone", "shop.store.allergensOptionNone", "agent.widget.noAllergens", "agent.widget.optionNoAllergens"]) {
      expect(words(key), key).toMatch(LISTED[locale]);
      expect(words(key), key).toContain("12");
    }
  });
  it("send a question without an answer to the restaurant", () => {
    for (const key of ["shop.store.allergensUnknown", "shop.store.allergensPartly", "shop.store.allergensGroupUnknown", "agent.widget.allergensUnknown", "agent.widget.containsPartly", "agent.widget.groupAllergensUnknown"]) {
      expect(words(key), key).toMatch(RESTAURANT[locale]);
    }
  });
});
