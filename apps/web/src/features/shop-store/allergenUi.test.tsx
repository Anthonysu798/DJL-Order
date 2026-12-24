// S3, CAT-010: what the menu and the dish sheet say about allergens, rendered to static markup.
import type { PublicGroup, PublicItem } from "@maple/contracts";
import { sumAllergens, type AllergenAnswer } from "@maple/contracts/choices";
import { I18nProvider, LOCALES, type Locale } from "@maple/i18n";
import { messagesFor } from "@maple/i18n/server";
import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ItemFacts } from "./ItemFacts.tsx";
import { OptionGroup } from "./OptionGroup.tsx";

const text = (node: ReactNode, locale: Locale = "en-CA") => renderToStaticMarkup(<I18nProvider locale={locale} messages={messagesFor(locale)}>{node}</I18nProvider>)
  .replace(/<[^>]+>/g, " ").replace(/&#x27;/g, "'").replace(/\s+/g, " ").trim();
const item = (allergens: AllergenAnswer): PublicItem => ({
  stable_key: "a", name: "Noodles", description_short: null, description: null, price_cents: 1500, image_url: null, available: true, unavailable_reason: null,
  has_required_options: false, group_keys: ["top"], dietary_tags: [], allergens, spice_level: null, max_qty_per_order: 20,
});
const group = (...answers: AllergenAnswer[]): PublicGroup => ({
  stable_key: "top", name: "Toppings", min_select: 0, max_select: 3, max_qty_per_option: 1,
  options: answers.map((allergens, i) => ({ stable_key: `o${i}`, name: `Topping ${i}`, price_delta_cents: 0, is_default: false, available: true, allergens, nested_group_key: null })),
});
const facts = (dish: AllergenAnswer, g: PublicGroup, chosen?: AllergenAnswer[]) =>
  text(<ItemFacts item={item(dish)} groups={new Map([["top", g]])} {...(chosen ? { chosen: sumAllergens([dish, ...chosen]) } : {})} />);

const NONE = "lists none of the 12";

describe("allergens of a dish with options (S3)", () => {
  it("a dish that says none never reads as none while an option has one or says nothing", () => {
    expect(facts([], group(["PEANUTS"]))).toBe("Allergens depend on your choices");
    expect(facts([], group("UNKNOWN"))).toBe("Allergens depend on your choices");
    expect(facts([], group("UNKNOWN"), [])).not.toContain(NONE);
    expect(facts([], group([]))).toContain(NONE);
  });
  it("adds up the dish and what is chosen", () => {
    expect(facts([], group(["PEANUTS"]), [["PEANUTS"]])).toBe("Contains Peanuts");
    expect(facts(["MILK"], group("UNKNOWN"), ["UNKNOWN"])).toBe("Contains Milk. For the rest, ask the restaurant");
    expect(facts([], group("UNKNOWN"), ["UNKNOWN"])).toBe("Allergens: ask the restaurant");
  });
  it("each option says its own answer; one shared empty answer is said once", () => {
    const show = (g: PublicGroup) => text(<OptionGroup group={g} selection={new Map()} onChange={() => undefined} missing={false} />);
    const mixed = show(group(["PEANUTS"], "UNKNOWN", []));
    for (const words of ["Topping 0 Contains Peanuts", "Topping 1 Allergens: ask the restaurant", "Topping 2 None of the 12 main allergens listed"]) expect(mixed).toContain(words);
    expect(show(group("UNKNOWN", "UNKNOWN")).match(/ask the restaurant/g)).toHaveLength(1);
  });
  it("never calls a dish safe, in any language (the chat cards: packages/i18n/src/messages/allergenWords.test.ts)", () => {
    for (const l of LOCALES) for (const k of ["allergensNone", "allergensOptionNone", "allergensByChoice"] as const) expect(messagesFor(l)[`shop.store.${k}`]).not.toMatch(/safe|sûr|sans danger|安全/i);
  });
});
