import { Hono } from "hono";
import { describe, expect, it } from "vitest";
import { securityHeaders } from "./securityHeaders.ts";

const app = new Hono();
app.use("*", securityHeaders(true));
app.get("/json", (c) => c.json({}));
app.get("/photo", (c) => c.body("x", 200, { "Content-Security-Policy": "default-src 'none'; sandbox", "Cross-Origin-Resource-Policy": "same-origin", "Cache-Control": "private, no-store" }));

describe("security headers", () => {
  it("every answer has them, and a route's stricter ones stay (SEC-073)", async () => {
    const json = (await app.request("/json")).headers;
    expect(json.get("Content-Security-Policy")).toBe("default-src 'none'; frame-ancestors 'none'");
    expect(json.get("Cross-Origin-Resource-Policy")).toBe("same-site");
    expect(json.get("Cache-Control")).toBe("no-store");
    expect(json.get("Strict-Transport-Security")).toContain("max-age");
    const photo = (await app.request("/photo")).headers;
    expect(photo.get("Content-Security-Policy")).toContain("sandbox");
    expect(photo.get("Cross-Origin-Resource-Policy")).toBe("same-origin");
    expect(photo.get("X-Content-Type-Options")).toBe("nosniff");
  });
});
