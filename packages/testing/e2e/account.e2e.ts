// After the order (specs/07 UX-008/009): report a problem from the order page, find the same order in the account by
// signing in with the receipt's email, save and remove an address, choose offers, ask for deletion; then a staff member
// reads the report and looks up the phone or email with a reason (09 §4, §12).
import { expect, test } from "@playwright/test";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { expectAccessible, projectLocale } from "./a11y.ts";
import { payAsGuest } from "./placeOrder.ts";
import { signIn, webCall } from "./session.ts";
import { accountSignIn } from "./customerSignIn.ts";
import { freshStack } from "./localStack.ts";

test.beforeAll(freshStack);

const SHOTS = join(import.meta.dirname, "../../../docs/screens/m9");
test.beforeAll(async () => { await mkdir(SHOTS, { recursive: true }); });

test("a guest reports an allergic reaction, and staff see it and can reach them", async ({ page, browser }, info) => {
  const { t } = projectLocale(info);
  const project = info.project.name;
  const email = `help.${project}.${Date.now()}@example.test`;
  const orderId = await payAsGuest(page, t, email);
  await page.getByRole("link", { name: t("tracking.links.problem") }).click();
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
  await page.getByRole("link", { name: t("account.signIn.title"), exact: true }).click();
  await expect(page.getByRole("heading", { level: 1, name: t("gate.title") })).toBeVisible();
  await expectAccessible(page);
  await page.screenshot({ path: join(SHOTS, `account-sign-in-${project}.png`), fullPage: true });
  await accountSignIn(page, t, email);
  await expect(page.getByRole("heading", { level: 1, name: t("profile.frame.title") })).toBeVisible();
  await expectAccessible(page);
  await page.screenshot({ path: join(SHOTS, `account-${project}.png`), fullPage: true });

  const sections = page.getByRole("navigation", { name: t("profile.frame.nav") });
  await sections.getByRole("link", { name: t("profile.frame.tab.addresses"), exact: true }).click();
  await page.getByRole("link", { name: t("places.add") }).first().click();
  await page.waitForURL("**/account/addresses/new");
  await page.getByRole("button", { name: t("account.addresses.save") }).click();
  await expect(page.getByText(t("checkout.address.errors.line1"))).toBeVisible();
  await expect(page.getByLabel(t("places.form.street"), { exact: true })).toBeFocused();
  await expectAccessible(page);
  await expect(page.getByRole("radio", { name: t("places.label.home") })).toBeChecked(); // the first one is Home until told otherwise
  await page.getByLabel(t("places.form.street"), { exact: true }).fill("100 Queen's Park");
  await page.getByLabel(t("places.form.city"), { exact: true }).fill("Toronto");
  await page.getByLabel(t("places.form.postal"), { exact: true }).fill("m5s1a1");
  await page.getByRole("button", { name: t("account.addresses.save") }).click();
  await page.waitForURL("**/account/addresses");
  const home = t("places.label.home");
  await expect(page.getByRole("link", { name: t("account.addresses.editOne", { address: home }) })).toBeVisible();
  await expectAccessible(page);
  await page.screenshot({ path: join(SHOTS, `account-addresses-${project}.png`), fullPage: true });
  await page.getByRole("button", { name: t("account.addresses.removeOne", { address: home }) }).click();
  await expectAccessible(page);
  await page.getByRole("alertdialog").getByRole("button", { name: t("account.addresses.remove"), exact: true }).click();
  await expect(page.getByText(t("account.addresses.removed"))).toBeVisible();

  await sections.getByRole("link", { name: t("profile.frame.tab.notifications"), exact: true }).click();
  const offers = page.getByRole("switch", { name: t("alerts.offers.email") });
  await expect(offers).not.toBeChecked(); // CASL: nobody is signed up for offers without asking
  await offers.click();
  await expect(page.getByText(t("alerts.offers.saved"), { exact: true })).toBeVisible();
  await expect(offers).toBeChecked();
  await expectAccessible(page);

  await page.goto("/account");
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: t("account.privacy.copy") }).click();
  expect((await download).suggestedFilename()).toBe("maple-account.json");

  await page.getByRole("button", { name: t("account.privacy.delete") }).click();
  await expectAccessible(page);
  await page.getByRole("button", { name: t("account.privacy.deleteConfirm") }).click();
  await expect(page.getByRole("button", { name: t("account.privacy.delete") })).toHaveCount(0); // a running order no longer blocks the request (EC-200)

  await page.goto("/account/orders");
  await page.getByRole("link", { name: /Boba Lab King St/ }).first().click();
  await page.waitForURL(`**/o/${orderId}`);
  await page.getByRole("button", { name: t("track.actions.cancel") }).click(); // the session alone is enough
  await page.getByRole("alertdialog").getByRole("button", { name: t("track.cancel.confirm") }).click();
  await expect(page.getByText(t("track.cancel.result.CANCELED_NOT_CHARGED"))).toBeVisible();
  await page.goto("/account");
  const signedOut = page.waitForResponse((r) => r.request().method() === "POST" && r.url().endsWith("/sign-out"));
  await page.getByRole("button", { name: t("account.signOut") }).click();
  expect((await signedOut).ok()).toBe(true);
  await page.goto("/account");
  await expect(page.getByRole("heading", { level: 1, name: t("gate.title") })).toBeVisible();
});

test("an assistant's add-address link ends back at the chat", async ({ page }, info) => {
  const { t } = projectLocale(info);
  await page.goto("/account/addresses/new?return=chat");
  await accountSignIn(page, t, "bob@test.maple");
  await page.getByLabel(t("places.form.street"), { exact: true }).fill("100 Queen's Park");
  await page.getByLabel(t("places.form.city"), { exact: true }).fill("Toronto");
  await page.getByLabel(t("places.form.postal"), { exact: true }).fill("M5S 1A1");
  await page.getByRole("button", { name: t("account.addresses.save") }).click();
  await expect(page.getByText(t("account.addresses.savedChat"))).toBeVisible();
});
