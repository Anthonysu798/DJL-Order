// A guest opens a checkout link from an assistant, adds contact details, pays with the test card and lands on the
// order page with the restaurant's order code (specs/03 §5.2, 04 §12 scenario 1, 07 §5). Labels come from the i18n
// catalogs, so the same steps run in every locale.
import { getTranslator, type Locale } from "@maple/i18n/server";
import { expect, test } from "@playwright/test";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { expectAccessible } from "./a11y.ts";
import { checkoutLink, openCheckout } from "./placeOrder.ts";
import { freshStack } from "./localStack.ts";

test.beforeAll(freshStack);

const SHOTS = join(import.meta.dirname, "../../../docs/screens/m3");

test("guest pays with the test card and sees the restaurant's order code", async ({ page }, info) => {
  const locale: Locale = info.project.name.startsWith("zh") ? "zh-Hans" : "en-CA";
  const t = getTranslator(locale);
  await mkdir(SHOTS, { recursive: true });

  await openCheckout(page, await checkoutLink());
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(page).toHaveURL(/\/c\/[0-9a-f-]{36}$/); // the one-time key left the address bar
  await expectAccessible(page);
  await page.screenshot({ path: join(SHOTS, `checkout-${info.project.name}.png`), fullPage: true });

  await page.getByLabel(t("checkout.contact.firstName"), { exact: true }).fill("Wei");
  await page.getByLabel(t("checkout.contact.lastInitial"), { exact: true }).fill("L");
  await page.getByLabel(t("checkout.contact.email"), { exact: true }).fill(`e2e.${info.project.name}@example.test`);
  await page.getByRole("button", { name: t("checkout.contact.save") }).click();
  const pay = page.getByRole("button", { name: /\$\d+\.\d{2}/ });
  await expect(pay).toBeEnabled();
  await expectAccessible(page);
  await pay.click();

  await page.getByRole("button", { name: t("checkout.mock.approve") }).click();
  await page.waitForURL(/\/o\/[0-9a-f-]{36}$/, { timeout: 20_000 });
  await expect(page.getByRole("heading", { level: 1, name: t("track.stage.WAITING_FOR_RESTAURANT", { store: "Boba Lab King St" }) })).toBeVisible();
  await expect(page.getByText(/[0-9A-Z]{3}-[0-9A-Z]{3}/)).toBeVisible();
  await expectAccessible(page);
  await page.screenshot({ path: join(SHOTS, `order-${info.project.name}.png`), fullPage: true });
});
