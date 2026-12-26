// Where sign-in may send somebody afterwards. `next` arrives in the address, so anybody can write it: only a path on the
// customer site is followed, never another site, another area (dashboard, staff console) or this page itself (a loop).
import { localeFromPrefix } from "@maple/i18n";

/** Where people land when `next` is missing or not allowed. */
export const AFTER_SIGN_IN = "/account";

// One segment is letters, digits, "_" and "-": no dots (so no ".."), no "%" (so nothing encoded), no second "/".
const DEEP = /^\/(?:account|c|o|help|s|invite)(?:\/[\w-]+)*\/?$/;
const FLAT = /^\/(?:cart|search)?$/;
const QUERY = /^[\w.~%+=&-]*$/;
const OWN_PAGE = /^\/account\/sign-in(?:\/|$)/;
const MAX_CHARS = 512;

/** The path without a language prefix ("/fr/cart" → "/cart"); the prefix alone ("/fr") is the home page. */
function withoutLanguage(path: string): string {
  const first = /^\/([A-Za-z-]+)(?=\/|$)/.exec(path)?.[1];
  if (!first || !localeFromPrefix(first)) return path;
  return path.slice(first.length + 1) || "/";
}

export function safeNext(raw: string | readonly string[] | null | undefined): string {
  const value = typeof raw === "string" ? raw : raw?.[0];
  if (typeof value !== "string" || value.length === 0 || value.length > MAX_CHARS) return AFTER_SIGN_IN;
  const cut = value.indexOf("?");
  const path = withoutLanguage(cut === -1 ? value : value.slice(0, cut));
  const query = cut === -1 ? "" : value.slice(cut + 1);
  if (!(DEEP.test(path) || FLAT.test(path)) || OWN_PAGE.test(path) || !QUERY.test(query)) return AFTER_SIGN_IN;
  return value;
}
