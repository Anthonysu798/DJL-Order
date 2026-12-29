// Invitations and credits in the browser (M11 §4.4, 09 §6.1): a link after the first finished order, a friend who joins and
// confirms a number, both credit pages, and a new offer that waits for a second member of staff.
import { expect, test } from "@playwright/test";
import { randomInt } from "node:crypto";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { expectAccessible, projectLocale } from "./a11y.ts";
import { freshStack } from "./localStack.ts";
import { handOver, LEMONADE, payAsGuest } from "./placeOrder.ts";
import { latestCode, signIn, webCall } from "./session.ts";

const SHOTS = join(import.meta.dirname, "../../../docs/screens/m11");
const LEMONADE_STORE = "owner@pholinh.test";
test.beforeAll(async () => { await freshStack(); await mkdir(SHOTS, { recursive: true }); });

test("EC-255: an inviter's link, and a friend who joins with it and confirms a number", async ({ page, browser }, info) => {
  test.setTimeout(150_000);
  const { t } = projectLocale(info);
  const shot = (p: typeof page, name: string) => p.screenshot({ path: join(SHOTS, `${name}-${info.project.name}.png`), fullPage: true });
  const email = `inviter.${Date.now()}@example.test`;
  const orderId = await payAsGuest(page, t, email, LEMONADE);
  await signIn(page, email);
  await page.goto("/account/invite");
  await expect(page.getByText(t("growth.invite.noLink"))).toBeVisible();
  await expectAccessible(page);

  const owner = await (await browser.newContext({ ...info.project.use })).newPage();
  await signIn(owner, LEMONADE_STORE);
  const { stores } = await webCall<{ stores: { id: string }[] }>(owner, "GET", "/v1/merchant/me");
  await handOver(owner, stores[0]?.id ?? "", orderId);
  await owner.context().close();
  // The order counts once the card was charged, a moment after the handover.
  const field = page.getByLabel(t("growth.invite.linkLabel"), { exact: true });
  await expect(async () => { await page.reload(); await expect(field).toBeVisible({ timeout: 1_500 }); }).toPass({ timeout: 25_000 });
  const link = ((await field.textContent()) ?? "").trim();
  await expectAccessible(page);
  await shot(page, "invite");
  await page.goto("/account/credits");
  await expect(page.getByRole("heading", { level: 1, name: t("growth.credits.title") })).toBeVisible();
  await expectAccessible(page);
  await shot(page, "credits");

  const friend = await (await browser.newContext({ ...info.project.use })).newPage();
  await friend.goto(new URL(link).pathname);
  await expect(friend.getByRole("heading", { level: 1, name: t("growth.join.title") })).toBeVisible();
  await expectAccessible(friend);
  await shot(friend, "invite-join");
  await signIn(friend, `friend.${Date.now()}@example.test`, { first_name: "Mei", last_name: "Lin" });
  await friend.goto(new URL(link).pathname);
  // The connection drops once: the button is still there to try again.
  await friend.route("**/v1/me/invite/join", (r) => r.abort(), { times: 1 });
  await friend.getByRole("button", { name: t("growth.join.accept") }).click();
  await expect(friend.getByText(t("growth.failed"))).toBeVisible();
  await friend.getByRole("button", { name: t("growth.join.accept") }).click();
  await friend.waitForURL("**/account/invite");
  // Never ends in 99: mockPhoneLine calls those internet numbers, and no code is sent to them.
  const last4 = `${randomInt(10, 100)}${randomInt(10, 99)}`;
  await friend.getByLabel(t("growth.phone.label"), { exact: true }).fill(`647555${last4}`);
  await expectAccessible(friend);
  await shot(friend, "invite-phone");
  const since = Date.now();
  await friend.getByRole("button", { name: t("growth.phone.send") }).click();
  await friend.getByLabel(t("auth.code.label"), { exact: true }).fill(await latestCode(`sms-${last4}@phone.maple.test`, since));
  await friend.getByRole("button", { name: t("growth.phone.confirm"), exact: true }).click();
  await expect(friend.getByText(t("growth.invite.usedTitle"))).toBeVisible();
  await expectAccessible(friend);
  await shot(friend, "invite-ready");
  await friend.context().close();

  await page.goto("/account/invite");
  await expect(page.getByText(t("growth.invite.step.JOINED"), { exact: true })).toBeVisible();
  await expect(page.getByText("Mei")).toHaveCount(0); // privacy: no names

  // Last, because it changes the language of everything after it: the payment pages keep the one in the address.
  await page.goto("/fr/account/payment-methods");
  await expect(page.getByRole("contentinfo").getByRole("link").first()).toHaveAttribute("href", "/fr/help");
});

test("09 §6.1: a new offer waits for a second person, and whoever asked can take it back", async ({ page }, info) => {
  const { t } = projectLocale(info);
  const shot = (name: string) => page.screenshot({ path: join(SHOTS, `${name}-${info.project.name}.png`), fullPage: true });
  await signIn(page, "admin@test.maple");
  await page.goto("/admin/growth");
  await expect(page.getByRole("heading", { level: 1, name: t("growthConsole.title") })).toBeVisible();
  await page.getByRole("button", { name: t("growthConsole.terms.change") }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel(t("growthConsole.terms.reward"), { exact: true }).fill("2.50");
  await dialog.getByLabel(t("admin.reason.label")).fill("Browser test, please ignore");
  await expectAccessible(page);
  await shot("admin-growth-change");
  await dialog.getByRole("button", { name: t("growthConsole.terms.ask") }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByText(t("growthConsole.proposals.mine"))).toBeVisible();
  await expect(page.getByRole("button", { name: t("growthConsole.proposals.approve"), exact: true })).toHaveCount(0);
  await expectAccessible(page);
  await shot("admin-growth");
  await page.getByRole("button", { name: t("growthConsole.proposals.takeBack") }).click();
  await dialog.getByLabel(t("admin.reason.label")).fill("Browser test, taken back");
  await dialog.getByRole("button", { name: t("growthConsole.proposals.takeBack") }).click();
  await expect(page.getByText(t("growthConsole.proposals.mine"))).toHaveCount(0);
});
