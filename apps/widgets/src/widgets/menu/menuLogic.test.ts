import { describe, expect, it } from "vitest";
import { sampleCart, sampleCompactMenu, sampleFullMenu } from "../../samples/index.ts";
import { modelContext, restoreSummary, summarize, toSavedState } from "./menuCart.ts";
import { buildMenuModel, filterMenu, findItem, type MenuItemModel } from "./menuModel.ts";
import { activeGroupKeys, chooseOption, initialSelection, missingGroups, previewCents, setOptionQuantity, toCartOptions } from "./optionSelection.ts";

const model = buildMenuModel(sampleCompactMenu, sampleFullMenu);
const danDan = findItem(model, "dan-dan") as MenuItemModel;
const size = model.groups.get("size");
const extras = model.groups.get("extras");
if (!size || !extras) throw new Error("sample groups missing");

describe("menu model", () => {
  it("uses the full tree when present and the compact one otherwise", () => {
    expect(danDan.groupKeys).toEqual(["size", "extras"]);
    expect(danDan.configurable).toBe(true);
    const compact = buildMenuModel(sampleCompactMenu, null);
    expect(findItem(compact, "dan-dan")?.configurable).toBe(false); // needs options we do not have
    expect(findItem(compact, "soy-milk")?.configurable).toBe(true);
  });

  it("filters by category and by query, dropping empty categories", () => {
    expect(filterMenu(model, null, "").map((c) => c.name)).toEqual(["Noodles", "Drinks"]);
    expect(filterMenu(model, null, "SESAME").flatMap((c) => c.items.map((i) => i.key))).toEqual(["dan-dan"]);
    expect(filterMenu(model, sampleFullMenu.categories[1]?.category_id ?? null, "").map((c) => c.name)).toEqual(["Drinks"]);
    expect(filterMenu(model, null, "pizza")).toEqual([]);
  });
});

describe("option selection", () => {
  it("starts from available defaults and needs nothing more", () => {
    const sel = initialSelection(danDan, model.groups);
    expect(toCartOptions(danDan, model.groups, sel)).toEqual([{ group_key: "size", option_key: "regular", quantity: 1 }]);
    expect(missingGroups(danDan, model.groups, sel)).toEqual([]);
  });

  it("radio replaces, steppers clamp to max_qty_per_option, preview sums server deltas", () => {
    let sel = initialSelection(danDan, model.groups);
    sel = chooseOption(sel, size, "large", true);
    sel = setOptionQuantity(sel, extras, "egg", 5);
    expect(toCartOptions(danDan, model.groups, sel)).toEqual([
      { group_key: "size", option_key: "large", quantity: 1 },
      { group_key: "extras", option_key: "egg", quantity: 2 },
    ]);
    // (1450 + 300 + 2 × 150) × 2
    expect(previewCents(danDan, model.groups, sel, 2)).toBe(4100);
  });

  it("reports a required group with nothing chosen", () => {
    const sel = chooseOption(initialSelection(danDan, model.groups), size, "regular", false);
    expect(missingGroups(danDan, model.groups, sel)).toEqual(["size"]);
  });

  it("opens a nested group only while its parent option is chosen", () => {
    const groups = new Map(model.groups);
    groups.set("size", { ...size, options: size.options.map((o) => (o.stable_key === "large" ? { ...o, nested_group_key: "extras" } : o)) });
    const item: MenuItemModel = { ...danDan, groupKeys: ["size"] };
    const sel = initialSelection(item, groups);
    expect(activeGroupKeys(item, groups, sel)).toEqual(["size"]);
    const groupSize = groups.get("size");
    if (!groupSize) throw new Error("size");
    expect(activeGroupKeys(item, groups, chooseOption(sel, groupSize, "large", true))).toEqual(["size", "extras"]);
  });

  it("multi-choice groups refuse to pass max_select", () => {
    const two = { ...extras, max_select: 2, max_qty_per_option: 1 };
    let sel = chooseOption(new Map(), two, "egg", true);
    sel = chooseOption(sel, two, "bok-choy", true);
    expect(chooseOption(sel, two, "third", true)).toBe(sel);
    expect(chooseOption(sel, two, "egg", false).get("extras")?.has("egg")).toBe(false);
  });
});

describe("menu cart state", () => {
  it("round-trips through widget state, keeping the token out of the visible part", () => {
    const summary = summarize(sampleCart, { cart_id: sampleCart.cart_id, cart_token: "tok" });
    const saved = toSavedState(summary);
    expect(JSON.stringify(saved.visible)).not.toContain("tok");
    expect(restoreSummary(saved, "maple-noodle-bar")).toEqual(summary);
    expect(restoreSummary(saved, "another-store")).toBeNull();
    expect(modelContext(summary)).toMatchObject({ cart_id: sampleCart.cart_id, cart_token: "tok", revision: 3 });
  });
});
