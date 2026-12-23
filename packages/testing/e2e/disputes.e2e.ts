// A disputed charge as the restaurant sees it (04 §8, 08 §8): on the Finance page, then the record it prints for the bank.
import { expect, test } from "@playwright/test";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { expectAccessible, projectLocale } from "./a11y.ts";
import { disputeOrder, E2E_STORE_ID, freshStack } from "./localStack.ts";
import { payAsGuest } from "./placeOrder.ts";
import { signIn, webCall } from "./session.ts";

const SHOTS = join(import.meta.dirname, "../../../docs/screens/disputes");
test.beforeAll(async () => { await freshStack(); await mkdir(SHOTS, { recursive: true }); });

test("a disputed order is on the Finance page, and its record prints on its own", async ({ page, browser }, info) => {
  const { t } = projectLocale(info);
  const project = info.project.name;
  const customer = await (await browser.newContext()).newPage();
  const id = await payAsGuest(customer, t, `dispute.${project}@example.test`);
  await customer.context().close();
  await signIn(page, "owner@chatime.test");
  const o = (await webCall<{ orders: { order_id: string; short_code: string; version: number }[] }>(page, "GET", `/v1/merchant/orders?store_id=${E2E_STORE_ID}&view=live`)).orders.find((x) => x.order_id === id);
  if (!o) throw new Error("order is not on the board");
  await webCall(page, "POST", `/v1/merchant/orders/${id}/accept`, { expected_version: o.version, prep_minutes: 15 });
  await expect.poll(async () => (await webCall<{ blocked: string | null }>(page, "GET", `/v1/merchant/orders/${id}/refunds`)).blocked, { timeout: 20_000 }).toBeNull();

  // No dispute, no record: a guessed address says so instead of failing.
  await page.goto(`/m/finance/disputes/${id}`);
  await expect(page.getByText(t("payments.finance.disputed.page.missing"))).toBeVisible();

  await disputeOrder(id);
  await page.goto("/m");
  await expect(page.getByRole("link", { name: t("payments.finance.disputed.notice.open") })).toBeVisible();
  await expectAccessible(page);
  await page.screenshot({ path: join(SHOTS, `today-${project}.png`) });
  await page.goto("/m/finance");
  const open = page.getByRole("link", { name: t("payments.finance.disputed.recordLabel", { code: o.short_code }) });
  await expect(open).toBeVisible();
  await expectAccessible(page);
  await open.scrollIntoViewIfNeeded();
  await page.screenshot({ path: join(SHOTS, `list-${project}.png`) });
  await open.click();

  await expect(page.getByRole("heading", { name: t("payments.finance.disputed.page.title", { code: o.short_code }) })).toBeVisible();
  await expect(page.getByText(t("payments.finance.disputed.step.CHARGED"))).toBeVisible();
  await expectAccessible(page);
  await page.screenshot({ path: join(SHOTS, `record-${project}.png`), fullPage: true });

  // On paper: the record alone, dark ink on white even from a dark screen.
  await page.emulateMedia({ media: "print" });
  await expect(page.getByRole("button", { name: t("payments.finance.disputed.page.print") })).toBeHidden();
  const title = page.getByRole("heading", { name: t("payments.finance.disputed.page.title", { code: o.short_code }) });
  await expect(title).toBeVisible();
  await page.pdf({ path: join(SHOTS, `record-${project}.pdf`), format: "Letter", printBackground: true });
  const [ink, paper] = await title.evaluate((el) => {
    const light = (c: string) => { const x = document.createElement("canvas").getContext("2d", { willReadFrequently: true }); if (!x) return -1; x.fillStyle = c; x.fillRect(0, 0, 1, 1); const d = x.getImageData(0, 0, 1, 1).data; return ((d[0] ?? 0) + (d[1] ?? 0) + (d[2] ?? 0)) / 3; };
    return [light(getComputedStyle(el).color), light(getComputedStyle(document.documentElement).backgroundColor)];
  });
  expect(ink).toBeLessThan(90);
  expect(paper).toBeGreaterThan(230);
});
