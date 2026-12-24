// The link's key: read from the fragment, which browsers send to nobody (AGENTS §5), and taken out of the address once it
// was used, so a screenshot or a shared address doesn't pass it on.
const KEY = /^[A-Za-z0-9_-]{43}$/;

export function keyFromHash(hash: string): string | null {
  const key = new URLSearchParams(hash.replace(/^#/, "")).get("k");
  return key && KEY.test(key) ? key : null;
}

export function dropKeyFromAddress(): void {
  if (window.location.hash) window.history.replaceState(window.history.state, "", `${window.location.pathname}${window.location.search}`);
}
