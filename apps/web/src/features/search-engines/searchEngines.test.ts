import { describe, expect, it } from "vitest";
import { baseOf, homeFacts, languageAlternates, llmsText, publicOrigin, robotsText, sitemapXml, within } from "./index.ts";

const ORIGIN = new URL("https://www.example.ca");

describe("our public address", () => {
  it("comes from the settings, https only, without a path", () => {
    expect(publicOrigin("https://www.example.ca/x?y")?.href).toBe("https://www.example.ca/");
    for (const bad of [undefined, "", "http://www.example.ca", "javascript:alert(1)", "www.example.ca"]) expect(publicOrigin(bad)).toBeUndefined();
  });
});

describe("a page in every language", () => {
  it("lists each language once, English at the plain address", () => {
    expect(languageAlternates("/restaurants", "fr-CA")).toEqual({ canonical: "/fr/restaurants", languages: { "en-CA": "/restaurants", "fr-CA": "/fr/restaurants", "zh-Hans-CA": "/zh/restaurants", "zh-Hant-CA": "/zh-hant/restaurants", "x-default": "/restaurants" } });
    expect(languageAlternates("/restaurants", "en-CA").canonical).toBe("/restaurants");
    expect([languageAlternates("/", "en-CA").canonical, languageAlternates("/", "zh-Hans").canonical]).toEqual(["/", "/zh"]);
  });
  it("keeps the language in links only where the address has one", () => {
    expect([baseOf("fr-CA", true), baseOf("fr-CA", false)]).toEqual(["/fr", ""]);
    expect([within("/fr", "/help"), within("/fr", "/"), within("", "/")]).toEqual(["/fr/help", "/fr", "/"]);
  });
});

describe("robots.txt and sitemap.xml", () => {
  it("keep people's pages out, in every language, and point at the sitemap", () => {
    const text = robotsText(ORIGIN);
    for (const path of ["/v1/", "/m/", "/admin$", "/admin/", "/account$", "/search?", "/o/", "/c/", "/*/account$"]) expect(text).toContain(`Disallow: ${path}\n`);
    expect(text).toContain("Sitemap: https://www.example.ca/sitemap.xml");
    // "/m" alone would also close /manifest.webmanifest.
    expect(text).not.toMatch(/^Disallow: \/m$/m);
    // Every rule ends where the name does, so /s/cartel-coffee stays open.
    for (const rule of text.match(/^Disallow: .*$/gm) ?? []) expect(rule).toMatch(/[/$?]$/);
  });
  it("list every public page in every language, each knowing the others", () => {
    const xml = sitemapXml(ORIGIN);
    expect(xml).toContain("<loc>https://www.example.ca/zh/restaurants</loc>");
    expect(xml).toContain('hreflang="x-default" href="https://www.example.ca/restaurants"');
    expect(xml.match(/<url>/g)).toHaveLength(7 * 4);
    expect(xml).not.toMatch(/account|cart|admin|\/en[/<"]/);
  });
  it("llms.txt and the home page say who we are, with real addresses and no launch we have not had", () => {
    const text = llmsText(ORIGIN);
    expect(text).toContain("](https://www.example.ca/restaurants)");
    expect(text).toContain("not launched yet");
    expect(text).not.toMatch(/maple/i);
    expect(JSON.stringify(homeFacts(ORIGIN, "x"))).toContain('"@type":"WebSite"');
  });
  it("carry no made-up address when none is set", () => { expect(sitemapXml(undefined)).not.toContain("<url>"); expect(robotsText(undefined)).not.toContain("Sitemap"); });
});
