// specs/02 §10.3 / §11 mapping rules against the SYNTHETIC bubble-tea fixture, plus small inline shapes.
import { describe, expect, it } from "vitest";
import type { CatalogMappingContext } from "../types.ts";
import { SYNTHETIC_SQUARE_CATALOG, SYNTHETIC_SQUARE_LOCATION_ID, SYNTHETIC_SQUARE_TAX_MAPPING } from "./fixtures/bubbleTeaFixture.ts";
import { mapSquareCatalog, OTHER_CATEGORY_KEY } from "./mapSquareCatalog.ts";

const ctx: CatalogMappingContext = { locationId: SYNTHETIC_SQUARE_LOCATION_ID, taxMapping: SYNTHETIC_SQUARE_TAX_MAPPING, now: new Date("2026-12-21T18:00:00Z") };
const result = mapSquareCatalog(SYNTHETIC_SQUARE_CATALOG, ctx);
const item = (id: string) => result.content.items.find((i) => i.stableKey === `sq:ITEM:${id}`);
const group = (key: string) => result.content.groups.find((g) => g.stableKey === key);
const warningsFor = (externalId: string) => result.warnings.filter((w) => w.externalId === externalId).map((w) => w.code);

describe("mapSquareCatalog — synthetic bubble-tea fixture", () => {
  it("keeps only items present at the bound location, live, supported and not alcoholic", () => {
    expect(result.content.items.map((i) => i.stableKey)).toEqual([
      "sq:ITEM:SYNTH_ITEM_JASMINE", "sq:ITEM:SYNTH_ITEM_SEASONAL", // Fruit Tea, by category ordinal
      "sq:ITEM:SYNTH_ITEM_BROWN_SUGAR", "sq:ITEM:SYNTH_ITEM_TARO", // Milk Tea
      "sq:ITEM:SYNTH_ITEM_EGG_PUFF", // Other
    ]);
    expect(result.content.items.map((i) => i.sort)).toEqual([0, 1, 2, 3, 4]);
    expect(warningsFor("SYNTH_ITEM_MANGO")).toEqual(["ITEM_NOT_AT_LOCATION"]);
    expect(warningsFor("SYNTH_ITEM_HOT_OOLONG")).toEqual(["ITEM_NOT_AT_LOCATION"]);
    expect(warningsFor("SYNTH_ITEM_MESSAGE_CAKE")).toEqual(["UNSUPPORTED_MODIFIER_SHAPE"]);
    expect(warningsFor("SYNTH_ITEM_SNACK_COMBO")).toEqual(["UNSUPPORTED_MODIFIER_SHAPE"]);
    expect(warningsFor("SYNTH_ITEM_YAKULT_SOJU")).toEqual(["RESTRICTED_ITEM"]);
    expect(item("SYNTH_ITEM_LYCHEE_OLD")).toBeUndefined(); // deleted: excluded silently
    expect(warningsFor("SYNTH_ITEM_LYCHEE_OLD")).toEqual([]);
  });

  it("orders used categories by name with Other last, and drops unused ones", () => {
    expect(result.content.categories).toEqual([
      { key: "sq:CAT:SYNTH_CAT_FRUIT_TEA", name: "Fruit Tea", sort: 0, availableWindows: null },
      { key: "sq:CAT:SYNTH_CAT_MILK_TEA", name: "Milk Tea", sort: 1, availableWindows: null },
      { key: OTHER_CATEGORY_KEY, name: "Other", sort: 2, availableWindows: null },
    ]);
    expect(item("SYNTH_ITEM_EGG_PUFF")?.categoryKey).toBe(OTHER_CATEGORY_KEY);
  });

  it("two variations → cheapest is the item price and a required Size group carries deltas", () => {
    const bs = item("SYNTH_ITEM_BROWN_SUGAR");
    expect(bs?.priceCents).toBe(595);
    expect(bs?.groupKeys).toEqual(["sq:SIZE:SYNTH_ITEM_BROWN_SUGAR", "sq:MODLIST:SYNTH_ML_SUGAR", "sq:MODLIST:SYNTH_ML_ICE", "sq:MODLIST:SYNTH_ML_TOPPINGS:SYNTH_ITEM_BROWN_SUGAR"]);
    const size = group("sq:SIZE:SYNTH_ITEM_BROWN_SUGAR");
    expect(size).toMatchObject({ name: "Size", minSelect: 1, maxSelect: 1, maxQtyPerOption: 1 });
    expect(size?.options.map((o) => [o.stableKey, o.name, o.priceDeltaCents, o.isDefault])).toEqual([
      ["sq:VAR:SYNTH_VAR_BS_REGULAR", "Regular", 0, false],
      ["sq:VAR:SYNTH_VAR_BS_LARGE", "Large", 100, false],
    ]);
  });

  it("three variations use ordinals, location price overrides and the cheapest as base", () => {
    expect(item("SYNTH_ITEM_TARO")?.priceCents).toBe(575);
    expect(group("sq:SIZE:SYNTH_ITEM_TARO")?.options.map((o) => [o.name, o.priceDeltaCents])).toEqual([["Regular", 0], ["Medium", 50], ["Large", 124]]);
  });

  it("modifier lists keep list bounds, deprecated SINGLE fallback, defaults and location prices", () => {
    expect(group("sq:MODLIST:SYNTH_ML_SUGAR")).toMatchObject({ name: "Sugar Level", minSelect: 1, maxSelect: 1, maxQtyPerOption: 1 });
    expect(group("sq:MODLIST:SYNTH_ML_SUGAR")?.options.map((o) => [o.stableKey, o.isDefault])).toEqual([
      ["sq:MOD:SYNTH_MOD_SUGAR_0", false], ["sq:MOD:SYNTH_MOD_SUGAR_30", false], ["sq:MOD:SYNTH_MOD_SUGAR_50", false], ["sq:MOD:SYNTH_MOD_SUGAR_100", true],
    ]);
    expect(group("sq:MODLIST:SYNTH_ML_ICE")).toMatchObject({ minSelect: 0, maxSelect: 1 });
    const bsToppings = group("sq:MODLIST:SYNTH_ML_TOPPINGS:SYNTH_ITEM_BROWN_SUGAR");
    expect(bsToppings).toMatchObject({ minSelect: 0, maxSelect: 3, maxQtyPerOption: 3 });
    expect(bsToppings?.options.map((o) => [o.name, o.priceDeltaCents])).toEqual([["Tapioca pearls", 75], ["Egg pudding", 100], ["Grass jelly", 75], ["Aloe vera", 85]]);
  });

  it("item-level overrides produce an item-specific group (hidden_online_override)", () => {
    const taroToppings = group("sq:MODLIST:SYNTH_ML_TOPPINGS:SYNTH_ITEM_TARO");
    expect(taroToppings?.options.map((o) => o.name)).toEqual(["Tapioca pearls", "Grass jelly", "Aloe vera"]);
    expect(taroToppings).toMatchObject({ minSelect: 0, maxSelect: 30, maxQtyPerOption: 10 });
    expect(group("sq:MODLIST:SYNTH_ML_TOPPINGS")).toBeUndefined(); // no item uses the list unmodified
    expect(result.content.groups).toHaveLength(6);
  });

  it("variable price → null price (validation blocks NO_PRICE), with a warning", () => {
    expect(item("SYNTH_ITEM_SEASONAL")?.priceCents).toBeNull();
    expect(warningsFor("SYNTH_VAR_SEASONAL")).toEqual(["VARIABLE_PRICE"]);
  });

  it("taxes map through the table; unmapped tax → null (NO_TAX_CATEGORY)", () => {
    expect(item("SYNTH_ITEM_BROWN_SUGAR")?.taxCategory).toBe("BEVERAGE");
    expect(item("SYNTH_ITEM_EGG_PUFF")?.taxCategory).toBe("PREPARED_FOOD");
    expect(item("SYNTH_ITEM_JASMINE")?.taxCategory).toBeNull();
    expect(warningsFor("SYNTH_TAX_LEGACY")).toEqual(["TAX_UNMAPPED"]);
  });

  it("allergens stay UNKNOWN (null); declared dietary preferences are imported", () => {
    for (const i of result.content.items) expect(i.allergens).toBeNull();
    expect(item("SYNTH_ITEM_BROWN_SUGAR")?.dietaryTags).toEqual(["VEGETARIAN"]);
    expect(warningsFor("SYNTH_ITEM_BROWN_SUGAR")).toContain("ALLERGENS_NOT_IMPORTED");
    expect(item("SYNTH_ITEM_EGG_PUFF")?.description).toBe("Hong Kong style egg waffle.");
  });

  it("emits one external mapping per (entity, external id) and variation targets for injection", () => {
    const count = (entity: string) => result.mappings.filter((m) => m.entity === entity).length;
    expect([count("ITEM"), count("CATEGORY"), count("MODIFIER_GROUP"), count("MODIFIER_OPTION"), count("TAX")]).toEqual([5, 2, 5, 16, 3]);
    expect(result.mappings).toContainEqual({ entity: "ITEM", stableKey: "sq:ITEM:SYNTH_ITEM_TARO", externalId: "SYNTH_ITEM_TARO", externalVersion: "1011" });
    expect(result.mappings).toContainEqual({ entity: "MODIFIER_OPTION", stableKey: "sq:VAR:SYNTH_VAR_TARO_LARGE", externalId: "SYNTH_VAR_TARO_LARGE", externalVersion: "1011" });
    expect(result.variationTargets).toHaveLength(8);
    expect(result.variationTargets).toContainEqual({ itemStableKey: "sq:ITEM:SYNTH_ITEM_EGG_PUFF", optionStableKey: null, externalVariationId: "SYNTH_VAR_EGG_PUFF" });
    expect(result.variationTargets).toContainEqual({ itemStableKey: "sq:ITEM:SYNTH_ITEM_BROWN_SUGAR", optionStableKey: "sq:VAR:SYNTH_VAR_BS_LARGE", externalVariationId: "SYNTH_VAR_BS_LARGE" });
  });

  it("is deterministic regardless of object order", () => {
    const reversed = mapSquareCatalog([...SYNTHETIC_SQUARE_CATALOG].reverse(), ctx);
    expect(reversed.content).toEqual(result.content);
    expect(reversed.mappings).toEqual(result.mappings);
  });
});

