import { describe, expect, it } from "vitest";
import { goLiveHolds, isPosKey, mergePosMenu } from "./posMenu.ts";
import type { MenuContent, MenuItem, MenuOption } from "./menu.ts";
import { validateMenu } from "./validate.ts";

const option = (o: Partial<MenuOption> = {}): MenuOption => ({ stableKey: "sq:MOD:PEARL", name: "Pearls", priceDeltaCents: 75, isDefault: false, allergens: null, nestedGroupKey: null, sort: 0, ...o });
const item = (o: Partial<MenuItem> = {}): MenuItem => ({
  stableKey: "sq:ITEM:TEA", categoryKey: "c1", name: "Milk tea", description: "Black tea", priceCents: 600, taxCategory: "BEVERAGE", imageUrl: null, dietaryTags: [],
  allergens: null, spiceLevel: null, maxQtyPerOrder: 20, groupKeys: ["sq:MODLIST:TOP"], sort: 0, ...o,
});
const menu = (items: MenuItem[], options: MenuOption[] = [option()]): MenuContent => ({
  categories: [{ key: "c1", name: "Tea", sort: 0, availableWindows: null }], items,
  groups: [{ stableKey: "sq:MODLIST:TOP", name: "Toppings", minSelect: 0, maxSelect: 3, maxQtyPerOption: 1, options }],
});
const merge = (pos: MenuContent, ours: MenuContent | null, preferPosTax = false) => mergePosMenu(pos, ours, { preferPosTax });
const holds = (live: MenuContent | null, next: MenuContent, recheck = 0) => goLiveHolds(live, live && validateMenu(live, live), next, validateMenu(next, live), recheck);

describe("a till's menu becomes ours (02 §10.3)", () => {
  it("keeps what only the restaurant told us, and takes the till's price", () => {
    const ours = menu([item({ allergens: ["MILK"], imageUrl: "https://x.test/a.jpg", nameI18n: { "zh-Hans": "奶茶" }, spiceLevel: 1, maxQtyPerOrder: 5 })], [option({ allergens: [] })]);
    const { content, recheckAllergens } = merge(menu([item({ priceCents: 650, taxCategory: null })]), ours);
    expect(content.items[0]).toMatchObject({ priceCents: 650, taxCategory: "BEVERAGE", allergens: ["MILK"], imageUrl: "https://x.test/a.jpg", nameI18n: { "zh-Hans": "奶茶" }, spiceLevel: 1, maxQtyPerOrder: 5 });
    expect(content.groups[0]?.options[0]?.allergens).toEqual([]);
    expect(recheckAllergens).toEqual([]);
  });
  it("a till that says when a category is sold decides that; one that says nothing leaves the owner's hours", () => {
    const hours = (from: string) => [{ days: [1], from, to: "15:00" }];
    const withHours = (w: ReturnType<typeof hours> | null) => { const m = menu([item()]); return { ...m, categories: m.categories.map((c) => ({ ...c, availableWindows: w })) }; };
    expect(merge(withHours(null), withHours(hours("10:00"))).content.categories[0]?.availableWindows).toEqual(hours("10:00"));
    expect(merge(withHours(hours("11:00")), withHours(hours("10:00"))).content.categories[0]?.availableWindows).toEqual(hours("11:00"));
  });
  it("never turns an unknown allergen into none, even when a till says so", () => {
    const { content } = merge(menu([item({ allergens: [] })], [option({ allergens: [] })]), null);
    expect(content.items[0]?.allergens).toBeNull();
    expect(content.groups[0]?.options[0]?.allergens).toBeNull();
  });
  it("a dish or topping that became another one loses its 'contains none' and its translations; a list stays and is checked", () => {
    const ours = menu([item({ allergens: [], nameI18n: { "fr-CA": "Thé au lait" } }), item({ stableKey: "sq:ITEM:B", name: "Bun", allergens: ["EGGS"] })], [option({ allergens: [] })]);
    const pos = menu([item({ name: "Peanut milk tea" }), item({ stableKey: "sq:ITEM:B", name: "Bun", description: "With sesame" })], [option({ name: "Peanut pearls" })]);
    const { content, recheckAllergens } = merge(pos, ours);
    expect(content.items.map((i) => i.allergens)).toEqual([null, ["EGGS"]]);
    expect(content.items[0]?.nameI18n).toEqual({});
    expect(content.groups[0]?.options[0]?.allergens).toBeNull();
    expect([...recheckAllergens].sort()).toEqual(["sq:ITEM:B", "sq:ITEM:TEA", "sq:MOD:PEARL"]);
  });
  it("a new dish without a tax answer is left out and named; a known one keeps its own; a fresh answer wins when asked", () => {
    const { content, noTax, noPrice } = merge(menu([item({ taxCategory: null }), item({ stableKey: "sq:ITEM:NEW", taxCategory: null }), item({ stableKey: "sq:ITEM:FREE", priceCents: null })]), menu([item()]));
    expect(content.items.map((i) => i.stableKey)).toEqual(["sq:ITEM:TEA"]);
    expect([noTax, noPrice]).toEqual([["sq:ITEM:NEW"], ["sq:ITEM:FREE"]]);
    expect(merge(menu([item({ taxCategory: "PREPARED_FOOD" })]), menu([item()])).content.items[0]?.taxCategory).toBe("BEVERAGE");
    expect(merge(menu([item({ taxCategory: "PREPARED_FOOD" })]), menu([item()]), true).content.items[0]?.taxCategory).toBe("PREPARED_FOOD");
  });
  it("replaces the old menu at the first sync, and keeps dishes added by hand after that", () => {
    const own = item({ stableKey: "congee-7f3a", name: "Congee", groupKeys: [] });
    expect(isPosKey(own.stableKey)).toBe(false);
    expect(merge(menu([item()]), menu([own])).content.items.map((i) => i.stableKey)).toEqual(["sq:ITEM:TEA"]);
    const later = merge(menu([item()]), menu([item(), own])).content;
    expect(later.items.map((i) => i.stableKey)).toEqual(["sq:ITEM:TEA", "congee-7f3a"]);
    expect(validateMenu(later, null).errors).toEqual([]);
  });
});

