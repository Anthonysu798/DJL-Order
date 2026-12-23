// Filters live in the address so a search can be shared with another admin. Anything the API would refuse is dropped.
export const FILTERS = ["action", "target", "actor"] as const;
export type AuditFilters = Readonly<Partial<Record<(typeof FILTERS)[number] | "before", string>>>;

const clean = (v: string | string[] | undefined) => (typeof v === "string" ? v.trim().replace(/[^\w.@:*-]/g, "").slice(0, 60) : "");

export function auditFilters(params: Readonly<Record<string, string | string[] | undefined>>): AuditFilters {
  const out: Partial<Record<(typeof FILTERS)[number] | "before", string>> = {};
  for (const k of FILTERS) { const v = clean(params[k]); if (v) out[k] = v; }
  const before = clean(params["before"]);
  if (/^\d{1,18}$/.test(before)) out.before = before;
  return out;
}
/** "" or "?action=store&before=12". */
export function auditSearch(f: AuditFilters): string {
  const q = new URLSearchParams(Object.entries(f).filter((e): e is [string, string] => Boolean(e[1]))).toString();
  return q ? `?${q}` : "";
}
