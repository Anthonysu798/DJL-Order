// Refunds end to end: the restaurant gives back one drink, then can't make another order and cancels it; staff refund
// from the console. Real API, worker, database and mock card.
import { expect, test, type Page } from "@playwright/test";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { expectAccessible, projectLocale } from "./a11y.ts";
import { E2E_STORE_ID, freshStack } from "./localStack.ts";
import { payAsGuest } from "./placeOrder.ts";
import { signIn, webCall } from "./session.ts";

const SHOTS = join(import.meta.dirname, "../../../docs/screens/m10");
test.beforeAll(async () => { await freshStack(); await mkdir(SHOTS, { recursive: true }); });

interface Order { readonly order_id: string; readonly short_code: string; readonly version: number; readonly status: string }

const fromBoard = async (page: Page, id: string) => (await webCall<{ orders: Order[] }>(page, "GET", `/v1/merchant/orders?store_id=${E2E_STORE_ID}&view=live`)).orders.find((o) => o.order_id === id);

/** A paid order the restaurant accepted, charged and visible on the owner's board. */
async function accepted(page: Page, customer: Page, t: ReturnType<typeof projectLocale>["t"], email: string): Promise<Order> {
  const id = await payAsGuest(customer, t, email);
  const o = await fromBoard(page, id);
  if (!o) throw new Error("order is not on the board");
  await webCall(page, "POST", `/v1/merchant/orders/${id}/accept`, { expected_version: o.version, prep_minutes: 15 });
  await expect.poll(async () => (await webCall<{ blocked: string | null }>(page, "GET", `/v1/merchant/orders/${id}/refunds`)).blocked, { timeout: 20_000 }).toBeNull();
  return o;
}

test("a new order reaches an open board within seconds, not at the next 30 s poll", async ({ page, browser }, info) => {
  const { t } = projectLocale(info);
  await signIn(page, "owner@chatime.test");
  await page.goto("/m/orders");
  await expect(page.getByRole("tab", { name: t("board.views.live") })).toBeVisible(); // the board stands, with or without orders on it
  const customer = await (await browser.newContext()).newPage();
  const id = await payAsGuest(customer, t, `live.${info.project.name}@example.test`);
  const o = await fromBoard(page, id);
  await expect(page.getByRole("article", { name: Array.from(o?.short_code ?? "none").join(" ") })).toBeVisible({ timeout: 6_000 });
  // The new ticket flashes: its light stays on the ticket and never makes the page wider than the screen.
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
  await customer.context().close();
});

test("the restaurant refunds one item, then cancels an order it can't make", async ({ page, browser }, info) => {
  const { t } = projectLocale(info);
  const project = info.project.name;
  const customer = await (await browser.newContext()).newPage();
  await signIn(page, "owner@chatime.test");
  const o = await accepted(page, customer, t, `refund.${project}@example.test`);
  await page.goto("/m/orders");
  const card = page.getByRole("article", { name: Array.from(o.short_code).join(" ") });
  await card.getByRole("button", { name: t("refund.openBoard") }).click();
  const sheet = page.getByRole("dialog");
  await expect(sheet.getByText(t("refund.preview.none"))).toBeVisible();
  await sheet.getByRole("button", { name: t("refund.pick.more", { name: "Classic Milk Tea" }) }).click();
  await sheet.getByRole("radio", { name: t("refund.reason.MISSING_ITEM") }).click();
  const send = sheet.getByRole("button", { name: /\d+\.\d{2}/ }).first();
  await expect(send).toBeEnabled();
  await expectAccessible(page);
  await page.screenshot({ path: join(SHOTS, `refund-sheet-${project}.png`) });
  await send.click();
  await expect(sheet.getByText(t("refund.from.RESTAURANT"), { exact: false })).toBeVisible();
  await expect(sheet.getByText(t("refund.pick.left", { count: 1 }))).toBeVisible();
  await expect(sheet.getByText(t("refund.status.SUCCEEDED"), { exact: true })).toBeVisible({ timeout: 20_000 });

  await sheet.getByRole("button", { name: t("refund.cancel.open") }).click();
  await expect(sheet.getByRole("heading", { name: t("refund.cancel.title", { code: o.short_code }) })).toBeVisible();
  await sheet.getByRole("radio", { name: t("refund.cancel.reason.ITEM_UNAVAILABLE") }).click();
  await expectAccessible(page);
  await page.screenshot({ path: join(SHOTS, `cancel-order-${project}.png`) });
  await sheet.getByRole("button", { name: /\d+\.\d{2}/ }).click();
  await expect(sheet).toBeHidden({ timeout: 20_000 });
  await expect(card).toBeHidden({ timeout: 20_000 });
  await customer.reload(); // canceled first, then refunded in full a moment later: the page ends on "refunded"
  await expect(customer.getByRole("heading", { level: 1 })).toHaveText(t("track.stage.REFUNDED"), { timeout: 30_000 });
  await customer.context().close();
});

test("staff refund from the console with a reason", async ({ page, browser }, info) => {
  const { t } = projectLocale(info);
  const project = info.project.name;
  const customer = await (await browser.newContext()).newPage();
  const owner = await (await browser.newContext()).newPage();
  await signIn(owner, "owner@chatime.test");
  const o = await accepted(owner, customer, t, `staff.${project}@example.test`);
  await signIn(page, "ops@test.maple");
  await page.goto(`/admin/orders/${o.order_id}`);
  await page.getByRole("button", { name: t("refund.open"), exact: true }).click();
  const sheet = page.getByRole("dialog");
  await sheet.getByRole("radio", { name: t("refund.by.amount") }).click();
  await sheet.getByLabel(t("refund.amount")).fill("1.50");
  await sheet.getByRole("radio", { name: t("refund.reason.GOODWILL") }).click();
  await sheet.getByRole("radio", { name: t("refund.staff.faults.PLATFORM"), exact: true }).click();
  await sheet.getByLabel(t("admin.reason.label")).fill("Browser test, please ignore");
  const send = sheet.getByRole("button", { name: /1\.50/ });
  await expect(send).toBeEnabled();
  await expectAccessible(page);
  await page.screenshot({ path: join(SHOTS, `staff-refund-${project}.png`) });
  await send.click();
  await expect(sheet).toBeHidden();
  await expect(page.getByText(t("refund.from.MAPLE"), { exact: false })).toBeVisible();
  await expectAccessible(page);
  await page.screenshot({ path: join(SHOTS, `staff-order-${project}.png`), fullPage: true });
  await customer.context().close();
  await owner.context().close();
});
