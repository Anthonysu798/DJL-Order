// min/max selection rules for a modifier list attached to an item, per Square semantics:
// CatalogItemModifierListInfo.min/max_selected_modifiers: -1 (or unset) = not set → fall back to the list's value;
// < -1 = invalid, treated as "no requirement" / "no limit"; max 0 = no limit.
// CatalogModifierList.min/max_selected_modifiers: -1/unset/< -1 = no requirement / no limit; max 0 = no limit.
// Deprecated selection_type SINGLE is honoured as max 1 only when the list sets neither bound.
// https://developer.squareup.com/reference/square/objects/CatalogItemModifierListInfo
// https://developer.squareup.com/reference/square/objects/CatalogModifierList
import type { SqModifierListData, SqModifierListInfo } from "./squareTypes.ts";

export const MAX_QTY_PER_OPTION_CAP = 10; // modifier_groups.max_qty_per_option CHECK BETWEEN 1 AND 10 (01 §3)

export interface GroupBounds {
  readonly minSelect: number;
  readonly maxSelect: number;
  readonly maxQtyPerOption: number;
  /** min cannot be met with the available options. */
  readonly unsatisfiable: boolean;
}

type Bound = number | "UNSET" | "NONE";

function infoBound(value: number | null | undefined): Bound {
  if (value === undefined || value === null || value === -1) return "UNSET";
  return value < -1 ? "NONE" : value;
}

function listBound(value: number | null | undefined): Bound {
  if (value === undefined || value === null || value < 0) return "NONE";
  return value;
}

function allowQuantities(list: SqModifierListData, info: SqModifierListInfo): boolean {
  if (info.allow_quantities === "YES") return true;
  if (info.allow_quantities === "NO") return false;
  return list.allow_quantities === true;
}

export function resolveBounds(list: SqModifierListData, info: SqModifierListInfo, optionCount: number): GroupBounds {
  let listMin = listBound(list.min_selected_modifiers);
  let listMax = listBound(list.max_selected_modifiers);
  if (listMin === "NONE" && listMax === "NONE" && list.selection_type === "SINGLE") listMax = 1;
  if (listMin === "NONE") listMin = 0;

  const iMin = infoBound(info.min_selected_modifiers);
  const iMax = infoBound(info.max_selected_modifiers);
  const min = iMin === "UNSET" ? listMin : iMin === "NONE" ? 0 : iMin;
  const rawMax = iMax === "UNSET" ? listMax : iMax;
  const limit = rawMax === "NONE" || rawMax === "UNSET" || rawMax === 0 ? null : rawMax;

  const qty = allowQuantities(list, info) ? Math.max(1, Math.min(MAX_QTY_PER_OPTION_CAP, limit ?? MAX_QTY_PER_OPTION_CAP)) : 1;
  const capacity = optionCount * qty;
  const minSelect = typeof min === "number" ? min : 0;
  const cappedMax = limit === null ? capacity : Math.min(limit, capacity);
  return { minSelect, maxSelect: Math.max(cappedMax, minSelect), maxQtyPerOption: qty, unsatisfiable: minSelect > capacity };
}
