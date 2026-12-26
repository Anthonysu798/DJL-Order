// The three settings pages show only what the account really has: four languages, a code by email, one switch.
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { I18nProvider, LOCALE_NAMES, LOCALES, type Locale } from "@maple/i18n";
import { getTranslator, messagesForNamespaces } from "@maple/i18n/server";
import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { CUSTOMER_NAMESPACES } from "../preferences/index.ts";
import { LanguagePane, languagePreviews, NotificationsPane, PrefsSkeleton, SecurityPane } from "./index.ts";

vi.mock("next/navigation", () => ({ usePathname: () => "/account/language", useRouter: () => ({ push: () => undefined, replace: () => undefined, refresh: () => undefined }) }));
vi.mock("../preference-actions/index.ts", () => ({ setLocale: async () => undefined }));
vi.mock("../shop-shell/index.ts", () => ({ useCustomer: () => null }));
vi.mock("../account/index.ts", () => ({ accountApi: { signOut: async () => undefined, setOffers: async () => undefined } }));

// Only what a customer page is sent, so a key from a namespace the browser does not get would show as a raw key here.
const html = (node: ReactNode, locale: Locale = "en-CA") =>
  renderToStaticMarkup(<I18nProvider locale={locale} messages={messagesForNamespaces(locale, CUSTOMER_NAMESPACES)}>{node}</I18nProvider>);
const text = (markup: string) => markup.replace(/<[^>]+>/g, " ").replace(/&#x27;/g, "'").replace(/\s+/g, " ");
const RAW_KEY = /\b(?:lang|security|alerts|common|frame|shop|account)\.[a-z][\w.]*/i;
const previews = languagePreviews(getTranslator);

describe("the language page", () => {
  it("offers the four real languages, each in itself, and marks the one the page is in", () => {
    const out = html(<LanguagePane previews={previews} />, "zh-Hans");
    expect(out.match(/class="wb-row wb-lrow/g)).toHaveLength(LOCALES.length);
    for (const l of LOCALES) expect(out).toContain(`>${LOCALE_NAMES[l]}</span>`);
    expect(out.match(/aria-pressed="true"/g)).toHaveLength(1);
    expect(out).toMatch(/class="wb-row wb-lrow on" aria-pressed="true"><span class="wb-ic wb-lt" aria-hidden="true" lang="zh-Hans-CA">简</);
    for (const absent of ["العربية", "Русский", "Region", "CAD"]) expect(out).not.toContain(absent);
  });
  it("flags the two drafted languages, and says so when the page is in one", () => {
    const english = html(<LanguagePane previews={previews} />);
    expect(english.match(/Draft translation/g)).toHaveLength(2);
    expect(english).not.toContain('role="note"');
    expect(html(<LanguagePane previews={previews} />, "fr-CA")).toContain('role="note"');
  });
  it("previews with the real pages' words in each language, and no price", () => {
    expect(previews["en-CA"]).toEqual({ brand: "DJL Order", cart: "Cart", pickup: "Pickup", delivery: "Delivery", again: "Order again", home: "Home", search: "Search", orders: "Orders", account: "Account" });
    for (const l of LOCALES) {
      for (const word of Object.values(previews[l])) expect(word, l).not.toMatch(RAW_KEY);
      if (l !== "en-CA") expect(previews[l].orders, l).not.toBe(previews["en-CA"].orders);
    }
    const out = html(<LanguagePane previews={previews} />, "fr-CA");
    expect(out).toContain(`<div class="wb-pv-app" dir="ltr" lang="fr-CA">`);
    expect(out).toContain(previews["fr-CA"].again);
    expect(text(out)).not.toMatch(/\$|\d/);
  });
});

describe("the sign-in and security page", () => {
  const out = html(<SecurityPane email="j***@example.com" />);
  it("states how customers sign in and shows the masked email", () => {
    expect(text(out)).toContain("DJL Order has no passwords. You sign in with a 6-digit code sent to your email.");
    expect(out).toContain("<b>Code by email</b><span>j***@example.com</span>");
    expect(html(<SecurityPane email={null} />)).toContain("<b>Code by email</b><span>Sent to the email you sign in with</span>");
  });
  it("has one action, sign out, and nothing the account lacks", () => {
    expect(out.match(/<button/g)).toHaveLength(1);
    expect(out).toMatch(/<button type="button" class="btn w d press wb-sm">Sign out<\/button>/);
    for (const absent of ["Verified", "Apple", "Google", "text message", "Passkey", "passkey", "everywhere", "Change", "devices"]) expect(out).not.toContain(absent);
  });
});

describe("the notifications page", () => {
  it("has one switch, offers by email, showing what the account holds and off unless chosen", () => {
    const off = html(<NotificationsPane email="j***@example.com" offers={false} />);
    expect(off.match(/role="switch"/g)).toHaveLength(1);
    expect(off).toMatch(/<b id="([^"]+)">Offers by email<\/b><span>j\*\*\*@example\.com<\/span><\/div><button type="button" role="switch" aria-checked="false" aria-labelledby="\1" class="sw">/);
    expect(html(<NotificationsPane email={null} offers />)).toContain('aria-checked="true"');
  });
  it("explains order updates instead of offering switches for them", () => {
    const out = text(html(<NotificationsPane email={null} offers={false} />));
    expect(out).toContain("Sent to the email and mobile number you give at checkout.");
    expect(out).toContain("Turned on for one order at a time, on that order's page.");
    expect(out).not.toContain("Push in this browser");
  });
});

describe("every language", () => {
  it("every key these files name is a message customer pages are sent", () => {
    const here = dirname(fileURLToPath(import.meta.url));
    const sent = messagesForNamespaces("en-CA", CUSTOMER_NAMESPACES);
    const named = readdirSync(here).filter((f) => /\.tsx?$/.test(f) && !f.includes(".test.")).flatMap((f) => [...readFileSync(join(here, f), "utf8").matchAll(/"((?:lang|security|alerts|common|frame|shop|account)\.[\w.]+)"/g)].map((m) => m[1] ?? ""));
    expect(named.length).toBeGreaterThan(30);
    expect(named.filter((key) => !(key in sent))).toEqual([]);
  });
  it.each(LOCALES)("%s: no page shows a raw key", (locale) => {
    const pages = [<LanguagePane key="l" previews={previews} />, <SecurityPane key="s" email={null} />, <NotificationsPane key="n" email={null} offers={false} />,
      <PrefsSkeleton key="a" shape="language" />, <PrefsSkeleton key="b" shape="security" />, <PrefsSkeleton key="c" shape="notifications" />];
    for (const page of pages) expect(text(html(page, locale))).not.toMatch(RAW_KEY);
  });
});
