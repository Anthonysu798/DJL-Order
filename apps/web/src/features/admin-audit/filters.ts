// Filters live in the address so a search can be shared with another admin. Anything the API would refuse is dropped.
export const FILTERS = ["action", "target", "actor"] as const;
/** A day each, as the date field writes it (`2026-12-24`); the API counts days in UTC and includes the whole of `to`. */
export const DAYS = ["from", "to"] as const;
type Key = (typeof FILTERS)[number] | (typeof DAYS)[number] | "before";
export type AuditFilters = Readonly<Partial<Record<Key, string>>>;

const clean = (v: string | string[] | undefined) => (typeof v === "string" ? v.trim().replace(/[^\w.@:*-]/g, "").slice(0, 60) : "");
/** A real calendar day: `2026-02-31` is not one. */
export function isDay(v: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
  const at = Date.parse(`${v}T00:00:00Z`);
  return !Number.isNaN(at) && new Date(at).toISOString().startsWith(v);
}
/** Both are days, so the words compare like the dates. */
export const endsBeforeStart = (from: string, to: string): boolean => isDay(from) && isDay(to) && to < from;

export function auditFilters(params: Readonly<Record<string, string | string[] | undefined>>): AuditFilters {
  const out: Partial<Record<Key, string>> = {};
  for (const k of FILTERS) { const v = clean(params[k]); if (v) out[k] = v; }
  for (const k of DAYS) { const v = clean(params[k]); if (isDay(v)) out[k] = v; }
  if (out.from && out.to && endsBeforeStart(out.from, out.to)) delete out.to; // the form says so before it is sent; a typed address just loses it
  const before = clean(params["before"]);
  if (/^\d{1,18}$/.test(before)) out.before = before;
  return out;
}
/** "" or "?action=store&before=12". */
export function auditSearch(f: AuditFilters): string {
  const q = new URLSearchParams(Object.entries(f).filter((e): e is [string, string] => Boolean(e[1]))).toString();
  return q ? `?${q}` : "";
}