describe("when a synced menu may go live by itself", () => {
  const live = menu([item(), item({ stableKey: "sq:ITEM:B", name: "Bun" }), item({ stableKey: "sq:ITEM:C", name: "Cake" })]);
  it("a small price change may; a first menu, a new dish, a jump and a changed allergen answer wait", () => {
    expect(holds(live, menu([item({ priceCents: 640 }), ...live.items.slice(1)]))).toEqual([]);
    expect(holds(null, live)).toEqual(["FIRST_MENU"]);
    expect(holds(menu([item({ stableKey: "own-1" })]), live)).toEqual(["FIRST_MENU"]);
    expect(holds(live, menu([...live.items, item({ stableKey: "sq:ITEM:NEW", name: "New" })]))).toEqual(["NEW_WARNINGS"]);
    expect(holds(live, menu([item({ priceCents: 6 }), ...live.items.slice(1)]))).toEqual(["NEW_WARNINGS", "PRICE_DROP"]);
    expect(holds(live, live, 1)).toEqual(["ALLERGENS"]);
  });
  it("one dish gone may; most of the menu gone, or a topping from $0.75 to $75, waits", () => {
    expect(holds(live, menu(live.items.slice(0, 2)))).toEqual([]);
    expect(holds(live, menu(live.items.slice(0, 1)))).toEqual(["MANY_GONE"]);
    expect(holds(live, menu([...live.items], [option({ priceDeltaCents: 7500 })]))).toEqual(["CHOICE_PRICE"]);
  });
  it("RT-210: all prices down 20% together, or one dish walked down 30% in small steps, waits; prices going up don't", () => {
    const times = (f: number) => menu(live.items.map((i) => ({ ...i, priceCents: Math.round((i.priceCents ?? 0) * f) })));
    expect(holds(live, times(0.81))).toEqual([]);
    expect(holds(live, times(0.8))).toEqual(["PRICE_DROP"]);
    expect(holds(live, times(1.25))).toEqual([]);
    const step = (from: MenuContent, f: number) => menu([item({ priceCents: Math.round((from.items[0]?.priceCents ?? 0) * f) }), ...live.items.slice(1)]);
    const second = step(step(live, 0.8), 0.8);
    const first = step(live, 0.8);
    const check = (approved: MenuContent) => goLiveHolds(first, validateMenu(first, first), second, validateMenu(second, first), 0, approved);
    expect(check(live)).toEqual(["PRICE_DROP"]); // 64% of what a person approved, though each step was 20%
    expect(check(first)).toEqual([]);
  });
  it("RT-210: sizes and toppings are measured from the approved menu too, however small each step", () => {
    const sized = (cents: number) => menu([item({ priceCents: 0 })], [option({ priceDeltaCents: cents }), option({ stableKey: "sq:MOD:LARGE", name: "Large", priceDeltaCents: cents + 200, sort: 1 })]);
    const [approved, one, two] = [sized(1000), sized(850), sized(690)];
    const holdsFrom = (from: MenuContent, to: MenuContent) => goLiveHolds(from, validateMenu(from, from), to, validateMenu(to, from), 0, approved);
    expect(holdsFrom(approved, one)).toEqual([]);
    expect(holdsFrom(one, two)).toEqual(expect.arrayContaining(["CHOICE_PRICE", "PRICE_DROP"]));
  });
});
