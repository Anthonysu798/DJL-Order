// The restaurant's own numbers (08 §3, §8): Today, Finance and the monthly statement show real orders, not samples.
import { expect, test } from "@playwright/test";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { expectAccessible, projectLocale } from "./a11y.ts";
import { signIn } from "./session.ts";

const SHOTS = join(import.meta.dirname, "../../../docs/screens/p0");
test.beforeAll(async () => { await mkdir(SHOTS, { recursive: true }); });

test("owner sees today's own figures, the period sums and a statement to download", async ({ page }, info) => {
  const { t } = projectLocale(info);
  const shot = (name: string) => page.screenshot({ path: join(SHOTS, `${name}-${info.project.name}.png`), fullPage: true });
  await signIn(page, "owner@chatime.test");
  await page.goto("/m");
  await expect(page.getByRole("heading", { name: t("today.needsYou.title") })).toBeVisible();
  await expect(page.getByRole("region", { name: t("today.figures") })).toBeVisible();
  await expectAccessible(page);
  await shot("today");

  await page.goto("/m/finance");
  await expect(page.getByText(t("payments.finance.figures.rows.net"), { exact: true })).toBeVisible();
  await page.getByRole("tab", { name: t("shell.period.last30") }).click();
  await expect(page.locator("[aria-busy=true]")).toHaveCount(0);
  await expectAccessible(page);
  await shot("finance");
  const link = page.getByRole("button", { name: /CSV/ }).first();
  await page.route("**/statements/20*", (r) => r.fulfill({ status: 500, body: "Internal Server Error" }));
  await link.click();
  await expect(page.getByText(t("common.states.downloadFailed"))).toBeVisible(); // and no file with an error in it
  await page.unroute("**/statements/20*");
  const [download] = await Promise.all([page.waitForEvent("download"), link.click()]);
  expect(download.suggestedFilename()).toMatch(/^maple-statement-20\d{2}-\d{2}\.csv$/);

  await page.goto("/m/settings");
  await expect(page.getByRole("heading", { name: t("settings.alerts.title") })).toBeVisible();
  await expectAccessible(page);
  await shot("settings");
});
