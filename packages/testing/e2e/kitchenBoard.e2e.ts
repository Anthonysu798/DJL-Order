// The kitchen's board (specs/08 §4.8, §5): the paper ticket has what the kitchen needs and no phone, email or address; the
// all-stores view names the store; busy mode asks before it ends and a pause has more than one length.
import { expect, test } from "@playwright/test";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { expectAccessible, projectLocale } from "./a11y.ts";
import { addReadyDriver, E2E_STORE_ID, freshStack, secondStore } from "./localStack.ts";
import { deliveryAsGuest, payAsGuest } from "./placeOrder.ts";
import { signIn, webCall } from "./session.ts";

const SHOTS = join(import.meta.dirname, "../../../docs/screens/m10");
test.beforeAll(async () => { await freshStack(); await addReadyDriver(); await secondStore(true); await mkdir(SHOTS, { recursive: true }); });
test.afterAll(() => secondStore(false));

interface Orders { readonly orders: readonly { readonly order_id: string; readonly short_code: string; readonly store_id: string; readonly version: number }[] }

test("the printed ticket has the order and nothing about how to reach the customer", async ({ page, browser }, info) => {
  const { t } = projectLocale(info);
  const guest = await (await browser.newContext({ ...info.project.use })).newPage();
  const id = await deliveryAsGuest(guest, t, `ticket.${Date.now()}@example.test`);
  await guest.context().close();
  // Keep what goes on paper instead of opening the system's print window; the page answers "afterprint" itself.
  await page.addInitScript(() => {
    window.print = () => {
      (window as unknown as { paper: string }).paper = document.querySelector("[data-kitchen-ticket]")?.textContent ?? "";
      if (!location.hash.includes("hold")) window.dispatchEvent(new Event("afterprint"));
    };
  });
  await signIn(page, "owner@pholinh.test");
  const live = await webCall<Orders>(page, "GET", "/v1/merchant/orders?view=live");
  const order = live.orders.find((o) => o.order_id === id);
  if (!order) throw new Error("the order is not on the board");
  await webCall(page, "POST", `/v1/merchant/orders/${id}/accept`, { expected_version: order.version, prep_minutes: 20 });
  await page.goto("/m/orders#hold");
  const card = page.getByRole("article", { name: Array.from(order.short_code).join(" ") });
  await card.getByRole("button", { name: t("board.ticket.print") }).click();
  await expect.poll(() => page.evaluate(() => (window as unknown as { paper?: string }).paper ?? "")).toContain(order.short_code);
  const paper = await page.evaluate(() => (window as unknown as { paper: string }).paper);
  expect(paper).toContain("Wei L");
  for (const secret of ["@example.test", "416", "0199", "Queen", "M5S", "Unit 4", "Buzz"]) expect(paper).not.toContain(secret);
  await page.emulateMedia({ media: "print" });
  await expect(page.getByRole("heading", { level: 1 })).toBeHidden();
  await page.locator("[data-kitchen-ticket]").screenshot({ path: join(SHOTS, `ticket-${info.project.name}.png`) });
  await page.emulateMedia({ media: "screen" });
  await page.evaluate(() => window.dispatchEvent(new Event("afterprint")));
  await expect(page.locator("[data-kitchen-ticket]")).toHaveCount(0);
});

test("MRC-018: the all-stores board says which store an order belongs to", async ({ page, browser }, info) => {
  const { t } = projectLocale(info);
  const guest = await (await browser.newContext({ ...info.project.use })).newPage();
  const id = await payAsGuest(guest, t, `all.${Date.now()}@example.test`);
  await guest.context().close();
  await signIn(page, "owner@chatime.test");
  const code = (await webCall<Orders>(page, "GET", `/v1/merchant/orders?store_id=${E2E_STORE_ID}&view=live`)).orders.find((o) => o.order_id === id)?.short_code ?? "none";
  await page.goto("/m/orders?stores=all");
  await expect(page.getByRole("article", { name: Array.from(code).join(" ") }).getByText("Boba Lab King St")).toBeVisible();
  await expectAccessible(page);
  await page.screenshot({ path: join(SHOTS, `all-stores-${info.project.name}.png`) });
});

test("busy mode asks before it ends, and new orders pause for a chosen time", async ({ page }, info) => {
  const { t } = projectLocale(info);
  await page.clock.install();
  await signIn(page, "owner@chatime.test");
  await page.goto("/m");
  await page.getByRole("button", { name: t("shell.actions.busy"), exact: true }).click();
  await expectAccessible(page, "[role=menu]");
  await page.getByRole("menuitem", { name: t("shell.busy.add", { minutes: 20 }) }).click();
  await expect(page.getByText(t("shell.status.busy", { minutes: 20 })).first()).toBeVisible();
  await expect(page.getByRole("button", { name: t("shell.busy.renew") })).toHaveCount(0);
  await page.clock.fastForward("56:00");
  await expect(page.getByRole("button", { name: t("shell.busy.renew") })).toBeVisible();
  await expectAccessible(page);
  await page.screenshot({ path: join(SHOTS, `busy-prompt-${info.project.name}.png`) });
  await page.getByRole("button", { name: t("shell.busy.letEnd") }).click();
  await expect(page.getByRole("button", { name: t("shell.busy.renew") })).toHaveCount(0);
  await page.getByRole("button", { name: t("shell.actions.busy"), exact: true }).click();
  await page.getByRole("menuitem", { name: t("shell.busy.off") }).click();
  await page.getByRole("button", { name: t("shell.actions.pause"), exact: true }).click();
  await expect(page.getByRole("menuitem", { name: t("shell.pause.day") })).toBeVisible();
  await page.getByRole("menuitem", { name: t("shell.pause.minutes", { minutes: 15 }) }).click();
  await page.getByRole("button", { name: t("shell.actions.resume") }).click();
  await expect(page.getByRole("button", { name: t("shell.actions.pause"), exact: true })).toBeVisible();
});
