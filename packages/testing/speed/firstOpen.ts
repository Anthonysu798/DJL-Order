// How long a customer waits on a slow phone when they tap a link from a chat or a text (07 §6). Lighthouse can't ask
// this: a checkout link works once, and the page may load itself again after the key is exchanged, which Lighthouse
// would time from the second load. So this opens fresh links in a slowed browser and counts from the tap.
// Same phone as Lighthouse's default: 150 ms round trips, 1.6 Mbit/s, a processor four times slower.
// CDP: https://chromedevtools.github.io/devtools-protocol/tot/Network/#method-emulateNetworkConditions
import { createServer, request } from "node:http";
import type { AddressInfo } from "node:net";
import type { Browser } from "@playwright/test";

const RTT_MS = 150;
const BYTES_PER_S = (1.6 * 1024 * 1024) / 8;
/** Name lookup, TCP and TLS. The browser's own slowing leaves them out, so they are added to every result. */
const CONNECT_MS = 3 * RTT_MS;

interface Paint { readonly at: number; readonly text: string }

async function openOnce(browser: Browser, url: string): Promise<Paint> {
  const context = await browser.newContext({ viewport: { width: 412, height: 823 }, deviceScaleFactor: 1.75, isMobile: true, hasTouch: true });
  try {
    const page = await context.newPage();
    const cdp = await context.newCDPSession(page);
    await cdp.send("Network.enable");
    await cdp.send("Network.emulateNetworkConditions", { offline: false, latency: RTT_MS, downloadThroughput: BYTES_PER_S, uploadThroughput: BYTES_PER_S });
    await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });
    await page.addInitScript(() => {
      const w = window as unknown as { largest?: { at: number; text: string } };
      const start = Number(sessionStorage.getItem("speed.start") ?? performance.timeOrigin);
      sessionStorage.setItem("speed.start", String(start));
      new PerformanceObserver((list) => {
        for (const e of list.getEntries()) {
          const el = (e as PerformanceEntry & { element?: Element | null }).element;
          w.largest = { at: performance.timeOrigin + e.startTime - start, text: el?.textContent?.slice(0, 60) ?? "" };
        }
      }).observe({ type: "largest-contentful-paint", buffered: true });
    });
    await page.goto(url);
    await page.locator("main h1").first().waitFor({ timeout: 30_000 });
    await page.waitForLoadState("networkidle");
    await page.waitForTimeout(500);
    const seen = await page.evaluate(() => (window as unknown as { largest?: { at: number; text: string } }).largest);
    if (!seen) throw new Error("Nothing was painted");
    return { at: seen.at + CONNECT_MS, text: seen.text };
  } finally {
    await context.close();
  }
}

/** The measured build has its own port, and the API only takes writes from the site's usual address: pass them on as that. */
async function frontDoor(site: string, usual: string): Promise<{ origin: string; close: () => void }> {
  const server = createServer((req, res) => {
    const headers = { ...req.headers, ...(req.headers.origin ? { origin: usual } : {}) };
    const up = request(new URL(req.url ?? "/", site), { method: req.method, headers }, (answer) => {
      res.writeHead(answer.statusCode ?? 502, answer.headers);
      answer.pipe(res);
    });
    up.on("error", () => { res.destroy(); });
    req.pipe(up);
  });
  await new Promise<void>((ready) => { server.listen(0, "127.0.0.1", ready); });
  return { origin: `http://localhost:${(server.address() as AddressInfo).port}`, close: () => { server.closeAllConnections(); server.close(); } };
}

/** The middle of three opens, in milliseconds from the tap. `path` gives the address to open, a new one each time if need be. */
export async function firstOpen(browser: Browser, name: string, site: string, path: () => Promise<string>): Promise<number> {
  const door = await frontDoor(site, "http://localhost:3000");
  try {
    const seen: Paint[] = [];
    for (let i = 0; i < 3; i += 1) seen.push(await openOnce(browser, door.origin + await path()));
    const mid = seen.sort((a, b) => a.at - b.at)[1];
    if (!mid) throw new Error("No measurement");
    console.log(`${name}: ${seen.map((p) => `${Math.round(p.at)} ms`).join(", ")} (largest: "${mid.text}")`);
    return mid.at;
  } finally {
    door.close();
  }
}
