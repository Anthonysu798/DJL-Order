// Which cart this browser is filling (07 UX-005). Kept in localStorage so every tab shows the same count. The token is
// a guest's proof for this one cart only (03 §6): it opens no account, holds no personal details and dies with the cart
// (2 h idle). Signed-in people have no token; their session owns the cart.
"use client";
import { useSyncExternalStore } from "react";

export type Mode = "PICKUP" | "DELIVERY";

export interface SavedCart {
  readonly cartId: string;
  readonly token: string | null;
  readonly revision: number;
  readonly slug: string;
  readonly storeName: string;
  readonly count: number;
  /** Shown on the "View cart" bar; the cart page asks the server again. */
  readonly subtotalCents: number;
  readonly modes: readonly Mode[];
}

const KEY = "maple.cart";
const CHANGED = "maple:cart";
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const TOKEN = /^[A-Za-z0-9_-]{43}$/;
const whole = (v: unknown): v is number => typeof v === "number" && Number.isInteger(v) && v >= 0;

/** Anything malformed (old version, edited by hand) counts as no cart. */
export function parseSavedCart(raw: string | null): SavedCart | null {
  if (!raw) return null;
  try {
    const v = JSON.parse(raw) as Record<string, unknown> | null;
    if (!v || typeof v["cartId"] !== "string" || !UUID.test(v["cartId"]) || typeof v["slug"] !== "string" || !/^[a-z0-9-]{2,64}$/.test(v["slug"])) return null;
    if (typeof v["storeName"] !== "string" || !whole(v["count"]) || !whole(v["revision"]) || !whole(v["subtotalCents"]) || !Array.isArray(v["modes"])) return null;
    const token = typeof v["token"] === "string" && TOKEN.test(v["token"]) ? v["token"] : null;
    const modes = (["PICKUP", "DELIVERY"] as const).filter((m) => (v["modes"] as unknown[]).includes(m));
    return { cartId: v["cartId"], token, revision: v["revision"], slug: v["slug"], storeName: v["storeName"], count: v["count"], subtotalCents: v["subtotalCents"], modes };
  } catch {
    return null;
  }
}

// Private browsing with storage off: the cart still works for this tab.
let fallback: string | null = null;
function readRaw(): string | null {
  try { return window.localStorage.getItem(KEY); } catch { return fallback; }
}

let lastRaw: string | null = null;
let lastValue: SavedCart | null = null;
export function readSavedCart(): SavedCart | null {
  const raw = readRaw();
  if (raw !== lastRaw) { lastRaw = raw; lastValue = parseSavedCart(raw); }
  return lastValue;
}

export function writeSavedCart(cart: SavedCart | null): void {
  const raw = cart ? JSON.stringify(cart) : null;
  fallback = raw;
  try {
    if (raw === null) window.localStorage.removeItem(KEY);
    else window.localStorage.setItem(KEY, raw);
  } catch { /* storage off: fallback above */ }
  window.dispatchEvent(new Event(CHANGED));
}

function subscribe(onChange: () => void): () => void {
  window.addEventListener("storage", onChange);
  window.addEventListener(CHANGED, onChange);
  return () => { window.removeEventListener("storage", onChange); window.removeEventListener(CHANGED, onChange); };
}

export const useSavedCart = (): SavedCart | null => useSyncExternalStore(subscribe, readSavedCart, () => null);

// Which cart a checkout came from, so paying in one tab never clears a different cart started in another.
const CHECKOUT_KEY = "maple.checkout";
export function noteCheckout(checkoutId: string, cartId: string): void {
  try { window.sessionStorage.setItem(CHECKOUT_KEY, `${checkoutId.toLowerCase()} ${cartId}`); } catch { /* the cart page clears a finished cart too */ }
}
export function forgetOrderedCart(checkoutId: string): void {
  try {
    if (window.sessionStorage.getItem(CHECKOUT_KEY) === `${checkoutId.toLowerCase()} ${readSavedCart()?.cartId ?? ""}`) writeSavedCart(null);
  } catch { /* as above */ }
}
