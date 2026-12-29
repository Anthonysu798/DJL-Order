// Stars for a finished order (07 §15): the guest collects it, gives stars on its page, changes them, and finds them again.
import { expect, test } from "@playwright/test";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { expectAccessible, projectLocale } from "./a11y.ts";
import { E2E_STORE_ID, freshStack } from "./localStack.ts";
import { handOver, payAsGuest } from "./placeOrder.ts";
import { signIn } from "./session.ts";

const SHOTS = join(import.meta.dirname, "../../../docs/screens/m12");
test.beforeAll(async () => { await freshStack(); await mkdir(SHOTS, { recursive: true }); });

test("a guest gives stars after collecting the order, and can change them", async ({ page, browser }, info) => {
  test.setTimeout(120_000);
  const { t } = projectLocale(info);
  const orderId = await payAsGuest(page, t, `stars.${Date.now()}@example.test`);
  await expect(page.getByRole("heading", { name: t("track.rate.title") })).toHaveCount(0); // nothing to say about it yet
  const manager = await (await browser.newContext({ ...info.project.use })).newPage();
  await signIn(manager, "owner@chatime.test");
  await handOver(manager, E2E_STORE_ID, orderId);
  await manager.context().close();
  const food = page.getByRole("group", { name: t("track.rate.food") });
  // Stars come once the card was charged. Here that takes a second after the handover; for people it is long done by then.
  await expect(async () => { await page.reload(); await expect(food).toBeVisible({ timeout: 3_000 }); }).toPass({ timeout: 30_000 });
  await expect(page.getByRole("group", { name: t("track.rate.delivery") })).toHaveCount(0); // they collected it
  const send = page.getByRole("button", { name: t("track.rate.send"), exact: true });
  await expect(send).toBeDisabled();
  await food.getByRole("radio", { name: t("track.rate.stars", { count: 4 }) }).check();
  await send.click();
  await expect(page.getByText(t("track.rate.thanks"))).toBeVisible();
  await expectAccessible(page);
  await page.screenshot({ path: join(SHOTS, `rate-order-${info.project.name}.png`), fullPage: true });
  await page.reload();
  await expect(food.getByRole("radio", { name: t("track.rate.stars", { count: 4 }) })).toBeChecked();
  await food.getByRole("radio", { name: t("track.rate.stars", { count: 4 }) }).press("ArrowRight"); // five, by keyboard
  await page.getByRole("button", { name: t("track.rate.change"), exact: true }).click();
  await expect(page.getByText(t("track.rate.thanks"))).toBeVisible();
});
