// Modifier lists attached to an item → modifier groups (specs/02 §2, §10.3, §11).
// A list keeps the key sq:MODLIST:<id> when the item uses it as defined; item-level overrides (bounds, hidden or
// default modifiers) produce an item-specific group sq:MODLIST:<listId>:<itemId>, because group keys are unique per
// menu version while Square lets each item override list settings.
// Unsupported in v1 → the item is excluded with UNSUPPORTED_MODIFIER_SHAPE: TEXT lists, nested child lists
// (modifier.child_modifier_list_ids; nested groups are P1), half-and-half lists.
import type { MenuModifierGroup, MenuOption } from "@maple/domain";
import type { ExternalMapping, MappingWarning } from "../types.ts";
import type { CatalogIndex } from "./catalogIndex.ts";
import { cadCents, compareOrdinal, compareText, isLive, isPresentAt, versionOf } from "./catalogIndex.ts";
import { resolveBounds } from "./modifierBounds.ts";
import type { SqCatalogObject, SqModifierListInfo, SqModifierOverride } from "./squareTypes.ts";

const HALF_AND_HALF = /half\s*(?:-|and|&|\/|n)\s*half|\b(?:left|right|first|second|1st|2nd)\s+half\b|½/i;

export type ItemGroupsResult =
  | { readonly ok: true; readonly groups: readonly MenuModifierGroup[]; readonly mappings: readonly ExternalMapping[]; readonly warnings: readonly MappingWarning[] }
  | { readonly ok: false; readonly warning: MappingWarning };

const NO_INFO_OVERRIDES: SqModifierListInfo = {};

function unsupported(itemId: string, why: string): ItemGroupsResult {
  return { ok: false, warning: { code: "UNSUPPORTED_MODIFIER_SHAPE", externalId: itemId, message: `Item excluded: ${why} is not supported yet.` } };
}

function overrideFor(info: SqModifierListInfo, modifierId: string): SqModifierOverride | undefined {
  return (info.modifier_overrides ?? []).find((o) => o.modifier_id === modifierId);
}

function isHidden(mod: SqCatalogObject, override: SqModifierOverride | undefined): boolean {
  if (override?.hidden_online_override === "YES") return true;
  if (override?.hidden_online_override === "NO") return false;
  return mod.modifier_data?.hidden_online === true;
}

function isDefault(mod: SqCatalogObject, override: SqModifierOverride | undefined): boolean {
  if (override?.on_by_default_override === "YES") return true;
  if (override?.on_by_default_override === "NO") return false;
  if (typeof override?.on_by_default === "boolean") return override.on_by_default;
  return mod.modifier_data?.on_by_default === true;
}

interface BuiltGroup { readonly group: Omit<MenuModifierGroup, "stableKey">; readonly unsatisfiable: boolean; readonly optionIds: readonly string[] }

function buildGroup(list: SqCatalogObject, info: SqModifierListInfo, locationId: string, warnings: MappingWarning[]): BuiltGroup {
  const data = list.modifier_list_data ?? {};
  const mods = (data.modifiers ?? [])
    .filter((m): m is SqCatalogObject & { id: string } => isLive(m) && isPresentAt(m, locationId))
    .filter((m) => !isHidden(m, overrideFor(info, m.id)))
    .slice()
    .sort((a, b) => compareOrdinal(a.modifier_data?.ordinal, b.modifier_data?.ordinal) || compareText(a.modifier_data?.name ?? "", b.modifier_data?.name ?? "") || compareText(a.id, b.id));
  const options: MenuOption[] = [];
  for (const m of mods) {
    const md = m.modifier_data ?? {};
    const override = (md.location_overrides ?? []).find((o) => o.location_id === locationId);
    const money = override?.price_money ?? md.price_money;
    const price = money === undefined ? { ok: true as const, cents: 0 } : cadCents(money);
    if (!price.ok) {
      warnings.push({ code: price.reason === "CURRENCY_MISMATCH" ? "CURRENCY_MISMATCH" : "MODIFIER_PRICE_INVALID", externalId: m.id, message: "Modifier price is unusable; modifier excluded." });
      continue;
    }
    options.push({ stableKey: `sq:MOD:${m.id}`, name: md.name ?? "Option", priceDeltaCents: price.cents, isDefault: isDefault(m, overrideFor(info, m.id)), allergens: null, nestedGroupKey: null, sort: options.length });
  }
  const bounds = resolveBounds(data, info, options.length);
  return {
    group: { name: data.name ?? "Options", minSelect: bounds.minSelect, maxSelect: bounds.maxSelect, maxQtyPerOption: bounds.maxQtyPerOption, options },
    unsatisfiable: bounds.unsatisfiable,
    optionIds: options.map((o) => o.stableKey.slice("sq:MOD:".length)),
  };
}

