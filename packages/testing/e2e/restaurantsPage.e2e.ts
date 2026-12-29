// The page for restaurants (07 §3, /restaurants): it needs no api, so it also runs against a plain `next start` (E2E_WEB_URL).
// Reduced motion shows everything in place; the last tests scroll through it with motion on.
import { expect, test, type Page } from "@playwright/test";
import { join } from "node:path";
import { expectAccessible, projectLocale } from "./a11y.ts";

const SHOTS = join(import.meta.dirname, "../../../docs/screens/p0");
const wide = (page: Page) => (page.viewportSize()?.width ?? 0) > 860;

test.describe("in place", () => {
  test.beforeEach(async ({ page }) => { await page.emulateMedia({ reducedMotion: "reduce" }); });

  test("everything on it can be read and reached", async ({ page }, info) => {
    const { t } = projectLocale(info);
    const wrong: string[] = [];
    page.on("console", (m) => { if (m.type() === "error") wrong.push(m.text()); });
    page.on("pageerror", (e) => wrong.push(e.message));
    await page.goto("/restaurants");
    await expect(page.getByRole("heading", { level: 1, name: t("landing.hero.title") })).toBeVisible();
    await expect(page.locator("h1")).toHaveCount(1);
    await expectAccessible(page);
    await page.screenshot({ path: join(SHOTS, `restaurants-${info.project.name}.png`), fullPage: true });
    expect(await page.locator("body").innerText()).not.toMatch(/landing\.[a-z]/);
    expect(wrong).toEqual([]);
  });

  test("the order runs from the phone to the counter", async ({ page }, info) => {
    const { t } = projectLocale(info), board = page.locator("#try .slab");
    await page.goto("/restaurants");
    await page.getByRole("button", { name: t("landing.sample.sushi.label"), exact: true }).click();
    await expect(board.getByText("K7P-2QX")).toBeVisible();
    for (const act of ["accept", "ready", "hand"] as const) await board.getByRole("button", { name: t(`landing.sample.act.${act}`), exact: true }).click();
    await expect(board.getByText(t("landing.sample.over", { code: "K7P-2QX" }))).toBeVisible();
    await board.getByRole("button", { name: t("landing.sample.again") }).click();
    await expect(board.getByText("EWK-855")).toBeVisible();
  });

  test("the sums follow the sliders, and the answers can be searched", async ({ page }, info) => {
    const { t } = projectLocale(info), sum = page.locator('[data-m="sum"]');
    await page.goto("/restaurants");
    await expect(sum).toContainText("2,508");
    // The sums are there before the page can answer: on a slow machine the first move of the slider is too early.
    await expect(async () => {
      await page.getByRole("slider", { name: t("landing.keep.rate") }).fill("1");
      await page.getByRole("slider", { name: t("landing.keep.rate") }).fill("0");
      await expect(page.getByText(t("landing.keep.less"), { exact: true })).toBeVisible({ timeout: 1_000 });
    }).toPass({ timeout: 20_000 });
    await page.getByRole("searchbox", { name: t("landing.qa.search") }).fill(info.project.name.startsWith("zh") ? "司机" : "drivers");
    const answer = page.getByRole("button", { name: t("landing.qa.drivers.q") });
    await expect(answer).toBeVisible();
    await expectAccessible(page);
  });

});

