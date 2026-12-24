// Error mapping for the Square client (02 §10.7, AGENTS §5 unknown outcomes).
import { describe, expect, it } from "vitest";
import { PosAdapterError } from "../posAdapterError.ts";
import { createSquareHttp, SQUARE_VERSION } from "./squareHttp.ts";
import type { FetchLike } from "./squareHttp.ts";

const TOKEN = "test-access-token";
const json = (status: number, body: unknown, headers: Record<string, string> = {}) => new Response(JSON.stringify(body), { status, headers });

async function caught(p: Promise<unknown>): Promise<PosAdapterError> {
  try {
    await p;
  } catch (err) {
    if (err instanceof PosAdapterError) return err;
    throw err;
  }
  throw new Error("expected a PosAdapterError");
}

describe("createSquareHttp", () => {
  it("sends bearer token, Square-Version and JSON to the sandbox base URL", async () => {
    const seen: Array<{ url: string; init: RequestInit }> = [];
    const fetch: FetchLike = async (url, init) => { seen.push({ url, init }); return json(200, { ok: true }); };
    const http = createSquareHttp({ environment: "sandbox", fetch });
    await http.request(TOKEN, { method: "POST", path: "/v2/orders", body: { a: 1 }, mutating: true });
    const headers = seen[0]?.init.headers as Record<string, string>;
    expect(seen[0]?.url).toBe("https://connect.squareupsandbox.com/v2/orders");
    expect(headers.authorization).toBe(`Bearer ${TOKEN}`);
    expect(headers["square-version"]).toBe(SQUARE_VERSION);
    expect(seen[0]?.init.body).toBe('{"a":1}');
  });

  it("uses the production base URL and encodes query parameters", async () => {
    let url = "";
    const http = createSquareHttp({ environment: "production", fetch: async (u) => { url = u; return json(200, {}); } });
    await http.request(TOKEN, { method: "GET", path: "/v2/catalog/list", query: { types: "ITEM,TAX", cursor: "a b" }, mutating: false });
    expect(url).toBe("https://connect.squareup.com/v2/catalog/list?types=ITEM%2CTAX&cursor=a+b");
  });

  it("SEC-041: never sends the token to another host", async () => {
    let calls = 0;
    const http = createSquareHttp({ environment: "sandbox", fetch: async () => { calls += 1; return json(200, {}); } });
    for (const path of ["https://evil.example/v2/orders", "//evil.example/v2/orders"]) {
      expect((await caught(http.request(TOKEN, { method: "GET", path, mutating: false }))).kind).toBe("REJECTED");
    }
    expect(calls).toBe(0);
  });

  it("5xx after a mutating send → UNAVAILABLE with outcomeUnknown; read-only 5xx is not unknown", async () => {
    const http = createSquareHttp({ environment: "sandbox", fetch: async () => json(503, { errors: [{ code: "SERVICE_UNAVAILABLE", detail: "Maria Lee" }] }) });
    const write = await caught(http.request(TOKEN, { method: "POST", path: "/v2/orders", mutating: true }));
    expect(write).toMatchObject({ kind: "UNAVAILABLE", outcomeUnknown: true, httpStatus: 503, providerCodes: ["SERVICE_UNAVAILABLE"], retryable: true });
    expect(write.message).not.toContain("Maria"); // provider detail never copied into errors
    const read = await caught(http.request(TOKEN, { method: "POST", path: "/v2/orders/search", mutating: false }));
    expect(read.outcomeUnknown).toBe(false);
  });

  it("abort after the timeout → TIMEOUT with outcomeUnknown for writes", async () => {
    const hang: FetchLike = (_url, init) => new Promise((_resolve, reject) => {
      init.signal?.addEventListener("abort", () => reject(new DOMException("aborted", "AbortError")));
    });
    const http = createSquareHttp({ environment: "sandbox", fetch: hang, timeoutMs: 20 });
    const err = await caught(http.request(TOKEN, { method: "POST", path: "/v2/orders", mutating: true }));
    expect(err).toMatchObject({ kind: "TIMEOUT", outcomeUnknown: true });
  });

  it("network failure → UNAVAILABLE (unknown for writes)", async () => {
    const http = createSquareHttp({ environment: "sandbox", fetch: async () => { throw new TypeError("fetch failed"); } });
    expect(await caught(http.request(TOKEN, { method: "POST", path: "/v2/orders", mutating: true }))).toMatchObject({ kind: "UNAVAILABLE", outcomeUnknown: true });
  });

  it("429 → RATE_LIMITED with Retry-After in ms; never unknown", async () => {
    const http = createSquareHttp({ environment: "sandbox", fetch: async () => json(429, { errors: [{ code: "RATE_LIMITED" }] }, { "retry-after": "7" }) });
    expect(await caught(http.request(TOKEN, { method: "POST", path: "/v2/orders", mutating: true }))).toMatchObject({ kind: "RATE_LIMITED", retryAfterMs: 7000, outcomeUnknown: false });
  });

  it("401/403 → UNAUTHORIZED, other 4xx → REJECTED (definite, not retryable)", async () => {
    const unauthorized = createSquareHttp({ environment: "sandbox", fetch: async () => json(401, { errors: [{ code: "UNAUTHORIZED" }] }) });
    expect(await caught(unauthorized.request(TOKEN, { method: "GET", path: "/v2/catalog/list", mutating: false }))).toMatchObject({ kind: "UNAUTHORIZED" });
    const rejected = createSquareHttp({ environment: "sandbox", fetch: async () => json(400, { errors: [{ code: "INVALID_VALUE" }] }) });
    const err = await caught(rejected.request(TOKEN, { method: "POST", path: "/v2/orders", mutating: true }));
    expect(err).toMatchObject({ kind: "REJECTED", outcomeUnknown: false, retryable: false, providerCodes: ["INVALID_VALUE"] });
  });

  it("never puts the token in error messages", async () => {
    const http = createSquareHttp({ environment: "sandbox", fetch: async () => json(500, {}) });
    const err = await caught(http.request(TOKEN, { method: "POST", path: "/v2/orders", mutating: true }));
    expect(JSON.stringify({ ...err, message: err.message })).not.toContain(TOKEN);
  });

  it("unreadable 2xx body on a write → UNAVAILABLE outcomeUnknown", async () => {
    const http = createSquareHttp({ environment: "sandbox", fetch: async () => new Response("<html>", { status: 200 }) });
    expect(await caught(http.request(TOKEN, { method: "POST", path: "/v2/orders", mutating: true }))).toMatchObject({ kind: "UNAVAILABLE", outcomeUnknown: true });
  });

  it("follows no redirect, which would carry the token away", async () => {
    let redirect: RequestInit["redirect"];
    const http = createSquareHttp({ environment: "sandbox", fetch: async (_u, init) => { redirect = init.redirect; throw new TypeError("redirect"); } });
    expect(await caught(http.request(TOKEN, { method: "POST", path: "/v2/orders", body: {}, mutating: true }))).toMatchObject({ kind: "UNAVAILABLE", outcomeUnknown: true });
    expect(redirect).toBe("error");
  });

  it("stops reading an answer that doesn't end; a write may still have worked", async () => {
    let sent = 0;
    const endless = () => new Response(new ReadableStream({ pull(c) { sent += 1024; c.enqueue(new Uint8Array(1024)); } }), { status: 200 });
    const http = createSquareHttp({ environment: "sandbox", maxBytes: 10_000, fetch: async () => endless() });
    expect(await caught(http.request(TOKEN, { method: "GET", path: "/v2/catalog/list", mutating: false }))).toMatchObject({ kind: "UNAVAILABLE", outcomeUnknown: false });
    expect(await caught(http.request(TOKEN, { method: "POST", path: "/v2/orders", body: {}, mutating: true }))).toMatchObject({ outcomeUnknown: true });
    expect(sent).toBeLessThan(40_000);
  });
});