function shapeProblem(list: SqCatalogObject): string | null {
  const data = list.modifier_list_data ?? {};
  if (data.modifier_type === "TEXT") return "a free-text modifier list";
  if (HALF_AND_HALF.test(data.name ?? "")) return "a half-and-half modifier list";
  const nested = (data.modifiers ?? []).some((m) => (m.modifier_data?.child_modifier_list_ids ?? []).length > 0);
  return nested ? "a nested modifier list" : null;
}

function sortedInfos(item: SqCatalogObject): SqModifierListInfo[] {
  return (item.item_data?.modifier_list_info ?? [])
    .map((info, index) => ({ info, index }))
    .filter(({ info }) => info.enabled !== false && typeof info.modifier_list_id === "string")
    .sort((a, b) => compareOrdinal(a.info.ordinal, b.info.ordinal) || a.index - b.index)
    .map(({ info }) => info);
}

export function mapItemModifierLists(item: SqCatalogObject & { id: string }, index: CatalogIndex, locationId: string): ItemGroupsResult {
  const groups: MenuModifierGroup[] = [];
  const mappings: ExternalMapping[] = [];
  const warnings: MappingWarning[] = [];
  for (const info of sortedInfos(item)) {
    const listId = info.modifier_list_id as string;
    const list = index.modifierLists.get(listId);
    if (!list || !isPresentAt(list, locationId)) {
      if ((info.min_selected_modifiers ?? 0) > 0) return { ok: false, warning: { code: "MODIFIER_LIST_MISSING", externalId: item.id, message: `Required modifier list ${listId} is missing at this location; item excluded.` } };
      warnings.push({ code: "MODIFIER_LIST_MISSING", externalId: listId, message: "Optional modifier list missing at this location; skipped." });
      continue;
    }
    const problem = shapeProblem(list);
    if (problem) return unsupported(item.id, problem);
    const effective = buildGroup(list, info, locationId, warnings);
    if (effective.unsatisfiable) return { ok: false, warning: { code: "MODIFIER_LIST_UNSATISFIABLE", externalId: item.id, message: `Modifier list ${listId} requires more choices than are available online; item excluded.` } };
    if (effective.group.options.length === 0) {
      warnings.push({ code: "MODIFIER_LIST_EMPTY", externalId: listId, message: "No modifiers available online; list skipped." });
      continue;
    }
    const base = buildGroup(list, NO_INFO_OVERRIDES, locationId, []);
    const sameAsBase = JSON.stringify(base.group) === JSON.stringify(effective.group);
    groups.push({ stableKey: sameAsBase ? `sq:MODLIST:${listId}` : `sq:MODLIST:${listId}:${item.id}`, ...effective.group });
    mappings.push({ entity: "MODIFIER_GROUP", stableKey: `sq:MODLIST:${listId}`, externalId: listId, externalVersion: versionOf(list) });
    for (const m of list.modifier_list_data?.modifiers ?? []) {
      if (m.id && effective.optionIds.includes(m.id)) mappings.push({ entity: "MODIFIER_OPTION", stableKey: `sq:MOD:${m.id}`, externalId: m.id, externalVersion: versionOf(m) });
    }
  }
  return { ok: true, groups, mappings, warnings };
}
