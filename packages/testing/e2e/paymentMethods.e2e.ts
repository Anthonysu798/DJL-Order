// /account/payment-methods (07 §8.4): save a card with the chat box left alone, allow it afterwards, take it back, remove it.
import { expect, test } from "@playwright/test";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { expectAccessible, projectLocale } from "./a11y.ts";
import { freshStack } from "./localStack.ts";
import { payAsGuest } from "./placeOrder.ts";
import { latestCode } from "./session.ts";

test.beforeAll(freshStack);
const SHOTS = join(import.meta.dirname, "../../../docs/screens/p1");
test.beforeAll(async () => { await mkdir(SHOTS, { recursive: true }); });

test("save a card, allow it in chats, stop that, and remove it", async ({ page }, info) => {
  const { t } = projectLocale(info);
  const shot = (name: string) => page.screenshot({ path: join(SHOTS, `${name}-${info.project.name}.png`), fullPage: true });
  const email = `cards.${info.project.name}.${Date.now()}@example.test`;
  await payAsGuest(page, t, email); // an account is made with the first order

  await page.goto("/account");
  const since = Date.now();
  await page.getByLabel(t("account.signIn.email"), { exact: true }).fill(email);
  await page.getByRole("button", { name: t("auth.email.submit") }).click();
  await page.getByLabel(t("auth.code.label"), { exact: true }).fill(await latestCode(email, since));
  await page.getByRole("button", { name: t("auth.code.submit"), exact: true }).click();
  await page.getByRole("link", { name: t("cards.manage") }).click();
  await expect(page.getByRole("heading", { level: 1, name: t("cards.title") })).toBeVisible();
  await expect(page.getByText(t("cards.empty"))).toBeVisible();
  await expectAccessible(page);

  await page.getByRole("button", { name: t("cards.add") }).click();
  const box = page.getByRole("checkbox", { name: t("cards.allow") });
  await expect(box).not.toBeChecked();
  await page.getByRole("radio", { name: t("cards.test.works") }).click();
  await expectAccessible(page);
  await shot("cards-add");
  await page.getByRole("button", { name: t("cards.save") }).click();

  const card = t("cards.label", { brand: "Visa", last4: "4242" });
  await expect(page.getByText(card, { exact: true })).toBeVisible();
  await expect(page.getByText(t("cards.added"))).toBeVisible();
  const allow = page.getByRole("checkbox", { name: t("cards.allowFor", { card }) });
  await expect(allow).not.toBeChecked();
  await allow.click();
  await expect(page.getByText(t("cards.allowed"))).toBeVisible();
  await expect(allow).toBeChecked();
  await expectAccessible(page);
  await shot("cards");
  await page.reload();
  await expect(allow).toBeChecked();
  await allow.click();
  await expect(page.getByText(t("cards.stopped"))).toBeVisible();

  await page.getByRole("button", { name: t("cards.removeOne", { card }) }).click();
  await expectAccessible(page);
  await page.getByRole("button", { name: t("cards.remove"), exact: true }).last().click();
  await expect(page.getByText(t("cards.removed"))).toBeVisible();
  await expect(page.getByText(card, { exact: true })).toHaveCount(0);
});
