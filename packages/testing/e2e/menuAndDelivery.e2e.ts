// Menu editor and delivery settings (08 §6, §7): option groups, order of items, and how the store delivers after go-live.
import { expect, test, type Page } from "@playwright/test";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { expectAccessible, projectLocale } from "./a11y.ts";
import { E2E_STORE_ID, freshStack } from "./localStack.ts";
import { signIn, webCall } from "./session.ts";

const SHOTS = join(import.meta.dirname, "../../../docs/screens/p0");
interface Draft { readonly menu: { readonly categories: { key: string; name: string; sort: number; name_i18n?: Record<string, string>; available_windows: { from: string; to: string }[] | null }[]; readonly items: { stable_key: string; name: string; group_keys: string[]; category_key: string; sort: number }[]; readonly groups: { stable_key: string; name: string; options: { name: string; price_delta_cents: number }[] }[] } }

/** Rows that change places slide past each other for 0.18 s. Motion moves them in script, so expectAccessible cannot see that and
 *  would measure half-covered buttons. Compared in list order: before the first frame they still stand apart, in their old places. */
const rowsInPlace = (page: Page) => expect.poll(() => page.getByRole("dialog").getByRole("listitem").evaluateAll((rows) => {
  const boxes = rows.map((r) => r.getBoundingClientRect());
  return boxes.every((b, i) => i === 0 || b.top >= (boxes[i - 1]?.bottom ?? 0) - 1);
})).toBe(true);

test.beforeAll(async () => { await freshStack(); await mkdir(SHOTS, { recursive: true }); });

test("an owner makes an option group, adds it to an item and changes the order", async ({ page }, info) => {
  const { t } = projectLocale(info);
  await signIn(page, "owner@chatime.test");
  const draft = () => webCall<Draft>(page, "GET", `/v1/merchant/stores/${E2E_STORE_ID}/menu/draft`);
  await draft(); // makes one if there is none, so there is something to discard
  await webCall(page, "DELETE", `/v1/merchant/stores/${E2E_STORE_ID}/menu/draft`);
  const before = await draft();
  await page.goto("/m/menu");
  await page.getByRole("button", { name: t("menu.library.open", { quantity: before.menu.groups.length }) }).click();
  const sheet = page.getByRole("dialog");
  await expect(sheet.getByRole("heading", { name: t("menu.library.title"), exact: true })).toBeVisible();
  await expectAccessible(page);
  await page.screenshot({ path: join(SHOTS, `option-groups-${info.project.name}.png`) });

  await sheet.getByRole("button", { name: t("menu.library.add"), exact: true }).click();
  await sheet.getByRole("textbox", { name: t("menu.library.name") }).fill("Winter extras");
  const names = sheet.getByLabel(t("menu.library.optionName"), { exact: true });
  await names.nth(0).fill("Cinnamon");
  await names.nth(1).fill("Marshmallow");
  await sheet.getByLabel(t("menu.library.extraFor", { name: "Marshmallow" })).fill("0.75");
  await sheet.getByRole("button", { name: t("common.order.up", { name: "Marshmallow" }) }).click();
  await expect(names.nth(0)).toHaveValue("Marshmallow");
  await rowsInPlace(page);
  await sheet.getByRole("textbox", { name: t("menu.library.name") }).scrollIntoViewIfNeeded(); // a row cut in half by the scroll edge is not a small target
  await expectAccessible(page);
  await page.screenshot({ path: join(SHOTS, `option-group-${info.project.name}.png`) });
  await sheet.getByRole("button", { name: t("menu.library.save") }).click();
  await expect(sheet.getByRole("heading", { name: "Winter extras" })).toBeVisible();
  const group = (await draft()).menu.groups.find((g) => g.name === "Winter extras");
  expect(group?.options.map((o) => [o.name, o.price_delta_cents])).toEqual([["Marshmallow", 75], ["Cinnamon", 0]]);
  await page.keyboard.press("Escape");

  const item = before.menu.items[0];
  if (!item || !group) throw new Error("the seeded menu has items");
  await page.getByRole("button", { name: item.name }).first().click();
  await page.getByLabel(t("menu.library.attach")).selectOption({ label: "Winter extras" });
  await page.getByRole("button", { name: t("menu.actions.save") }).click();
  await expect.poll(async () => (await draft()).menu.items.find((i) => i.stable_key === item.stable_key)?.group_keys).toEqual([...item.group_keys, group.stable_key]);
  await expectAccessible(page);
  await page.goto("/m/menu");

  await page.getByRole("button", { name: t("menu.order.items") }).click();
  const down = page.getByRole("dialog").getByRole("list").getByRole("button").nth(1);
  await down.click();
  await rowsInPlace(page);
  await page.screenshot({ path: join(SHOTS, `dish-order-${info.project.name}.png`) });
  await expectAccessible(page);
  await page.getByRole("button", { name: t("menu.order.save") }).click();
  await expect(page.getByRole("dialog")).toBeHidden();
  await webCall(page, "DELETE", `/v1/merchant/stores/${E2E_STORE_ID}/menu/draft`);
});

