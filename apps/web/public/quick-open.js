/* global URLSearchParams, location, document, sessionStorage, window, fetch, crypto */
// A checkout or tracking link carries its secret in the address fragment, which never reaches a server (AGENTS §5), so
// the first answer can only be an empty page. These few lines run before the page's real script (about 200 KB) has
// arrived: they turn the secret into a cookie for this page's own path and load the page again, now with its words in it
// (07 §6). The fragment is gone from the address after that. If anything is off they do nothing and React opens the page.
// features/quick-open puts this on the page; the names here are the ones it, checkoutModel.ts and trackingToken.ts use.
(function quickOpen() {
  const page = /\/(c|o)\/([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})$/i.exec(location.pathname);
  if (!page) return;
  const id = page[2].toLowerCase();
  const secret = (name) => new URLSearchParams(location.hash.slice(1)).get(name);

  const keeps = (cookie) => document.cookie.split("; ").includes(cookie);

  // Exchanges the one-time key exactly as features/checkout does; `mapleOpening` makes React wait for the answer. The new
  // address has no language prefix: the cookie is for /c/{id}, and proxy.ts has just remembered the language.
  function checkout() {
    const key = secret("k");
    if (!key || !/^[A-Za-z0-9_-]{43}$/.test(key)) return;
    // The real cookie can't be read from here. A browser that keeps none must not spend the key on a page it can't come back to.
    document.cookie = `maple_try=1;path=${location.pathname};max-age=5;samesite=lax`;
    if (!keeps("maple_try=1")) return;
    const csrf = /(?:^|; )__Host-maple_csrf=([^;]*)/.exec(document.cookie);
    window.mapleOpening = fetch(`/v1/checkouts/${id}/session`, {
      method: "POST", credentials: "same-origin", body: JSON.stringify({ key }),
      headers: { Accept: "application/json", "Content-Type": "application/json", "Idempotency-Key": crypto.randomUUID(), "X-CSRF-Token": csrf ? decodeURIComponent(csrf[1]) : "" },
    }).then((r) => {
      if (!r.ok) return undefined;
      location.replace(`/c/${id}`);
      return new Promise(() => undefined);
    }).catch(() => undefined);
  }

  // The token stays in the tab's sessionStorage, as React keeps it; the cookie only has to outlive one reload. Goes ahead
  // only if the browser kept both: without them the reload would lose the order, or come back here for ever.
  function tracking() {
    const kept = `maple.track.${id}`;
    const token = secret("t") || sessionStorage.getItem(kept);
    if (!token || !/^[A-Za-z0-9._-]{16,100}$/.test(token)) return;
    sessionStorage.setItem(kept, token);
    const cookie = `maple_trk_${id.replaceAll("-", "")}=${token}`;
    document.cookie = `${cookie};path=${location.pathname};max-age=60;samesite=strict${location.protocol === "https:" ? ";secure" : ""}`;
    if (sessionStorage.getItem(kept) !== token || !keeps(cookie)) return;
    window.mapleOpening = new Promise(() => undefined);
    location.replace(location.pathname);
  }

  try {
    if (page[1].toLowerCase() === "c") checkout();
    else tracking();
  } catch { /* storage or cookies are off, or an old browser: React opens the page */ }
})();
