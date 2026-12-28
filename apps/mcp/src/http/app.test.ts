// W0.4/W1.4 in-process: an MCP client connects (2025 and 2026 protocol eras) and lists the registered tools.
import { describe, expect, it } from "vitest";
import * as z from "zod/v4";
import { SERVER_INSTRUCTIONS } from "../instructions.ts";
import { defineTool, TOOLS } from "../tools/index.ts";
import { loadWidgets, WIDGET_MIME } from "../widgets/index.ts";
import { MCP_URL, makeHarness, stubServices } from "./testHarness.ts";

const post = (body: string, headers: Record<string, string> = {}) =>
  new Request(MCP_URL, {
    method: "POST", body,
    headers: { "content-type": "application/json", accept: "application/json, text/event-stream", ...headers },
  });

const whoami = defineTool({
  name: "test_whoami", title: "Who am I", description: "Test tool that reports the caller kind only.",
  input: z.strictObject({}), output: z.strictObject({ kind: z.string() }),
  annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  access: "public",
  handler: async (_input, ctx) => ({ ok: true, data: { kind: ctx.caller.kind }, text: ctx.caller.kind }),
});
const myOrders = defineTool({
  name: "test_my_orders", title: "My orders", description: "Test tool that needs the orders:read scope.",
  input: z.strictObject({}), output: z.strictObject({ count: z.number() }),
  annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  access: "orders:read",
  handler: async () => ({ ok: true, data: { count: 0 }, text: "0 orders" }),
});

