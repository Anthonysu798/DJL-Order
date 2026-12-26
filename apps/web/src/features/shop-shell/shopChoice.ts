// What the customer chose in the top bar: pickup or delivery, and the area to look in. Any page can read both.
// Area: the shop-place feature keeps it in this tab's sessionStorage (a postal code, a neighbourhood or a position
// rounded to about 1 km; never a street address, never in a URL). This file only adds a way to hear that it changed.
// Mode: `?mode=pickup|delivery` in the address wins (the /search page's own filter); otherwise the last choice in this
// tab; otherwise pickup, the design's starting state. Nothing about either is sent to the server from here.
"use client";
import { usePathname, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useSyncExternalStore } from "react";
import { readPlace, savePlace, type Place } from "../shop-place/index.ts";
import { isSearchPage } from "./shellNav.ts";

export type ShopMode = "PICKUP" | "DELIVERY";
const MODE_KEY = "maple.mode";
const CHANGED = "maple:shop-choice";

/** `mode=pickup` or `mode=delivery` in a query string; anything else is no choice. */
export function modeFromSearch(search: string | URLSearchParams | null): ShopMode | null {
  const value = (typeof search === "string" ? new URLSearchParams(search) : search)?.get("mode")?.toLowerCase();
  return value === "pickup" ? "PICKUP" : value === "delivery" ? "DELIVERY" : null;
}

/** The same address with the mode set. `href` is a path with or without a query. */
export function withMode(href: string, mode: ShopMode): string {
  const [path = "", query = ""] = href.split("?");
  const params = new URLSearchParams(query);
  params.set("mode", mode.toLowerCase());
  return `${path}?${params.toString()}`;
}

const emit = () => window.dispatchEvent(new Event(CHANGED));
function subscribe(onChange: () => void): () => void {
  window.addEventListener(CHANGED, onChange);
  return () => window.removeEventListener(CHANGED, onChange);
}

let heldMode: ShopMode | null = null; // storage off: lasts as long as the page
function rememberedMode(): ShopMode | null {
  try {
    const raw = window.sessionStorage.getItem(MODE_KEY);
    return raw === "PICKUP" || raw === "DELIVERY" ? raw : heldMode;
  } catch {
    return heldMode;
  }
}
// The switch was moved and no cart has followed yet. Only a press counts, not an address or a cart that set it.
const MOVED_KEY = "maple.mode.moved";
let heldMove = false;
function noteMove(moved: boolean): void {
  heldMove = moved;
  try { if (moved) window.sessionStorage.setItem(MOVED_KEY, "1"); else window.sessionStorage.removeItem(MOVED_KEY); } catch { /* held above */ }
}
/** True once after the customer moved the switch, on whichever page that was: the cart asks this when it is shown. */
export function takeModeMove(): boolean {
  let moved = heldMove;
  try { moved = window.sessionStorage.getItem(MOVED_KEY) === "1" || moved; } catch { /* held above */ }
  if (moved) noteMove(false);
  return moved;
}

function rememberMode(mode: ShopMode): void {
  heldMode = mode;
  try { window.sessionStorage.setItem(MODE_KEY, mode); } catch { /* held above */ }
  emit();
}

export interface ShopModeChoice {
  readonly mode: ShopMode;
  /** False until the person picked one (or an address named one): pickup is then only the starting state. */
  readonly chosen: boolean;
  readonly setMode: (mode: ShopMode) => void;
  /** Shows what the cart says; not a choice the cart should follow. */
  readonly followCart: (mode: ShopMode) => void;
}

/** Reads the address, so a statically rendered page must have it under a <Suspense> (every customer page is dynamic today). */
export function useShopMode(): ShopModeChoice {
  const inAddress = modeFromSearch(useSearchParams());
  const pathname = usePathname();
  const remembered = useSyncExternalStore(subscribe, rememberedMode, () => null);
  useEffect(() => { if (inAddress && inAddress !== rememberedMode()) rememberMode(inAddress); }, [inAddress]);
  const show = useCallback((next: ShopMode) => {
    rememberMode(next);
    const url = new URL(window.location.href);
    if (!url.searchParams.has("mode") && !isSearchPage(pathname)) return;
    // Same page, same history entry; Next.js keeps useSearchParams in step with the History API.
    window.history.replaceState(null, "", withMode(`${url.pathname}${url.search}`, next) + url.hash);
  }, [pathname]);
  const setMode = useCallback((next: ShopMode) => { noteMove(true); show(next); }, [show]);
  const chosen = inAddress ?? remembered;
  return { mode: chosen ?? "PICKUP", chosen: chosen !== null, setMode, followCart: show };
}

let place: Place | null = null;
let placeRead = false;
function currentPlace(): Place | null {
  if (!placeRead) { placeRead = true; place = readPlace(); }
  return place;
}
function setShopPlace(next: Place): void {
  savePlace(next);
  place = next;
  placeRead = true;
  emit();
}
/** For when something else called savePlace (the old search page does): read it again and tell whoever listens. */
export function refreshShopPlace(): void {
  const next = readPlace();
  if (placeRead && JSON.stringify(next) === JSON.stringify(place)) return;
  place = next;
  placeRead = true;
  emit();
}

export interface ShopPlaceChoice { readonly place: Place | null; readonly setPlace: (place: Place) => void }

/** `place` is null until the person named an area (and on the server). */
export function useShopPlace(): ShopPlaceChoice {
  return { place: useSyncExternalStore(subscribe, currentPlace, () => null), setPlace: setShopPlace };
}
