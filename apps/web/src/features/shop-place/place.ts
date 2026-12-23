// Where the customer is looking for food: a postal code, a neighbourhood or city name, or a rounded position. It stays in
// this tab's sessionStorage and in POST bodies, never in a URL (AGENTS §5 Privacy). Positions are cut to two decimals
// (about 1 km) before they leave the browser.
import type { SearchStoresRequest } from "@maple/contracts";

export type PlaceLocation = SearchStoresRequest["location"];
/** `label` is what the customer typed; null for "near you". */
export interface Place { readonly location: PlaceLocation; readonly label: string | null }

const POSTAL = /^([A-Za-z]\d[A-Za-z])(?:[ -]?(\d[A-Za-z]\d))?$/;

export function parsePlace(typed: string): Place | null {
  const text = typed.trim().replace(/\s+/g, " ");
  const postal = POSTAL.exec(text);
  if (postal) {
    const code = [postal[1], postal[2]].filter(Boolean).join(" ").toUpperCase();
    return { location: { postal_code: code }, label: code };
  }
  return text.length >= 2 && text.length <= 120 && /\p{L}{2}/u.test(text) ? { location: { text }, label: text } : null;
}

export function placeFromPosition(latitude: number, longitude: number): Place | null {
  const round = (n: number) => Math.round(n * 100) / 100;
  const lat = round(latitude);
  const lng = round(longitude);
  // Outside Canada's box the search would only answer with an error.
  return lat >= 41 && lat <= 84 && lng >= -142 && lng <= -52 ? { location: { lat, lng }, label: null } : null;
}

const KEY = "maple.place";
let held: Place | null = null; // storage off: lasts as long as the page

export function savePlace(place: Place): void {
  held = place;
  try { window.sessionStorage.setItem(KEY, JSON.stringify(place)); } catch { /* held above */ }
}

export function readPlace(): Place | null {
  try {
    const v = JSON.parse(window.sessionStorage.getItem(KEY) ?? "null") as { location?: Record<string, unknown>; label?: unknown } | null;
    const loc = v?.location;
    if (!loc) return held;
    if (typeof loc["lat"] === "number" && typeof loc["lng"] === "number") return placeFromPosition(loc["lat"], loc["lng"]);
    const typed = loc["postal_code"] ?? loc["text"];
    return typeof typed === "string" ? parsePlace(typed) : null;
  } catch {
    return held;
  }
}
