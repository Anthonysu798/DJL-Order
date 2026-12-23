// The secret from the text's link (`/d#t=…`): read once, kept for this tab so a reload works, and taken out of the
// address bar at once. A new link replaces the old one: the last order given to this driver is the one on screen.
const TOKEN_RE = /^[A-Za-z0-9_-]{43}$/;
const KEY = "maple.drive";

export interface LinkEnv {
  readonly location: { readonly hash: string; readonly pathname: string; readonly search: string };
  readonly history: { readonly state: unknown; replaceState: (data: unknown, unused: string, url: string) => void };
  readonly storage: Pick<Storage, "getItem" | "setItem" | "removeItem"> | null;
}

export function takeDriverToken(env: LinkEnv): string | null {
  const { hash, pathname, search } = env.location;
  const given = hash.startsWith("#") ? new URLSearchParams(hash.slice(1)).get("t") : null;
  if (given !== null) env.history.replaceState(env.history.state, "", `${pathname}${search}`);
  try {
    if (given !== null && TOKEN_RE.test(given)) env.storage?.setItem(KEY, given);
    const kept = given ?? env.storage?.getItem(KEY) ?? null;
    return kept !== null && TOKEN_RE.test(kept) ? kept : null;
  } catch {
    return given !== null && TOKEN_RE.test(given) ? given : null; // storage off: this load still works
  }
}

export function forgetDriverToken(env: Pick<LinkEnv, "storage">): void {
  try { env.storage?.removeItem(KEY); } catch { /* nothing to forget */ }
}

export function browserLinkEnv(): LinkEnv {
  let storage: Storage | null = null;
  try { storage = window.sessionStorage; } catch { /* storage off */ }
  return { location: window.location, history: window.history, storage };
}
