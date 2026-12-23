// The whole website order (specs/07 UX-001…007, W3.4): say where you are, find a restaurant, choose, see the full price,
// pay with the test card. Then the dead ends a customer meets: unknown place, closed restaurant, second restaurant.
import { expect, test, type Page } from "@playwright/test";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { expectAccessible, projectLocale } from "./a11y.ts";
import { freshStack } from "./localStack.ts";
import { checkoutReady } from "./placeOrder.ts";

test.beforeAll(freshStack);

const SHOTS = join(import.meta.dirname, "../../../docs/screens/m9");
test.beforeAll(async () => { await mkdir(SHOTS, { recursive: true }); });

type T = ReturnType<typeof projectLocale>["t"];
const shot = (page: Page, name: string, project: string, fullPage = true) => page.screenshot({ path: join(SHOTS, `${name}-${project}.png`), fullPage });

async function findFood(page: Page, t: T, place: string): Promise<void> {
  await page.getByLabel(t("shop.place.label"), { exact: true }).fill(place);
  await page.getByRole("button", { name: t("shop.place.find") }).click();
}

async function chooseMilkTea(page: Page, t: T): Promise<void> {
  await page.getByRole("button", { name: "Classic Milk Tea", exact: true }).click();
  const sheet = page.getByRole("dialog");
  await expect(sheet).toBeVisible();
  for (const name of await sheet.getByRole("group").all()) {
    const radio = name.getByRole("radio").first();
    if (await radio.count()) await radio.check();
  }
  await sheet.getByRole("button", { name: new RegExp(t("shop.item.add", { price: "" }).trim().slice(0, 2)) }).last().click();
  await expect(sheet).toBeHidden();
}

test("a guest finds a restaurant, builds a cart and pays", async ({ page }, info) => {
  const { t } = projectLocale(info);
  const project = info.project.name;
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1, name: t("shop.home.title") })).toBeVisible();
  await expectAccessible(page);
  await shot(page, "home", project);

  await findFood(page, t, "M5V 2T6");
  await page.waitForURL("**/search");
  expect(new URL(page.url()).search).toBe(""); // the place never reaches the address bar
  const store = page.getByRole("link", { name: /Boba Lab/ }).first();
  await expect(store).toBeVisible();
  await expectAccessible(page);
  await shot(page, "search", project);

  await store.click();
  await page.waitForURL("**/s/boba-lab-king");
  await expect(page.getByRole("heading", { level: 1, name: /Boba Lab/ })).toBeVisible();
  await expectAccessible(page);
  await shot(page, "store", project);

  await page.getByRole("button", { name: "Classic Milk Tea", exact: true }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await expectAccessible(page);
  await shot(page, "item", project, false);
  await page.keyboard.press("Escape");
  await chooseMilkTea(page, t);
  await page.getByRole("link", { name: new RegExp(t("shop.bar.view")) }).click();

  await page.waitForURL("**/cart");
  await page.getByRole("button", { name: t("shop.item.more", { name: "Classic Milk Tea" }) }).click();
  const go = page.getByRole("button", { name: new RegExp(`${t("shop.cart.checkout")}.*\\d`) });
  await expect(go).toBeEnabled({ timeout: 10_000 });
  await expectAccessible(page);
  await shot(page, "cart", project);
  const total = /\$\d+\.\d{2}/.exec((await go.textContent()) ?? "")?.[0] ?? "none";
  await go.click();

  await page.waitForURL(/\/c\/[0-9a-f-]{36}$/); // the one-time key left the address bar
  await checkoutReady(page);
  await page.getByLabel(t("checkout.contact.firstName"), { exact: true }).fill("Wei");
  await page.getByLabel(t("checkout.contact.lastInitial"), { exact: true }).fill("L");
  await page.getByLabel(t("checkout.contact.email"), { exact: true }).fill(`shop.${project}@example.test`);
  await page.getByRole("button", { name: t("checkout.contact.save") }).click();
  const pay = page.getByRole("button", { name: /\$\d+\.\d{2}/ });
  await expect(pay).toBeEnabled();
  expect(await pay.textContent()).toContain(total); // the cart promised exactly this
  await pay.click();
  await page.getByRole("button", { name: t("checkout.mock.approve") }).click();
  await page.waitForURL(/\/o\/[0-9a-f-]{36}$/, { timeout: 20_000 });
  await expect(page.getByRole("heading", { level: 1, name: t("track.stage.WAITING_FOR_RESTAURANT", { store: "Boba Lab King St" }) })).toBeVisible();
  await expect(page.getByText(/[0-9A-Z]{3}-[0-9A-Z]{3}/)).toBeVisible();
  await page.goto("/cart");
  await expect(page.getByText(t("shop.cart.emptyTitle"))).toBeVisible(); // a paid cart is gone
});

test("dead ends explain themselves", async ({ page }, info) => {
  const { t } = projectLocale(info);
  await page.goto("/search");
  await expect(page.getByRole("heading", { name: t("shop.search.whereTitle") })).toBeVisible();
  await findFood(page, t, "99");
  await expect(page.getByText(t("shop.place.invalid"))).toBeVisible();
  await expectAccessible(page);
  await findFood(page, t, "K0A 0A1");
  await expect(page.getByText(t("shop.search.empty.NO_LIVE_STORES_NEARBY.title")).or(page.getByText(t("shop.place.notFound")))).toBeVisible();

  await page.goto("/s/paused-poutine");
  await expect(page.getByText(t("shop.store.pausedNote"))).toBeVisible();
  await expectAccessible(page);
  await page.goto("/s/no-such-place");
  await expect(page.getByRole("heading", { name: t("common.notFound.title") })).toBeVisible();
});

test("edit order at checkout returns to the cart", async ({ page }, info) => {
  const { t } = projectLocale(info);
  await page.goto("/s/boba-lab-king");
  await chooseMilkTea(page, t);
  await page.goto("/cart");
  await page.getByRole("button", { name: new RegExp(`${t("shop.cart.checkout")}.*\\d`) }).click();
  await page.waitForURL(/\/c\/[0-9a-f-]{36}$/);
  await page.getByRole("button", { name: t("checkout.summary.editOrder") }).click();
  await page.waitForURL("**/cart");
  await expect(page.getByRole("button", { name: new RegExp(`${t("shop.cart.checkout")}.*\\d`) })).toBeEnabled({ timeout: 10_000 });
});

test("help and legal pages read well", async ({ page }, info) => {
  const { t } = projectLocale(info);
  await page.goto("/help");
  await expect(page.getByRole("heading", { level: 1, name: t("shop.help.title") })).toBeVisible();
  await page.getByText(t("shop.help.charged.q")).click();
  await expect(page.getByText(t("shop.help.charged.a"))).toBeVisible();
  await expectAccessible(page);
  for (const name of ["terms", "privacy", "refunds", "accessibility"] as const) {
    await page.goto(`/legal/${name}`);
    await expect(page.getByRole("heading", { level: 1, name: t(`legal.${name}.title`) })).toBeVisible();
    await expectAccessible(page);
  }
});
