import type { AccountAddress } from "@maple/contracts";
import { I18nProvider, LOCALES, type Locale } from "@maple/i18n";
import { messagesFor } from "@maple/i18n/server";
import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { AddressesSkeleton } from "../address-form/index.ts";
import { AddressBook } from "./AddressBook.tsx";
import { AddressEditor } from "./AddressEditor.tsx";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: () => undefined, replace: () => undefined, refresh: () => undefined }) }));

const html = (node: ReactNode, locale: Locale = "en-CA") => renderToStaticMarkup(<I18nProvider locale={locale} messages={messagesFor(locale)}>{node}</I18nProvider>);
const text = (markup: string) => markup.replace(/<[^>]+>/g, " ").replace(/&#x27;/g, "'").replace(/\s+/g, " ");

const address = (n: number, over: Partial<AccountAddress> = {}): AccountAddress => ({
  address_id: `00000000-0000-7000-8000-00000000000${n}`, label: null, line1: "100 Queen's Park", line2: "Unit 4", city: "Toronto", province: "ON",
  postal_code: "M5S 1A1", notes: "Buzz 104", is_default: false, ...over,
});
const home = address(1, { label: "Home", is_default: true });
const work = address(2, { label: "Travail", postal_code: "M5J 2J2" });

describe("the saved addresses page (07 UX-008, Web-Settings-Addresses board)", () => {
  it("lists label, city and the first half of the postal code, and never the street (06 §7)", () => {
    const out = html(<AddressBook first={[home, work, address(3, { city: "Laval", province: "QC", postal_code: "H7N 0A1" })]} />);
    const page = text(out);
    for (const words of ["Addresses", "Home Default", "Toronto M5S", "Travail", "Toronto M5J", "Other", "Laval H7N", "Add address"]) expect(page).toContain(words);
    for (const hidden of ["Queen", "Unit 4", "Buzz 104", "1A1", "2J2"]) expect(out).not.toContain(hidden);
  });

  it("names each action after its address; the default one is not offered as a default again", () => {
    const out = html(<AddressBook first={[home, work, address(3)]} />);
    expect(out.match(/aria-label="Make [^"]+ the default"/g)).toEqual(['aria-label="Make Travail the default"', 'aria-label="Make Toronto M5S the default"']);
    const edit = /<a [^>]*aria-label="Edit Travail"[^>]*>/.exec(out)?.[0] ?? "";
    expect(edit).toContain(`href="/account/addresses/${work.address_id}"`);
    expect(edit).toContain('class="btn w d press wb-sm"');
    expect(out).toContain('aria-label="Remove Home"');
    expect(out).toContain('href="/account/addresses/new"');
  });

  it("says so when a street can no longer be read, and still lets it be edited or removed", () => {
    const out = html(<AddressBook first={[address(1, { line1: null, line2: null })]} />);
    expect(text(out)).toContain("We can't show this street any more. Remove it and add it again.");
    expect(out).toContain('aria-label="Edit Toronto M5S"');
  });

  it("with nothing saved: the empty card and two ways to add; with the form open, none of them", () => {
    const empty = html(<AddressBook first={[]} />);
    expect(text(empty)).toContain("No saved addresses");
    expect(empty.match(/href="\/account\/addresses\/new"/g)).toHaveLength(2);
    expect(html(<AddressEditor saved={[]} />)).not.toContain('href="/account/addresses/new"');
  });

  it("stops offering a new address at 20 and says why", () => {
    const out = html(<AddressBook first={Array.from({ length: 20 }, (_, n) => address(n % 10, { address_id: `00000000-0000-7000-8000-0000000000${10 + n}` }))} />);
    expect(out).not.toContain('href="/account/addresses/new"');
    expect(text(out)).toContain("You can save 20 addresses. Remove one first.");
  });

  it("the list alone has no form; a new address starts on the first label the person does not have", () => {
    expect(html(<AddressEditor saved={[home]} closed />)).not.toContain("<form");
    const out = html(<AddressEditor saved={[home]} />);
    expect(out).toMatch(/<form [^>]*method="post"/); // a street address never goes into the web address
    expect(out).toMatch(/<button type="button" role="radio" aria-checked="true" tabindex="0" data-kind="work"/);
    expect(text(out)).toContain("Make this my default address");
    expect(out).toContain('name="line1"');
    expect(out).toContain('name="city"');
    expect(out).toContain('name="postal"');
    expect(out).toMatch(/<button type="submit" class="btn k d press">Save address<\/button>/);
  });

  it("editing shows the full address to its owner, opens its own name, and does not offer the default twice", () => {
    const cottage = address(4, { label: "Cottage" });
    const out = html(<AddressEditor address={cottage} saved={[home, cottage]} />);
    expect(text(out)).toContain("Edit address");
    for (const value of ['value="100 Queen&#x27;s Park"', 'value="Unit 4"', 'value="M5S 1A1"', 'value="Cottage"']) expect(out).toContain(value);
    expect(out).toContain(">Buzz 104</textarea>");
    expect(out).toMatch(/aria-checked="true" tabindex="0" data-kind="other"/);
    expect(out).toContain('<option value="ON" selected="">Ontario</option>');
    expect(text(html(<AddressEditor address={home} saved={[home]} />))).not.toContain("Make this my default address");
  });

  it("the loading shapes are hidden from a screen reader, which hears one line", () => {
    const out = html(<AddressesSkeleton />);
    expect(out).toContain('<p class="cx-sr" role="status">Loading your addresses</p>');
    expect(out).toContain('<div aria-hidden="true"><span class="sk adr-sk-h">');
  });

  it.each(LOCALES)("draws in %s", (locale) => {
    const out = html(<AddressEditor saved={[home, work]} />, locale);
    expect(out).toContain("<form");
    expect(out).not.toMatch(/places\.|account\.addresses\.|checkout\.address\./);
  });
});
