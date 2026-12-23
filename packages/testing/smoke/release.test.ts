// pnpm smoke: is this deployment up, and does it behave? Reads only: no cart, no order, no money, so it is safe on
// production (specs/13 §5.2 step 4, §5.3). It never runs with the other tests: it needs a running system.
//   SMOKE_WEB=https://… SMOKE_API=https://… SMOKE_MCP=https://…/mcp SMOKE_SHA=$(git rev-parse HEAD) pnpm smoke
import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const need = (name: string): URL => {
  const raw = process.env[name];
  if (!raw) throw new Error(`Set ${name} to the address to check`);
  return new URL(raw);
};
const WEB = need("SMOKE_WEB");
const API = need("SMOKE_API");
const MCP = need("SMOKE_MCP");
const LOCAL = ["localhost", "127.0.0.1"].includes(MCP.hostname);
const SHA = process.env.SMOKE_SHA?.slice(0, 7);
const PLACE = process.env.SMOKE_PLACE ?? "Toronto";

const get = (base: URL, path: string, init?: RequestInit) => fetch(new URL(path, base), { redirect: "manual", signal: AbortSignal.timeout(10_000), ...init });

describe("servers", () => {
  it.each([["api", API], ["mcp", MCP]] as const)("%s is up, on the released version, with an up-to-date database", async (_name, base) => {
    const up = await get(base, "/healthz");
    expect(up.status).toBe(200);
    if (SHA) expect(((await up.json()) as { version: string }).version).toBe(SHA);
    expect((await get(base, "/readyz")).status).toBe(200);
  });

  it("only https is served in public", () => { if (!LOCAL) expect([WEB.protocol, API.protocol, MCP.protocol]).toEqual(["https:", "https:", "https:"]); });

  it("test-only doors are closed", async () => {
    if (LOCAL) return;
    expect((await get(API, "/v1/dev/mock-payments/confirm", { method: "POST", headers: { origin: WEB.origin, "content-type": "application/json" }, body: "{}" })).status).toBe(404);
  });
});

describe("website", () => {
  it("opens, with its security rules", async () => {
    const home = await get(WEB, "/");
    expect(home.status).toBe(200);
    expect(home.headers.get("content-security-policy")).toContain("nonce-");
    expect(home.headers.get("x-content-type-options")).toBe("nosniff");
    if (!LOCAL) expect(home.headers.get("strict-transport-security")).toContain("max-age=");
    expect(await home.text()).toContain("DJL Order");
  });

  it("reaches the api through its own address", async () => { expect((await get(WEB, "/v1/openapi.json")).status).toBe((await get(API, "/v1/openapi.json")).status); });
});

describe("assistants", () => {
  const client = new Client({ name: "djl-order-smoke", version: "1.0.0" });
  beforeAll(async () => { await client.connect(new StreamableHTTPClientTransport(MCP)); });
  afterAll(async () => { await client.close(); });

  it("the sign-in documents name this server", async () => {
    const doc = await get(MCP, `/.well-known/oauth-protected-resource${MCP.pathname}`);
    expect(doc.status).toBe(200);
    const meta = (await doc.json()) as { resource: string; authorization_servers: string[] };
    expect(meta.resource).toBe(MCP.href);
    if (!LOCAL) expect(meta.authorization_servers.every((s) => s.startsWith("https://"))).toBe(true);
  });

  it("offers the 15 tools", async () => {
    const names = (await client.listTools()).tools.map((t) => t.name);
    expect(names).toHaveLength(15);
    expect(names).toEqual(expect.arrayContaining(["search_restaurants", "get_restaurant_menu", "update_cart", "quote_order", "create_checkout_link", "get_order_status"]));
  });

  it("searches, and opens a menu when a restaurant is open", async () => {
    const found = await client.callTool({ name: "search_restaurants", arguments: { place: PLACE } });
    expect(found.isError ?? false).toBe(false);
    const data = found.structuredContent as { results: { store_slug: string }[]; empty_reason?: string };
    const first = data.results[0];
    if (!first) { expect(data.empty_reason).toBe("ALL_CLOSED"); return; } // at night there is nothing to open
    const menu = await client.callTool({ name: "get_restaurant_menu", arguments: { store_slug: first.store_slug } });
    expect(menu.isError ?? false).toBe(false);
    expect((menu.structuredContent as { categories: unknown[] }).categories.length).toBeGreaterThan(0);
  });
});
