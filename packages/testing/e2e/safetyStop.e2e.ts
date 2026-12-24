// A food-safety stop from the counter to its end (specs/08 §5, 09 §2, EC-243, EC-244): the manager's red button, also when
// the connection fails, the customer who had just paid, and the two people who lift it.
import { expect, test, type Browser, type Page, type TestInfo } from "@playwright/test";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { expectAccessible, projectLocale } from "./a11y.ts";
import { finishLeftovers, freshStack } from "./localStack.ts";
import { checkoutLink, handOver, LEMONADE, openAsGuest, payAsGuest } from "./placeOrder.ts";
import { signIn, webCall } from "./session.ts";

const SHOTS = join(import.meta.dirname, "../../../docs/screens/m11");
const NOTE = "Two people felt sick after the lemonade.";
test.beforeAll(() => mkdir(SHOTS, { recursive: true }));
test.beforeEach(async () => { await freshStack(); await finishLeftovers(LEMONADE.slug); });
test.afterAll(freshStack);

const another = async (browser: Browser, info: TestInfo): Promise<Page> => (await browser.newContext({ ...info.project.use })).newPage();
async function manager(page: Page): Promise<string> {
  await signIn(page, "owner@pholinh.test");
  const id = (await webCall<{ stores: { id: string }[] }>(page, "GET", "/v1/merchant/me")).stores[0]?.id;
  if (!id) throw new Error("the seeded owner has a store");
  return id;
}

/** Our staff's side: every order gets an outcome, one person says it is safe, another one closes it. */
async function liftByTwo(browser: Browser, info: TestInfo, storeId: string, code: string): Promise<void> {
  const { t } = projectLocale(info);
  const project = info.project.name;
  const first = await another(browser, info);
  await signIn(first, "ops@test.maple");
  await first.goto(`/admin/stores/${storeId}`);
  const safe = first.getByRole("button", { name: t("safety.staff.clear") });
  await expect(safe).toBeDisabled();
  await expect(safe).toHaveAccessibleDescription(t("safety.staff.needAll"));
  await expectAccessible(first);
  await first.screenshot({ path: join(SHOTS, `stop-staff-${project}.png`), fullPage: true });
  const outcome = first.getByRole("combobox", { name: t("safety.staff.outcome", { code }) });
  await outcome.focus();
  await outcome.selectOption("CONTACTED");
  await expect(outcome).toBeFocused();
  for (const row of await first.getByRole("combobox", { name: new RegExp(t("safety.staff.outcome", { code: "@" }).replace("@", ".*")) }).all()) {
    if (await row.inputValue() === "") await row.selectOption("NOT_AFFECTED"); // orders of earlier runs
  }
  await expect(safe).toBeEnabled();
  await safe.click();
  const sheet = first.getByRole("dialog");
  await sheet.getByLabel(t("admin.reason.label")).fill("The lemonade is thrown away, the jug replaced.");
  await expectAccessible(first);
  await sheet.getByRole("button", { name: t("safety.staff.clear") }).click();
  await expect(sheet).toBeHidden();
  await expect(first.getByText(t("safety.staff.needSecond"))).toBeVisible();
  await expect(first.getByRole("button", { name: t("safety.staff.close") })).toHaveCount(0);
  await first.context().close();

  const second = await another(browser, info);
  await signIn(second, "admin@test.maple");
  await second.goto(`/admin/stores/${storeId}`);
  await second.getByRole("button", { name: t("safety.staff.close") }).click();
  await second.getByRole("dialog").getByLabel(t("admin.reason.label")).fill("Saw the photos of the new jug.");
  await second.getByRole("dialog").getByRole("button", { name: t("safety.staff.close") }).click();
  await expect(second.getByRole("dialog")).toBeHidden();
  await expect(second.getByRole("button", { name: t("safety.staff.close") })).toHaveCount(0);
  await expectAccessible(second);
  await second.screenshot({ path: join(SHOTS, `stop-lifted-${project}.png`), fullPage: true });
  await second.context().close();
}

