// "Cancel it in your POS too" on top of the board (02 §10.9), rendered to static markup.
import { I18nProvider, type Locale } from "@maple/i18n";
import { messagesFor } from "@maple/i18n/server";
import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { TillCancels } from "./TillCancels.tsx";

const LOCALES: readonly Locale[] = ["en-CA", "fr-CA", "zh-Hans", "zh-Hant"];
const text = (node: ReactNode, locale: Locale) =>
  renderToStaticMarkup(<I18nProvider locale={locale} messages={messagesFor(locale)}>{node}</I18nProvider>).replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
const noop = () => undefined;

it.each(LOCALES)("%s: the board says which order to cancel in the POS too", (locale) => {
  const orders = [{ order_id: "0193c2a0-0000-7000-8000-00000000f001", store_id: "a", short_code: "K7P-2QX" }];
  expect(text(<TillCancels orders={orders} onDone={noop} />, locale)).toContain("K7P-2QX");
  expect(text(<TillCancels orders={orders} storeName={() => "Boba Lab"} onDone={noop} />, locale)).toContain("Boba Lab: ");
  expect(text(<TillCancels orders={[]} onDone={noop} />, locale)).toBe("");
});