describe("MCP server skeleton", () => {
  it.each(["legacy", "auto"] as const)("connects in %s mode and lists every registered tool", async (mode) => {
    const { connect } = await makeHarness();
    const client = await connect(mode);
    const listed = (await client.listTools()).tools;
    expect(listed.map((t) => t.name).sort()).toEqual(TOOLS.map((t) => t.name).sort());
    expect(listed.every((t) => t.outputSchema !== undefined && t.annotations?.readOnlyHint !== undefined)).toBe(true);
    expect(client.getServerVersion()?.name).toBe("djl-order");
    await client.close();
  });

  it("descriptor snapshot (RT-105: tool descriptions change only on purpose)", () => {
    const descriptors = TOOLS.map((t) => ({ name: t.name, title: t.title, description: t.description, annotations: t.annotations, access: t.access }));
    expect(descriptors).toMatchSnapshot();
  });

  it("hosts are told answers may gain fields, so chats opened before an update keep working; ours stay strict", async () => {
    const { connect } = await makeHarness();
    const client = await connect("auto");
    const { tools } = await client.listTools();
    for (const tool of tools) {
      expect(JSON.stringify(tool.outputSchema), tool.name).not.toContain('"additionalProperties":false');
      expect(tool.inputSchema, tool.name).toMatchObject({ additionalProperties: false });
    }
    for (const tool of TOOLS) expect(tool.output.safeParse({ __unknown: 1 }).error?.issues.some((i) => i.code === "unrecognized_keys"), tool.name).toBe(true);
    await client.close();
  });

  it("instructions stay within 1,500 characters", () => {
    expect(SERVER_INSTRUCTIONS.length).toBeLessThanOrEqual(1_500);
  });

  it("serves health, readiness and protected-resource metadata", async () => {
    const { send, config } = await makeHarness();
    expect((await send(new Request("http://localhost:4100/healthz"))).status).toBe(200);
    const meta = (await (await send(new Request("http://localhost:4100/.well-known/oauth-protected-resource/mcp"))).json()) as { scopes_supported: string[] };
    expect(meta).toMatchObject({ resource: config.publicUrl.href, authorization_servers: [expect.stringContaining("localhost:4300")] });
    expect(meta.scopes_supported).toContain("orders:write");
    const notReady = await makeHarness({ ready: false });
    expect((await notReady.send(new Request("http://localhost:4100/readyz"))).status).toBe(503);
  });

  it("leaves describing the sign-in service to the service itself (RFC 8414 §3.3)", async () => {
    const { send } = await makeHarness();
    for (const path of ["oauth-authorization-server", "openid-configuration"]) expect((await send(new Request(`http://localhost:4100/.well-known/${path}`))).status, path).toBe(404);
  });

  it("without a sign-in service: guests are welcome, no token is good, and nothing points at one", async () => {
    const h = await makeHarness({ tools: [whoami], oauth: null });
    expect((await (await h.connect("legacy")).callTool({ name: "test_whoami", arguments: {} })).structuredContent).toEqual({ kind: "anonymous" });
    const refused = await h.send(post("{}", { authorization: `Bearer ${await h.sign()}` }));
    expect(refused.status).toBe(401);
    expect(refused.headers.get("www-authenticate")).not.toContain("resource_metadata");
    expect((await h.send(new Request("http://localhost:4100/.well-known/oauth-protected-resource/mcp"))).status).toBe(404);
  });

  it("EC-182: an invalid token gets 401 with a WWW-Authenticate pointing at the metadata", async () => {
    const { send, sign } = await makeHarness();
    for (const token of ["garbage", await sign({ aud: "https://other.example/mcp" })]) {
      const res = await send(post("{}", { authorization: `Bearer ${token}` }));
      expect(res.status).toBe(401);
      const header = res.headers.get("www-authenticate") ?? "";
      expect(header).toContain('error="invalid_token"');
      expect(header).toContain("/.well-known/oauth-protected-resource/mcp");
      expect(header).not.toContain(token.slice(0, 16));
    }
  });

  it("no token means anonymous; a valid token means a linked caller", async () => {
    const h = await makeHarness({ tools: [whoami] });
    const anon = await h.connect("legacy");
    expect((await anon.callTool({ name: "test_whoami", arguments: {} })).structuredContent).toEqual({ kind: "anonymous" });
    const linked = await h.connect("legacy", await h.sign());
    expect((await linked.callTool({ name: "test_whoami", arguments: {} })).structuredContent).toEqual({ kind: "linked" });
  });

  it("a scoped tool refuses anonymous callers with a fix_hint, and works with the scope", async () => {
    const h = await makeHarness({ tools: [myOrders] });
    const anon = await h.connect("legacy");
    const refused = await anon.callTool({ name: "test_my_orders", arguments: {} });
    expect(refused.isError).toBe(true);
    expect(refused.structuredContent).toMatchObject({ error: { code: "ACCOUNT_LINK_REQUIRED", fix_hint: expect.stringContaining("connect") } });
    const linked = await h.connect("legacy", await h.sign({ scope: "orders:read" }));
    expect((await linked.callTool({ name: "test_my_orders", arguments: {} })).structuredContent).toEqual({ count: 0 });
  });

  it("rejects unknown tool arguments (strict input)", async () => {
    const h = await makeHarness({ tools: [whoami] });
    const client = await h.connect("legacy");
    const result = await client.callTool({ name: "test_whoami", arguments: { extra: 1 } }).catch((e: Error) => ({ isError: true, e }));
    expect(result.isError).toBe(true);
  });

  it("rejects a foreign Host header (DNS rebinding) and bodies over 64 KB", async () => {
    const { send } = await makeHarness();
    const rebinding = await send(post("{}", { host: "evil.example" }));
    expect(rebinding.status).toBe(403);
    const big = await send(post(JSON.stringify({ jsonrpc: "2.0", id: 1, method: "ping", params: { pad: "x".repeat(70_000) } })));
    expect(big.status).toBe(413);
  });

  it("defineTool refuses schemas that accept unknown keys", () => {
    expect(() => defineTool({ ...whoami, name: "loose_tool", input: z.object({}) as never })).toThrow(/strictObject/);
  });

  it("serves the built widgets as MCP Apps resources and links tools to them (06 §8)", async () => {
    const widgets = loadWidgets();
    expect([...widgets.keys()].sort()).toEqual(["cart", "checkout-card", "menu", "order-tracker", "restaurant-list"]);
    const client = await (await makeHarness({ services: { ...stubServices(), widgets } })).connect("legacy");
    const resources = (await client.listResources()).resources;
    expect(resources.map((r) => r.uri).sort()).toContain("ui://maple/menu.v1.html");
    const read = await client.readResource({ uri: "ui://maple/menu.v1.html" });
    const content = read.contents[0] as { mimeType?: string; text?: string; _meta?: { ui?: { csp?: { connectDomains?: unknown[] } } } };
    expect(content.mimeType).toBe(WIDGET_MIME);
    expect(content.text).toContain("<html");
    expect(content._meta?.ui?.csp?.connectDomains).toEqual([]);
    const menuTool = (await client.listTools()).tools.find((t) => t.name === "get_restaurant_menu");
    expect(menuTool?._meta).toMatchObject({ ui: { resourceUri: "ui://maple/menu.v1.html" } });
  });
});
