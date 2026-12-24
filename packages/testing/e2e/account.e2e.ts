// After the order (specs/07 UX-008/009): report a problem from the order page, find the same order in the account by
// signing in with the receipt's email, save and remove an address, choose offers, ask for deletion; then a staff member
// reads the report and looks up the phone or email with a reason (09 §4, §12).
import { expect, test, type Page } from "@playwright/test";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { expectAccessible, projectLocale } from "./a11y.ts";
import { payAsGuest } from "./placeOrder.ts";
import { latestCode, signIn, webCall } from "./session.ts";
import { freshStack } from "./localStack.ts";

test.beforeAll(freshStack);

const SHOTS = join(import.meta.dirname, "../../../docs/screens/m9");
test.beforeAll(async () => { await mkdir(SHOTS, { recursive: true }); });
type T = ReturnType<typeof projectLocale>["t"];

async function accountSignIn(page: Page, t: T, email: string): Promise<void> {
  const since = Date.now();
  await page.getByLabel(t("account.signIn.email"), { exact: true }).fill(email);
  await page.getByRole("button", { name: t("auth.email.submit") }).click();
  await page.getByLabel(t("auth.code.label"), { exact: true }).fill(await latestCode(email, since));
  await page.getByRole("button", { name: t("auth.code.submit"), exact: true }).click();
}

test("a guest reports an allergic reaction, and staff see it and can reach them", async ({ page, browser }, info) => {
  const { t } = projectLocale(info);
  const project = info.project.name;
  const email = `help.${project}.${Date.now()}@example.test`;
  const orderId = await payAsGuest(page, t, email);
  await page.getByRole("link", { name: t("track.actions.help") }).click();
  await page.waitForURL(`**/help/orders/${orderId}`);
  await expect(page.getByRole("heading", { level: 1, name: t("track.issue.title") })).toBeVisible();
  await page.getByRole("button", { name: t("track.issue.send"), exact: true }).click();
  await expect(page.getByText(t("track.issue.detailsMissing"))).toBeVisible();
  await page.getByLabel(t("track.issue.category.ALLERGY_REACTION")).check();
  await expect(page.getByText(t("track.issue.emergency"))).toBeVisible();
  const photo = { name: "cup.png", mimeType: "image/png", buffer: await page.screenshot() };
  await page.getByLabel(t("track.issue.photos.add")).setInputFiles([photo, { ...photo, name: "receipt.png" }]);
  await page.getByRole("button", { name: t("track.issue.photos.remove", { number: 2 }) }).click();
  await expect(page.getByRole("img", { name: t("track.issue.photos.one", { number: 1 }) })).toBeVisible();
  await expect(page.getByRole("img", { name: t("track.issue.photos.one", { number: 2 }) })).toHaveCount(0);
  await expectAccessible(page);
  await page.screenshot({ path: join(SHOTS, `order-help-${project}.png`), fullPage: true });
  await page.getByLabel(t("track.issue.details"), { exact: true }).fill("Hives after the milk tea <b>please call</b>");
  await page.getByRole("button", { name: t("track.issue.send"), exact: true }).click();
  await expect(page.getByRole("heading", { name: t("track.issue.sentTitle") })).toBeVisible();
  await expect(page.getByText(t("track.issue.sentUrgent"))).toBeVisible();
  await expectAccessible(page);

  const staff = await (await browser.newContext({ ...info.project.use })).newPage();
  await signIn(staff, "ops@test.maple");
  await staff.goto(`/admin/orders/${orderId}`);
  await expect(staff.getByText("Hives after the milk tea <b>please call</b>")).toBeVisible(); // text, not markup
  await staff.getByRole("button", { name: t("admin.order.contact.showEMAIL") }).click();
  const dialog = staff.getByRole("dialog");
  await dialog.getByLabel(t("admin.reason.label")).fill("Calling about the allergic reaction");
  await dialog.getByRole("button", { name: t("admin.order.contact.showEMAIL") }).click();
  await expect(staff.getByText(email)).toBeVisible();
  await expect(dialog).toBeHidden();
  await expectAccessible(staff);
  await staff.screenshot({ path: join(SHOTS, `admin-order-${project}.png`), fullPage: true });

  const { cases } = await webCall<{ cases: { id: string; order_id: string | null }[] }>(staff, "GET", "/v1/admin/support/cases");
  await staff.goto(`/admin/support/${cases.find((c) => c.order_id === orderId)?.id ?? ""}`);
  const sent = staff.getByRole("img", { name: t("tools.support.photo", { number: 1 }) });
  await expect.poll(() => sent.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0); // really decoded
  await expectAccessible(staff);
  await staff.screenshot({ path: join(SHOTS, `admin-case-photo-${project}.png`), fullPage: true });
  await staff.context().close();
});

