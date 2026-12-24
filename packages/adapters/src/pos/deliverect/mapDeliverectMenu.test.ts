// Deliverect's menu → ours: what is sold, what is left out and why, and the ids an order needs (02 §10.5).
import { validateMenu } from "@maple/domain";
import { describe, expect, it } from "vitest";
import type { CatalogMappingContext } from "../types.ts";
import { MenuBody } from "./deliverectSchemas.ts";
import { pluOfOption } from "./deliverectText.ts";
import { SYNTHETIC_DELIVERECT_LINK_ID as LINK, syntheticDeliverectMenu } from "./fixtures/menuFixture.ts";
import { deliverectTaxes, mapDeliverectMenu } from "./mapDeliverectMenu.ts";

type Raw = Record<string, unknown> & { products: Record<string, Record<string, unknown>>; modifierGroups: Record<string, Record<string, unknown>>; modifiers: Record<string, Record<string, unknown>>; categories: Record<string, unknown>[] };
const ctx: CatalogMappingContext = { locationId: LINK, taxMapping: { rate_13000: "PREPARED_FOOD", rate_5000: "BEVERAGE" }, untaxedCategory: "ZERO_RATED_GROCERY", now: new Date("2027-01-15T17:00:00Z") };
/** As the api stores it. */
const stored = (change: (m: Raw) => void = () => undefined) => { const menus = syntheticDeliverectMenu() as Raw[]; menus.forEach(change); return JSON.parse(JSON.stringify(MenuBody.parse(menus))) as unknown[]; };
const byPlu = (m: Raw, plu: string) => [...Object.values(m.products), ...Object.values(m.modifierGroups), ...Object.values(m.modifiers)].find((e) => e["plu"] === plu) as Record<string, unknown>;
const names = (change?: (m: Raw) => void) => mapDeliverectMenu(stored(change), ctx).content.items.map((i) => i.name);

describe("the menu", () => {
  it("keeps their order, prices and choices; allergens and pictures stay ours", () => {
    const { content, mappings, variationTargets, warnings } = mapDeliverectMenu(stored(), ctx);
    expect(content.categories.map((c) => [c.name, c.availableWindows])).toEqual([["Noodles", null], ["Drinks", null]]);
    expect(content.items.map((i) => [i.stableKey, i.priceCents, i.taxCategory, i.allergens, i.imageUrl])).toEqual([
      ["dv:ITEM:NDL-01", 1500, "PREPARED_FOOD", null, null], ["dv:ITEM:NDL-02", 1300, "PREPARED_FOOD", null, null], ["dv:ITEM:NDL-09", null, "PREPARED_FOOD", null, null],
      [content.items[3]?.stableKey, 525, "BEVERAGE", null, null], ["dv:ITEM:WTR-01", 0, "ZERO_RATED_GROCERY", null, null],
    ]);
    expect(content.items[3]?.stableKey).toMatch(/^dv:ITEM:x[0-9a-f]{24}$/); // "DRK-01###" can't be one of our keys
    expect(content.items[1]?.dietaryTags).toEqual(["VEGAN"]);
    expect(content.groups.map((g) => [g.stableKey, g.minSelect, g.maxSelect, g.maxQtyPerOption, g.options.map((o) => [o.name, o.priceDeltaCents, o.isDefault, o.allergens])])).toEqual([
      ["dv:GRP:MG-SIZE", 1, 1, 1, [["Regular", 0, true, null], ["Large", 300, false, null]]],
      ["dv:GRP:MG-TOP", 0, 4, 2, [["Egg", 150, false, null], ["Extra beef", 400, false, null]]],
      ["dv:GRP:MG-SIDE", 0, 1, 1, [["Salad", 250, false, null]]],
    ]);
    expect(warnings.map((w) => w.code)).toEqual(["RESTRICTED_ITEM"]);
    expect(variationTargets.find((t) => t.itemStableKey === content.items[3]?.stableKey)?.externalVariationId).toBe("DRK-01###");
    const egg = mappings.find((m) => m.stableKey === "dv:OPT:MG-TOP.TOP-EGG");
    expect(pluOfOption(egg?.externalId ?? "")).toBe("TOP-EGG");
    expect(new Set(mappings.map((m) => `${m.entity} ${m.externalId}`)).size).toBe(mappings.length);
  });

  it("only publishable once taxes and prices are known; the rest is a valid menu", () => {
    const { content } = mapDeliverectMenu(stored(), ctx);
    expect(validateMenu({ ...content, items: content.items.filter((i) => i.priceCents !== null) }, null).errors).toEqual([]);
    expect(mapDeliverectMenu(stored(), { ...ctx, taxMapping: {} }).content.items[0]?.taxCategory).toBeNull();
  });

  it("asks about each rate once, in percent, never guessing what it means", () => {
    expect(deliverectTaxes(stored())).toEqual([{ id: "rate_5000", name: "Tax", percentage: "5" }, { id: "rate_13000", name: "Tax", percentage: "13" }]);
    expect(deliverectTaxes(stored((m) => { byPlu(m, "NDL-01")["takeawayTax"] = 14975; })).map((t) => t.percentage)).toEqual(["5", "13", "14.975"]);
  });

  it("says what is off now", () => {
    expect(mapDeliverectMenu(stored(), ctx).soldOut).toEqual([{ externalId: "NDL-02", until: "2027-01-16T09:00:00.000Z" }]);
  });
});

