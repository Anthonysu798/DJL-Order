// The customer's own pages after an order (07 UX-007/008): receipt, order again, a second address as the default, the
// saved address at checkout, and a checkout link opened on a second device (EC-061).
import { expect, test } from "@playwright/test";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { expectAccessible, projectLocale } from "./a11y.ts";
import { accountSignIn } from "./customerSignIn.ts";
import { freshStack } from "./localStack.ts";
import { checkoutLink, openCheckout, payAsGuest, TWO_TEAS } from "./placeOrder.ts";
import { webCall } from "./session.ts";

test.beforeAll(freshStack);
const SHOTS = join(import.meta.dirname, "../../../docs/screens/p0");
test.beforeAll(async () => { await mkdir(SHOTS, { recursive: true }); });

test("receipt, order again, default address and the saved address at checkout", async ({ page }, info) => {
  const { t } = projectLocale(info);
  const shot = (name: string) => page.screenshot({ path: join(SHOTS, `${name}-${info.project.name}.png`), fullPage: true });
  const email = `again.${info.project.name}.${Date.now()}@example.test`;
  const orderId = await payAsGuest(page, t, email);
  await page.goto(`/o/${orderId}/receipt`);
  await expect(page.getByRole("button", { name: t("track.receipt.print") })).toBeVisible();
  await expect(page.getByText(t("track.receipt.held"))).toBeVisible();
  await expectAccessible(page);
  await shot("receipt");

  await page.goto("/account");
  await accountSignIn(page, t, email);
  await expect(page.getByRole("heading", { level: 1, name: t("profile.frame.title"), exact: true })).toBeVisible();
  for (const [label, line1] of [["Home", "100 Queen's Park"], ["Work", "100 Queen's Park"]] as const) {
    await webCall(page, "POST", "/v1/me/addresses", { label, line1, line2: null, city: "Toronto", province: "ON", postal_code: "M5S 1A1", notes: null });
  }
  await page.goto("/account/addresses");
  await page.getByRole("button", { name: t("account.addresses.makeDefaultOne", { address: "Work" }) }).click();
  await expect(page.getByText(t("account.addresses.madeDefault"))).toBeVisible();
  await expectAccessible(page);
  await shot("account-addresses");
  await page.getByRole("link", { name: t("account.addresses.editOne", { address: "Work" }) }).click();
  await expect(page.getByLabel(t("places.form.street"), { exact: true })).toHaveValue("100 Queen's Park");
  await page.getByLabel(t("places.form.unit"), { exact: true }).fill("Suite 12");
  await expectAccessible(page);
  await page.getByRole("button", { name: t("account.addresses.save") }).click();
  await page.waitForURL("**/account/addresses");
  await expect(page.getByText(t("places.updated"))).toBeVisible();
  await expect(page.getByText("100 Queen's Park")).toHaveCount(0); // the list never shows the street (06 §7)

  await page.goto("/account/orders");
  await expect(page.getByRole("link", { name: /Boba Lab King St/ }).first()).toBeVisible();
  await expectAccessible(page);
  await shot("account-orders");
  await page.goto(`/o/${orderId}`);
  await page.getByRole("button", { name: t("track.actions.cancel") }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: t("track.cancel.confirm") }).click();
  await expect(page.getByText(t("track.cancel.result.CANCELED_NOT_CHARGED"))).toBeVisible();
  await page.goto("/account/orders");
  await page.getByRole("button", { name: /Boba Lab King St/ }).first().click(); // a finished order can be ordered again
  await page.waitForURL("**/cart");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();

  // A delivery checkout starts from the default address; the other one is a tap away.
  await openCheckout(page, await checkoutLink({ ...TWO_TEAS, fulfillment: "DELIVERY" }));
  await expect(page.getByLabel(t("places.form.unit"), { exact: true })).toHaveValue("Suite 12");
  await expect(page.getByRole("radio", { name: /^Work/ })).toBeChecked();
  await page.getByRole("radio", { name: /^Home/ }).click();
  await expect(page.getByLabel(t("places.form.unit"), { exact: true })).toHaveValue("");
  await expectAccessible(page);
  await shot("checkout-saved-address");
});

test("EC-061: a used checkout link continues on a second device after signing in", async ({ page, browser }, info) => {
  const { t } = projectLocale(info);
  const email = `second.${info.project.name}.${Date.now()}@example.test`;
  const first = await (await browser.newContext({ ...info.project.use })).newPage();
  await payAsGuest(first, t, email); // now there is an account to sign in to
  const url = new URL(await checkoutLink());
  await openCheckout(first, url.href);
  await first.getByLabel(t("checkout.contact.firstName"), { exact: true }).fill("Wei");
  await first.getByLabel(t("checkout.contact.lastInitial"), { exact: true }).fill("L");
  await first.getByLabel(t("checkout.contact.email"), { exact: true }).fill(email);
  await first.getByRole("button", { name: t("checkout.contact.save") }).click();
  await expect(first.getByRole("button", { name: /\$\d+\.\d{2}/ })).toBeEnabled();

  await page.goto(url.pathname + url.hash);
  await expect(page.getByText(t("checkout.link.usedTitle"))).toBeVisible();
  await expectAccessible(page);
  await page.screenshot({ path: join(SHOTS, `checkout-link-used-${info.project.name}.png`), fullPage: true });
  await page.getByRole("link", { name: t("checkout.link.signIn") }).click();
  await accountSignIn(page, t, email);
  await page.waitForURL(`**${url.pathname}`);
  await expect(page.getByRole("button", { name: /\$\d+\.\d{2}/ })).toBeVisible();
  await first.reload();
  await expect(first.getByText(t("checkout.link.invalidTitle"))).toBeVisible();
  await first.context().close();
});