const cad = (amount: number) => ({ amount, currency: "CAD" });
const variation = (id: string, itemId: string, extra: Record<string, unknown> = {}) => ({ type: "ITEM_VARIATION", id, version: 1, item_variation_data: { item_id: itemId, name: "Regular", pricing_type: "FIXED_PRICING", price_money: cad(500), ...extra } });
const tax = (id: string) => ({ type: "TAX", id, version: 1, tax_data: { name: id, enabled: true } });
function itemObj(id: string, data: Record<string, unknown>, top: Record<string, unknown> = {}) {
  return { type: "ITEM", id, version: 1, ...top, item_data: { name: id, tax_ids: ["T1"], variations: [variation(`${id}_V`, id)], ...data } };
}
const inlineCtx: CatalogMappingContext = { locationId: "L1", taxMapping: { T1: "PREPARED_FOOD", T2: "BEVERAGE" }, now: new Date("2026-12-21T18:00:00Z") };
const codes = (objects: unknown[]) => mapSquareCatalog(objects, inlineCtx).warnings.map((w) => w.code);

describe("mapSquareCatalog — inline edge shapes", () => {
  it("excludes half-and-half lists, archived, legacy not-available-online and non-food product types", () => {
    const half = { type: "MODIFIER_LIST", id: "HALF", modifier_list_data: { name: "Left half toppings", modifiers: [{ type: "MODIFIER", id: "M1", modifier_data: { name: "Pepperoni" } }] } };
    expect(codes([tax("T1"), half, itemObj("PIZZA", { modifier_list_info: [{ modifier_list_id: "HALF" }] })])).toEqual(["UNSUPPORTED_MODIFIER_SHAPE"]);
    expect(codes([tax("T1"), itemObj("A", { is_archived: true })])).toEqual(["ITEM_ARCHIVED"]);
    expect(codes([tax("T1"), itemObj("B", { available_online: false })])).toEqual(["ITEM_NOT_AVAILABLE_ONLINE"]);
    expect(codes([tax("T1"), itemObj("C", { product_type: "GIFT_CARD" })])).toEqual(["UNSUPPORTED_PRODUCT_TYPE"]);
  });

  it("required modifier list missing → item excluded; optional → skipped", () => {
    expect(codes([tax("T1"), itemObj("A", { modifier_list_info: [{ modifier_list_id: "GONE", min_selected_modifiers: 1 }] })])).toEqual(["MODIFIER_LIST_MISSING"]);
    const r = mapSquareCatalog([tax("T1"), itemObj("B", { modifier_list_info: [{ modifier_list_id: "GONE" }] })], inlineCtx);
    expect(r.content.items).toHaveLength(1);
    expect(r.warnings.map((w) => w.code)).toEqual(["MODIFIER_LIST_MISSING"]);
  });

  it("non-CAD and location-level VARIABLE_PRICING give a null price", () => {
    const usd = mapSquareCatalog([tax("T1"), itemObj("A", { variations: [variation("V", "A", { price_money: { amount: 500, currency: "USD" } })] })], inlineCtx);
    expect(usd.content.items[0]?.priceCents).toBeNull();
    expect(usd.warnings.map((w) => w.code)).toEqual(["CURRENCY_MISMATCH"]);
    const variable = mapSquareCatalog([tax("T1"), itemObj("B", { variations: [variation("V", "B", { location_overrides: [{ location_id: "L1", pricing_type: "VARIABLE_PRICING" }] })] })], inlineCtx);
    expect(variable.content.items[0]?.priceCents).toBeNull();
  });

  it("no tax, conflicting taxes → null; owner item override wins", () => {
    expect(mapSquareCatalog([itemObj("A", { tax_ids: [] })], inlineCtx).content.items[0]?.taxCategory).toBeNull();
    expect(codes([tax("T1"), tax("T2"), itemObj("B", { tax_ids: ["T1", "T2"] })])).toEqual(["TAX_CONFLICT"]);
    const overridden = mapSquareCatalog([itemObj("C", { tax_ids: [] })], { ...inlineCtx, itemTaxOverrides: { C: "BEVERAGE" } });
    expect(overridden.content.items[0]?.taxCategory).toBe("BEVERAGE");
  });

  it("variations not at the location are dropped; none left → item excluded", () => {
    const r = mapSquareCatalog([tax("T1"), itemObj("A", { variations: [variation("V1", "A", {}), { ...variation("V2", "A", { price_money: cad(700) }), absent_at_location_ids: ["L1"] }] })], inlineCtx);
    expect(r.content.items[0]?.priceCents).toBe(500);
    expect(r.content.groups).toEqual([]);
    expect(codes([tax("T1"), itemObj("B", { variations: [{ ...variation("V", "B"), present_at_all_locations: false }] })])).toEqual(["NO_VARIATIONS"]);
  });
});
