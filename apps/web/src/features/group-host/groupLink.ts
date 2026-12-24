// The link of this browser's group order. We keep only a hash of its key, so the page itself has to remember the link; it
// sits beside the cart's own token (cart-memory), which can do more than this one.
import type { SavedCart } from "../cart-memory/index.ts";

const KEY = "maple.group";
const LINK = /^\/g\/([0-9a-f-]{36})$/;

/** The link as it was given, or null when this browser has none for this cart. Never one that leads elsewhere. */
export function readGroupLink(cartId: SavedCart["cartId"], origin: string, raw: string | null): string | null {
  if (!raw || !URL.canParse(raw)) return null;
  const url = new URL(raw);
  return url.origin === origin && LINK.exec(url.pathname)?.[1] === cartId && /^#k=[A-Za-z0-9_-]{43}$/.test(url.hash) ? url.href : null;
}

export function savedGroupLink(cartId: string): string | null {
  try { return readGroupLink(cartId, window.location.origin, window.localStorage.getItem(KEY)); } catch { return null; }
}
export function saveGroupLink(url: string): void {
  try { window.localStorage.setItem(KEY, url); } catch { /* storage off: the link stays on screen until the page closes */ }
}
