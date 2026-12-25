import { I18nProvider, LOCALES, type Locale } from "@maple/i18n";
import { messagesFor } from "@maple/i18n/server";
import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { CustomerShell } from "./CustomerShell.tsx";

const at = vi.hoisted(() => ({ path: "/", query: "" }));
vi.mock("next/navigation", () => ({
  usePathname: () => at.path, useSearchParams: () => new URLSearchParams(at.query),
  useRouter: () => ({ push: () => undefined, replace: () => undefined, refresh: () => undefined }),
}));
vi.mock("../preference-actions/index.ts", () => ({ setLocale: async () => undefined }));

const html = (node: ReactNode, locale: Locale = "en-CA") => renderToStaticMarkup(<I18nProvider locale={locale} messages={messagesFor(locale)}>{node}</I18nProvider>);
const page = <main id="main" className="main">page</main>;

describe("the frame around a customer page", () => {
  it("has the skip link, one main, the rail's links and the phone tabs", () => {
    at.path = "/";
    const out = html(<CustomerShell customer={null}>{page}</CustomerShell>);
    expect(out).toContain('<a class="skip" href="#main">Skip to content</a>');
    expect(out.match(/<main/g)).toHaveLength(1);
    for (const href of ["/account/orders", "/cart", "/account/credits", "/account/addresses", "/chat", "/help", "/account", "/search"]) expect(out).toContain(`href="${href}"`);
    expect(out).toContain('<a class="nav on" aria-current="page" href="/"');
    expect(out).toContain('<a class="tab on" aria-current="page" href="/"');
    expect(out).toContain('<form class="search" role="search" action="/search">');
  });
  it("offers sign-in to a visitor and names the signed-in person, with no numbers it was not given", () => {
    at.path = "/account";
    const guest = html(<CustomerShell customer={null}>{page}</CustomerShell>);
    expect(guest).toContain("Sign in");
    expect(guest).not.toContain('class="bdg');
    expect(guest).not.toContain('class="tkt"');
    const known = html(<CustomerShell customer={{ name: "Jordan Lee", email_masked: "j***@example.com" }}>{page}</CustomerShell>);
    expect(known).toContain('class="acct wb-on"');
    expect(known).toContain(">JL<");
    expect(known).toContain("j***@example.com");
    expect(known).not.toContain("Sign in");
  });
  it("states only the flat fee and no commission in the receipt", () => {
    const out = html(<CustomerShell customer={null}>{page}</CustomerShell>);
    const receipt = out.slice(out.indexOf('class="chk"'), out.indexOf('class="sb-foot"')).replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
    expect(receipt).toContain("Service fee $1.00");
    expect(receipt).toContain("Restaurant commission 0%");
    expect(receipt).toContain("Added per order $1.00");
  });
  it("follows the address: delivery chosen there, no tabs on a restaurant's page, a thin phone bar on account pages", () => {
    at.path = "/search"; at.query = "mode=delivery&q=pho";
    const search = html(<CustomerShell customer={null}>{page}</CustomerShell>);
    expect(search).toMatch(/<button type="button" class="seg-b on" aria-pressed="true">Delivery<\/button>/);
    expect(search).toContain('value="pho"');
    at.path = "/s/some-place"; at.query = "";
    expect(html(<CustomerShell customer={null}>{page}</CustomerShell>)).not.toContain('class="tabs"');
    at.path = "/account/orders";
    expect(html(<CustomerShell customer={null}>{page}</CustomerShell>)).toContain('<header class="bar slim">');
    at.path = "/";
  });
  it("has every word in every language", () => {
    for (const locale of LOCALES) {
      const out = html(<CustomerShell customer={{ name: null, email_masked: null }} base="/fr">{page}</CustomerShell>, locale);
      expect(out).not.toMatch(/>(frame|shop|common|account)\.[a-zA-Z.]+</);
      expect(out).not.toMatch(/="(frame|shop|common|account)\.[a-zA-Z.]+"/);
      expect(out).toContain('href="/fr/legal/privacy"');
    }
  });
});
