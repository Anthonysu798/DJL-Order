// Shared browser-test checks: axe on WCAG 2.2 AA, and no sideways scrolling at any width.
import AxeBuilder from "@axe-core/playwright";
import { getTranslator, type Locale } from "@maple/i18n/server";
import { expect, type Page, type TestInfo } from "@playwright/test";

/** `within`: only that part, for an open menu. Radix hides the page behind it and holds focus inside, which axe reports as hidden focusable content. */
export async function expectAccessible(page: Page, within?: string): Promise<void> {
  // From the top: a button half scrolled under the page header would count as too small.
  await page.evaluate(() => { window.scrollTo({ top: 0, behavior: "instant" }); });
  // A sheet that is still fading in has a lower contrast than the one people read. Scroll-driven ones never finish.
  // Five seconds at most: a toast held open under the pointer pauses its timer bar, and a paused one never finishes either.
  await page.evaluate(() => Promise.race([Promise.allSettled(document.getAnimations().filter((a) => a.timeline === document.timeline && a.effect?.getComputedTiming().endTime !== Infinity).map((a) => a.finished)), new Promise((done) => { setTimeout(done, 5_000); })]));
  // The wait above can end with a toast's own timer: that is the moment it slides away under the edge. Wait until it is gone.
  await page.waitForFunction(() => !document.querySelector("[data-leaving='true']")
    && ![...document.querySelectorAll(".m-toast-time")].some((bar) => bar.getAnimations().some((a) => a.playState === "finished")), undefined, { timeout: 5_000 });
  const axe = new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]);
  const result = await (within ? axe.include(within) : axe).analyze();
  expect(result.violations.map((v) => `${v.id}: ${v.nodes.map((n) => `${n.target.join(" ")} ${n.any[0]?.message ?? ""}`).join(", ")}`)).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), "sideways scroll").toBeLessThanOrEqual(0);
}

export function projectLocale(info: TestInfo) {
  const locale: Locale = info.project.name.startsWith("zh") ? "zh-Hans" : "en-CA";
  return { locale, t: getTranslator(locale) };
}
