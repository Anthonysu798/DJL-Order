// Limits per visitor count a whole IPv6 home network as one (security review 2026-12-22).
import { Hono } from "hono";
import { describe, expect, it } from "vitest";
import { clientIp, visitorOf } from "./clientIp.ts";

const seen = async (ip: string | null, header: string | null = "fly-client-ip") => {
  const app = new Hono().get("/", (c) => c.json(visitorOf(c, header)));
  return (await app.request("/", ip === null ? {} : { headers: { "Fly-Client-IP": ip } })).json();
};

describe("visitorOf", () => {
  it.each([
    ["203.0.113.7", "203.0.113.7"], ["2001:DB8:1:2:aaaa::1", "2001:db8:1:2::/64"], ["2001:db8:1:2:ffff:ffff:ffff:ffff", "2001:db8:1:2::/64"],
    ["2001:db8::1", "2001:db8:0:0::/64"], ["2001:db8:0001:3::9", "2001:db8:1:3::/64"], ["::1", "0:0:0:0::/64"], ["1:2::4:5:6:7:8", "1:2:0:4::/64"],
    ["::ffff:203.0.113.7", "::ffff:cb00:7107"],
  ])("%s counts as %s", async (ip, visitor) => { expect(await seen(ip)).toBe(visitor); });
  it("counts nobody without the edge's header, or when it holds no address", async () => {
    expect(await seen("203.0.113.7", null)).toBeNull();
    expect(await seen(null)).toBeNull();
    expect(await seen("203.0.113.7, 10.0.0.1")).toBeNull();
  });
});

describe("clientIp", () => {
  const read = async (ip: string) => {
    const app = new Hono().get("/", (c) => c.json(clientIp(c, "fly-client-ip")));
    return (await app.request("/", { headers: { "Fly-Client-IP": ip } })).json();
  };
  it("drops an IPv6 zone, which the audit log's inet column would refuse", async () => {
    expect(await read("fe80::1%en0")).toBe("fe80::1");
    expect(await read("203.0.113.7")).toBe("203.0.113.7");
    expect(await read("%en0")).toBeNull();
  });
});
