/* global caches, fetch, self, Response, URL */
// DJL Order's service worker (07 §7). Two jobs: when a page can't be reached, show the "You're offline" page in the
// person's language; and show the order updates someone turned on for this device. It never stores API answers, checkout, tracking or any other page, so nothing personal stays on
// the device. Scripts, styles and fonts already have year-long browser caching.
const CACHE = "maple-offline-v1";
const PAGE = "/offline";

async function keep(lang) {
  const cache = await caches.open(CACHE);
  const key = `${PAGE}?lang=${encodeURIComponent(lang)}`;
  if (await cache.match(key)) return;
  const res = await fetch(PAGE, { cache: "no-store" });
  if (!res.ok || res.redirected) return;
  for (const old of await cache.keys()) await cache.delete(old);
  await cache.put(key, res);
}

self.addEventListener("install", (event) => {
  event.waitUntil(keep("first").then(() => self.skipWaiting()));
});

self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    for (const name of await caches.keys()) if (name !== CACHE) await caches.delete(name);
    await self.clients.claim();
  })());
});

// Each page says which language it is in; a new one replaces the stored page.
self.addEventListener("message", (event) => {
  if (event.origin !== self.location.origin) return; // only our own pages
  const lang = event.data && event.data.type === "language" ? event.data.lang : null;
  if (typeof lang === "string" && /^[A-Za-z-]{2,12}$/.test(lang)) event.waitUntil(keep(lang).catch(() => undefined));
});

self.addEventListener("fetch", (event) => {
  if (event.request.mode !== "navigate" || event.request.method !== "GET") return;
  event.respondWith(fetch(event.request).catch(async () => {
    const cache = await caches.open(CACHE);
    const [key] = await cache.keys();
    return (key && (await cache.match(key))) || Response.error();
  }));
});

// Order updates (07 §7). Only DJL Order can send these (the browser checks our key) and only this browser can read them. The
// address is still checked: whatever arrives, a tap opens an order page of this site and nothing else.
const ORDER_PAGE = /^\/o\/[0-9a-f-]{36}(#t=[A-Za-z0-9._-]{16,100})?$/;

function readUpdate(event) {
  try {
    const d = event.data.json();
    const ok = [d.title, d.body, d.tag].every((v) => typeof v === "string" && v.length > 0 && v.length <= 300);
    return ok && typeof d.url === "string" && ORDER_PAGE.test(d.url) ? d : null;
  } catch {
    return null;
  }
}

self.addEventListener("push", (event) => {
  const update = readUpdate(event);
  // Browsers expect every push to show something; one we can't read says only the name.
  event.waitUntil(update
    ? self.registration.showNotification(update.title, { body: update.body, tag: update.tag, renotify: true, icon: "/icons/icon-192.png", data: { url: update.url } })
    : self.registration.showNotification("DJL Order", { tag: "maple" }));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = event.notification.data && event.notification.data.url;
  event.waitUntil((async () => {
    if (typeof url !== "string" || !ORDER_PAGE.test(url)) return self.clients.openWindow("/");
    const path = new URL(url, self.location.origin).pathname;
    const open = (await self.clients.matchAll({ type: "window", includeUncontrolled: true })).find((c) => new URL(c.url).pathname === path);
    return open ? open.focus() : self.clients.openWindow(url);
  })());
});
