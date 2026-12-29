import { memoryLogger } from "@maple/observability";
import { describe, expect, it } from "vitest";
import { loadConfig } from "../config.ts";
import { buildApp, MAX_BODY_BYTES } from "./app.ts";
import { CSRF_COOKIE, SESSION_COOKIE } from "./middleware/index.ts";

const ORIGIN = "http://localhost:3000";
function setup(ready = true) {
  const logger = memoryLogger("api");
  const app = buildApp({ config: loadConfig({ MAPLE_ENV: "local" }), logger, ready: async () => ready });
  // Probe route to exercise CSRF + body limits like a real write endpoint.
  app.post("/v1/probe", (c) => c.json({ request_id: c.get("requestId"), data: { ok: true } }));
  return { app, logger };
}

describe("api edge", () => {
  it("health and readiness", async () => {
    const { app } = setup(false);
    expect(await (await app.request("/healthz")).json()).toEqual({ ok: true, version: "0000000" });
    expect((await app.request("/readyz")).status).toBe(503);
  });

  it("unknown routes return the NOT_FOUND envelope with a server-made request id", async () => {
    const res = await setup().app.request("/v1/nope", { headers: { "X-Request-Id": "spoofed" } });
    const body = (await res.json()) as { request_id: string; error: { code: string } };
    expect(res.status).toBe(404);
    expect(body.error.code).toBe("NOT_FOUND");
    expect(body.request_id).toMatch(/^req_[0-9a-f]{32}$/);
    expect(res.headers.get("x-request-id")).toBe(body.request_id);
  });

  it("security headers on every response", async () => {
    const res = await setup().app.request("/healthz");
    expect(res.headers.get("x-content-type-options")).toBe("nosniff");
    expect(res.headers.get("content-security-policy")).toContain("frame-ancestors 'none'");
    expect(res.headers.get("cache-control")).toBe("no-store");
  });

  it("CSRF: session-cookie writes need the matching token and an allowed origin", async () => {
    const { app } = setup();
    const token = "t".repeat(40);
    const cookie = `${SESSION_COOKIE}=s; ${CSRF_COOKIE}=${token}`;
    const post = (headers: Record<string, string>) => app.request("/v1/probe", { method: "POST", headers: { "content-type": "application/json", ...headers }, body: "{}" });
    expect((await post({ cookie, origin: ORIGIN, "x-csrf-token": token })).status).toBe(200);
    expect((await post({ cookie, origin: ORIGIN, "x-csrf-token": "x".repeat(40) })).status).toBe(403);
    expect((await post({ cookie, origin: "https://evil.example", "x-csrf-token": token })).status).toBe(403);
    expect((await post({ cookie, "x-csrf-token": token })).status).toBe(403);
    expect((await post({})).status).toBe(200); // no session cookie → not a CSRF target (bearer / webhook)
  });

  it("rejects bodies over the cap with PAYLOAD_TOO_LARGE", async () => {
    const res = await setup().app.request("/v1/probe", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ x: "a".repeat(MAX_BODY_BYTES) }) });
    expect(res.status).toBe(413);
    expect(((await res.json()) as { error: { code: string } }).error.code).toBe("PAYLOAD_TOO_LARGE");
  });

  it("unexpected errors become INTERNAL without internals, and the log line is redacted", async () => {
    const { app, logger } = setup();
    app.get("/v1/boom", () => { throw new Error("db said no for jane@example.com"); });
    const res = await app.request("/v1/boom");
    const body = (await res.json()) as { error: { code: string; message: string } };
    expect(res.status).toBe(500);
    expect(body.error).toMatchObject({ code: "INTERNAL", retryable: true });
    expect(JSON.stringify(body)).not.toContain("db said no");
    expect(JSON.stringify(logger.lines)).not.toContain("jane@example.com");
  });

  it("serves the OpenAPI document", async () => {
    const doc = (await (await setup().app.request("/v1/openapi.json")).json()) as { openapi: string; paths: Record<string, unknown> };
    expect(doc.openapi).toBe("3.1.0");
    expect(Object.keys(doc.paths)).toEqual(expect.arrayContaining(["/healthz", "/readyz"]));
  });
});
