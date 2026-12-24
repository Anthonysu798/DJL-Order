// Opening and closing places (specs/09 §3.4, EC-242): an admin ticks the checklist, opens a province, closes one city, and
// reads what each change would do before it happens.
import { expect, test, type Page } from "@playwright/test";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { expectAccessible, projectLocale } from "./a11y.ts";
import { freshPlaces, freshStack } from "./localStack.ts";
import { signIn, webCall } from "./session.ts";

const SHOTS = join(import.meta.dirname, "../../../docs/screens/m11");
const REASON = "Browser test, please ignore";
test.beforeAll(async () => { await freshStack(); await freshPlaces(); await mkdir(SHOTS, { recursive: true }); });
test.afterAll(freshPlaces);

interface Areas { readonly areas: { province: string; version: number; status: string; checklist: { key: string; done: boolean }[]; cities: { city: string; open: boolean }[] }[] }
const areaOf = async (page: Page, province: string) => {
  const area = (await webCall<Areas>(page, "GET", "/v1/admin/areas")).areas.find((a) => a.province === province);
  if (!area) throw new Error(`no ${province}`);
  return area;
};

test("EC-242: an admin ticks the list, opens a province and closes one city, and sees the effect first", async ({ page }, info) => {
  test.setTimeout(90_000);
  const { t } = projectLocale(info);
  const project = info.project.name;
  await signIn(page, "admin@test.maple");
  await page.goto("/admin/areas");
  const pei = page.getByRole("listitem").filter({ has: page.getByRole("heading", { name: t("areas.province.PE") }) });
  await expect(pei).toBeVisible();
  await expect(pei.locator("p").first()).not.toHaveText(/·\s*$/); // nothing dangles where nobody changed anything yet
  await expectAccessible(page);
  await page.screenshot({ path: join(SHOTS, `areas-${project}.png`), fullPage: true });

  // Not ticked: the sheet says what is missing and can't be sent.
  const change = pei.getByRole("button", { name: `${t("areas.change")}: ${t("areas.province.PE")}` });
  await change.click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByText(t("areas.check.LEGAL"))).toBeVisible();
  await dialog.getByLabel(t("admin.reason.label")).fill(REASON);
  await expect(dialog.getByRole("button", { name: t("areas.confirmOpen") })).toBeDisabled();
  await expectAccessible(page);
  await page.screenshot({ path: join(SHOTS, `area-missing-${project}.png`) });
  await page.keyboard.press("Escape");

  await pei.getByText(t("areas.details", { place: t("areas.province.PE") })).click();
  await pei.getByRole("button", { name: `${t("areas.tick")}: ${t("areas.check.LEGAL")}` }).click();
  await dialog.getByLabel(t("admin.reason.label")).fill(REASON);
  await dialog.getByRole("button", { name: t("areas.tick"), exact: true }).click();
  await expect(dialog).toBeHidden();
  await expect(pei.getByRole("button", { name: `${t("areas.untick")}: ${t("areas.check.LEGAL")}` })).toBeVisible();
  await expectAccessible(page);
  await pei.screenshot({ path: join(SHOTS, `area-checklist-${project}.png`) });
  for (const { key } of (await areaOf(page, "PE")).checklist.filter((c) => !c.done)) { // the rest works the same
    await webCall(page, "PUT", "/v1/admin/areas/PE/checklist", { key, done: true, reason: REASON, expected_version: (await areaOf(page, "PE")).version });
  }

  await page.reload();
  await change.click();
  await expect(dialog.getByText(t("areas.impactNone"))).toBeVisible();
  await dialog.getByLabel(t("admin.reason.label")).fill(REASON);
  await dialog.getByRole("button", { name: t("areas.confirmOpen") }).click();
  await expect(dialog).toBeHidden();
  await expect(pei.getByText(t("areas.open"), { exact: true })).toBeVisible();

  // Part of a city means the whole city, and closing it says how many restaurants it takes off.
  const ontario = page.getByRole("listitem").filter({ has: page.getByRole("heading", { name: t("areas.province.ON") }) });
  await ontario.getByText(t("areas.details", { place: t("areas.province.ON") })).click();
  await ontario.getByRole("button", { name: t("areas.addCity") }).click();
  await expect(dialog.getByText(t("areas.cityShort"))).toBeVisible(); // why the button is grey
  await dialog.getByLabel(t("areas.city"), { exact: true }).fill("Scarborough");
  await expect(dialog.getByText(t("areas.partOf", { city: "Toronto" }))).toBeVisible();
  await expect(dialog.getByRole("status").filter({ hasText: /[1-9]/ })).toBeVisible();
  await expectAccessible(page);
  await page.screenshot({ path: join(SHOTS, `area-city-${project}.png`) });

  // The count can fail; then the sheet says so and counts again.
  await page.route("**/v1/admin/areas/impact?**", (r) => r.abort());
  await dialog.getByLabel(t("areas.city"), { exact: true }).fill("Hamilton");
  await expect(dialog.getByText(t("areas.impactFailed"))).toBeVisible();
  await dialog.getByLabel(t("admin.reason.label")).fill(REASON);
  await expect(dialog.getByRole("button", { name: t("areas.confirmClose") })).toBeDisabled();
  await page.unroute("**/v1/admin/areas/impact?**");
  await dialog.getByRole("button", { name: t("common.actions.retry") }).click();
  await dialog.getByRole("button", { name: t("areas.confirmClose") }).click();
  await expect(dialog).toBeHidden();
  await expect(ontario.getByRole("button", { name: `${t("areas.change")}: Hamilton` })).toBeVisible();
  expect((await areaOf(page, "ON")).cities.find((c) => c.city === "Hamilton")).toMatchObject({ open: false });
  await expectAccessible(page);
  await ontario.screenshot({ path: join(SHOTS, `area-cities-${project}.png`) });
});
