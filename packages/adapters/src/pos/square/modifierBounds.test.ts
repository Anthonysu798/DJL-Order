// Square min/max semantics (CatalogItemModifierListInfo / CatalogModifierList reference pages).
import { describe, expect, it } from "vitest";
import { resolveBounds } from "./modifierBounds.ts";

describe("resolveBounds", () => {
  it("item info -1 falls back to the list; list -1 means no requirement / no limit", () => {
    expect(resolveBounds({ min_selected_modifiers: 1, max_selected_modifiers: 2 }, { min_selected_modifiers: -1, max_selected_modifiers: -1 }, 4)).toEqual({ minSelect: 1, maxSelect: 2, maxQtyPerOption: 1, unsatisfiable: false });
    expect(resolveBounds({ min_selected_modifiers: -1, max_selected_modifiers: -1 }, {}, 4)).toEqual({ minSelect: 0, maxSelect: 4, maxQtyPerOption: 1, unsatisfiable: false });
  });

  it("item info overrides the list; max 0 and < -1 mean no limit", () => {
    expect(resolveBounds({ min_selected_modifiers: 1, max_selected_modifiers: 1 }, { min_selected_modifiers: 0, max_selected_modifiers: 0 }, 3)).toMatchObject({ minSelect: 0, maxSelect: 3 });
    expect(resolveBounds({}, { min_selected_modifiers: -5, max_selected_modifiers: -5 }, 3)).toMatchObject({ minSelect: 0, maxSelect: 3 });
  });

  it("deprecated SINGLE → max 1 only when no bounds are set", () => {
    expect(resolveBounds({ selection_type: "SINGLE" }, {}, 3)).toMatchObject({ minSelect: 0, maxSelect: 1 });
    expect(resolveBounds({ selection_type: "SINGLE", max_selected_modifiers: 2 }, {}, 3)).toMatchObject({ maxSelect: 2 });
  });

  it("allow_quantities caps per-option quantity at 10 and at the max; item override wins", () => {
    expect(resolveBounds({ allow_quantities: true }, {}, 2)).toEqual({ minSelect: 0, maxSelect: 20, maxQtyPerOption: 10, unsatisfiable: false });
    expect(resolveBounds({ allow_quantities: true }, { max_selected_modifiers: 3 }, 4)).toMatchObject({ maxSelect: 3, maxQtyPerOption: 3 });
    expect(resolveBounds({ allow_quantities: true }, { allow_quantities: "NO" }, 4)).toMatchObject({ maxQtyPerOption: 1 });
  });

  it("flags a minimum that the available options cannot meet", () => {
    expect(resolveBounds({ min_selected_modifiers: 3 }, {}, 2)).toMatchObject({ minSelect: 3, maxSelect: 3, unsatisfiable: true });
  });
});