test("EC-243: a stop that fails is never missed, one that works tells everyone, and two people lift it", async ({ page, browser }, info) => {
  test.setTimeout(180_000);
  const { t } = projectLocale(info);
  const project = info.project.name;
  const guest = await another(browser, info);
  const orderId = await payAsGuest(guest, t, `ate.${Date.now()}@example.test`, LEMONADE);
  await guest.context().close();
  const storeId = await manager(page);
  const code = await handOver(page, storeId, orderId);

  await page.goto("/m/orders");
  await page.getByRole("button", { name: t("safety.stop.button") }).click();
  const dialog = page.getByRole("dialog");
  const confirm = dialog.getByRole("button", { name: t("safety.stop.confirm") });
  await expect(confirm).toBeDisabled();
  await expect(confirm).toHaveAccessibleDescription(t("safety.stop.needRange"));
  await dialog.getByRole("radio", { name: t("safety.stop.range.DAY") }).check();
  await expect(confirm).toHaveAccessibleDescription(t("safety.stop.needNote"));
  await dialog.getByLabel(t("safety.stop.note")).fill(NOTE);
  await expectAccessible(page);
  await page.screenshot({ path: join(SHOTS, `stop-sheet-${project}.png`) });

  // The connection is gone: while the request runs nothing closes the sheet, and afterwards it says what is known.
  const stopPath = `**/v1/merchant/stores/${storeId}/stop`;
  let fail = () => {};
  const waiting = new Promise<void>((done) => { fail = done; });
  await page.route(stopPath, async (r) => { await waiting; await r.abort(); });
  await confirm.click();
  await page.keyboard.press("Escape");
  await page.mouse.click(5, 5);
  await expect(dialog.getByRole("button", { name: t("common.actions.close") })).toBeDisabled();
  await expect(dialog).toBeVisible();
  fail();
  await expect(dialog.getByRole("alert")).toBeFocused(); // on a phone the button is at the other end of the sheet
  await expect(dialog.getByText(t("safety.stop.failed.offline"))).toBeInViewport();
  await expectAccessible(page);
  await page.screenshot({ path: join(SHOTS, `stop-failed-${project}.png`) });
  await dialog.getByRole("button", { name: t("common.actions.cancel") }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByText(t("safety.stop.failed.offline"))).toBeVisible(); // closed by hand, not forgotten
  await page.unroute(stopPath);

  await page.getByRole("button", { name: t("safety.stop.button") }).click();
  await dialog.getByRole("radio", { name: t("safety.stop.range.DAY") }).check();
  await dialog.getByLabel(t("safety.stop.note")).fill(NOTE);
  await confirm.click();
  await expect(dialog).toBeHidden();
  const banner = page.getByText(t("safety.stop.stopped", { store: "Pho Linh Spadina", time: "@" }).split("@")[0] ?? "");
  await expect(banner).toBeVisible();
  await expect(page.getByRole("button", { name: t("safety.stop.button") })).toHaveCount(0);
  await expect(page.getByText(t("safety.stop.failed.offline"))).toHaveCount(0); // the store is stopped: "we can't tell" is over
  await expect.poll(() => page.evaluate(() => document.activeElement?.textContent ?? "")).toContain("Pho Linh"); // the button is gone, the focus isn't lost
  await expectAccessible(page);
  await page.screenshot({ path: join(SHOTS, `stopped-board-${project}.png`) });
  await page.route(stopPath, (r) => r.abort());
  await page.reload();
  await expect(page.getByText(t("safety.stop.stoppedUnknown", { store: "Pho Linh Spadina" }))).toBeVisible();

  await liftByTwo(browser, info, storeId, code);
});

test("EC-243: somebody who had just paid reads that nothing was charged, also after a reload", async ({ page, browser }, info) => {
  test.setTimeout(90_000);
  const { t } = projectLocale(info);
  await openAsGuest(page, t, `stopped.${Date.now()}@example.test`, await checkoutLink(LEMONADE));
  await page.getByRole("button", { name: /\$\d+\.\d{2}/ }).click();
  const approve = page.getByRole("button", { name: t("checkout.mock.approve") });
  await expect(approve).toBeVisible();

  const restaurant = await another(browser, info);
  const storeId = await manager(restaurant);
  await webCall(restaurant, "POST", `/v1/merchant/stores/${storeId}/stop`, { note: NOTE, hours_back: 1 });
  await restaurant.context().close();

  await approve.click();
  const title = page.getByRole("heading", { level: 1, name: t("checkout.link.notTakenTitle") });
  await expect(title).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText(t("checkout.link.notTakenBody"))).toBeVisible();
  await expectAccessible(page);
  await page.screenshot({ path: join(SHOTS, `not-taken-${info.project.name}.png`), fullPage: true });
  await page.reload();
  await expect(title).toBeVisible();
  await page.goto(`${new URL(page.url()).pathname}?paid=1`); // back from the bank's own page
  await expect(title).toBeVisible();
});
