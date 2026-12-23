// One URL per host (06 §12): the widget domain each host validates, and OAuth tokens that work only at their own URL.
import { describe, expect, it } from "vitest";
import { loadWidgets } from "../widgets/index.ts";
import { claudeWidgetDomain } from "./endpoints.ts";
import { CLAUDE_URL, makeHarness, MCP_URL, stubServices, type HarnessOptions } from "./testHarness.ts";

async function widgetDomain(options: HarnessOptions): Promise<unknown> {
  const client = await (await makeHarness({ services: { ...stubServices(), widgets: loadWidgets() }, webOrigin: "https://maple.example", ...options })).connect("legacy");
  const { contents: [content] } = await client.readResource({ uri: "ui://maple/menu.v1.html" });
  await client.close();
  return (content?._meta as { ui?: { domain?: unknown } } | undefined)?.ui?.domain;
}

describe("host endpoints", () => {
  it("Claude's domain is the hash its docs print for their example URL", () => {
    expect(claudeWidgetDomain("https://example.com/mcp")).toBe("c3d80a4ed901ee05b21755a88273b4a4.claudemcpcontent.com");
  });

  it("each URL names the domain its host accepts", async () => {
    expect(await widgetDomain({})).toBe("https://maple.example");
    expect(await widgetDomain({ url: CLAUDE_URL })).toBe(claudeWidgetDomain(CLAUDE_URL));
    expect(await widgetDomain({ userAgent: "Claude-User" })).toBeUndefined(); // the general URL added to Claude still renders
    expect(await widgetDomain({ webOrigin: "http://localhost:3000" })).toBeUndefined();
  });

  it("a token for one URL is refused at the other, and each URL has its own metadata", async () => {
    const { send, sign } = await makeHarness();
    const post = (url: string, token: string) => send(new Request(url, {
      method: "POST", body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "ping" }),
      headers: { "content-type": "application/json", accept: "application/json, text/event-stream", authorization: `Bearer ${token}` },
    }));
    const [general, claude] = [await sign(), await sign({ aud: CLAUDE_URL })];
    expect((await post(MCP_URL, general)).status).not.toBe(401);
    expect((await post(CLAUDE_URL, claude)).status).not.toBe(401);
    expect((await post(MCP_URL, claude)).status).toBe(401);
    const refused = await post(CLAUDE_URL, general);
    expect(refused.status).toBe(401);
    expect(refused.headers.get("www-authenticate")).toContain("/.well-known/oauth-protected-resource/claude/mcp");
    for (const [path, resource] of [["mcp", MCP_URL], ["claude/mcp", CLAUDE_URL]]) {
      const meta = await (await send(new Request(`http://localhost:4100/.well-known/oauth-protected-resource/${path}`))).json();
      expect(meta).toMatchObject({ resource });
    }
  });
});
