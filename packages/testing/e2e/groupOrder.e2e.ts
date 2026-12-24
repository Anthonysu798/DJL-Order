// A group order in the browser (03 CART-015): the organizer shares a link, a friend without an account chooses a dish, the
// organizer pays for everything, and the friend sees that it was ordered.
import { expect, test } from "@playwright/test";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { expectAccessible, projectLocale } from "./a11y.ts";
import { freshStack } from "./localStack.ts";
import { checkoutReady, chooseMilkTea } from "./placeOrder.ts";

const SHOTS = join(import.meta.dirname, "../../../docs/screens/m11");
test.beforeAll(async () => { await freshStack(); await mkdir(SHOTS, { recursive: true }); });

test("CART-015: a friend adds a dish through the link, the organizer pays for all of it", async ({ page, browser }, info) => {
  test.setTimeout(150_000);
  const { t } = projectLocale(info);
  const shot = (p: typeof page, name: string) => p.screenshot({ path: join(SHOTS, `${name}-${info.project.name}.png`), fullPage: true });

  await page.goto("/s/boba-lab-king");
  await chooseMilkTea(page, t);
  await page.goto("/cart");
  await page.getByRole("button", { name: t("group.host.start") }).click();
  const form = page.getByRole("dialog");
  await form.getByLabel(t("group.host.name"), { exact: true }).fill("Wei");
  await form.getByLabel(t("group.host.limit"), { exact: true }).fill("30");
  await expectAccessible(page);
  await shot(page, "group-start");
  await form.getByRole("button", { name: t("group.host.create") }).click();
  await expect(form).toBeHidden();
  const link = await page.getByLabel(t("group.host.link"), { exact: true }).inputValue();
  expect(new URL(link).search).toBe(""); // the key is in the fragment, which no server sees
  await expect(page.getByText(t("group.host.nobody"))).toBeVisible();
  await expectAccessible(page);
  await shot(page, "group-link");

  const friend = await (await browser.newContext({ ...info.project.use })).newPage();
  await friend.goto(new URL(link).pathname + new URL(link).hash);
  await expect(friend.getByRole("heading", { level: 1, name: t("group.friend.invite", { organizer: "Wei" }) })).toBeVisible();
  await expectAccessible(friend);
  await shot(friend, "group-join");
  await friend.getByLabel(t("group.friend.name"), { exact: true }).fill("Mei");
  await friend.getByRole("button", { name: t("group.friend.join") }).click();
  await expect(friend.getByText(t("group.friend.none"))).toBeVisible();
  expect(new URL(friend.url()).hash).toBe(""); // once used, the key leaves the address
  await chooseMilkTea(friend, t);
  await expect(friend.getByText(t("group.friend.yoursTotal"))).toBeVisible();
  await friend.getByRole("switch", { name: t("group.friend.imDone") }).click();
  await expectAccessible(friend);
  await shot(friend, "group-friend");

  await expect(page.getByText("Mei", { exact: true }).first()).toBeVisible({ timeout: 20_000 });
  await expect(page.getByText(t("group.host.done"), { exact: true }).first()).toBeVisible({ timeout: 20_000 });
  await expectAccessible(page);
  await shot(page, "group-host");
  await page.getByRole("button", { name: t("group.host.stop") }).click();
  await expect(page.getByText(t("group.host.closed"))).toBeVisible();
  await expect(friend.getByText(t("group.friend.closedTitle"))).toBeVisible({ timeout: 20_000 });

  const go = page.getByRole("button", { name: new RegExp(`${t("shop.cart.checkout")}.*\\d`) });
  await expect(go).toBeEnabled({ timeout: 10_000 });
  await go.click();
  await page.waitForURL(/\/c\/[0-9a-f-]{36}$/);
  await checkoutReady(page);
  await page.getByLabel(t("checkout.contact.firstName"), { exact: true }).fill("Wei");
  await page.getByLabel(t("checkout.contact.lastInitial"), { exact: true }).fill("L");
  await page.getByLabel(t("checkout.contact.email"), { exact: true }).fill(`group.${Date.now()}@example.test`);
  await page.getByRole("button", { name: t("checkout.contact.save") }).click();
  await page.getByRole("button", { name: /\$\d+\.\d{2}/ }).click();
  await page.getByRole("button", { name: t("checkout.mock.approve") }).click();
  await page.waitForURL(/\/o\/[0-9a-f-]{36}$/, { timeout: 20_000 });
  await expect(friend.getByText(t("group.friend.orderedTitle"), { exact: true })).toBeVisible({ timeout: 30_000 });
  await expectAccessible(friend);
  await shot(friend, "group-ordered");
  await friend.context().close();
});

test("CART-015: a link that is not real says so", async ({ page }, info) => {
  const { t } = projectLocale(info);
  await page.goto(`/g/00000000-0000-7000-8000-00000000dead#k=${"A".repeat(43)}`);
  await expect(page.getByRole("heading", { name: t("group.friend.invalidTitle") })).toBeVisible();
  await expectAccessible(page);
});
