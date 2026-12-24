// An option group as typed: options in display order, prices in dollars. Ids are local; the server names new entries.
import type { DraftOperation, MenuGroupWire, MenuOptionWire } from "@maple/contracts";
import type { Locale } from "@maple/i18n";
import { namesToSend, type Names } from "./nameTranslations.ts";
import { centsToInput, parsePriceToCents } from "../price-input/index.ts";

export interface OptionRow { readonly id: string; readonly name: string; readonly price: string; readonly names: Names; /** null: not said, [] none (CAT-010). */ readonly allergens: MenuOptionWire["allergens"]; readonly saved: MenuOptionWire | null }
export interface GroupForm { readonly name: string; readonly names: Names; readonly min: number; readonly max: number; readonly perOption: number; readonly options: readonly OptionRow[] }
export type GroupProblem = "needsName" | "needsOption" | "optionName" | "optionPrice" | "rule";

export const emptyRow = (id: string): OptionRow => ({ id, name: "", price: "", names: {}, allergens: null, saved: null });

export function formFromGroup(g: MenuGroupWire | null, locale: Locale): GroupForm {
  if (!g) return { name: "", names: {}, min: 1, max: 1, perOption: 1, options: [emptyRow("new-1"), emptyRow("new-2")] };
  return {
    name: g.name, names: g.name_i18n ?? {}, min: g.min_select, max: g.max_select, perOption: g.max_qty_per_option,
    options: [...g.options].sort((a, b) => a.sort - b.sort)
      .map((o) => ({ id: o.stable_key, name: o.name, names: o.name_i18n ?? {}, price: o.price_delta_cents === 0 ? "" : centsToInput(o.price_delta_cents, locale), allergens: o.allergens, saved: o })),
  };
}

/** Empty means no extra charge; "-0.50" takes money off. */
function extraCents(text: string): number | null {
  const s = text.trim();
  if (s === "") return 0;
  const cents = parsePriceToCents(s.replace(/^[-−]/, ""));
  return cents === null ? null : /^[-−]/.test(s) ? 0 - cents : cents;
}

/** The change to send, or what to fix first. Rows left completely empty are dropped. */
export function groupOperation(f: GroupForm, group: MenuGroupWire | null): { readonly op: DraftOperation } | { readonly problem: GroupProblem } {
  const rows = f.options.filter((o) => o.name.trim() !== "" || o.price.trim() !== "" || o.saved !== null);
  if (f.name.trim() === "") return { problem: "needsName" };
  if (rows.length === 0) return { problem: "needsOption" };
  if (rows.some((o) => o.name.trim() === "")) return { problem: "optionName" };
  if (f.max < 1 || f.min > f.max || f.min > rows.length * f.perOption) return { problem: "rule" };
  const options = [];
  for (const o of rows) {
    const cents = extraCents(o.price);
    if (cents === null) return { problem: "optionPrice" };
    options.push({
      name: o.name.trim(), name_i18n: namesToSend(o.names), price_delta_cents: cents, is_default: o.saved?.is_default ?? false, allergens: o.allergens,
      nested_group_key: o.saved?.nested_group_key ?? null, ...(o.saved ? { stable_key: o.saved.stable_key } : {}),
    });
  }
  const key = group ? { stable_key: group.stable_key } : { temp_key: "tmp:new-group" };
  return { op: { op: "upsert_group", group: { ...key, name: f.name.trim(), name_i18n: namesToSend(f.names), min_select: f.min, max_select: f.max, max_qty_per_option: f.perOption, options } } };
}
