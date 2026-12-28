// Shared browser-test checks: axe on WCAG 2.2 AA, and no sideways scrolling at any width.
import AxeBuilder from "@axe-core/playwright";
import { getTranslator, type Locale } from "@maple/i18n/server";
import { expect, type Page, type TestInfo } from "@playwright/test";

type Violations = Awaited<ReturnType<AxeBuilder["analyze"]>>["violations"];

/** A link that lies half behind the bar at the foot of a phone counts as too small, though it is clear once the page is
 *  scrolled. So whatever failed "target-size" at the top is measured again at the bottom: only what fails in both stays. */
async function reallyTooSmall(page: Page, violations: Violations, within?: string): Promise<Violations> {
  if (!violations.some((v) => v.id === "target-size")) return violations;
  await page.evaluate(() => { window.scrollTo({ top: document.documentElement.scrollHeight, behavior: "instant" }); });
  const sizes = new AxeBuilder({ page }).withRules(["target-size"]);
  const below = await (within ? sizes.include(within) : sizes).analyze();
  const still = new Set(below.violations.flatMap((v) => v.nodes.map((n) => n.target.join(" "))));
  return violations.map((v) => (v.id === "target-size" ? { ...v, nodes: v.nodes.filter((n) => still.has(n.target.join(" "))) } : v)).filter((v) => v.nodes.length > 0);
}

/** `within`: only that part, for an open menu. Radix hides the page behind it and holds focus inside, which axe reports as hidden focusable content. */
export async function expectAccessible(page: Page, within?: string): Promise<void> {
  // From the top: a button half scrolled under the page header would count as too small.
  await page.evaluate(() => { window.scrollTo({ top: 0, behavior: "instant" }); });
  // A sheet that is still fading in has a lower contrast than the one people read. Scroll-driven ones never finish.
  // Five seconds at most: a toast held open under the pointer pauses its timer bar, and a paused one never finishes either.
  // And again until nothing new has started: on a slow machine the page's own fade can begin after the first look.
  await page.evaluate(async () => {
    const until = performance.now() + 5_000;
    const moving = () => document.getAnimations().filter((a) => a.timeline === document.timeline && a.playState !== "finished" && a.effect?.getComputedTiming().endTime !== Infinity);
    for (let quiet = 0; quiet < 3 && performance.now() < until;) {
      quiet = moving().length === 0 ? quiet + 1 : 0;
      await new Promise((r) => { setTimeout(r, 60); });
    }
  });
  // The wait above can end with a toast's own timer: that is the moment it slides away under the edge. Wait until it is gone.
  await page.waitForFunction(() => !document.querySelector("[data-leaving='true']")
    && ![...document.querySelectorAll(".m-toast-time")].some((bar) => bar.getAnimations().some((a) => a.playState === "finished")), undefined, { timeout: 5_000 });
  const axe = new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]);
  const result = await (within ? axe.include(within) : axe).analyze();
  const violations = await reallyTooSmall(page, result.violations, within);
  expect(violations.map((v) => `${v.id}: ${v.nodes.map((n) => `${n.target.join(" ")} ${n.any[0]?.message ?? ""}`).join(", ")}`)).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), "sideways scroll").toBeLessThanOrEqual(0);
}

export function projectLocale(info: TestInfo) {
  const locale: Locale = info.project.name.startsWith("zh") ? "zh-Hans" : "en-CA";
  return { locale, t: getTranslator(locale) };
}
