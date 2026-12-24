// What a restaurant connects by itself (02 §10, M11 §4.6): its own courier accounts and its till, and the payouts list. No real
// company is called: this looks at the screens, the choices and the one-time code.
import { expect, test } from "@playwright/test";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { expectAccessible, projectLocale } from "./a11y.ts";
import { freshStack } from "./localStack.ts";
import { signIn } from "./session.ts";

const SHOTS = join(import.meta.dirname, "../../../docs/screens/m11");
test.beforeAll(async () => { await freshStack(); await mkdir(SHOTS, { recursive: true }); });

test("the owner sees both tills, makes a code for Deliverect, and opens the courier form", async ({ page }, info) => {
  const { t } = projectLocale(info);
  const shot = (name: string) => page.screenshot({ path: join(SHOTS, `${name}-${info.project.name}.png`), fullPage: true });
  await signIn(page, "owner@chatime.test");
  await page.goto("/m/settings");
  await expect(page.getByRole("heading", { name: "Square", exact: true })).toBeVisible();
  await page.getByRole("button", { name: new RegExp(`^(${t("pos.deliverect.action")}|${t("pos.deliverect.again")})$`) }).click();
  await expect(page.getByLabel(t("pos.deliverect.codeLabel"), { exact: true })).not.toHaveValue("");
  await expectAccessible(page);
  await shot("store-settings");

  const uber = t("couriers.company.UBER_DIRECT");
  await page.getByRole("button", { name: t("couriers.connect", { company: uber }), exact: true }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await expectAccessible(page);
  await shot("store-courier-form");
});

test("the owner's payouts page", async ({ page }, info) => {
  const { t } = projectLocale(info);
  await signIn(page, "owner@chatime.test");
  await page.goto("/m/finance");
  await expect(page.getByRole("heading", { name: t("payments.finance.payout.title") })).toBeVisible();
  await expectAccessible(page);
  await page.screenshot({ path: join(SHOTS, `store-payouts-${info.project.name}.png`), fullPage: true });
});
