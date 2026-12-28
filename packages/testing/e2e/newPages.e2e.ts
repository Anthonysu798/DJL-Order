// The staff Finance page (09 §7), "connect ChatGPT or Claude" (06 §11) and the restaurant's switch for calls (08 §4.4).
import { expect, test } from "@playwright/test";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { expectAccessible, projectLocale } from "./a11y.ts";
import { latestCode, signIn } from "./session.ts";
import { E2E_STORE_ID, freshStack } from "./localStack.ts";
import { handOver, payAsGuest } from "./placeOrder.ts";

const SHOTS = join(import.meta.dirname, "../../../docs/screens/m12");
test.beforeAll(async () => { await freshStack(); await mkdir(SHOTS, { recursive: true }); });

test("staff see what we earned per day, and support staff don't", async ({ page, browser }, info) => {
  test.setTimeout(120_000);
  const { t } = projectLocale(info);
  const orderId = await payAsGuest(page, t, `books.${Date.now()}@example.test`);
  const manager = await (await browser.newContext({ ...info.project.use })).newPage();
  await signIn(manager, "owner@chatime.test");
  await handOver(manager, E2E_STORE_ID, orderId);
  await manager.context().close();
  const staff = await (await browser.newContext({ ...info.project.use })).newPage();
  await signIn(staff, "admin@test.maple");
  await staff.goto("/admin/finance");
  await expect(staff.getByRole("heading", { level: 1, name: t("books.title") })).toBeVisible();
  await expect(staff.getByRole("region", { name: t("books.days") }).getByRole("row").nth(1)).toBeVisible();
  await expectAccessible(staff);
  await staff.screenshot({ path: join(SHOTS, `finance-${info.project.name}.png`), fullPage: true });
  await staff.getByRole("button", { name: t("books.lastDays", { count: 7 }) }).click();
  await expect(staff.getByRole("button", { name: t("books.lastDays", { count: 7 }) })).toHaveAttribute("aria-pressed", "true");
  await staff.context().close();
  const support = await (await browser.newContext({ ...info.project.use })).newPage();
  await signIn(support, "support@test.maple");
  await support.goto("/admin/finance");
  await expect(support.getByRole("region", { name: t("books.days") })).toHaveCount(0);
  await support.context().close();
});

test("connecting an assistant: signed out leads through the sign-in and back, and nothing happens before the press", async ({ page }, info) => {
  const { t } = projectLocale(info);
  const email = `assistant.${info.project.name}.${Date.now()}@example.test`;
  const calls: string[] = [];
  page.on("request", (r) => { if (r.url().includes("/v1/me/connect")) calls.push(r.method()); });
  await payAsGuest(page, t, email); // makes the account
  await page.goto("/account/connect?external_auth_id=ext_auth_01HXYZ");
  await page.waitForURL("**/account/sign-in**");
  const field = page.getByLabel(t("signin.email"), { exact: true });
  const send = page.getByRole("button", { name: t("signin.submit") });
  await expect(async () => { await field.fill(""); await field.fill(email); await expect(send).toBeEnabled({ timeout: 1_000 }); }).toPass({ timeout: 15_000 });
  const since = Date.now();
  await send.click();
  await page.getByLabel(t("verify.codeLabel"), { exact: true }).fill(await latestCode(email, since));
  await page.waitForURL("**/account/connect?external_auth_id=ext_auth_01HXYZ", { timeout: 20_000 });
  await expect(page.getByRole("button", { name: t("connect.action"), exact: true })).toBeVisible();
  await expect(page.getByText(t("connect.stranger"))).toBeVisible();
  await expectAccessible(page);
  await page.screenshot({ path: join(SHOTS, `connect-${info.project.name}.png`), fullPage: true });
  expect(calls).toEqual([]);
  await page.goto("/account/connect");
  await expect(page.getByText(t("connect.over"))).toBeVisible();
  await expect(page.getByRole("button", { name: t("connect.action"), exact: true })).toHaveCount(0);
});

test("the restaurant can switch off the call about a waiting order", async ({ page }, info) => {
  const { t } = projectLocale(info);
  await signIn(page, "owner@chatime.test");
  await page.goto("/m/settings");
  const call = page.getByRole("checkbox", { name: t("settings.ordering.callOn") });
  await expect(call).toBeChecked();
  await call.uncheck();
  await page.getByRole("button", { name: t("settings.save"), exact: true }).click();
  await expect(page.getByText(t("settings.saved"))).toBeVisible();
  await expectAccessible(page);
  await page.screenshot({ path: join(SHOTS, `settings-call-${info.project.name}.png`), fullPage: true });
  await page.reload();
  await expect(call).not.toBeChecked();
  await call.check();
  await page.getByRole("button", { name: t("settings.save"), exact: true }).click();
  await expect(page.getByText(t("settings.saved"))).toBeVisible();
});
