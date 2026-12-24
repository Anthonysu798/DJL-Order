// Settings → Your POS, rendered to static markup (no jsdom here): what each state says, in four languages.
import type { PosLinkView } from "@maple/contracts";
import { I18nProvider, type Locale } from "@maple/i18n";
import { messagesFor } from "@maple/i18n/server";
import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ConnectChoices } from "./ConnectChoices.tsx";
import { LinkStatus } from "./LinkStatus.tsx";

const LOCALES: readonly Locale[] = ["en-CA", "fr-CA", "zh-Hans", "zh-Hant"];
const text = (node: ReactNode, locale: Locale = "en-CA") =>
  renderToStaticMarkup(<I18nProvider locale={locale} messages={messagesFor(locale)}>{node}</I18nProvider>).replace(/<[^>]+>/g, " ").replace(/&#x27;/g, "'").replace(/\s+/g, " ").trim();
const noop = () => undefined;
type LinkInfo = NonNullable<PosLinkView["link"]>;
const link = (o: Partial<LinkInfo> = {}): LinkInfo => ({ provider: "DELIVERECT", status: "ACTIVE", menu: "LIVE", synced_at: "2027-01-15T17:00:00.000Z", sync_failed: false, no_tax: 0, no_price: 0, left_out: 0, reconnect_by: null, ...o });
const status = (l: LinkInfo, locale?: Locale, isOwner = true) => text(<LinkStatus storeId="s" timeZone="America/Toronto" isOwner={isOwner} link={l} codeUntil={null} onCode={noop} onView={noop} onSignIn={noop} />, locale);
const choices = (view: Partial<PosLinkView>, locale?: Locale) => text(<ConnectChoices storeId="s" timeZone="America/Toronto" view={{ can_connect: ["SQUARE", "DELIVERECT"], code_until: null, link: null, ...view }} onSignIn={noop} onCode={noop} />, locale);

describe("no till yet", () => {
  it("Square and Deliverect side by side: Square's 1%, Deliverect's own plan, and how to start there", () => {
    const out = choices({});
    for (const s of ["Square may charge you 1%", "You need your own Deliverect plan", "DJL Order doesn't get this money", "External location ID", "Make a code"]) expect(out).toContain(s);
  });
  it("only what can be connected; a code that is still waiting is said", () => {
    expect(choices({ can_connect: ["DELIVERECT"] })).not.toContain("Connect Square");
    expect(choices({ code_until: "2027-01-16T17:00:00.000Z" })).toContain("the old one stops working");
  });
});

describe("a linked till", () => {
  it("waiting for them, no menu yet, over, and dishes left out", () => {
    expect(status(link({ status: "WAITING", menu: "NOT_SENT" }))).toContain("press Activate");
    const noMenu = status(link({ menu: "NOT_SENT", synced_at: null }));
    expect(noMenu).toContain("No menu from Deliverect yet");
    expect(noMenu).not.toContain("Read the menu now");
    expect(status(link({ status: "ENDED" }))).toContain("Deliverect ended the connection");
    expect(status(link({ status: "ENDED" }), "en-CA", false)).not.toContain("Make a code");
    expect(status(link({ left_out: 2 }))).toContain("2 dishes aren't on your menu here because we don't sell them");
    expect(status(link({ provider: "SQUARE" }))).toContain("Read the menu now");
    expect(status(link({ provider: "SQUARE" }))).toContain("still show as a sale in Square's own reports");
    expect(choices({})).toContain("still show as a sale in Square's own reports");
  });
  it.each(LOCALES)("%s: every sentence is filled in and names the right till", (locale) => {
    const all = [choices({ code_until: "2027-01-16T17:00:00.000Z" }, locale), ...(["ACTIVE", "WAITING", "NOT_ANSWERING", "ENDING", "ENDED"] as const).map((s) => status(link({ status: s, no_price: 1, left_out: 1, no_tax: 1 }), locale))].join(" ");
    expect(all).not.toMatch(/\{\w+\}|pos\.[a-z]/);
    expect(status(link({ status: "ENDED" }), locale)).not.toContain("Square");
  });
});