test.describe("its navigation", () => {
  test.beforeEach(async ({ page }) => { await page.emulateMedia({ reducedMotion: "reduce" }); });

  test("languages: 32 to pick from, the site's own change the whole page", async ({ page }, info) => {
    const { t } = projectLocale(info);
    await page.goto("/restaurants");
    const globe = page.locator(".nv-globe");
    await globe.click();
    await expect(page.locator(".nv-row")).toHaveCount(32);
    await expectAccessible(page);
    await page.getByRole("searchbox", { name: t("landing.nav.findLanguage") }).fill("german");
    await page.getByRole("button", { name: /Deutsch/ }).click();
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Bestellungen aus ChatGPT und Claude, ohne Provision");
    await expect(page.locator("h1 [lang=de]")).toHaveCount(1);
    await globe.click();
    await page.getByRole("button", { name: /العربية/ }).click();
    await expect(page.locator("h1")).toHaveAttribute("dir", "rtl");
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
    await globe.click();
    await page.getByRole("button", { name: /Français/ }).click();
    await expect(page).toHaveURL(/\/fr\/restaurants$/);
    await expect(page.locator("html")).toHaveAttribute("lang", "fr-CA");
    await expect(page.locator("#add footer").getByRole("link", { name: "Aide" })).toHaveAttribute("href", "/fr/help");
    await expect(page.getByRole("heading", { level: 2, name: "Ce qu’il faut avoir" })).toBeVisible();
  });

  test("the navigation works by keyboard and gives focus back", async ({ page }, info) => {
    const { t } = projectLocale(info);
    await page.goto("/restaurants");
    if (!wide(page)) {
      await page.getByRole("button", { name: t("landing.nav.open") }).click();
      await expect(page.locator(".nv-mob")).toBeVisible();
      await expectAccessible(page);
      await page.keyboard.press("Escape");
      await expect(page.getByRole("button", { name: t("landing.nav.open") })).toBeFocused();
      return;
    }
    const how = page.getByRole("button", { name: t("landing.nav.how") });
    await how.focus();
    await page.keyboard.press("ArrowDown");
    await expect(page.locator("#nv-pop a").first()).toBeFocused();
    await page.keyboard.press("ArrowDown");
    await expect(page.locator("#nv-pop a").nth(1)).toBeFocused();
    await expectAccessible(page);
    await page.keyboard.press("Escape");
    await expect(page.locator("#nv-pop")).toHaveCount(0);
    await expect(how).toBeFocused();
  });
});

test("the French page says in the browser what the server wrote", async ({ page }) => {
  const wrong: string[] = [];
  page.on("console", (m) => { if (m.type() === "error") wrong.push(m.text()); });
  await page.goto("/fr/restaurants");
  await expect(page.getByText(/150\sk\$/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Arrêter les noms qui défilent" })).toBeAttached();
  expect(wrong).toEqual([]);
});

test("scrolling brings every section in and leaves nothing hidden", async ({ page }) => {
  test.setTimeout(90_000);
  await page.goto("/restaurants");
  await page.waitForFunction(() => document.querySelectorAll(".ln").length > 0);
  const step = (page.viewportSize()?.height ?? 800) * 0.6;
  for (let y = 0; y < await page.evaluate(() => document.body.scrollHeight); y += step) { await page.evaluate((to) => { window.scrollTo({ top: to, behavior: "instant" }); }, y); await page.waitForTimeout(90); expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), `sideways at ${y}`).toBeLessThanOrEqual(0); }
  await page.waitForTimeout(1_800);
  const hidden = await page.evaluate(() => [...document.querySelectorAll<HTMLElement>("#restaurants-page [data-m], #restaurants-page [data-m] > *")].filter((el) => el.dataset["m"] !== "words" && (el.style.visibility === "hidden" || el.style.opacity === "0")).map((el) => el.dataset["m"] ?? el.className));
  expect(hidden).toEqual([]);
  await expect(page.locator(".ln")).toHaveCount(0);
  await expect(page.locator('[data-m="sum"]')).toContainText("2,508");
});

test("on a wide screen the dishes change as the page scrolls", async ({ page }, info) => {
  test.skip(!wide(page), "phones swipe");
  const { t } = projectLocale(info);
  await page.goto("/restaurants");
  await page.waitForFunction(() => document.querySelector<HTMLElement>("#dishes")?.style.position === "sticky");
  const outer = await page.locator("#dishes").evaluate((el) => { const b = el.parentElement?.getBoundingClientRect(); return { top: (b?.top ?? 0) + window.scrollY, height: b?.height ?? 0, own: el.clientHeight }; });
  const to = async (part: number) => { await page.evaluate((y) => { window.scrollTo({ top: y, behavior: "instant" }); }, outer.top + (outer.height - outer.own) * part); };
  const name = page.locator(".ds-head.on h3");
  for (const [part, key] of [[0.1, "ramen"], [0.4, "rolls"], [0.65, "pizza"], [0.9, "bibimbap"]] as const) { await to(part); await expect(name).toHaveText(`${t(`landing.dishes.${key}.thin`)} ${t(`landing.dishes.${key}.heavy`)}`); }
  await page.getByRole("button", { name: t("landing.dishes.next") }).click();
  await expect(name).toContainText(t("landing.dishes.ramen.heavy"));
});
