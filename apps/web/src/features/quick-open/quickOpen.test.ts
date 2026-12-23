// public/quick-open.js runs as the browser would run it, against a stand-in page.
import { pathToFileURL } from "node:url";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";

const ID = "01a29c49-fed0-7430-8654-1fa465c53f80";
const KEY = "k".repeat(43);
const TOKEN = "01a29c49fed07430.abc_DEF-123"; // gitleaks:allow (made-up test value)
const COOKIE = "maple_trk_01a29c49fed0743086541fa465c53f80";
const SCRIPT = pathToFileURL(join(import.meta.dirname, "../../../public/quick-open.js")).href;
let turn = 0;
afterEach(() => { vi.unstubAllGlobals(); });
const settle = () => new Promise((r) => { setTimeout(r, 0); });

function browser(o: { hash?: string; path?: string; ok?: boolean; cookies?: boolean; storage?: boolean; stored?: string; csrf?: string } = {}) {
  const jar = o.csrf ? [`__Host-maple_csrf=${o.csrf}`] : [];
  const set: string[] = [];
  const kept = new Map<string, string>(o.stored ? [[`maple.track.${ID}`, o.stored]] : []);
  const window: { mapleOpening?: Promise<void> } = {};
  const location = { hash: o.hash ?? "", pathname: o.path ?? `/c/${ID}`, protocol: "https:", replace: vi.fn() };
  const document = {
    get cookie() { return jar.join("; "); },
    set cookie(v: string) { set.push(v); if (o.cookies !== false) jar.push(v.split(";")[0] ?? ""); },
  };
  const sessionStorage = {
    getItem: (k: string) => kept.get(k) ?? null,
    setItem: (k: string, v: string) => { if (o.storage === false) throw new Error("storage is off"); kept.set(k, v); },
  };
  const fetch = vi.fn<(url: string, init: { headers: Record<string, string>; body: string }) => Promise<{ ok: boolean }>>(() => Promise.resolve({ ok: o.ok ?? true }));
  const run = async () => {
    for (const [name, value] of Object.entries({ window, location, document, sessionStorage, fetch })) vi.stubGlobal(name, value);
    turn += 1;
    await import(/* @vite-ignore */ `${SCRIPT}?run=${turn}`); // a new address runs the file again
  };
  return { run, window, location, fetch, set, kept };
}

describe("checkout link", () => {
  it("exchanges the key, then loads the page again without it", async () => {
    const b = browser({ hash: `#k=${KEY}`, path: `/zh/c/${ID}`, csrf: "abc%3D" });
    await b.run();
    await settle();
    const [url, init] = b.fetch.mock.calls[0] ?? [];
    expect(url).toBe(`/v1/checkouts/${ID}/session`);
    expect(JSON.parse(init?.body ?? "{}")).toEqual({ key: KEY });
    expect(init?.headers["X-CSRF-Token"]).toBe("abc=");
    expect(init?.headers["Idempotency-Key"]).toMatch(/^[0-9a-f-]{36}$/);
    expect(b.location.replace.mock.calls).toEqual([[`/c/${ID}`]]);
  });
  it("leaves a refused key to the page itself", async () => {
    const b = browser({ hash: `#k=${KEY}`, ok: false });
    await b.run();
    await expect(b.window.mapleOpening).resolves.toBeUndefined();
    expect(b.location.replace).not.toHaveBeenCalled();
  });
  it("does not spend the key when the browser keeps no cookies", async () => {
    const b = browser({ hash: `#k=${KEY}`, cookies: false });
    await b.run();
    expect(b.fetch).not.toHaveBeenCalled();
    expect(b.window.mapleOpening).toBeUndefined();
  });
  it("does nothing without a well-formed key", async () => {
    for (const hash of ["", "#k=", "#k=short", `#k=${KEY}<`, `#t=${TOKEN}`]) {
      const b = browser({ hash });
      await b.run();
      expect(b.fetch).not.toHaveBeenCalled();
      expect(b.window.mapleOpening).toBeUndefined();
    }
  });
});

describe("tracking link", () => {
  const path = `/fr/o/${ID}`;
  it("keeps the token for the tab, hands it over for a minute on this page's path only, and loads the page again", async () => {
    const b = browser({ hash: `#t=${TOKEN}`, path });
    await b.run();
    expect(b.kept.get(`maple.track.${ID}`)).toBe(TOKEN);
    expect(b.set).toEqual([`${COOKIE}=${TOKEN};path=${path};max-age=60;samesite=strict;secure`]);
    expect(b.location.replace.mock.calls).toEqual([[path]]);
    expect(b.window.mapleOpening).toBeInstanceOf(Promise);
  });
  it("a plain reload uses the token the tab kept", async () => {
    const b = browser({ path, stored: TOKEN });
    await b.run();
    expect(b.location.replace).toHaveBeenCalledOnce();
  });
  it("never reloads when the browser keeps no cookies or no storage, or the token is malformed", async () => {
    for (const o of [{ cookies: false }, { storage: false }, { hash: "#t=a;path=/" }, { hash: "" }]) {
      const b = browser({ hash: `#t=${TOKEN}`, path, ...o });
      await b.run();
      expect(b.location.replace).not.toHaveBeenCalled();
      expect(b.window.mapleOpening).toBeUndefined();
    }
  });
});

it("does nothing on any other page", async () => {
  for (const path of ["/", `/o/${ID}/receipt`, "/c/not-an-id", `/help/orders/${ID}`]) {
    const b = browser({ hash: `#k=${KEY}&t=${TOKEN}`, path });
    await b.run();
    expect([b.fetch.mock.calls.length, b.set.length, b.location.replace.mock.calls.length], path).toEqual([0, 0, 0]);
  }
});
