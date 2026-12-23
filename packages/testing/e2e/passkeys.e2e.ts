// Restaurant sign-in with a passkey (SEC-014): add it in Settings, sign out, sign in with it, remove it.
import { expect, test } from "@playwright/test";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { expectAccessible, projectLocale } from "./a11y.ts";
import { freshStack } from "./localStack.ts";
import { passkeyDevice } from "./passkeyDevice.ts";
import { signIn, webCall } from "./session.ts";

const SHOTS = join(import.meta.dirname, "../../../docs/screens/p0");
test.beforeAll(async () => { await freshStack(); await mkdir(SHOTS, { recursive: true }); });

test("an owner adds a passkey, signs in with it and removes it", async ({ page }, info) => {
  const { t } = projectLocale(info);
  await passkeyDevice(page);
  await signIn(page, "owner@chatime.test");
  await page.goto("/m/settings");
  const panel = page.locator("section", { has: page.getByRole("heading", { name: t("passkeys.title"), exact: true }) });
  await panel.getByRole("button", { name: t("passkeys.add") }).click();
  const dialog = page.getByRole("dialog");
  const name = `Counter ${info.project.name}`;
  await dialog.getByLabel(t("passkeys.name")).fill(name);
  await expectAccessible(page);
  await page.screenshot({ path: join(SHOTS, `passkey-add-${info.project.name}.png`) });
  await dialog.getByRole("button", { name: t("passkeys.create") }).click();
  await expect(panel.getByText(name)).toBeVisible();
  await expect(dialog).toBeHidden();
  await expectAccessible(page);
  await panel.screenshot({ path: join(SHOTS, `passkeys-${info.project.name}.png`) });

  await webCall(page, "POST", "/v1/auth/sign-out");
  await page.goto("/sign-in?next=/m/settings");
  await expectAccessible(page);
  await page.screenshot({ path: join(SHOTS, `sign-in-passkey-${info.project.name}.png`) });
  await page.getByRole("button", { name: t("passkeys.signIn") }).click();
  await expect(page).toHaveURL(/\/m\/settings/);

  await panel.getByRole("button", { name: t("passkeys.removeOne", { name }) }).click();
  await dialog.getByRole("button", { name: t("passkeys.remove") }).click();
  await expect(panel.getByText(name)).toBeHidden();
  await webCall(page, "POST", "/v1/auth/sign-out");
  await page.goto("/sign-in");
  await page.getByRole("button", { name: t("passkeys.signIn") }).click();
  await expect(page.getByText(t("passkeys.problem.refused"))).toBeVisible();
});
