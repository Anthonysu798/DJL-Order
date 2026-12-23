// The kitchen sees who is coming, when, and that they are at the counter (08 §4.5, DLV-014).
import { expect, test } from "@playwright/test";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { expectAccessible, projectLocale } from "./a11y.ts";
import { courierNow, freshStack } from "./localStack.ts";
import { deliveryAsGuest, TWO_TEAS } from "./placeOrder.ts";
import { signIn } from "./session.ts";

const SHOTS = join(import.meta.dirname, "../../../docs/screens/m10");
test.beforeAll(async () => { await freshStack(); await mkdir(SHOTS, { recursive: true }); });

test("DLV-014: the board names the courier, says when they come, and then that they are here", async ({ page, browser }, info) => {
  test.setTimeout(90_000);
  const { t } = projectLocale(info);
  const project = info.project.name;
  const id = await deliveryAsGuest(page, t, `courier.${project}@example.test`, { ...TWO_TEAS, fulfillment: "DELIVERY" });
  const code = /[A-Z0-9]{3}-[A-Z0-9]{3}/.exec(await page.getByText(/[A-Z0-9]{3}-[A-Z0-9]{3}/).first().innerText())?.[0] ?? "none";

  const context = await browser.newContext({ viewport: page.viewportSize(), locale: info.project.use.locale, colorScheme: info.project.use.colorScheme });
  const kitchen = await context.newPage();
  await signIn(kitchen, "owner@chatime.test");
  await kitchen.goto("/m/orders");
  const card = kitchen.getByRole("article", { name: Array.from(code).join(" ") });
  await card.getByRole("button", { name: t("board.actions.accept"), exact: true }).click();
  await kitchen.getByRole("dialog").getByRole("button", { name: t("board.accept.confirm", { minutes: 15 }) }).click();
  await expect(card.getByText(t("board.courier.WAITING"))).toBeVisible({ timeout: 15_000 });

  await expect(async () => { await courierNow(id, "ASSIGNED", "Priya", 9); }).toPass({ timeout: 20_000 });
  await kitchen.reload();
  await expect(card.getByText(t("board.courier.ASSIGNED", { name: "Priya" }))).toBeVisible();
  await expect(card.getByText(new RegExp(t("board.courier.here", { time: "@" }).replace("@", ".*\\d")))).toBeVisible();
  await expectAccessible(kitchen);
  await card.scrollIntoViewIfNeeded();
  await kitchen.screenshot({ path: join(SHOTS, `board-courier-${project}.png`) });
  await courierNow(id, "AT_PICKUP", "Priya", 0);
  await kitchen.reload();
  await expect(card.getByText(t("board.courier.ARRIVED", { name: "Priya" }))).toBeVisible();
  await context.close();
});
