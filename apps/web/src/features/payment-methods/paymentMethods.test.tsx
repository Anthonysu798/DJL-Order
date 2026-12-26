// /account/payment-methods in the new look: what a saved card shows, what the page may and may not say about it, and
// that its stylesheet keeps to the kit's rules.
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import type { SavedCard, SavedCards } from "@maple/contracts";
import { I18nProvider, LOCALES, type Locale } from "@maple/i18n";
import { messagesFor } from "@maple/i18n/server";
import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { CardsSkeleton } from "./CardsSkeleton.tsx";
import { PaymentMethodsPage } from "./PaymentMethodsPage.tsx";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: () => undefined, replace: () => undefined, refresh: () => undefined }) }));

const html = (node: ReactNode, locale: Locale = "en-CA") => renderToStaticMarkup(<I18nProvider locale={locale} messages={messagesFor(locale)}>{node}</I18nProvider>);
const text = (markup: string) => markup.replace(/<[^>]+>/g, " ").replace(/&#x27;/g, "'").replace(/\s+/g, " ");

const card = (over: Partial<SavedCard> = {}): SavedCard => ({ card_id: "018f2f4e-0000-7000-8000-000000000001", brand: "visa", last4: "4242", exp_month: 8, exp_year: 2031, chat_allowed: false, state: "READY", ...over });
const view = (cards: readonly SavedCard[], chat = true): SavedCards => ({ cards: [...cards], chat_payment_available: chat });
const page = (v: SavedCards, locale: Locale = "en-CA") => html(<PaymentMethodsPage first={v} />, locale);

describe("saved cards (07 §8.4)", () => {
  it("shows the network, the last four digits and the expiry, with the network's own mark", () => {
    const out = page(view([card(), card({ card_id: "018f2f4e-0000-7000-8000-000000000002", brand: "mastercard", last4: "4444", exp_month: 11, exp_year: 2030 })]));
    const words = text(out);
    expect(words).toContain("Visa ending 4242");
    expect(words).toContain("Expires 08/31");
    expect(words).toContain("Mastercard ending 4444");
    expect(words).toContain("Expires 11/30");
    expect(out).toContain('class="pm-brand" data-brand="visa"');
    expect(out).toContain('fill="#EB001B"'); // Mastercard's circles, from CardMark
    expect(out.match(/<li class="pm-card">/g)).toHaveLength(2);
  });

  it("a network without a mark gets the plain card icon, and its name in words", () => {
    const out = page(view([card({ brand: "unionpay", last4: "0005" })]));
    expect(text(out)).toContain("UnionPay ending 0005");
    expect(out).not.toMatch(/viewBox="0 0 48 32"/);
  });

  it("never says a card is the default or that it is used at checkout, in any language", () => {
    for (const locale of LOCALES) {
      const words = text(page(view([card({ chat_allowed: true })]), locale)) + text(page(view([]), locale));
      expect(words, locale).not.toMatch(/default|par défaut|默认|預設|pick at checkout|chosen first/i);
    }
    const words = text(page(view([card()])));
    expect(words).toContain("Checkout on this site does not use them.");
    expect(words).toContain("DJL Order never stores the full number.");
  });

  it("each card has its own switch for paying from a chat, off until it is turned on", () => {
    const off = page(view([card()]));
    expect(off).toMatch(/<button[^>]*role="switch"[^>]*aria-checked="false"[^>]*aria-label="Allow payment from chat with Visa ending 4242"/);
    expect(text(off)).toContain("You still tap Pay for every order.");
    expect(page(view([card({ chat_allowed: true })]))).toMatch(/role="switch"[^>]*aria-checked="true"/);
  });

  it("offers a new card only while paying from a chat is available; a card allowed earlier can still be switched off", () => {
    const closed = page(view([card({ chat_allowed: true }), card({ card_id: "018f2f4e-0000-7000-8000-000000000003", last4: "1881" })], false));
    expect(text(closed)).not.toContain("Add a card");
    expect(text(closed)).toContain("Paying from a chat isn't available yet.");
    expect(closed.match(/role="switch"/g)).toHaveLength(1);
    expect(text(page(view([card()])))).toContain("Add a card");
  });

  it("an expired card says so and has no switch; a card due for a check asks to be entered again", () => {
    const expired = page(view([card({ state: "EXPIRED", exp_month: 1, exp_year: 2026 })]));
    expect(text(expired)).toContain("Expired 01/26");
    expect(text(expired)).toContain("Remove this card and add your new one.");
    expect(expired).not.toContain('role="switch"');
    const due = text(page(view([card({ state: "CHECK_DUE", chat_allowed: true })])));
    expect(due).toContain("Enter this card again");
  });

  it("with no cards it says so and offers the first one, in every language", () => {
    for (const locale of LOCALES) {
      const out = page(view([]), locale);
      expect(out, locale).toContain('class="wb-card wb-empty"');
      expect(out.match(/class="btn k d press"/g), locale).toHaveLength(1);
    }
    const none = text(page(view([])));
    expect(none).toContain("No saved cards");
    expect(none).toContain("Checkout on this site does not use saved cards.");
    expect(page(view([], false))).not.toContain('class="btn');
  });

  it("removing is asked for by name, and nothing is removed by the first press", () => {
    const out = page(view([card()]));
    expect(out).toMatch(/<button[^>]*aria-label="Remove Visa ending 4242"[^>]*>Remove<\/button>/);
    expect(out).not.toContain('role="dialog"');
  });

  it("the loading view is the page's shape and says what is happening", () => {
    const out = html(<CardsSkeleton />);
    expect(out).toContain('<span role="status" class="cx-sr">Loading your cards</span>');
    expect(out.match(/class="wb-row"/g)).toHaveLength(2);
  });
});

describe("payment.css", () => {
  const css = readFileSync(join(dirname(fileURLToPath(import.meta.url)), "styles/payment.css"), "utf8").replace(/\/\*[^]*?\*\//g, "").trim();
  it("stays under .cx in the components layer, with container queries for width and nothing fixed", () => {
    expect(css).toMatch(/^@layer components \{\s*\.cx \{/);
    expect(css).not.toMatch(/@keyframes|position:\s*fixed|@media[^{]*width/);
  });
});
