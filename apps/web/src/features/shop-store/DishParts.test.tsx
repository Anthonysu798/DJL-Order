// The parts of the dish sheet, rendered to static markup: what a group says about itself, how a price change reads, the
// quantity control at its limits, the button's name and the note's count. (The frame is a Radix dialog in a portal; the
// browser tests open it: packages/testing/e2e/customerOrder.e2e.ts, beforePaying.e2e.ts.)
import type { PublicGroup, PublicItem, PublicOption } from "@maple/contracts";
import { I18nProvider } from "@maple/i18n";
import { messagesFor } from "@maple/i18n/server";
import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { DishFooter } from "./DishFooter.tsx";
import { DishNote, NOTE_MAX } from "./DishNote.tsx";
import { DishQty } from "./DishQty.tsx";
import { ItemFacts } from "./ItemFacts.tsx";
import { groupFieldId, OptionGroup } from "./OptionGroup.tsx";

const html = (node: ReactNode) => renderToStaticMarkup(<I18nProvider locale="en-CA" messages={messagesFor("en-CA")}>{node}</I18nProvider>);
const text = (node: ReactNode) => html(node).replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
const option = (key: string, delta: number, more: Partial<PublicOption> = {}): PublicOption => (
  { stable_key: key, name: `Option ${key}`, price_delta_cents: delta, is_default: false, available: true, allergens: [], nested_group_key: null, ...more }
);
const group = (more: Partial<PublicGroup>, ...options: PublicOption[]): PublicGroup => (
  { stable_key: "g", name: "Size", min_select: 1, max_select: 1, max_qty_per_option: 1, options, ...more }
);
const chosen = (...keys: string[]) => new Map([["g", new Map(keys.map((k) => [k, 1]))]]);
const show = (g: PublicGroup, selection = new Map<string, Map<string, number>>(), missing = false) => html(<OptionGroup group={g} selection={selection} onChange={() => undefined} missing={missing} />);

describe("a group of choices", () => {
  it("one of several is radios in cards; it reads Required until one is chosen, then Chosen", () => {
    const size = group({}, option("s", 0), option("l", 600));
    const open = show(size);
    expect(open.match(/type="radio"/g)).toHaveLength(2);
    expect(open).toContain('<span class="dish-req">Required</span>');
    expect(open).toContain("Choose 1");
    const done = show(size, chosen("l"));
    expect(done).toContain('<span class="dish-req ok">Chosen</span>');
    expect(done).toMatch(/<label class="dish-sz press on"><input[^>]*checked=""/);
  });
  it("a price can go down as well as up, and Included is said only beside a sibling that costs", () => {
    const out = text(<OptionGroup group={group({}, option("s", -150), option("m", 0), option("l", 600))} selection={new Map()} onChange={() => undefined} missing={false} />);
    expect(out).toMatch(/Option s [-−]\$1\.50/);
    expect(out).toContain("Option m Included");
    expect(out).toContain("Option l +$6.00");
    expect(show(group({ name: "Sugar" }, option("a", 0), option("b", 0)))).not.toContain("Included");
  });
  it("any of several is checkboxes with a count; at the limit the rest wait, the chosen stay", () => {
    const extras = group({ name: "Extras", min_select: 0, max_select: 2 }, option("a", 100), option("b", 100), option("c", 100));
    expect(show(extras)).toContain("0 of 2");
    expect(show(extras)).toContain("Choose up to 2");
    const full = show(extras, chosen("a", "b"));
    expect(full).toContain("2 of 2");
    expect(full.match(/type="checkbox"[^>]*disabled=""/g)).toHaveLength(1);
    expect(full.match(/<label class="opt on">/g)).toHaveLength(2);
  });
  it("an option that can repeat gets its own stepper, named for the option, and never a tick", () => {
    const out = show(group({ name: "Toppings", min_select: 0, max_select: 4, max_qty_per_option: 2 }, option("p", 50, { name: "Pearls" })));
    expect(out).toContain('aria-label="One more Pearls"');
    expect(out).toContain('aria-label="One fewer Pearls" aria-disabled="true"');
    expect(out).not.toContain("type=\"checkbox\"");
  });
  it("a sold-out option says so in place of its price and cannot be chosen", () => {
    const out = show(group({}, option("s", 0), option("l", 600, { available: false })));
    expect(out).toMatch(/<label class="dish-sz press off"><input[^>]*disabled=""/);
    expect(out).toContain("Sold out");
    expect(out).not.toContain("+$6.00");
  });
  it("a required group left open is marked, named as a group and described by what is wrong", () => {
    const id = groupFieldId("g");
    const out = show(group({}, option("s", 0)), new Map(), true);
    expect(out).toContain(`<div id="${id}" role="group" tabindex="-1" aria-labelledby="${id}-name" aria-describedby="${id}-rule ${id}-error" class="dish-grp bad">`);
    expect(out).toMatch(new RegExp(`<p id="${id}-error" class="err"><svg[^]*</svg>Choose an option for Size\\.</p>`));
    expect(show(group({}, option("s", 0)))).not.toContain("-error");
  });
});

