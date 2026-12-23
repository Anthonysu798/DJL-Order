// Turn what people type into the API's strict formats; null means "can't be fixed, show an error".
export { toE164 } from "../phone-number/index.ts";

export function toPostal(input: string): string | null {
  const s = input.replace(/\s/g, "").toUpperCase();
  return /^[A-Z]\d[A-Z]\d[A-Z]\d$/.test(s) ? `${s.slice(0, 3)} ${s.slice(3)}` : null;
}

/** "123456789 RT 0001" → "123456789RT0001"; empty → null (allowed, flagged as a blocker). */
export function toGst(input: string): string | null | "invalid" {
  const s = input.replace(/[\s-]/g, "").toUpperCase();
  if (s === "") return null;
  return /^\d{9}RT\d{4}$/.test(s) ? s : "invalid";
}

export function slugify(name: string): string {
  return name.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60);
}
