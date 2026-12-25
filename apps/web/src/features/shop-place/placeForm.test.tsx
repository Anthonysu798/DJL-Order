import { I18nProvider } from "@maple/i18n";
import { messagesFor } from "@maple/i18n/server";
import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { PlaceForm } from "./PlaceForm.tsx";

const html = (node: ReactNode) => renderToStaticMarkup(<I18nProvider locale="en-CA" messages={messagesFor("en-CA")}>{node}</I18nProvider>);

describe("the place form", () => {
  it("is one labelled field with no name (nothing can reach the address bar), a submit button and the location button", () => {
    const out = html(<PlaceForm onPlace={() => undefined} initial="M5V" />);
    expect(out).toMatch(/^<form noValidate="" class="pf">/);
    expect(out).toContain('<span class="fl-l">Postal code or neighbourhood</span>');
    expect(out).toContain('value="M5V"');
    expect(out).not.toMatch(/<input[^>]* name=/);
    expect(out).toContain("For example M5V 2T6 or Kensington Market");
    expect(out).toContain('<button type="submit" class="btn k press pf-go">Find food</button>');
    expect(out).toContain("Use my location");
  });
  it("says so under the field when the server could not find the place", () => {
    const out = html(<PlaceForm onPlace={() => undefined} notFound />);
    expect(out).toContain('aria-invalid="true"');
    expect(out).toMatch(/<p class="err" role="alert">.*We couldn&#x27;t find that place\. Try a postal code\.<\/p>/);
  });
});