describe("how many", () => {
  const qty = (value: number, max: number) => html(<DishQty value={value} min={1} max={max} onChange={() => undefined} decreaseLabel="Fewer" increaseLabel="More" groupLabel="Quantity" />);
  it("the button at a limit is marked, not removed from the tab order", () => {
    expect(qty(1, 5)).toContain('aria-label="Fewer" aria-disabled="true"');
    expect(qty(1, 5)).not.toContain('aria-label="More" aria-disabled');
    expect(qty(5, 5)).toContain('aria-label="More" aria-disabled="true"');
    expect(qty(3, 5)).toContain('<div class="dish-qs" role="group" aria-label="Quantity">');
    expect(qty(3, 5)).not.toContain("disabled=\"\"");
  });
});

describe("the foot of the sheet", () => {
  const foot = (busy: boolean, problem: string | null = null) => <DishFooter name="Noodles" quantity={2} max={20} price="$30.00" busy={busy} problem={problem} onQuantity={() => undefined} onAdd={() => undefined} />;
  it("the button names the action and the price of exactly this", () => {
    expect(html(foot(false))).toMatch(/<button type="button" class="dish-cta"><span class="dish-cta-l">Add to order<\/span><span class="dish-cta-p"><span class="dish-tk">\$30\.00<\/span><\/span><\/button>/);
    expect(html(foot(false))).toContain('aria-label="One more Noodles"');
  });
  it("while adding it says so and waits; a failure is an alert above it", () => {
    const busy = html(foot(true));
    expect(busy).toContain('class="dish-cta busy" aria-busy="true" aria-disabled="true"');
    expect(busy).toContain("Adding…");
    expect(busy).not.toContain("$30.00");
    expect(html(foot(false, "That didn't work."))).toMatch(/<p role="alert" class="alert"><svg[^]*<\/svg>That didn(&#x27;|')t work\.<\/p>/);
  });
});

describe("the note", () => {
  it("counts what is used out of 140 and ties the hint to the field", () => {
    const out = html(<DishNote value="No onions" onChange={() => undefined} />);
    expect(out).toContain(`maxLength="${NOTE_MAX}"`);
    expect(out).toContain(`>9/${NOTE_MAX}</span>`);
    const id = /<textarea id="([^"]+)"/.exec(out)?.[1];
    expect(out).toContain(`aria-describedby="${id}-hint"`);
    expect(out).toContain(`<label for="${id}">Special instructions</label>`);
    expect(out).toContain("131 characters left");
  });
});

describe("the facts of a dish", () => {
  const item: PublicItem = {
    stable_key: "a", name: "Noodles", description_short: null, description: null, price_cents: 1500, image_url: null, available: true, unavailable_reason: null,
    has_required_options: false, group_keys: [], dietary_tags: ["VEGETARIAN"], allergens: ["MILK"], spice_level: 2, max_qty_per_order: 20,
  };
  it("in the sheet each fact is its own tag, and the allergen tag is the one that is announced", () => {
    const out = html(<ItemFacts item={item} groups={new Map()} full chosen={{ contains: ["MILK"], not_stated: false }} />);
    expect(out).toBe('<div class="dish-tags"><span class="dish-tag">Vegetarian</span><span class="dish-tag">Spice level 2 of 3</span><p class="dish-tag" aria-live="polite">Contains Milk</p></div>');
  });
  it("on the menu it is one line, allergens last", () => {
    expect(text(<ItemFacts item={item} groups={new Map()} />)).toBe("Vegetarian · Spice level 2 of 3 · Contains Milk");
  });
});
