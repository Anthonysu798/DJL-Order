// CAT-015: a restaurant downloads the template, uploads it as it is, then a file with mistakes (specs/02 §5.2, 08 §3).
import { expect, test } from "@playwright/test";
import { mkdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { expectAccessible, projectLocale } from "./a11y.ts";
import { E2E_STORE_ID, freshStack } from "./localStack.ts";
import { signIn, webCall } from "./session.ts";

const SHOTS = join(import.meta.dirname, "../../../docs/screens/p0");
test.beforeAll(async () => { await freshStack(); await mkdir(SHOTS, { recursive: true }); });

test("a spreadsheet fills the draft and says which rows it left out", async ({ page }, info) => {
  const { t } = projectLocale(info);
  const draftPath = `/v1/merchant/stores/${E2E_STORE_ID}/menu/draft` as const;
  await signIn(page, "owner@chatime.test");
  await webCall(page, "GET", draftPath);
  await webCall(page, "DELETE", draftPath);
  await page.goto("/m/menu?import=csv"); // where onboarding step 5 sends them
  const sheet = page.getByRole("dialog");
  await expect(sheet.getByRole("heading", { name: t("menu.csv.title"), exact: true })).toBeVisible();
  await expectAccessible(page);
  await page.screenshot({ path: join(SHOTS, `menu-upload-${info.project.name}.png`) });

  const [download] = await Promise.all([page.waitForEvent("download"), sheet.getByRole("button", { name: t("menu.csv.template") }).click()]);
  const template = await readFile(await download.path());
  const file = (buffer: Buffer) => sheet.locator('input[type="file"]').setInputFiles({ name: "menu.csv", mimeType: "text/csv", buffer });
  await file(template);
  await expect(sheet.getByText(t("menu.csv.done", { added: 2, updated: 0 }))).toBeVisible();

  await file(Buffer.from("category,item_name,price,allergens\nTea,Oolong,5.25,\nTea,Matcha,about 5,\nTea,Latte,6,dairy\n"));
  await expect(sheet.getByText(t("menu.csv.done", { added: 1, updated: 0 }))).toBeVisible();
  await expect(sheet.getByRole("listitem")).toHaveCount(2);
  await expect(sheet.getByRole("listitem").first()).toContainText(t("menu.csv.problem.BAD_PRICE"));
  await expectAccessible(page);
  await page.screenshot({ path: join(SHOTS, `menu-upload-problems-${info.project.name}.png`) });

  await file(Buffer.from([0x50, 0x4b, 0x03, 0x04, 0x00]));
  await expect(sheet.getByText(t("menu.csv.file.CSV_ENCODING"))).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("button", { name: "Oolong" }).first()).toBeVisible();
  await expect(page.getByRole("button", { name: t("menu.csv.sample.item") }).first()).toBeVisible();
  await webCall(page, "DELETE", draftPath);
});
