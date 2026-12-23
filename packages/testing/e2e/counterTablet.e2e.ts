// The counter tablet (08 §4.4, §4.7, §7a): a shift, an order accepted with no connection, and the store's own tablet
// sign-in that a manager can take away.
import { expect, test } from "@playwright/test";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { expectAccessible, projectLocale } from "./a11y.ts";
import { E2E_STORE_ID, freshStack } from "./localStack.ts";
import { payAsGuest } from "./placeOrder.ts";
import { signIn, webCall } from "./session.ts";

const SHOTS = join(import.meta.dirname, "../../../docs/screens/p0");
test.beforeAll(async () => { await freshStack(); await mkdir(SHOTS, { recursive: true }); });

interface Orders { readonly orders: { readonly order_id: string; readonly short_code: string; readonly status: string }[] }

test("MRC-012: an order accepted without a connection is kept and sent once the tablet is back", async ({ page, browser, context }, info) => {
  const { t } = projectLocale(info);
  await signIn(page, "owner@chatime.test");
  const customer = await (await browser.newContext()).newPage();
  const id = await payAsGuest(customer, t, `offline.${info.project.name}@example.test`);
  const find = async () => (await webCall<Orders>(page, "GET", `/v1/merchant/orders?store_id=${E2E_STORE_ID}&view=live`)).orders.find((o) => o.order_id === id);
  await page.goto("/m/orders");
  await page.getByRole("button", { name: t("board.shift.start") }).click();
  await expect(page.getByRole("button", { name: t("board.shift.end") })).toBeVisible();
  const code = (await find())?.short_code ?? "none";
  const card = page.getByRole("article", { name: Array.from(code).join(" ") });
  await expect(card).toBeVisible();

  await context.setOffline(true);
  await card.getByRole("button", { name: t("board.actions.accept"), exact: true }).click();
  await page.getByRole("dialog").getByRole("button", { name: /\d+/ }).last().click();
  await expect(card.getByText(t("board.card.unsent", { action: t("board.unsent.accept") }))).toBeVisible();
  await page.screenshot({ path: join(SHOTS, `offline-accept-${info.project.name}.png`) });
  await context.setOffline(false);
  await expect(card.getByRole("button", { name: t("board.actions.markReady") })).toBeVisible({ timeout: 40_000 });
  expect((await find())?.status).toMatch(/ACCEPTED|PREPARING/);
  await customer.context().close();
});

test("a manager turns a screen into the store tablet, and takes it away from another one", async ({ page, browser }, info) => {
  const { t } = projectLocale(info);
  const counter = await (await browser.newContext()).newPage();
  await signIn(counter, "owner@chatime.test");
  await counter.goto("/m/settings");
  await counter.getByRole("button", { name: t("settings.devices.setUp") }).click();
  await expectAccessible(counter);
  await counter.getByRole("dialog").getByRole("button", { name: t("settings.devices.setUpConfirm") }).click();
  await counter.waitForURL(/\/m\/orders/);
  await expect(counter.getByRole("heading", { name: t("board.title"), exact: true })).toBeVisible();
  expect((await webCall<{ stores: { role: string }[] }>(counter, "GET", "/v1/merchant/me")).stores.map((s) => s.role)).toEqual(["STAFF"]);

  await signIn(page, "owner@chatime.test");
  await page.goto("/m/settings");
  const panel = page.locator("section", { has: page.getByRole("heading", { name: t("settings.devices.title") }) });
  const row = panel.getByRole("listitem").filter({ hasText: t("settings.devices.tablet") }).first();
  await expect(row).toContainText(t("settings.devices.receiving"));
  await expectAccessible(page);
  await panel.screenshot({ path: join(SHOTS, `order-screens-${info.project.name}.png`) });
  await row.getByRole("button").click();
  await page.getByRole("dialog").getByRole("button").last().click();
  await expect(page.getByRole("dialog")).toBeHidden();
  await counter.reload();
  await expect(counter).toHaveURL(/sign-in/);
  await counter.context().close();
});
