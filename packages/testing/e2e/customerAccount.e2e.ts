// The customer's own pages after an order (07 UX-007/008): receipt, order again, a second address as the default, the
// saved address at checkout, and a checkout link opened on a second device (EC-061).
import { expect, test, type Page } from "@playwright/test";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { expectAccessible, projectLocale } from "./a11y.ts";
import { freshStack } from "./localStack.ts";
import { checkoutLink, openCheckout, payAsGuest, TWO_TEAS } from "./placeOrder.ts";
import { latestCode, webCall } from "./session.ts";

test.beforeAll(freshStack);
const SHOTS = join(import.meta.dirname, "../../../docs/screens/p0");
test.beforeAll(async () => { await mkdir(SHOTS, { recursive: true }); });
type T = ReturnType<typeof projectLocale>["t"];

async function accountSignIn(page: Page, t: T, email: string): Promise<void> {
  const since = Date.now();
  await page.getByLabel(t("account.signIn.email"), { exact: true }).fill(email);
  await page.getByRole("button", { name: t("auth.email.submit") }).click();
  await page.getByLabel(t("auth.code.label"), { exact: true }).fill(await latestCode(email, since));
  await page.getByRole("button", { name: t("auth.code.submit"), exact: true }).click();
}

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
  await expect(page.getByRole("heading", { level: 1, name: t("account.title"), exact: true })).toBeVisible();
  for (const [label, line1] of [["Home", "100 Queen's Park"], ["Work", "100 Queen's Park"]] as const) {
    await webCall(page, "POST", "/v1/me/addresses", { label, line1, line2: null, city: "Toronto", province: "ON", postal_code: "M5S 1A1", notes: null });
  }
  await page.reload();
  await page.getByRole("button", { name: t("account.addresses.makeDefaultOne", { address: "Work" }) }).click();
  await expect(page.getByText(t("account.addresses.madeDefault"))).toBeVisible();
  await expectAccessible(page);
  await shot("account-addresses");
  await page.getByRole("link", { name: t("account.addresses.editOne", { address: "Work" }) }).click();
  await expect(page.getByLabel(t("checkout.address.line1"), { exact: true })).toHaveValue("100 Queen's Park");
  await page.getByLabel(t("checkout.address.line2"), { exact: true }).fill("Suite 12");
  await expectAccessible(page);
  await page.getByRole("button", { name: t("account.addresses.save") }).click();
  await page.waitForURL("**/account");
  await expect(page.getByText("100 Queen's Park, Suite 12")).toBeVisible();

  await page.getByRole("button", { name: t("account.orders.againFrom", { store: "Boba Lab King St" }) }).click();
  await page.waitForURL("**/cart");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();

  // A delivery checkout starts from the default address; the other one is a tap away.
  await openCheckout(page, await checkoutLink({ ...TWO_TEAS, fulfillment: "DELIVERY" }));
  await expect(page.getByLabel(t("checkout.address.line2"), { exact: true })).toHaveValue("Suite 12");
  await expect(page.getByRole("button", { name: "Work", exact: true })).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: "Home", exact: true }).click();
  await expect(page.getByLabel(t("checkout.address.line2"), { exact: true })).toHaveValue("");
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
