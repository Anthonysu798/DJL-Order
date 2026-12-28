import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { I18nProvider, LOCALES, type Locale } from "@maple/i18n";
import { messagesFor, messagesForNamespaces } from "@maple/i18n/server";
import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { isDashboard, NotFoundView, SignInGate, SomethingWrongView, TooManyView } from "./index.ts";

const html = (node: ReactNode, locale: Locale = "en-CA", messages = messagesFor(locale)) => renderToStaticMarkup(<I18nProvider locale={locale} messages={messages}>{node}</I18nProvider>);
/** A key that was not translated shows as itself: "gate.title". */
const RAW_KEY = /(?:gate|missing|common|shop)\.[a-zA-Z]+(?:\.[a-zA-Z]+)*(?=[<"])/;

describe("sign in to continue", () => {
  it("names the page, explains why, and has one button to the sign-in page and a way home", () => {
    const out = html(<SignInGate next="/account/addresses/new?return=chat" />);
    expect(out).toContain('<h1 class="ss-h rise">Sign in to continue</h1>');
    expect(out).toContain("This page is part of your account.");
    expect(out).toContain("Your addresses<span>The page you were opening</span>");
    expect(out).toContain('href="/account/sign-in?next=%2Faccount%2Faddresses%2Fnew%3Freturn%3Dchat"');
    expect(out).toMatch(/<a class="wb-lk"[^>]*href="\/"[^>]*>Browse without an account<\/a>/);
    expect(out.match(/<a /g)).toHaveLength(5); // wordmark, sign in, browse, terms, privacy
  });
  it("hides the customer frame around it and brings no root of its own there", () => {
    const out = html(<SignInGate next="/account" />);
    expect(out).toContain('/><div class="ss"><div class="ss-l">'); // straight after the photo's preload hint: no root of its own
    expect(out).not.toContain("ss-alone");
    expect(out).toContain('<main id="main" data-bare="" class="ss-m">');
    expect(out.match(/<main/g)).toHaveLength(1);
  });
  it("stands alone with the kit's root when it is outside the frame", () => {
    expect(html(<SignInGate next="/account" standalone />)).toContain('<div class="cx m-plain ss-alone"><div class="ss">');
  });
  it("never claims the person was signed out, and leaves the page card out when it cannot name the page", () => {
    const out = html(<SignInGate next="/help/orders/1" />);
    expect(out).not.toMatch(/signed out|expired/i);
    expect(out).not.toContain("ss-ctx");
    expect(html(<SignInGate next="//evil.example" />)).toContain('href="/account/sign-in?next=%2Faccount"');
  });
});

describe("page not found", () => {
  it("is neutral by itself: home only, no reference, nothing about orders", () => {
    const out = html(<NotFoundView standalone />);
    expect(out).toContain('<h1 class="ss-h rise">Page not found</h1>');
    expect(out).toMatch(/<a href="\/" class="btn[^"]*"[^>]*>Go to the home page<\/a>/);
    expect(out).not.toContain("/account/orders");
    expect(out).not.toContain("account that placed");
    expect(out).not.toContain("ss-ref");
  });
  it("points to the person's orders on the customer site", () => {
    const out = html(<NotFoundView standalone orders />);
    expect(out).toContain("sign in with the account that placed it");
    expect(out).toMatch(/<a href="\/account\/orders" class="wb-lk">See your orders<\/a>/);
  });
});

describe("too many requests", () => {
  it("counts the wait down when the caller knows it, with the button held back", () => {
    const out = html(<TooManyView retryAfterSeconds={75} reference="req_123" />);
    expect(out).toContain('role="timer" aria-label="You can try again in 75 seconds"');
    expect(out).toContain("<span>You can try again in</span><b>1:15</b>");
    expect(out).toContain('<div class="ss-bar"><i style="transform:scaleX(0)"></i></div>');
    expect(out).toMatch(/<button type="button" class="btn[^"]*"[^>]* disabled="" aria-disabled="true">Try again in 1:15<\/button>/);
    expect(out).toContain("Ref req_123");
  });
  it("shows no made-up time when the caller knows none: the button is there from the start", () => {
    const out = html(<TooManyView />);
    expect(out).not.toContain('role="timer"');
    expect(out).not.toContain(' disabled=""');
    expect(out).toMatch(/aria-disabled="false">Try again<\/button>/);
    expect(out).not.toContain("ss-ref");
  });
});

describe("something went wrong", () => {
  it("is read out, offers another try and the way home, and shows the digest as the reference", () => {
    const out = html(<SomethingWrongView standalone digest="1234567890" />);
    expect(out).toContain('<div class="ss-in" role="alert">');
    expect(out).toContain("That didn&#x27;t work");
    expect(out).toMatch(/<button type="button" class="btn[^"]*"[^>]*>Try again<\/button>/);
    expect(out).toContain("Ref 1234567890");
  });
  it("still reads properly where only the shared words were loaded (the page for restaurants)", () => {
    const out = html(<SomethingWrongView standalone digest="1234567890" />, "en-CA", messagesForNamespaces("en-CA", ["common", "landing"]));
    expect(out).not.toMatch(RAW_KEY);
    expect(out).toContain('<p class="ss-ref rise" style="--i:4">1234567890</p>');
    expect(out).not.toContain("<footer");
  });
});

describe("in every language", () => {
  it.each(LOCALES)("%s has every word", (locale) => {
    const all = [<SignInGate key="g" next="/account/orders" />, <NotFoundView key="n" orders />, <TooManyView key="t" retryAfterSeconds={30} reference="r" />, <SomethingWrongView key="e" digest="d" />];
    for (const view of all) expect(html(view, locale)).not.toMatch(RAW_KEY);
  });
});

describe("states.css", () => {
  it("stays under .cx in the components layer, with container queries only and nothing fixed", () => {
    const css = readFileSync(join(dirname(fileURLToPath(import.meta.url)), "styles/states.css"), "utf8").replace(/\/\*[^]*?\*\//g, "").trim();
    expect(css).toMatch(/^@layer components \{\s*\.cx \{/);
    expect(css).not.toMatch(/@keyframes|@media[^{]*width|position:\s*fixed/);
  });
});

describe("the restaurant's dashboard after an error", () => {
  it("says that it keeps trying; a customer's page waits for a tap", () => {
    expect(html(<SomethingWrongView standalone keepTrying />)).toContain("This page keeps trying by itself.");
    expect(html(<SomethingWrongView />)).not.toContain("keeps trying");
  });
  it("is every page under /m, in any language, and nothing else", () => {
    for (const path of ["/m", "/m/orders", "/en/m", "/zh-hans/m/orders"]) expect(isDashboard(path), path).toBe(true);
    for (const path of ["/", "/menu", "/s/m", "/en/menu", "/admin", "/o/m"]) expect(isDashboard(path), path).toBe(false);
  });
});
