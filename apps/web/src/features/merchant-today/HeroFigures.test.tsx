// The day's numbers in the ember panel (specs/08 §3): what a manager sees, what STAFF is not shown, and what stands
// alone when there is no day to compare with. Layout is checked in a browser.
import { I18nProvider } from "@maple/i18n";
import { messagesFor } from "@maple/i18n/server";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { TodayFigures } from "@maple/contracts";
import { HeroFigures } from "./HeroFigures.tsx";
import { BUSY_DAY, BUSY_DAY_STAFF, EMPTY_DAY } from "./todayFixture.ts";

const draw = (figures: TodayFigures, locale: "en-CA" | "fr-CA" | "zh-Hans" | "zh-Hant" = "en-CA") => renderToStaticMarkup(
  <I18nProvider locale={locale} messages={messagesFor(locale)}><HeroFigures figures={figures} lastWeekDay="Thu" /></I18nProvider>);
/** Text as a screen reader gets it: the rolling digits are drawn twice, once hidden from it. */
const read = (html: string) => html.replace(/<span aria-hidden="true"[^>]*class="m-roll-row"[\s\S]*?<\/span><\/span>/g, "</span>").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");

describe("HeroFigures", () => {
  it("a manager sees all five figures, each against the same day last week", () => {
    const html = draw(BUSY_DAY);
    const text = read(html);
    expect(html).toMatch(/role="group" aria-label="Today(&#x27;|')s figures"/);
    for (const label of ["Orders", "Avg. time to accept", "Food sales", "Net to you", "Refunds"]) expect(text).toContain(label);
    expect(text).toContain("42");
    expect(text).toContain("+20% vs last Thu");
    expect(text).toContain("$512.40");
    expect(text).toContain("$471.15");
    expect(text).toContain("$12.50");
    // Sales +16 %, net +17 %, time to accept −20 %: each names its period for a screen reader.
    expect(text.match(/vs last Thu/g)).toHaveLength(4);
    expect(text).not.toContain("Before card processing fees");
  });

  it("STAFF is sent no amounts, so no money column and no refund amount is drawn", () => {
    const text = read(draw(BUSY_DAY_STAFF));
    expect(text).toContain("Avg. time to accept");
    expect(text).toContain("Refunds");
    expect(text).not.toContain("Food sales");
    expect(text).not.toContain("Net to you");
    expect(text).not.toContain("$");
  });

  it("with no day to compare with, the figures stand alone and net keeps its note", () => {
    const text = read(draw(EMPTY_DAY));
    expect(text).not.toContain("vs last");
    expect(text).toContain("—");
    expect(text).toContain("$0.00");
    expect(text).toContain("Before card processing fees");
  });

  it("is worded in each language", () => {
    expect(read(draw(BUSY_DAY, "zh-Hans"))).not.toContain("Food sales");
    expect(read(draw(BUSY_DAY, "fr-CA"))).not.toContain("Net to you");
    expect(read(draw(BUSY_DAY, "zh-Hant"))).not.toContain("Refunds");
  });
});
