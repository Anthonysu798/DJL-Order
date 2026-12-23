// Staff console (specs/09): a stranger sees a 404, a staff member sets up the authenticator, a reviewer ticks checks and
// sends a store back, and a switch goes off for one city and on again.
import { expect, test } from "@playwright/test";
import { createHmac } from "node:crypto";
import { join } from "node:path";
import { expectAccessible, projectLocale } from "./a11y.ts";
import { readyToSubmit } from "./newStore.ts";
import { signIn, webCall } from "./session.ts";
import { forgetStaffSignIn, freshStack } from "./localStack.ts";
import { passkeyDevice } from "./passkeyDevice.ts";

test.beforeAll(freshStack);

const SHOTS = join(import.meta.dirname, "../../../docs/screens/m9");
const REASON = "Browser test, please ignore";

function totp(secret: string): string {
  const bits = [...secret].map((c) => "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567".indexOf(c).toString(2).padStart(5, "0")).join("");
  const key = Buffer.from((bits.match(/.{8}/g) ?? []).map((b) => Number.parseInt(b, 2)));
  const step = Buffer.alloc(8);
  step.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30_000)));
  const mac = createHmac("sha1", key).update(step).digest();
  const at = (mac.at(-1) ?? 0) & 15;
  return String((mac.readUInt32BE(at) & 0x7fffffff) % 1_000_000).padStart(6, "0");
}

test("the console does not exist for customers and asks strangers to sign in", async ({ page }) => {
  await page.goto("/admin/stores");
  await expect(page).toHaveURL(/\/sign-in\?next=(%2F|\/)admin/);
  await signIn(page, "alice@test.maple");
  expect((await page.goto("/admin/stores"))?.status()).toBe(404);
});

test("a staff member sets up the authenticator", async ({ page }, info) => {
  test.skip(info.project.name !== "en-light-1280", "one person, one authenticator");
  const { t } = projectLocale(info);
  await signIn(page, "support@test.maple");
  await page.goto("/admin/verify");
  await expectAccessible(page);
  await page.getByRole("button", { name: t("admin.verify.start") }).click();
  const secret = ((await page.locator("[translate=no]").textContent()) ?? "").replaceAll(" ", "");
  await expectAccessible(page);
  await page.getByLabel(t("admin.verify.code")).fill("000000");
  await page.getByRole("button", { name: t("admin.verify.submit") }).click();
  await expect(page.getByText(t("admin.verify.wrong"))).toBeVisible();
  await page.getByLabel(t("admin.verify.code")).fill(totp(secret));
  await page.getByRole("button", { name: t("admin.verify.submit") }).click();
  await expect(page).toHaveURL(/\/admin\/live/);
});

test("a staff member makes a passkey, uses it, and an admin resets a colleague", async ({ page }, info) => {
  test.skip(info.project.name === "zh-dark-1280" || info.project.name === "en-light-375", "one narrow and one wide run are enough");
  const { t } = projectLocale(info);
  await passkeyDevice(page);
  await forgetStaffSignIn("admin@test.maple");
  await signIn(page, "admin@test.maple");
  await page.goto("/admin/verify");
  await expectAccessible(page);
  await page.screenshot({ path: join(SHOTS, `second-step-${info.project.name}.png`) });
  await page.getByRole("button", { name: t("passkeys.create") }).click();
  await expect(page).toHaveURL(/\/admin\/live/);
  await page.goto("/admin/access");
  await expect(page.getByRole("heading", { name: t("access.staff") })).toBeVisible();
  await expectAccessible(page);
  await page.screenshot({ path: join(SHOTS, `staff-sign-in-${info.project.name}.png`), fullPage: true });
  const colleague = page.getByRole("button", { name: t("access.resetOne", { name: "Support" }) });
  if (await colleague.isEnabled().catch(() => false)) {
    await colleague.click();
    await page.getByRole("dialog").getByRole("textbox").fill(REASON);
    await expectAccessible(page);
    await page.screenshot({ path: join(SHOTS, `staff-reset-${info.project.name}.png`) });
    await page.getByRole("dialog").getByRole("button", { name: t("access.resetConfirm") }).click();
    await expect(page.getByRole("dialog")).toBeHidden();
    await expect(colleague).toBeDisabled();
  }
  await signIn(page, "admin@test.maple");
  await page.goto("/admin/verify");
  await page.getByRole("button", { name: t("passkeys.use") }).click();
  await expect(page).toHaveURL(/\/admin\/live/);
});

