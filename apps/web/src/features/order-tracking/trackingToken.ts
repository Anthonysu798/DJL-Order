// The tracking capability arrives in the URL fragment (`/o/{id}#t=<token>`, 07 UX-007): fragments are never sent to
// a server, so it stays out of access logs and Referer. On first load we keep it in this tab's sessionStorage (so a
// reload works) and strip the fragment at once, so it is not left in the address bar, history or a shared screenshot.
// From then on it travels in the `X-Tracking-Token` header, and for one minute in a cookie for this page's own path when
// the page loads (features/quick-open, which reads the same sessionStorage key). Never logged.

/** Same alphabet the server issues (hex cart id + "." + base64url MAC); anything else is not a token. */
const TOKEN_RE = /^[A-Za-z0-9._-]{16,100}$/;
const keyFor = (orderId: string) => `maple.track.${orderId}`;

export interface TokenEnv {
  readonly location: { readonly hash: string; readonly pathname: string; readonly search: string };
  readonly history: { readonly state: unknown; replaceState: (data: unknown, unused: string, url: string) => void };
  readonly storage: Pick<Storage, "getItem" | "setItem" | "removeItem"> | null;
}

/** The `t` value of a fragment such as `#t=abc` or `#x=1&t=abc`, or null. Does not touch the page. */
export function tokenFromHash(hash: string): string | null {
  if (!hash.startsWith("#")) return null;
  const value = new URLSearchParams(hash.slice(1)).get("t");
  return value !== null && TOKEN_RE.test(value) ? value : null;
}

function hasTokenParam(hash: string): boolean {
  return hash.startsWith("#") && new URLSearchParams(hash.slice(1)).has("t");
}

function remember(env: TokenEnv, orderId: string, token: string): void {
  try { env.storage?.setItem(keyFor(orderId), token); } catch { /* storage off: this load still works */ }
}

function recall(env: TokenEnv, orderId: string): string | null {
  try {
    const stored = env.storage?.getItem(keyFor(orderId)) ?? null;
    return stored !== null && TOKEN_RE.test(stored) ? stored : null;
  } catch {
    return null;
  }
}

/**
 * Reads the token for `orderId`: from the fragment first (then saved and stripped), else from sessionStorage.
 * Any `t=` fragment is stripped even when malformed, so nothing token-like lingers in the address bar.
 */
export function takeTrackingToken(env: TokenEnv, orderId: string): string | null {
  const { hash, pathname, search } = env.location;
  const fromHash = tokenFromHash(hash);
  if (hasTokenParam(hash)) env.history.replaceState(env.history.state, "", `${pathname}${search}`);
  if (fromHash) {
    remember(env, orderId, fromHash);
    return fromHash;
  }
  return recall(env, orderId);
}

/** After a 404 the token is dead (wrong, or past the 24 h guest window): drop it so a reload does not retry it. */
export function forgetTrackingToken(env: Pick<TokenEnv, "storage">, orderId: string): void {
  try { env.storage?.removeItem(keyFor(orderId)); } catch { /* nothing to forget */ }
}

/** The live browser environment; sessionStorage can throw when storage is disabled. */
function sessionStore(): Storage | null {
  try {
    return window.sessionStorage;
  } catch {
    return null;
  }
}

export function browserTokenEnv(): TokenEnv {
  return { location: window.location, history: window.history, storage: sessionStore() };
}
