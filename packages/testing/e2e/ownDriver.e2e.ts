// A restaurant delivers with its own driver, end to end (05 §5, DLV-016/017): add and confirm the driver, a customer
// orders delivery, staff give it to the driver, the driver picks up and hands over with the customer's code. Real API,
// worker, database, mock card; texts are read from the local mailbox.
import { expect, test, type Page } from "@playwright/test";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { expectAccessible, projectLocale } from "./a11y.ts";
import { freshStack } from "./localStack.ts";
import { deliveryAsGuest } from "./placeOrder.ts";
import { latestCode, latestMail, signIn } from "./session.ts";

const SHOTS = join(import.meta.dirname, "../../../docs/screens/m10");
test.beforeAll(async () => { await freshStack(); await mkdir(SHOTS, { recursive: true }); });

/** Settings: add a driver, refuse a bad number, then confirm the code the driver reads out. */
async function confirmDriver(page: Page, t: ReturnType<typeof projectLocale>["t"], d: { name: string; last4: string; box: string; project: string }): Promise<void> {
  const { name, last4, box, project } = d;
  await signIn(page, "owner@pholinh.test");
  await page.goto("/m/settings");
  await page.getByRole("button", { name: t("driver.list.add"), exact: true }).click();
  const sheet = page.getByRole("dialog");
  await sheet.getByLabel(t("driver.list.name"), { exact: true }).fill(name);
  await sheet.getByLabel(t("driver.list.number"), { exact: true }).fill("123");
  await sheet.getByRole("button", { name: t("driver.list.send") }).click();
  await expect(sheet.getByText(t("driver.list.errors.phone"))).toBeVisible();
  await sheet.getByLabel(t("driver.list.number"), { exact: true }).fill(`416 555 ${last4}`);
  await expectAccessible(page);
  const since = Date.now();
  await sheet.getByRole("button", { name: t("driver.list.send") }).click();
  await sheet.getByLabel(t("auth.code.label")).fill(await latestCode(box, since));
  await expectAccessible(page);
  await page.screenshot({ path: join(SHOTS, `driver-code-${project}.png`) });
  await sheet.getByRole("button", { name: t("driver.list.check") }).click();
  await expect(page.getByText(t("driver.list.added", { name }))).toBeVisible();
  await expectAccessible(page);
  await page.screenshot({ path: join(SHOTS, `drivers-${project}.png`), fullPage: true });
}

test("own driver: confirmed by text, given the order, hands it over with the customer's code", async ({ page, browser }, info) => {
  test.setTimeout(120_000);
  const { t } = projectLocale(info);
  const project = info.project.name;
  const shot = (p: typeof page, name: string) => p.screenshot({ path: join(SHOTS, `${name}-${project}.png`), fullPage: true });
  const last4 = String(1000 + (Date.now() % 9000));
  const box = `sms-${last4}@phone.maple.test`;
  const name = `Sam ${last4}`;

  await confirmDriver(page, t, { name, last4, box, project });

  const customer = await (await browser.newContext()).newPage();
  await deliveryAsGuest(customer, t, `drive.${project}@example.test`);
  await page.goto("/m/orders");
  const code = await customer.getByText(/[A-Z0-9]{3}-[A-Z0-9]{3}/).first().innerText();
  const short = /[A-Z0-9]{3}-[A-Z0-9]{3}/.exec(code)?.[0] ?? "none";
  const card = page.getByRole("article", { name: Array.from(short).join(" ") });
  await card.getByRole("button", { name: t("board.actions.accept"), exact: true }).click();
  await page.getByRole("dialog").getByRole("button", { name: t("board.accept.confirm", { minutes: 20 }) }).click();
  await expect(card.getByText(t("driver.board.step.WAITING"))).toBeVisible({ timeout: 15_000 }); // once the worker has taken the payment
  await card.getByRole("button", { name: t("driver.board.assign") }).click();
  await page.getByRole("dialog").getByRole("radio", { name }).click();
  await expectAccessible(page);
  await page.screenshot({ path: join(SHOTS, `assign-driver-${project}.png`) });
  const sent = Date.now();
  await page.getByRole("dialog").getByRole("button", { name: t("driver.board.confirm", { name }) }).click();
  await expect(card.getByText(t("driver.board.step.ASSIGNED", { name }))).toBeVisible();
  await shot(page, "board-own-driver");

  const link = new URL(await latestMail(box, sent, /(https?:\/\/\S+#t=[\w-]+)/));
  const phone = await (await browser.newContext({ viewport: { width: 375, height: 812 }, colorScheme: project.includes("dark") ? "dark" : "light" })).newPage();
  await phone.goto(`${link.pathname}${link.hash}`);
  await expect(phone.getByRole("button", { name: t("driver.page.pickup.action") })).toBeVisible();
  expect(phone.url()).not.toContain("t="); // the secret left the address bar
  await expect(phone.getByText("Queen's Park")).toHaveCount(0);
  await expectAccessible(phone);
  await shot(phone, "driver-pickup");
  await phone.getByRole("button", { name: t("driver.page.pickup.action") }).click();
  await expect(phone.getByText("100 Queen's Park")).toBeVisible();
  await expect(phone.getByText("Buzz 104")).toBeVisible();
  await phone.reload(); // the link still works in this tab
  await expect(phone.getByText("100 Queen's Park")).toBeVisible();

  await customer.reload();
  await expect(customer.getByRole("heading", { level: 1 })).toHaveText(t("track.stage.OUT_FOR_DELIVERY"));
  const panel = customer.getByRole("region", { name: t("track.driver.codeTitle") });
  const digits = ((await panel.innerText()).match(/\d/g) ?? []).slice(0, 4).join("");
  await expectAccessible(customer);
  await shot(customer, "track-own-driver");

  const entry = phone.getByLabel(t("driver.page.code.label"), { exact: true });
  await entry.fill(digits === "0000" ? "0001" : "0000");
  await phone.getByRole("button", { name: t("driver.page.code.action") }).click();
  await expect(phone.getByText(t("driver.page.code.wrong", { count: 4 }))).toBeVisible();
  await expectAccessible(phone);
  await shot(phone, "driver-drop");
  await phone.getByRole("button", { name: t("driver.page.problem.open") }).click();
  await phone.getByRole("dialog").getByRole("radio", { name: t("driver.page.problem.kind.CUSTOMER_NOT_ANSWERING") }).click();
  await expectAccessible(phone);
  await phone.getByRole("dialog").getByRole("button", { name: t("driver.page.problem.action") }).click();
  await expect(phone.getByText(t("driver.page.problem.sent"))).toBeVisible();
  await expect(card.getByText(t("driver.board.problem.CUSTOMER_NOT_ANSWERING"))).toBeVisible({ timeout: 10_000 });
  await entry.fill(digits);
  await phone.getByRole("button", { name: t("driver.page.code.action") }).click();
  await expect(phone.getByRole("heading", { name: t("driver.page.ended.DELIVERED") })).toBeVisible();
  await expectAccessible(phone);
  await expect(card).toBeHidden({ timeout: 10_000 });
  await customer.reload();
  await expect(customer.getByRole("heading", { level: 1 })).toHaveText(t("track.stage.DELIVERED"));

  await phone.goto(`/d#t=${"x".repeat(43)}`);
  await expect(phone.getByText(t("driver.page.invalid.title"))).toBeVisible();
  await expectAccessible(phone);
  for (const c of [customer, phone]) await c.context().close();
});
