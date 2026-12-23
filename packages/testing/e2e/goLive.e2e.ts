// A new owner finishes setup (specs/08 §3 step 9): verifies the store phone, runs the practice order, submits for review.
// Earlier steps go through the same API the wizard uses, so this test stays on the parts only a browser can check.
import { expect, test } from "@playwright/test";
import { randomInt } from "node:crypto";
import { join } from "node:path";
import { expectAccessible, projectLocale } from "./a11y.ts";
import { readyToSubmit } from "./newStore.ts";
import { latestCode, signIn } from "./session.ts";
import { freshStack } from "./localStack.ts";

test.beforeAll(freshStack);

const SHOTS = join(import.meta.dirname, "../../../docs/screens/m9");
test("owner verifies the phone, finishes the practice order and submits", async ({ page }, info) => {
  const { t } = projectLocale(info);
  const last4 = String(randomInt(1000, 10_000));
  const email = `owner.${Date.now()}.${last4}@example.test`;
  await signIn(page, email, { first_name: "Ana", last_name: "Silva" });
  await readyToSubmit(page, email, `+1416555${last4}`);
  await page.goto("/onboarding");
  const next = page.getByRole("button", { name: t("onboarding.continue") });
  if (await next.isVisible()) await next.click(); // "Get paid" is optional before review
  const rail = page.getByRole("button", { name: new RegExp(t("onboarding.step.submit")) });
  if (await rail.isVisible()) await rail.click();

  const since = Date.now();
  await page.getByRole("button", { name: t("onboarding.phone.send") }).click();
  await page.getByLabel(t("auth.code.label")).fill(await latestCode(`sms-${last4}@phone.maple.test`, since));
  await page.getByRole("button", { name: t("onboarding.phone.check") }).click();
  await expect(page.getByText(t("onboarding.phone.done"))).toBeVisible();
  await expectAccessible(page);

  await page.getByRole("button", { name: t("onboarding.submit.testAction") }).click();
  await page.screenshot({ path: join(SHOTS, `practice-${info.project.name}.png`), fullPage: true });
  await expectAccessible(page);
  await page.getByRole("button", { name: t("board.actions.accept"), exact: true }).click();
  await page.getByRole("button", { name: t("board.accept.confirm", { minutes: 15 }) }).click();
  await page.getByRole("button", { name: t("board.actions.markReady") }).click();
  for (const d of ["9", "9", "9", "9"]) await page.getByRole("button", { name: d, exact: true }).click();
  await page.getByRole("button", { name: t("board.pickup.submit") }).click();
  await expect(page.getByText(t("board.pickup.wrong", { count: 4 }))).toBeVisible();
  for (const d of ["1", "2", "3", "4"]) await page.getByRole("button", { name: d, exact: true }).click();
  await page.getByRole("button", { name: t("board.pickup.submit") }).click();
  await expect(page.getByText(t("onboarding.submit.testDone"))).toBeVisible();

  await page.getByRole("button", { name: t("onboarding.submit.action") }).click();
  await expect(page.getByText(t("onboarding.submit.submitted", { store: "Cafe Silva" }))).toBeVisible();
  await expectAccessible(page);
  await page.screenshot({ path: join(SHOTS, `submitted-${info.project.name}.png`), fullPage: true });
});