test("the account shows the guest's order and keeps addresses, offers and privacy choices", async ({ page, browser }, info) => {
  const { t } = projectLocale(info);
  const project = info.project.name;
  const email = `account.${project}.${Date.now()}@example.test`;
  const buyer = await (await browser.newContext({ ...info.project.use })).newPage();
  const orderId = await payAsGuest(buyer, t, email);
  await buyer.context().close();

  // Another browser, no tracking link: the order opens only after signing in.
  await page.goto(`/o/${orderId}`);
  await expect(page.getByText(t("track.invalid.title"))).toBeVisible();
  await page.getByRole("link", { name: t("account.signIn.title") }).click();
  await expect(page.getByRole("heading", { level: 1, name: t("account.signIn.title") })).toBeVisible();
  await expectAccessible(page);
  await page.screenshot({ path: join(SHOTS, `account-sign-in-${project}.png`), fullPage: true });
  await accountSignIn(page, t, email);
  await expect(page.getByRole("heading", { level: 1, name: t("account.title") })).toBeVisible();
  await expect(page.getByRole("link", { name: t("account.orders.viewFrom", { store: "Boba Lab King St" }) })).toBeVisible();

  await page.getByRole("link", { name: t("account.addresses.add") }).click();
  await page.getByRole("button", { name: t("account.addresses.save") }).click();
  await expect(page.getByText(t("checkout.address.errors.line1"))).toBeVisible();
  await expect(page.getByLabel(t("checkout.address.line1"), { exact: true })).toBeFocused();
  await expectAccessible(page);
  await page.getByLabel(t("account.addresses.label"), { exact: true }).fill("Home");
  await page.getByLabel(t("checkout.address.line1"), { exact: true }).fill("100 Queen's Park");
  await page.getByLabel(t("checkout.address.city"), { exact: true }).fill("Toronto");
  await page.getByLabel(t("checkout.address.postal"), { exact: true }).fill("m5s1a1");
  await page.getByRole("button", { name: t("account.addresses.save") }).click();
  await page.waitForURL("**/account");
  await expect(page.getByText("100 Queen's Park")).toBeVisible();
  await page.getByLabel(t("account.offers.label")).check();
  await expect(page.getByText(t("account.offers.saved"))).toBeVisible();
  await expectAccessible(page);
  await page.screenshot({ path: join(SHOTS, `account-${project}.png`), fullPage: true });

  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: t("account.privacy.copy") }).click();
  expect((await download).suggestedFilename()).toBe("maple-account.json");
  await page.getByRole("button", { name: t("account.addresses.removeOne", { address: "Home" }) }).click();
  await expect(page.getByText(t("account.addresses.removed"))).toBeVisible();

  await page.getByRole("button", { name: t("account.privacy.delete") }).click();
  await expectAccessible(page);
  await page.getByRole("button", { name: t("account.privacy.deleteConfirm") }).click();
  await expect(page.getByRole("button", { name: t("account.privacy.delete") })).toHaveCount(0); // a running order no longer blocks the request (EC-200)

  await page.getByRole("link", { name: t("account.orders.viewFrom", { store: "Boba Lab King St" }) }).click();
  await page.waitForURL(`**/o/${orderId}`);
  await page.getByRole("button", { name: t("track.actions.cancel") }).click(); // the session alone is enough
  await page.getByRole("alertdialog").getByRole("button", { name: t("track.cancel.confirm") }).click();
  await expect(page.getByText(t("track.cancel.result.CANCELED_NOT_CHARGED"))).toBeVisible();
  await page.goto("/account");
  await page.getByRole("button", { name: t("account.signOut") }).click();
  await expect(page.getByRole("heading", { level: 1, name: t("account.signIn.title") })).toBeVisible();
});

test("an assistant's add-address link ends back at the chat", async ({ page }, info) => {
  const { t } = projectLocale(info);
  await page.goto("/account/addresses/new?return=chat");
  await accountSignIn(page, t, "bob@test.maple");
  await page.getByLabel(t("checkout.address.line1"), { exact: true }).fill("100 Queen's Park");
  await page.getByLabel(t("checkout.address.city"), { exact: true }).fill("Toronto");
  await page.getByLabel(t("checkout.address.postal"), { exact: true }).fill("M5S 1A1");
  await page.getByRole("button", { name: t("account.addresses.save") }).click();
  await expect(page.getByText(t("account.addresses.savedChat"))).toBeVisible();
});