describe("what we can't sell truthfully is left out, never sold wrongly", () => {
  it.each([
    ["a required choice inside a choice", (m: Raw) => { byPlu(m, "MG-SAUCE")["min"] = 1; byPlu(m, "MG-SIDE")["min"] = 1; }],
    ["some free toppings", (m: Raw) => { byPlu(m, "MG-TOP")["maxFree"] = 2; }],
    ["a required group with nothing in it", (m: Raw) => { byPlu(m, "MG-SIZE")["subProducts"] = []; }],
    ["a required choice without a price", (m: Raw) => { byPlu(m, "SZ-R")["price"] = "free"; byPlu(m, "SZ-L")["price"] = 1.5; }],
    ["tobacco", (m: Raw) => { byPlu(m, "NDL-01")["productTags"] = [36]; }],
    ["no PLU", (m: Raw) => { byPlu(m, "NDL-01")["plu"] = ""; }],
  ])("%s", (_why, change) => {
    expect(names()).toContain("Beef noodle soup");
    expect(names(change)).not.toContain("Beef noodle soup");
    expect(names(change)).toContain("Dan dan noodles");
  });

  it("an optional choice with a required one inside: only that choice is gone", () => {
    const { content } = mapDeliverectMenu(stored((m) => { byPlu(m, "MG-SAUCE")["min"] = 1; }), ctx);
    expect(content.items[0]?.groupKeys).toEqual(["dv:GRP:MG-SIZE", "dv:GRP:MG-TOP"]);
  });

  it("at most so many different options: nothing twice, no more than that", () => {
    const { content } = mapDeliverectMenu(stored((m) => { byPlu(m, "MG-TOP")["maxUniqueOptions"] = 1; }), ctx);
    expect(content.groups.find((g) => g.stableKey === "dv:GRP:MG-TOP")).toMatchObject({ maxQtyPerOption: 1, maxSelect: 1 });
  });

  it("another currency, an eat-in menu, another restaurant's menu: nothing of it", () => {
    expect(names((m) => { m["currency"] = 3; })).toEqual([]);
    expect(names((m) => { m["menuType"] = 3; })).toEqual([]);
    expect(mapDeliverectMenu(stored(), { ...ctx, locationId: "61aa00000000000000000fff" }).content.items).toEqual([]);
  });
});

describe("several menus and odd data", () => {
  it("lunch and dinner keep their hours, a dish in both shows once", () => {
    const two = [...stored((m) => { m["availabilities"] = [{ dayOfWeek: 1, startTime: "11:00", endTime: "14:00" }, { dayOfWeek: 2, startTime: "11:00", endTime: "14:00" }]; }), ...stored((m) => { m.categories = [{ ...m.categories[0], name: "Dinner" }]; })];
    const { content } = mapDeliverectMenu(two, ctx);
    expect(content.categories[0]).toMatchObject({ name: "Noodles", availableWindows: [{ days: [1, 2], from: "11:00", to: "14:00" }] });
    expect(content.items.filter((i) => i.name === "Beef noodle soup")).toHaveLength(1);
  });

  it("the same group with other limits on another dish is another group", () => {
    const { content } = mapDeliverectMenu(stored((m) => {
      const top = byPlu(m, "MG-TOP");
      m.modifierGroups["65aa00000000000000000077"] = { ...top, _id: "65aa00000000000000000077", max: 1, multiMax: 1 };
      byPlu(m, "NDL-02")["subProducts"] = ["65aa00000000000000000077"];
    }), ctx);
    expect(content.items[1]?.groupKeys).toEqual(["dv:GRP:MG-TOP:NDL-02"]);
    expect(validateMenu({ ...content, items: content.items.filter((i) => i.priceCents !== null) }, null).errors).toEqual([]);
  });

  it("text the database can't hold is cleaned, endless text is cut", () => {
    const { content } = mapDeliverectMenu(stored((m) => { byPlu(m, "NDL-01")["name"] = "Beef\u0000 noodle \ud83d soup"; byPlu(m, "NDL-01")["description"] = "x".repeat(50_000); }), ctx);
    expect(content.items[0]?.name).toBe("Beef noodle  soup");
    expect(content.items[0]?.description).toHaveLength(1_000);
  });
});
