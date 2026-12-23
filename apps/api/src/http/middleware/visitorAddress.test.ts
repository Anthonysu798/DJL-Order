// The website passes its visitor's address on; only the shared secret makes the api believe it (10 §9).
import { Hono } from "hono";
import { describe, expect, it } from "vitest";
import { clientIp, visitorOf } from "../clientIp.ts";
import type { ApiVariables } from "./requestContext.ts";
import { visitorAddress } from "./visitorAddress.ts";

const SECRET = "s".repeat(40);
const seen = async (headers: Record<string, string>, secret: string | null = SECRET) => {
  const app = new Hono<{ Variables: ApiVariables }>().use(visitorAddress(secret)).get("/", (c) => c.json([clientIp(c, "fly-client-ip"), visitorOf(c, "fly-client-ip")]));
  return (await app.request("/", { headers: { "fly-client-ip": "198.51.100.1", ...headers } })).json();
};

describe("visitorAddress", () => {
  it("counts the visitor the web server names, not the web server", async () => {
    expect(await seen({ "x-djl-visitor": "203.0.113.7", "x-djl-edge": SECRET })).toEqual(["203.0.113.7", "203.0.113.7"]);
    expect(await seen({ "x-djl-visitor": "2001:db8:1:2::9", "x-djl-edge": SECRET })).toEqual(["2001:db8:1:2::9", "2001:db8:1:2::/64"]);
  });
  it.each([
    ["no proof", { "x-djl-visitor": "203.0.113.7" }],
    ["a wrong secret", { "x-djl-visitor": "203.0.113.7", "x-djl-edge": "x".repeat(40) }],
    ["something that is no address", { "x-djl-visitor": "203.0.113.7, 10.0.0.1", "x-djl-edge": SECRET }],
  ])("falls back to the platform's address with %s", async (_, headers) => {
    expect(await seen(headers)).toEqual(["198.51.100.1", "198.51.100.1"]);
  });
  it("believes nobody when no secret is set", async () => {
    expect(await seen({ "x-djl-visitor": "203.0.113.7", "x-djl-edge": "" }, null)).toEqual(["198.51.100.1", "198.51.100.1"]);
  });
});
