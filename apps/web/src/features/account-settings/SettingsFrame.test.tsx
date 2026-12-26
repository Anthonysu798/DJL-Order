// Rendered to static markup (apps/web has no jsdom): what the frame draws for each page and each sign-in state.
import { I18nProvider, LOCALES, type Locale } from "@maple/i18n";
import { messagesFor } from "@maple/i18n/server";
import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { SettingsFrame } from "./SettingsFrame.tsx";
import { SETTINGS_TABS } from "./settingsNav.ts";

type Who = { name: string | null; email_masked: string | null } | null | undefined;
const who = vi.hoisted((): { value: Who } => ({ value: undefined }));
vi.mock("../shop-shell/index.ts", () => ({ useCustomer: () => who.value }));

const html = (node: ReactNode, locale: Locale = "en-CA") => renderToStaticMarkup(<I18nProvider locale={locale} messages={messagesFor(locale)}>{node}</I18nProvider>);
const JORDAN = { name: "Jordan Lee", email_masked: "j***@example.com" };

describe("SettingsFrame", () => {
  it("is the page's one main, with the title, the badge and who is signed in", () => {
    who.value = JORDAN;
    const out = html(<SettingsFrame current="profile"><p>inside</p></SettingsFrame>);
    expect(out.match(/<main/g)).toHaveLength(1);
    expect(out).toContain('<main id="main" class="main">');
    expect(out).toContain("<h1>Account settings</h1>");
    expect(out).toContain('<span class="wb-pg-av" aria-hidden="true">JL</span>');
    expect(out).toContain("<p>Jordan Lee · j***@example.com</p>");
    expect(out).toContain('<div class="wb-pane rise"><p>inside</p></div>');
  });
  it("links all six pages and marks only the open one", () => {
    who.value = JORDAN;
    for (const tab of SETTINGS_TABS) {
      const out = html(<SettingsFrame current={tab.key}>x</SettingsFrame>);
      expect(out).toContain('<nav class="wb-tabs rise" aria-label="Settings sections">');
      for (const other of SETTINGS_TABS) expect(out).toContain(`href="${other.href}"`);
      expect(out.match(/aria-current="page"/g)).toHaveLength(1);
      expect(out).toContain(`<a class="wb-tab on" aria-current="page" href="${tab.href}"`);
    }
  });
  it("shows placeholders while it is not known who is signed in, and no name it was not given", () => {
    who.value = undefined;
    const waiting = html(<SettingsFrame current="security">x</SettingsFrame>);
    expect(waiting).toContain("wb-pg-avsk");
    expect(waiting).toContain("wb-pg-whosk");
    expect(waiting).not.toContain("wb-pg-av\"");
    who.value = { name: null, email_masked: null };
    const bare = html(<SettingsFrame current="security">x</SettingsFrame>);
    expect(bare).toContain('<span class="wb-pg-av" aria-hidden="true"><svg');
    expect(bare).not.toContain("<p>");
  });
  it("has its words in every language", () => {
    who.value = JORDAN;
    for (const locale of LOCALES) {
      const out = html(<SettingsFrame current="language">x</SettingsFrame>, locale);
      expect(out, locale).not.toContain("profile.");
    }
    expect(html(<SettingsFrame current="language">x</SettingsFrame>, "fr-CA")).toContain("<h1>Paramètres du compte</h1>");
  });
});
