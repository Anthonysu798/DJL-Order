// The waitlist forms in the new look still say, right above the button, what pressing it agrees to, and tick nothing for
// anyone (CASL, EC-003).
import { I18nProvider } from "@maple/i18n";
import { getTranslator, messagesFor } from "@maple/i18n/server";
import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { LeaveWaitlistForm } from "./LeaveWaitlistForm.tsx";
import { WaitlistForm } from "./WaitlistForm.tsx";
import { looksLikeEmail } from "./WaitlistParts.tsx";

const t = getTranslator("en-CA");
const html = (node: ReactNode) => renderToStaticMarkup(<I18nProvider locale="en-CA" messages={messagesFor("en-CA")}>{node}</I18nProvider>).replace(/&#x27;/g, "'");

describe("waitlist forms", () => {
  it("say what the one email is for before the button, for customers and for restaurants", () => {
    for (const [kind, words] of [["CUSTOMER", "customer"], ["RESTAURANT", "restaurant"]] as const) {
      const out = html(<WaitlistForm kind={kind} city="Halifax" />);
      const promise = out.indexOf(t(`waitlist.${words}.promise`));
      expect(promise, kind).toBeGreaterThan(-1);
      expect(out.indexOf('type="submit"'), kind).toBeGreaterThan(promise);
      expect(out).toContain(t("waitlist.submit"));
      expect(out).not.toMatch(/type="checkbox"|role="checkbox"|checked/);
    }
  });
  it("start from the city in the link and never guess the province", () => {
    const out = html(<WaitlistForm kind="CUSTOMER" city="Halifax" />);
    expect(out).toContain('value="Halifax"');
    expect(out).toMatch(/<option value="" selected="">–<\/option>/);
    expect(out).toContain('autoComplete="address-level1"');
    expect(out).toContain('href="/waitlist/leave"');
  });
  it("leaving asks for the email and nothing else", () => {
    const out = html(<LeaveWaitlistForm />);
    expect(out.match(/<input /g)).toHaveLength(1);
    expect(out).toContain('type="email"');
    expect(out).toContain(t("waitlist.leave.submit"));
  });
  it("checks only the shape of an address", () => {
    for (const ok of ["a@b.ca", "  name@example.ca  "]) expect(looksLikeEmail(ok), ok).toBe(true);
    for (const bad of ["", "name", "name@", "name@example", "a b@c.ca", "@example.ca"]) expect(looksLikeEmail(bad), bad).toBe(false);
  });
});
