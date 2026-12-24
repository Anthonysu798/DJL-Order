// Locale URL prefixes (07 §8, M8): rewrite, cookie, header-injection and open-redirect edge cases (EC-226…EC-229).
import { NextRequest } from "next/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { config, proxy } from "./proxy.ts";
import { AREA_HEADER } from "./src/features/preferences/areas.ts";
import { LOCALE_COOKIE, LOCALE_HEADER } from "./src/features/preferences/cookieNames.ts";

const req = (path: string, init: { headers?: Record<string, string> } = {}) => new NextRequest(new URL(path, "https://maple.test"), init);
const rewriteOf = (res: Response) => res.headers.get("x-middleware-rewrite");
const forwarded = (res: Response, name: string) => res.headers.get(`x-middleware-request-${name}`);

describe("locale proxy", () => {
  it("EC-226: /zh/c/<id> renders /c/<id> in Simplified Chinese and remembers it", () => {
    const res = proxy(req("/zh/c/abc?x=1"));
    expect(new URL(rewriteOf(res) ?? "").pathname).toBe("/c/abc");
    expect(new URL(rewriteOf(res) ?? "").search).toBe("?x=1");
    expect(forwarded(res, LOCALE_HEADER)).toBe("zh-Hans");
    const cookie = res.cookies.get(LOCALE_COOKIE);
    expect(cookie?.value).toBe("zh-Hans");
    expect(cookie?.httpOnly).toBe(true);
    expect(cookie?.sameSite).toBe("lax");
  });

  it("maps every prefix, case-insensitively, and the bare prefix to /", () => {
    expect(forwarded(proxy(req("/ZH-HANT/o/1")), LOCALE_HEADER)).toBe("zh-Hant");
    expect(forwarded(proxy(req("/fr")), LOCALE_HEADER)).toBe("fr-CA");
    expect(new URL(rewriteOf(proxy(req("/fr"))) ?? "").pathname).toBe("/");
    expect(forwarded(proxy(req("/en/sign-in")), LOCALE_HEADER)).toBe("en-CA");
  });

  it("EC-227: a client-sent locale header is dropped, never trusted", () => {
    const plain = proxy(req("/c/abc", { headers: { [LOCALE_HEADER]: "zh-Hans" } }));
    expect(rewriteOf(plain)).toBeNull();
    expect(forwarded(plain, LOCALE_HEADER)).toBeNull();
    expect(plain.headers.get("x-middleware-override-headers") ?? "").not.toContain(LOCALE_HEADER);
    const spoof = proxy(req("/fr/c/abc", { headers: { [LOCALE_HEADER]: "zh-Hant" } }));
    expect(forwarded(spoof, LOCALE_HEADER)).toBe("fr-CA");
  });

  it("EC-228: '/zh//evil.example' stays on this origin (no protocol-relative rewrite)", () => {
    for (const path of ["/zh//evil.example", "/zh///evil.example/x", "/fr/%2F%2Fevil.example"]) {
      const target = new URL(rewriteOf(proxy(req(path))) ?? "");
      expect(target.origin).toBe("https://maple.test");
      expect(target.pathname.startsWith("//")).toBe(false);
    }
  });

  it("EC-229: unknown or look-alike prefixes are ordinary paths", () => {
    for (const path of ["/de/c/1", "/zhx/c/1", "/fr-fr/c/1", "/zh-tw/c/1", "/zh-cn/c/1", "/en-us/c/1", "/c/zh", "/m/orders"]) {
      const res = proxy(req(path));
      expect(rewriteOf(res)).toBeNull();
      expect(res.cookies.get(LOCALE_COOKIE)).toBeUndefined();
    }
  });

  it("does not rewrite the cookie when it already matches", () => {
    const res = proxy(req("/zh/c/1", { headers: { cookie: `${LOCALE_COOKIE}=zh-Hans` } }));
    expect(res.cookies.get(LOCALE_COOKIE)).toBeUndefined();
  });

  it("matcher skips Next internals, the API and static files", () => {
    const re = new RegExp(`^${config.matcher[0]}$`);
    expect(re.test("/zh/c/1")).toBe(true);
    expect(re.test("/")).toBe(true);
    expect(re.test("/_next/static/x.js")).toBe(false);
    expect(re.test("/v1/carts")).toBe(false);
    expect(re.test("/favicon.ico")).toBe(false);
  });
});

