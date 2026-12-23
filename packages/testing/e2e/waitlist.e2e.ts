// EC-003: DJL Order isn't in this city yet, so a person leaves an email; restaurants do the same while sign-ups are off
// (09 §3). Staff then tell a city that opened, and the email that arrives is the only one.
import { expect, test } from "@playwright/test";
import { join } from "node:path";
import { expectAccessible, projectLocale } from "./a11y.ts";
import { freshStack, restaurantSignUps } from "./localStack.ts";
import { latestMail, signIn, webCall } from "./session.ts";

const SHOTS = join(import.meta.dirname, "../../../docs/screens/p0");

test.beforeAll(freshStack);
test.afterAll(() => restaurantSignUps(true));

test("someone where DJL Order isn't yet asks for one email", async ({ page }, info) => {
  const { t } = projectLocale(info);
  await page.goto("/search");
  await page.getByLabel(t("shop.place.label"), { exact: true }).fill("Vancouver");
  await page.getByRole("button", { name: t("shop.place.find") }).click();
  await page.getByRole("link", { name: t("waitlist.submit") }).click();
  await expect(page).toHaveURL(/\/waitlist\?city=Vancouver$/);
  const city = page.getByLabel(t("waitlist.city"));
  await expect(city).toHaveValue("Vancouver");
  await page.getByRole("button", { name: t("waitlist.submit") }).click();
  await expect(page.getByText(t("waitlist.problem.email"))).toBeVisible();
  await expectAccessible(page);
  await page.screenshot({ path: join(SHOTS, `waitlist-${info.project.name}.png`), fullPage: true });
  await page.getByLabel(t("waitlist.email")).fill(`wait.${info.project.name}@example.test`);
  await page.getByRole("button", { name: t("waitlist.submit") }).click();
  await expect(page.getByText(t("waitlist.problem.province"))).toBeVisible();
  await expectAccessible(page);
  await page.getByLabel(t("checkout.address.province")).selectOption("BC");
  await page.getByRole("button", { name: t("waitlist.submit") }).click();
  await expect(page.getByText(t("waitlist.doneTitle"))).toBeVisible();
  await expectAccessible(page);
  await page.screenshot({ path: join(SHOTS, `waitlist-done-${info.project.name}.png`), fullPage: true });
  await page.getByRole("link", { name: t("waitlist.leave.link") }).click();
  await expect(page.getByRole("heading", { level: 1, name: t("waitlist.leave.title") })).toBeVisible();
  await page.getByRole("button", { name: t("waitlist.leave.submit") }).click();
  await expect(page.getByText(t("waitlist.problem.email"))).toBeVisible();
  await expectAccessible(page);
  await page.screenshot({ path: join(SHOTS, `waitlist-leave-${info.project.name}.png`), fullPage: true });
  await page.getByLabel(t("waitlist.email")).fill(`wait.${info.project.name}@example.test`);
  await page.getByRole("button", { name: t("waitlist.leave.submit") }).click();
  await expect(page.getByText(t("waitlist.leave.doneTitle"))).toBeVisible();
  await expectAccessible(page);
});

test("a restaurant finds sign-ups paused and leaves an email", async ({ page }, info) => {
  const { t } = projectLocale(info);
  await restaurantSignUps(false);
  try {
    await page.goto("/sign-in?mode=signup");
    await expect(page).toHaveURL(/\/waitlist\?for=restaurant$/);
    await expect(page.getByRole("heading", { level: 1, name: t("waitlist.restaurant.title") })).toBeVisible();
    await expectAccessible(page);
  } finally { await restaurantSignUps(true); }
  await page.goto("/sign-in?mode=signup");
  await expect(page).toHaveURL(/\/sign-in\?mode=signup$/);
});

test("staff tell a city that opened, once", async ({ page }, info) => {
  const { t, locale } = projectLocale(info);
  const email = `open.${info.project.name}.${Date.now()}@example.test`;
  await signIn(page, "ops@test.maple");
  await webCall(page, "POST", "/v1/waitlist", { kind: "CUSTOMER", email, place: "Toronto", province: "ON", locale });
  await webCall(page, "POST", "/v1/waitlist", { kind: "RESTAURANT", email, place: "Halifax", province: "NS", locale });
  await webCall(page, "POST", "/v1/waitlist", { kind: "CUSTOMER", email, place: "Salaberry-de-Valleyfield", province: "QC", locale });
  await page.goto("/admin/waitlist");
  await expect(page.getByText(t("waitlistConsole.noStores")).first()).toBeVisible();
  await expectAccessible(page);
  await page.screenshot({ path: join(SHOTS, `waitlist-console-${info.project.name}.png`), fullPage: true });
  const toronto = page.getByRole("listitem").filter({ hasText: "Toronto, ON" });
  await toronto.getByRole("button", { name: t("waitlistConsole.tell") }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("textbox").fill("Browser test, please ignore");
  await expectAccessible(page);
  await page.screenshot({ path: join(SHOTS, `waitlist-tell-${info.project.name}.png`) });
  const since = Date.now();
  await dialog.getByRole("button", { name: t("waitlistConsole.tell") }).click();
  await expect(dialog).toBeHidden();
  await expect(toronto).toHaveCount(0);
  expect(await latestMail(email, since, /(https?:\/\/\S+\/search)/)).toContain("/search");
});
