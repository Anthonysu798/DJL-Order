// The Profile page of the account settings, rendered to static markup (apps/web has no jsdom): what is shown for the
// account the API returned, and that nothing the API cannot do (editing, "verified", a phone) is offered.
import type { AccountView } from "@maple/contracts";
import { I18nProvider, LOCALES, type Locale } from "@maple/i18n";
import { messagesFor } from "@maple/i18n/server";
import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { ApiFailure } from "../api/index.ts";
import { AccountLoading, AccountPage } from "./AccountPage.tsx";
import { dataProblemOf, OffersPanel } from "./PrivacyPanel.tsx";

type Who = { name: string | null; email_masked: string | null } | null | undefined;
const who = vi.hoisted((): { value: Who } => ({ value: undefined }));
vi.mock("../shop-shell/index.ts", () => ({ useCustomer: () => who.value }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: () => undefined, replace: () => undefined, refresh: () => undefined }) }));

const html = (node: ReactNode, locale: Locale = "en-CA") => renderToStaticMarkup(<I18nProvider locale={locale} messages={messagesFor(locale)}>{node}</I18nProvider>);
const text = (markup: string) => markup.replace(/<[^>]+>/g, " ").replace(/&#x27;/g, "'").replace(/\s+/g, " ").trim();
const ME: AccountView = { name: "Sam R.", email_masked: "s***@example.test", locale: "en-CA", marketing_email: false, deletion: null };

describe("the Profile page", () => {
  it("shows the name and the masked email as the API gave them, inside the settings frame", () => {
    who.value = { name: ME.name, email_masked: ME.email_masked };
    const out = html(<AccountPage me={ME} />);
    expect(out).toContain('<a class="wb-tab on" aria-current="page" href="/account"');
    expect(out).toContain('<h2 class="wb-sh" id="pf-h">Profile</h2>');
    expect(out).toContain("<dt>Name on this account</dt><dd>Sam R.</dd>");
    expect(out).toContain('<b>Email</b><span class="pf-any">s***@example.test</span>');
  });
  it("offers nothing the API cannot do: no editing, no verified tag, no phone", () => {
    who.value = { name: ME.name, email_masked: ME.email_masked };
    const out = html(<AccountPage me={ME} />);
    expect(out).not.toContain("<input");
    expect(out).not.toContain("<form");
    const words = text(out);
    for (const word of ["Verified", "Phone", "Save name", "Change"]) expect(words).not.toContain(word);
    expect(words).toContain("cannot be changed here yet");
  });
  it("keeps the ways to orders, credits and invitations, the data actions and signing out", () => {
    who.value = { name: ME.name, email_masked: ME.email_masked };
    const out = html(<AccountPage me={ME} />);
    for (const href of ["/account/orders", "/account/credits", "/account/invite"]) expect(out).toContain(`<a class="wb-row pf-go" href="${href}"`);
    for (const button of ["Download a copy", "Delete my account", "Sign out"]) expect(out).toMatch(new RegExp(`<button type="button"[^>]*>${button}</button>`));
  });
  it("says when the deletion will be done instead of offering it again", () => {
    who.value = { name: ME.name, email_masked: ME.email_masked };
    const out = html(<AccountPage me={{ ...ME, deletion: { requested_at: "2026-03-01T15:00:00.000Z", due_at: "2026-03-31T15:00:00.000Z" } }} />);
    expect(text(out)).toContain("Deletion requested");
    expect(text(out)).toMatch(/It will be done by [^.]*Mar 31\./);
    expect(out).not.toContain("Delete my account");
    expect(out).toContain("Download a copy");
  });
  it("says so when the account has no name or email", () => {
    who.value = { name: null, email_masked: null };
    const out = html(<AccountPage me={{ ...ME, name: null, email_masked: null }} />);
    expect(out).toContain('<dd class="pf-none">No name yet</dd>');
    expect(out).toContain("No email on this account");
  });
  it("has its words in every language", () => {
    who.value = { name: ME.name, email_masked: ME.email_masked };
    for (const locale of LOCALES) {
      const out = html(<AccountPage me={ME} />, locale);
      expect(out, locale).not.toMatch(/>(profile|account|common)\.[a-z]/i);
    }
  });
});

describe("while the profile loads", () => {
  it("draws the frame with shimmering blocks for someone signed in, and says it is loading", () => {
    who.value = { name: ME.name, email_masked: ME.email_masked };
    const out = html(<AccountLoading />);
    expect(out).toContain('<section class="wb-sec" aria-busy="true"><p class="cx-sr" role="status">Loading your profile</p>');
    expect(out).toContain('<a class="wb-tab on" aria-current="page" href="/account"');
    expect(out).toContain('class="sk pf-sk-f"');
  });
  it("draws no settings frame for a visitor who is signed out: the sign-in form comes next", () => {
    who.value = null;
    const out = html(<AccountLoading />);
    expect(out).toContain('<main id="main" class="main" aria-busy="true">');
    expect(out).not.toContain("wb-tabs");
    expect(out).not.toContain("Account settings");
  });
});

describe("the data actions' answer to a failure", () => {
  it("asks for a new sign-in only when the API says the sign-in is too old", () => {
    expect(dataProblemOf(new ApiFailure(403, "STEP_UP_REQUIRED", "sign in again"))).toBe("again");
    expect(dataProblemOf(new ApiFailure(500, "INTERNAL", "boom"))).toBe("failed");
    expect(dataProblemOf(new Error("offline"))).toBe("failed");
  });
});

describe("offers by email", () => {
  it("is a switch named by its label, off unless the account says on (CASL)", () => {
    const off = html(<OffersPanel on={false} />);
    expect(off).toMatch(/<b id="([^"]+)">Send me offers and news from DJL Order<\/b>/);
    expect(off).toMatch(/<button[^>]*role="switch"[^>]*aria-checked="false"[^>]*aria-labelledby="[^"]+"/);
    expect(html(<OffersPanel on />)).toMatch(/role="switch"[^>]*aria-checked="true"/);
  });
});
