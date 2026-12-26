// Filters live in the address bar so a search can be reloaded or shared. The place never does (AGENTS §5).
import type { MessageKey } from "@maple/i18n";

export const DIETS = ["VEGETARIAN", "VEGAN", "HALAL", "KOSHER", "GLUTEN_FREE_INGREDIENTS"] as const;
export type Diet = (typeof DIETS)[number];
export type SearchMode = "EITHER" | "PICKUP" | "DELIVERY";
/** `sort` is there only for "nearest first"; without it the server ranks by best match. */
export interface Filters { readonly query: string; readonly mode: SearchMode; readonly maxPrice: number | null; readonly diets: readonly Diet[]; readonly sort?: "NEAREST" }
export const NO_FILTERS: Filters = { query: "", mode: "EITHER", maxPrice: null, diets: [] };

export function parseFilters(params: URLSearchParams): Filters {
  const mode = params.get("mode");
  const level = params.get("price") ?? ""; // $ to $$$, not an amount
  const diets = (params.get("diet") ?? "").toUpperCase().split(",");
  return {
    query: (params.get("q") ?? "").trim().slice(0, 80),
    mode: mode === "pickup" ? "PICKUP" : mode === "delivery" ? "DELIVERY" : "EITHER",
    maxPrice: /^[1-3]$/.test(level) ? Number(level) : null,
    diets: DIETS.filter((d) => diets.includes(d)),
    ...(params.get("sort") === "nearest" ? { sort: "NEAREST" as const } : {}),
  };
}

export function filterHref(f: Filters): string {
  const p = new URLSearchParams();
  if (f.query) p.set("q", f.query);
  if (f.mode !== "EITHER") p.set("mode", f.mode.toLowerCase());
  if (f.maxPrice) p.set("price", String(f.maxPrice));
  if (f.diets.length > 0) p.set("diet", f.diets.join(",").toLowerCase());
  if (f.sort === "NEAREST") p.set("sort", "nearest");
  const s = p.toString();
  return s ? `/search?${s}` : "/search";
}

/** Restaurants pick cuisines from a list we translate; an unknown tag (older data) reads as its own words. */
export function cuisineName(t: (key: MessageKey) => string, tag: string): string {
  const key = `settings.cuisineTag.${tag}` as MessageKey;
  const name = t(key);
  return name === key ? tag.replaceAll("_", " ").replace(/^\p{L}/u, (c) => c.toUpperCase()) : name;
}
