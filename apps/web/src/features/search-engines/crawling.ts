// What crawlers may read (robots.txt) and where the public pages are (sitemap.xml). Everything about a person, an order or a
// restaurant's own desk stays out; those pages also say so themselves. AI crawlers are welcome on the public ones: that is how
// assistants learn what DJL Order is. Restaurants' own pages join the sitemap when the first ones open.
import { htmlLang, LOCALES } from "@maple/i18n/locale";
import { localizedPath } from "./alternates.ts";

// Rules match by prefix, so each name is closed off: "/*/cart" alone would also hide a store called /s/cartel.
const PRIVATE = ["c/", "o/", ...["m", "d", "admin", "onboarding", "account", "cart", "search"].flatMap((name) => [`${name}$`, `${name}/`, `${name}?`])];
const PAGES = ["/", "/restaurants", "/chat", "/help", "/legal/terms", "/legal/privacy", "/legal/refunds", "/legal/accessibility"] as const;

export function robotsText(origin: URL | undefined): string {
  const closed = ["/v1/", ...PRIVATE.flatMap((p) => [`/${p}`, `/*/${p}`])].map((p) => `Disallow: ${p}`);
  return ["User-agent: *", "Allow: /", ...closed, ...(origin ? ["", `Sitemap: ${new URL("/sitemap.xml", origin).href}`] : []), ""].join("\n");
}

/** Each page once, with its other languages beside it (Google's "alternate" form). Empty while we have no public address. */
export function sitemapXml(origin: URL | undefined): string {
  const at = (path: string) => (origin ? new URL(path, origin).href : "");
  const entry = (path: string) => {
    const others = [...LOCALES.map((l) => [htmlLang(l), localizedPath(l, path)] as const), ["x-default", path] as const].map(([lang, p]) => `<xhtml:link rel="alternate" hreflang="${lang}" href="${at(p)}"/>`).join("");
    return LOCALES.map((l) => localizedPath(l, path)).map((p) => `<url><loc>${at(p)}</loc>${others}</url>`).join("\n");
  };
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">\n${origin ? PAGES.map(entry).join("\n") : ""}\n</urlset>\n`;
}
