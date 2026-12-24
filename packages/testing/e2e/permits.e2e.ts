// The food licence (specs/05 §5, 09 §2, EC-245): the owner hands it in during setup, staff refuse one and accept the next.
import { expect, test } from "@playwright/test";
import { randomInt } from "node:crypto";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { expectAccessible, projectLocale } from "./a11y.ts";
import { freshStack } from "./localStack.ts";
import { readyToSubmit } from "./newStore.ts";
import { signIn } from "./session.ts";

const SHOTS = join(import.meta.dirname, "../../../docs/screens/m11");
test.beforeAll(async () => { await freshStack(); await mkdir(SHOTS, { recursive: true }); });

test("EC-245: a licence is handed in, refused with a note, sent again and accepted", async ({ page, browser }, info) => {
  test.setTimeout(150_000);
  const { t } = projectLocale(info);
  const project = info.project.name;
  const email = `licence.${Date.now()}@example.test`;
  await signIn(page, email, { first_name: "Ana", last_name: "Silva" });
  const { store_id: storeId } = await readyToSubmit(page, email, `+1416555${randomInt(1000, 10_000)}`);
  const kind = t("safety.permit.kind.FOOD_PREMISES");

  const toLastStep = async () => {
    await page.goto("/onboarding");
    const next = page.getByRole("button", { name: t("onboarding.continue") });
    if (await next.isVisible()) await next.click(); // "Get paid" is optional before review
    const rail = page.getByRole("button", { name: new RegExp(t("onboarding.step.submit")) });
    if (await rail.isVisible()) await rail.click();
  };
  const handIn = async (number: string) => {
    await page.getByRole("button", { name: `${t("safety.permit.send")}: ${kind}` }).click();
    const dialog = page.getByRole("dialog");
    const send = dialog.getByRole("button", { name: t("safety.permit.submit") });
    await expect(send).toHaveAccessibleDescription(t("safety.permit.fillAll"));
    await dialog.getByLabel(t("safety.permit.number")).fill(number);
    await dialog.getByLabel(t("safety.permit.issuer")).fill("City of Toronto");
    await dialog.getByLabel(t("safety.permit.expires")).fill("2030-06-30");
    await expectAccessible(page);
    await page.screenshot({ path: join(SHOTS, `permit-form-${project}.png`) });
    await send.click();
    await expect(dialog).toBeHidden();
    await expect(page.getByText(t("safety.permit.waiting"))).toBeVisible();
    await page.mouse.move(1, 1); // a message under the pointer waits there, and the page check would wait with it
  };
  await toLastStep();
  await expect(page.getByText(t("safety.permit.missing"))).toBeVisible();
  await handIn("OLD-1");
  await expectAccessible(page);
  await page.screenshot({ path: join(SHOTS, `permit-waiting-${project}.png`), fullPage: true });

  const staff = await (await browser.newContext({ ...info.project.use })).newPage();
  await signIn(staff, "ops@test.maple");
  const answer = async (word: "verify" | "reject", note: string) => {
    await staff.goto(`/admin/stores/${storeId}`);
    await staff.getByRole("button", { name: `${t(`safety.review.${word}`)}: ${kind}` }).click();
    const dialog = staff.getByRole("dialog");
    await dialog.getByRole("textbox").fill(note);
    await expectAccessible(staff);
    await dialog.getByRole("button", { name: t(`safety.review.${word}`), exact: true }).click();
    await expect(dialog).toBeHidden();
  };
  await staff.goto(`/admin/stores/${storeId}`);
  await expect(staff.getByText("OLD-1")).toBeVisible();
  await expectAccessible(staff);
  await staff.screenshot({ path: join(SHOTS, `permit-review-${project}.png`), fullPage: true });
  await answer("reject", "This number belongs to another address.");

  await toLastStep();
  await expect(page.getByText(t("safety.permit.refused", { note: "This number belongs to another address." }))).toBeVisible();
  await expectAccessible(page);
  await handIn("NEW-2");
  await answer("verify", "Found on the city's public list.");
  await expect(staff.getByText("NEW-2")).toBeVisible();
  await staff.context().close();
  await toLastStep();
  await expect(page.getByText(t("safety.permit.until", { date: "@" }).split("@")[0]?.trim() ?? "").first()).toBeVisible();
  await expect(page.getByText(t("onboarding.blocker.FOOD_PERMIT"))).toHaveCount(0);
  await expectAccessible(page);
  await page.screenshot({ path: join(SHOTS, `permit-accepted-${project}.png`), fullPage: true });
});
