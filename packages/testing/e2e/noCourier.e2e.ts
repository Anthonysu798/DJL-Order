// No courier can be found (05 §6.1, EC-121): the customer turns the delivery into a pickup and gets the delivery fee back.
import { expect, test } from "@playwright/test";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { expectAccessible, projectLocale } from "./a11y.ts";
import { freshStack, loseCourier } from "./localStack.ts";
import { deliveryAsGuest, TWO_TEAS } from "./placeOrder.ts";
import { signIn } from "./session.ts";

const SHOTS = join(import.meta.dirname, "../../../docs/screens/m10");
test.beforeAll(async () => { await freshStack(); await mkdir(SHOTS, { recursive: true }); });

test("EC-121: without a courier the customer picks the order up instead", async ({ page, browser }, info) => {
  test.setTimeout(90_000);
  const { t } = projectLocale(info);
  const project = info.project.name;
  const id = await deliveryAsGuest(page, t, `nocourier.${project}@example.test`, { ...TWO_TEAS, fulfillment: "DELIVERY" });
  const code = /[A-Z0-9]{3}-[A-Z0-9]{3}/.exec(await page.getByText(/[A-Z0-9]{3}-[A-Z0-9]{3}/).first().innerText())?.[0] ?? "none";

  const kitchen = await (await browser.newContext()).newPage();
  await signIn(kitchen, "owner@chatime.test");
  await kitchen.goto("/m/orders");
  const card = kitchen.getByRole("article", { name: Array.from(code).join(" ") });
  await card.getByRole("button", { name: t("board.actions.accept"), exact: true }).click();
  await kitchen.getByRole("dialog").getByRole("button", { name: t("board.accept.confirm", { minutes: 15 }) }).click();
  await expect(card.getByText(t("board.courier.WAITING"))).toBeVisible({ timeout: 15_000 });
  await loseCourier(id);

  await page.reload();
  await expect(page.getByRole("heading", { level: 1, name: t("track.noCourier.title") })).toBeVisible();
  await expectAccessible(page);
  await page.screenshot({ path: join(SHOTS, `no-courier-${project}.png`), fullPage: true });
  await page.getByRole("button", { name: t("track.noCourier.pickup") }).click();
  const dialog = page.getByRole("alertdialog");
  await expect(dialog.getByRole("heading", { name: t("track.noCourier.confirm.PICKUP.title") })).toBeVisible();
  await expectAccessible(page);
  await page.screenshot({ path: join(SHOTS, `no-courier-confirm-${project}.png`) });
  await dialog.getByRole("button", { name: t("track.noCourier.confirm.PICKUP.yes") }).click();
  await expect(page.getByRole("heading", { name: t("track.pickupCode.title") })).toBeVisible({ timeout: 25_000 });
  await expect(page.getByText(t("track.paymentTo.partiallyRefunded", { card: "Visa ••4242" }))).toBeVisible({ timeout: 25_000 });
  await page.screenshot({ path: join(SHOTS, `no-courier-pickup-${project}.png`), fullPage: true });
});
