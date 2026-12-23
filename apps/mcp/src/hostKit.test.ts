// Host packaging kits (06 §12) stay consistent with the server: review prompts name real tools, the ZIP carries no
// reviewer credentials, Canada only, and the remote server is HTTPS with OAuth (never auth "none").
import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { TOOLS } from "./tools/index.ts";

const read = (p: string): unknown => JSON.parse(readFileSync(new URL(`../../../hosts/openai/${p}`, import.meta.url), "utf8"));
interface Case { readonly prompt: string; readonly tools_triggered?: string }
interface Plugin { readonly name: string; readonly extensions: { readonly "com.openai": {
  readonly review: { readonly test_cases: { readonly positive: Case[]; readonly negative: Case[] }; readonly commerce: boolean };
  readonly publication: { readonly countries: string[] };
} } }
interface Mcp { readonly mcpServers: Record<string, { readonly url: string; readonly extensions: { readonly "com.openai": { readonly auth: { readonly type: string } } } }> }

describe("OpenAI plugin kit", () => {
  const raw = readFileSync(new URL("../../../hosts/openai/plugin.json", import.meta.url), "utf8");
  const plugin = read("plugin.json") as Plugin;
  const openai = plugin.extensions["com.openai"];

  it("has exactly 5 positive and 3 negative review cases, each naming registered tools", () => {
    expect(openai.review.test_cases.positive).toHaveLength(5);
    expect(openai.review.test_cases.negative).toHaveLength(3);
    const names = new Set(TOOLS.map((t) => t.name));
    for (const c of openai.review.test_cases.positive) {
      for (const tool of (c.tools_triggered ?? "").split(",").map((s) => s.trim())) expect(names.has(tool)).toBe(true);
    }
  });

  it("declares commerce, Canada only, and carries no reviewer credentials", () => {
    expect(openai.review.commerce).toBe(true);
    expect(openai.publication.countries).toEqual(["CA"]);
    expect(raw).not.toMatch(/test_credentials|reviewer_instructions|password|rk_|sk_/i);
    expect(plugin.name).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/);
  });

  it("links to website pages that exist, in both kits", () => {
    const listing = readFileSync(new URL("../../../hosts/claude/LISTING.md", import.meta.url), "utf8");
    const paths = [...`${raw}\n${listing}`.matchAll(/https:\/\/maple\.example(\/[\w/-]+)/g)].map((m) => m[1] ?? "");
    expect(paths).toEqual(expect.arrayContaining(["/help", "/legal/privacy", "/legal/terms"]));
    const page = (p: string) => existsSync(new URL(`../../web/app/(shop)${p.replace(/^\/legal\/\w+$/, "/legal/[page]")}/page.tsx`, import.meta.url))
      || existsSync(new URL(`../../web/app/(shop)${p}/page.tsx`, import.meta.url));
    expect(paths.filter((p) => !page(p))).toEqual([]);
  });

  it("ships the icon and logo it names, as square PNGs", () => {
    for (const f of ["icon.png", "logo.png"]) {
      const png = readFileSync(new URL(`../../../hosts/openai/assets/${f}`, import.meta.url));
      expect(png.subarray(1, 4).toString()).toBe("PNG");
      expect(png.readUInt32BE(16)).toBe(png.readUInt32BE(20));
      expect(png.readUInt32BE(16)).toBeGreaterThanOrEqual(48);
    }
  });

  it("points at one HTTPS MCP server with OAuth", () => {
    const servers = Object.values((read("mcp.json") as Mcp).mcpServers);
    expect(servers).toHaveLength(1);
    const [server] = servers;
    expect(server?.url.startsWith("https://")).toBe(true);
    expect(server?.extensions["com.openai"].auth.type).not.toBe("none");
  });
});
