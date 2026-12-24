import { describe, expect, it } from "vitest";
import { emptyRow, formFromGroup, groupOperation, type GroupForm } from "./optionGroupForm.ts";

const sugar = {
  stable_key: "grp-sugar", name: "Sugar", min_select: 1, max_select: 1, max_qty_per_option: 1,
  options: [
    { stable_key: "opt-half", name: "Half", price_delta_cents: 0, is_default: false, allergens: null, nested_group_key: null, sort: 1 },
    { stable_key: "opt-full", name: "Full", name_i18n: { "fr-CA": "Normal" }, price_delta_cents: 50, is_default: true, allergens: ["MILK" as const], nested_group_key: null, sort: 0 },
  ],
};
const typed: GroupForm = { name: " Toppings ", names: {}, min: 0, max: 3, perOption: 2, options: [{ ...emptyRow("a"), name: "Pearls", price: "0.75" }, emptyRow("b")] };

describe("option group form", () => {
  it("an untouched group goes back unchanged, in display order, keeping what the form doesn't show", () => {
    const r = groupOperation(formFromGroup(sugar, "en-CA"), sugar);
    expect(r).toEqual({ op: { op: "upsert_group", group: {
      stable_key: "grp-sugar", name: "Sugar", name_i18n: {}, min_select: 1, max_select: 1, max_qty_per_option: 1,
      options: [
        { stable_key: "opt-full", name: "Full", name_i18n: { "fr-CA": "Normal" }, price_delta_cents: 50, is_default: true, allergens: ["MILK"], nested_group_key: null },
        { stable_key: "opt-half", name: "Half", name_i18n: {}, price_delta_cents: 0, is_default: false, allergens: null, nested_group_key: null },
      ] } } });
  });
  it("new groups get a temporary key and drop empty rows", () => {
    expect(groupOperation(typed, null)).toMatchObject({ op: { group: { temp_key: "tmp:new-group", name: "Toppings", options: [{ name: "Pearls", price_delta_cents: 75 }] } } });
  });
  it("a minus takes money off", () => {
    const f = { ...typed, options: [{ ...emptyRow("a"), name: "No egg", price: "-0.50" }] };
    expect(groupOperation(f, null)).toMatchObject({ op: { group: { options: [{ price_delta_cents: -50 }] } } });
  });
  it("S3: a new option says nothing about allergens until somebody answers; none and a list are sent as chosen", () => {
    const row = { ...emptyRow("a"), name: "Peanuts" };
    const sent = (allergens: typeof row.allergens) => groupOperation({ ...typed, options: [{ ...row, allergens }] }, null);
    expect(sent(null)).toMatchObject({ op: { group: { options: [{ allergens: null }] } } });
    expect(sent([])).toMatchObject({ op: { group: { options: [{ allergens: [] }] } } });
    expect(sent(["PEANUTS"])).toMatchObject({ op: { group: { options: [{ allergens: ["PEANUTS"] }] } } });
  });
  it("S3: an answer can be taken back to not sure", () => {
    const f = formFromGroup(sugar, "en-CA");
    const r = groupOperation({ ...f, options: f.options.map((o) => ({ ...o, allergens: null })) }, sugar);
    expect(r).toMatchObject({ op: { group: { options: [{ stable_key: "opt-full", allergens: null }, { allergens: null }] } } });
  });
  it("names the first thing to fix", () => {
    expect(groupOperation({ ...typed, name: "" }, null)).toEqual({ problem: "needsName" });
    expect(groupOperation({ ...typed, options: [emptyRow("a")] }, null)).toEqual({ problem: "needsOption" });
    expect(groupOperation({ ...typed, options: [{ ...emptyRow("a"), price: "1" }] }, null)).toEqual({ problem: "optionName" });
    expect(groupOperation({ ...typed, options: [{ ...emptyRow("a"), name: "X", price: "abc" }] }, null)).toEqual({ problem: "optionPrice" });
    expect(groupOperation({ ...typed, min: 4 }, null)).toEqual({ problem: "rule" });
    expect(groupOperation({ ...typed, min: 3 }, null)).toEqual({ problem: "rule" });
  });
});
