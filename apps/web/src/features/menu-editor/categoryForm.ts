// A category as typed: its name, translations and when it is served. `null` windows = whenever the restaurant is open.
import type { DraftOperation, MenuCategoryWire, ServiceWindowWire } from "@maple/contracts";
import { namesToSend, type Names } from "./nameTranslations.ts";

export interface TimeRow { readonly id: string; readonly days: readonly number[]; readonly from: string; readonly to: string }
export interface CategoryForm { readonly name: string; readonly names: Names; readonly limited: boolean; readonly times: readonly TimeRow[] }
export type CategoryProblem = "needsName" | "needsTime" | "needsDay" | "sameTimes";

export const MAX_TIMES = 14;
export const newTime = (id: string): TimeRow => ({ id, days: [1, 2, 3, 4, 5, 6, 7], from: "07:00", to: "11:00" });

export function formFromCategory(c: MenuCategoryWire): CategoryForm {
  const times = (c.available_windows ?? []).map((w, i) => ({ id: `t${i}`, ...w }));
  return { name: c.name, names: c.name_i18n ?? {}, limited: c.available_windows !== null, times: times.length > 0 ? times : [newTime("t0")] };
}

export function toggleDay(row: TimeRow, day: number): TimeRow {
  return { ...row, days: row.days.includes(day) ? row.days.filter((d) => d !== day) : [...row.days, day].sort((a, b) => a - b) };
}

/** The change to send, or what to fix first. */
export function categoryOperation(f: CategoryForm, category: MenuCategoryWire): { readonly op: DraftOperation } | { readonly problem: CategoryProblem } {
  if (f.name.trim() === "") return { problem: "needsName" };
  if (f.limited) {
    if (f.times.length === 0 || f.times.some((x) => x.from === "" || x.to === "")) return { problem: "needsTime" };
    if (f.times.some((x) => x.days.length === 0)) return { problem: "needsDay" };
    if (f.times.some((x) => x.from === x.to)) return { problem: "sameTimes" };
  }
  const windows: ServiceWindowWire[] | null = f.limited ? f.times.map((x) => ({ days: [...x.days], from: x.from, to: x.to })) : null;
  return { op: { op: "upsert_category", category: { key: category.key, name: f.name.trim(), name_i18n: namesToSend(f.names), available_windows: windows } } };
}
