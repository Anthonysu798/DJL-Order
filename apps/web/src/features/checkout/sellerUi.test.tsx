// S6: who sells the food and which terms apply, before Pay. EC-243: what the page says when the order can't be taken any more.
import { I18nProvider, LOCALES } from "@maple/i18n";
import { messagesFor } from "@maple/i18n/server";
import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ProblemState } from "./CheckoutStates.tsx";
import { SellerSection, TermsNote } from "./SellerSection.tsx";

const html = (node: ReactNode, locale: (typeof LOCALES)[number] = "en-CA") => renderToStaticMarkup(<I18nProvider locale={locale} messages={messagesFor(locale)}>{node}</I18nProvider>);

describe("before Pay (S6)", () => {
  it("names the legal seller with address and phone, and the cancel rule", () => {
    const out = html(<SellerSection seller={{ legal_name: "Boba Lab Inc.", address: "1 King St W, Toronto, ON M5H 1A1", phone: "+14165550199" }} />);
    for (const s of ["Sold by Boba Lab Inc.", "1 King St W", "(416) 555-0199", 'href="tel:+14165550199"', "cancel for free until the restaurant accepts"]) expect(out).toContain(s);
  });
  it("links to the terms and the refund rules beside the page", () => {
    const out = html(<TermsNote />);
    for (const page of ["terms", "refunds"]) expect(out).toContain(`href="/legal/${page}" target="_blank" rel="noopener noreferrer"`);
  });
});

describe("EC-243: the restaurant can't take the order after the bank said yes", () => {
  it("says nothing was charged, and never why", () => {
    const out = html(<ProblemState problem="not-taken" checkoutId="x" onRetry={() => undefined} />);
    expect(out.replace(/&#x27;/g, "'")).toContain("The restaurant can't take this order now");
    expect(out).toContain("Nothing was charged.");
    for (const l of LOCALES) expect(html(<ProblemState problem="not-taken" checkoutId="x" onRetry={() => undefined} />, l)).not.toMatch(/safe|sécurité|permit|permis|安全|许可|許可/i);
  });
});