test("a reviewer ticks a check and sends the store back with a note", async ({ page, browser }, info) => {
  const { t } = projectLocale(info);
  const tag = String(Date.now()).slice(-7);
  const name = `Review Cafe ${tag}`;
  const owner = await (await browser.newContext()).newPage();
  const email = `owner.${tag}@example.test`;
  await signIn(owner, email, { first_name: "Ana", last_name: "Silva" });
  const s = await readyToSubmit(owner, email, `+1416${tag}`.replace(/^\+1416[01]/, "+14162"), name);
  await webCall(owner, "POST", "/v1/merchant/onboarding/submit", { store_id: s.store_id, expected_version: s.store_version });

  await signIn(page, "ops@test.maple");
  await page.goto("/admin/stores");
  await expect(page.getByRole("heading", { level: 1, name: t("admin.stores.title") })).toBeVisible();
  await expectAccessible(page);
  await page.screenshot({ path: join(SHOTS, `admin-stores-${info.project.name}.png`), fullPage: true });
  await page.getByRole("link", { name }).click();
  const prices = page.getByLabel(t("admin.stores.check.PRICES"));
  await prices.click();
  await expect(prices).toBeChecked();
  await expect(page.getByRole("button", { name: t("admin.stores.action.approve") })).toBeDisabled(); // Stripe is not connected
  await expectAccessible(page);
  await page.screenshot({ path: join(SHOTS, `admin-store-${info.project.name}.png`), fullPage: true });

  await page.getByRole("button", { name: t("admin.stores.action.request_changes") }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel(t("admin.note.label")).fill("Please add photos of your drinks.");
  await expectAccessible(page);
  await dialog.getByRole("button", { name: t("admin.stores.action.request_changes") }).click();
  await expect(dialog).toBeHidden();
  await owner.goto("/onboarding");
  await expect(owner.getByText("Please add photos of your drinks.")).toBeVisible();
  await owner.context().close();
});

test("a switch goes off for one city, shows it, and comes back on", async ({ page }, info) => {
  const { t } = projectLocale(info);
  await signIn(page, "admin@test.maple");
  await page.goto("/admin/switches");
  await expectAccessible(page);
  const change = page.getByRole("button", { name: `${t("admin.switches.change")}: ${t("admin.switches.key.delivery_doordash_drive")}` });
  for (const on of [false, true]) {
    await change.click();
    const dialog = page.getByRole("dialog");
    await dialog.getByRole("radio", { name: t(on ? "admin.switches.turnOn" : "admin.switches.turnOff"), exact: true }).check();
    await dialog.getByLabel(t("admin.switches.scope")).selectOption("CITY");
    await dialog.getByLabel(t("admin.switches.city")).fill("Testville");
    await expect(dialog.getByText(t("admin.switches.impact", { count: 0 }))).toBeVisible();
    await dialog.getByLabel(t("admin.reason.label")).fill(REASON);
    if (!on) { await expectAccessible(page); await page.screenshot({ path: join(SHOTS, `admin-switch-${info.project.name}.png`) }); }
    await dialog.getByRole("button", { name: t(on ? "admin.switches.confirmOn" : "admin.switches.confirmOff") }).click();
    await expect(dialog).toBeHidden();
    await expect(page.getByText(t("admin.switches.partly", { count: 1 }))).toHaveCount(on ? 0 : 1);
  }
  await page.goto("/admin/exceptions?status=ALL");
  await expectAccessible(page);
  await page.screenshot({ path: join(SHOTS, `admin-exceptions-${info.project.name}.png`), fullPage: true });
});