test("an owner renames a category, translates it and says when it is served", async ({ page }, info) => {
  const { t } = projectLocale(info);
  await signIn(page, "owner@chatime.test");
  const path = `/v1/merchant/stores/${E2E_STORE_ID}/menu/draft`;
  await webCall(page, "GET", path);
  await webCall(page, "DELETE", path);
  const { menu } = await webCall<Draft>(page, "GET", path);
  const first = [...menu.categories].sort((a, b) => a.sort - b.sort)[0];
  if (!first) throw new Error("the seeded menu has categories");
  await page.goto("/m/menu");
  await page.getByRole("button", { name: first.name }).first().click();
  await page.getByRole("button", { name: t("menu.categories.edit") }).click();
  const sheet = page.getByRole("dialog");
  await sheet.getByLabel(t("menu.categories.name")).fill("Morning drinks");
  await sheet.getByText(t("menu.names.title")).click();
  await sheet.getByLabel("简体中文").fill("早晨饮品");
  await sheet.getByLabel(t("menu.categories.servedAt")).check();
  await sheet.getByLabel(t("menu.categories.from")).first().fill("07:00");
  await sheet.getByLabel(t("menu.categories.to")).first().fill("11:00");
  await expectAccessible(page);
  await page.screenshot({ path: join(SHOTS, `category-${info.project.name}.png`) });
  await sheet.getByRole("button", { name: t("menu.categories.save") }).click();
  await expect(sheet).toBeHidden();
  const saved = (await webCall<Draft>(page, "GET", path)).menu.categories.find((c) => c.key === first.key);
  expect(saved).toMatchObject({ name: "Morning drinks", name_i18n: { "zh-Hans": "早晨饮品" } });
  expect(saved?.available_windows?.[0]).toMatchObject({ from: "07:00", to: "11:00" });
  await expectAccessible(page);
  await page.screenshot({ path: join(SHOTS, `menu-categories-${info.project.name}.png`) });
  await webCall(page, "DELETE", path);
});

test("delivery distance and drivers can change after go-live", async ({ page }, info) => {
  const { t } = projectLocale(info);
  await signIn(page, "owner@chatime.test");
  // Also at the start: a run that stopped halfway leaves its settings behind.
  await resetDelivery(page);
  await page.goto("/m/settings");
  const panel = page.locator("section", { has: page.getByRole("heading", { name: t("settings.delivery.title"), exact: true }) });
  await panel.getByRole("radio", { name: t("onboarding.fulfillment.deliveryOption.BOTH") }).check();
  await panel.getByLabel(t("onboarding.fulfillment.fee")).fill("5.99");
  await panel.getByRole("button", { name: t("settings.delivery.save") }).click();
  await expect(page.getByText(t("settings.delivery.saved"))).toBeVisible();
  await expectAccessible(page);
  await panel.screenshot({ path: join(SHOTS, `delivery-settings-${info.project.name}.png`) });
  const saved = await webCall<{ delivery: { mode: string; own_driver_fee_cents: number } }>(page, "GET", DELIVERY);
  expect(saved.delivery).toMatchObject({ mode: "BOTH", own_driver_fee_cents: 599 });
  await resetDelivery(page);
});

const DELIVERY = `/v1/merchant/stores/${E2E_STORE_ID}/delivery`;
async function resetDelivery(page: Page): Promise<void> {
  const { version } = await webCall<{ version: number }>(page, "GET", DELIVERY);
  await webCall(page, "PUT", DELIVERY, { expected_version: version, delivery: { mode: "MAPLE_COURIERS", radius_m: 5_000, own_driver_fee_cents: null, own_driver_eta_minutes: null } });
}