describe("staff console host (09 §1)", () => {
  afterEach(() => { vi.unstubAllEnvs(); });
  const at = (path: string, host: string) => rewriteOf(proxy(req(path, { headers: { host } })));

  it("answers 404 everywhere except on ADMIN_HOST, whatever the spelling or language prefix", () => {
    vi.stubEnv("ADMIN_HOST", "admin.maple.test");
    for (const path of ["/admin", "/admin/stores", "/ADMIN/stores", "/%61dmin/stores", "/zh/admin", "/fr/%61dmin/switches"]) {
      expect(new URL(at(path, "maple.test") ?? "").pathname, path).toBe("/not-here");
    }
    expect(at("/admin/stores", "ADMIN.maple.test")).toBeNull();
    expect(new URL(at("/zh/admin/stores", "admin.maple.test") ?? "").pathname).toBe("/admin/stores");
    expect(at("/administration", "maple.test")).toBeNull();
  });

  it("covers the staff API too, and leaves the rest of the API alone", () => {
    vi.stubEnv("ADMIN_HOST", "admin.maple.test");
    const status = (path: string, host: string) => proxy(req(path, { headers: { host } })).status;
    expect(status("/v1/admin/mfa/verify", "maple.test")).toBe(404);
    expect(status("/V1/admin/me", "maple.test")).toBe(404);
    expect(status("/v1/admin/me", "admin.maple.test")).toBe(200);
    expect(status("/v1/carts", "maple.test")).toBe(200);
  });

  it("without ADMIN_HOST the console is open in development and nowhere else", () => {
    vi.stubEnv("ADMIN_HOST", "");
    vi.stubEnv("NODE_ENV", "development");
    expect(at("/admin", "localhost:3000")).toBeNull();
    vi.stubEnv("NODE_ENV", "production");
    expect(new URL(at("/admin", "maple.test") ?? "").pathname).toBe("/not-here");
  });
});

describe("page policy and area", () => {
  const csp = (res: Response) => res.headers.get("content-security-policy") ?? "";
  const nonceOf = (value: string) => /'nonce-([^']+)'/.exec(value)?.[1];

  it("SEC-072: every page gets a fresh script nonce, the same one Next.js reads, and no inline or eval scripts", () => {
    const [a, b] = [proxy(req("/")), proxy(req("/"))];
    const nonce = nonceOf(csp(a));
    expect(nonce?.length).toBeGreaterThanOrEqual(16);
    expect(nonceOf(csp(b))).not.toBe(nonce);
    expect(forwarded(a, "content-security-policy")).toBe(csp(a));
    const scripts = /script-src [^;]+/.exec(csp(a))?.[0] ?? "";
    expect(scripts).not.toContain("'unsafe-inline'");
    expect(scripts).not.toContain("'unsafe-eval'");
    expect(csp(proxy(req("/zh/c/abc")))).toContain("'nonce-"); // rewritten pages too
  });

  it("names the area from the path, never from the client", () => {
    for (const path of ["/", "/search", "/s/boba", "/c/1", "/o/1", "/help/orders/1", "/account/addresses/new", "/zh/account"]) {
      expect(forwarded(proxy(req(path)), AREA_HEADER), path).toBe("customer");
    }
    for (const path of ["/m", "/admin", "/sign-in", "/accounts", "/searching"]) {
      expect(forwarded(proxy(req(path, { headers: { [AREA_HEADER]: "customer" } })), AREA_HEADER), path).toBe("full");
    }
  });
});

describe("visitor address for the api (10 §9)", () => {
  afterEach(() => { vi.unstubAllEnvs(); });
  const call = (headers: Record<string, string>) => {
    const res = proxy(req("/v1/public/search", { headers }));
    return [forwarded(res, "x-djl-visitor"), forwarded(res, "x-djl-edge")];
  };

  it("passes on the address Vercel saw, with the secret, and never what the visitor wrote", () => {
    vi.stubEnv("VERCEL", "1");
    vi.stubEnv("EDGE_PROXY_SECRET", "s".repeat(40));
    expect(call({ "x-vercel-forwarded-for": "203.0.113.7", "x-djl-visitor": "10.0.0.1", "x-djl-edge": "guess" })).toEqual(["203.0.113.7", "s".repeat(40)]);
    expect(call({ "x-djl-visitor": "10.0.0.1", "x-djl-edge": "guess" })).toEqual([null, null]);
  });

  it("says nothing off Vercel, where anyone could have written the header", () => {
    vi.stubEnv("VERCEL", "");
    vi.stubEnv("EDGE_PROXY_SECRET", "s".repeat(40));
    expect(call({ "x-vercel-forwarded-for": "203.0.113.7" })).toEqual([null, null]);
  });

  it("runs for every call to the api", () => {
    expect(config.matcher).toContain("/v1/:path*");
  });
});
