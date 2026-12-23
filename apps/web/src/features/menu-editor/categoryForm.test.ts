import { describe, expect, it } from "vitest";
import { categoryOperation, formFromCategory, toggleDay } from "./categoryForm.ts";

const breakfast = { key: "c1", name: "Breakfast", name_i18n: { "zh-Hans": "早餐" }, sort: 0, available_windows: [{ days: [1, 2, 3, 4, 5], from: "07:00", to: "11:00" }] };

describe("category form", () => {
  it("an untouched category goes back unchanged", () => {
    expect(categoryOperation(formFromCategory(breakfast), breakfast)).toEqual({ op: { op: "upsert_category", category: {
      key: "c1", name: "Breakfast", name_i18n: { "zh-Hans": "早餐" }, available_windows: breakfast.available_windows } } });
  });
  it("turning the limit off means always, whatever times are still typed", () => {
    expect(categoryOperation({ ...formFromCategory(breakfast), limited: false }, breakfast)).toMatchObject({ op: { category: { available_windows: null } } });
  });
  it("clearing every translation sends an empty set, so the old ones go", () => {
    expect(categoryOperation({ ...formFromCategory(breakfast), names: { "zh-Hans": "  " } }, breakfast)).toMatchObject({ op: { category: { name_i18n: {} } } });
  });
  it("names the first thing to fix", () => {
    const f = formFromCategory(breakfast);
    const row = f.times[0] ?? { id: "t0", days: [1], from: "07:00", to: "11:00" };
    expect(categoryOperation({ ...f, name: " " }, breakfast)).toEqual({ problem: "needsName" });
    expect(categoryOperation({ ...f, times: [] }, breakfast)).toEqual({ problem: "needsTime" });
    expect(categoryOperation({ ...f, times: [{ ...row, days: [] }] }, breakfast)).toEqual({ problem: "needsDay" });
    expect(categoryOperation({ ...f, times: [{ ...row, to: "07:00" }] }, breakfast)).toEqual({ problem: "sameTimes" });
  });
  it("days toggle and stay in week order", () => {
    expect(toggleDay({ id: "a", days: [1, 5], from: "07:00", to: "11:00" }, 3).days).toEqual([1, 3, 5]);
    expect(toggleDay({ id: "a", days: [1, 5], from: "07:00", to: "11:00" }, 1).days).toEqual([5]);
  });
});
