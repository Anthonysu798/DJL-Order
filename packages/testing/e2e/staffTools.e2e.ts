// Staff tools in the browser (specs/09 §5, §6, §11): one support case seen by the customer, staff and the restaurant; a fee
// change the owner hears about; the live numbers, the audit log and a copy of someone's data; and who sees which page.
import { expect, test, type Page } from "@playwright/test";
import { join } from "node:path";
import { expectAccessible, projectLocale } from "./a11y.ts";
import { E2E_STORE_ID, freshStack } from "./localStack.ts";
import { handOver, LEMONADE, payAsGuest } from "./placeOrder.ts";
import { signIn, webCall } from "./session.ts";

test.beforeAll(freshStack);

const SHOTS = join(import.meta.dirname, "../../../docs/screens/m10");
const REASON = "Browser test, please ignore";
const shot = (page: Page, name: string, project: string) => page.screenshot({ path: join(SHOTS, `${name}-${project}.png`), fullPage: true });

test("a reported problem is answered by staff, passed to the restaurant and closed", async ({ page, browser }, info) => {
  test.setTimeout(150_000);
  const { t } = projectLocale(info);
  const project = info.project.name;
  const context = { ...info.project.use };
  const orderId = await payAsGuest(page, t, `help.${Date.now()}@example.test`);
  await page.goto(`/help/orders/${orderId}`);
  await page.getByLabel(t("track.issue.details")).fill("One tea is missing from the bag.");
  await page.getByRole("button", { name: t("track.issue.send") }).click();
  await expect(page.getByRole("heading", { name: t("track.issue.sentTitle") })).toBeVisible();

  const staff = await (await browser.newContext(context)).newPage();
  await signIn(staff, "support@test.maple");
  await staff.goto("/admin/support");
  await expectAccessible(staff);
  await shot(staff, "support-list", project);
  const { cases } = await webCall<{ cases: { id: string; order_id: string | null }[] }>(staff, "GET", "/v1/admin/support/cases");
  const id = cases.find((c) => c.order_id === orderId)?.id;
  expect(id).toBeTruthy();
  await staff.goto(`/admin/support/${id}`);
  await expect(staff.getByText("One tea is missing from the bag.")).toBeVisible();
  await staff.getByRole("button", { name: t("tools.support.take") }).click();
  await expect(staff.getByText(t("admin.exceptions.mine"), { exact: true })).toBeVisible();
  const say = async (thread: "CUSTOMER" | "RESTAURANT" | "INTERNAL", words: string) => {
    await staff.getByRole("tab", { name: t(`tools.support.thread.${thread}`) }).click();
    await staff.getByRole("textbox", { name: t(`tools.support.write.${thread}`) }).fill(words);
    await staff.getByRole("button", { name: t(`tools.support.send.${thread}`) }).click();
    await expect(staff.getByRole("listitem").filter({ hasText: words })).toBeVisible();
  };
  await say("INTERNAL", "Second report this week.");
  await say("RESTAURANT", "Please check the bag count for this order.");
  await say("CUSTOMER", "Sorry about that. Which tea was missing?");
  await expectAccessible(staff);
  await shot(staff, "support-case", project);

  await page.reload();
  await expect(page.getByText("Sorry about that. Which tea was missing?")).toBeVisible();
  await expect(page.getByText("Second report this week.")).toHaveCount(0);
  await expect(page.getByText("Please check the bag count")).toHaveCount(0);
  await page.getByLabel(t("track.support.reply")).fill("The classic milk tea.");
  await page.getByRole("button", { name: t("track.support.send") }).click();
  await expect(page.getByText(t("track.support.sent"))).toBeVisible();
  await expectAccessible(page);
  await shot(page, "help-conversation", project);

  const owner = await (await browser.newContext(context)).newPage();
  await signIn(owner, "owner@chatime.test");
  await owner.goto("/m/orders");
  await owner.getByRole("button", { name: t("board.messages.count", { count: 1 }) }).first().click();
  await expect(owner.getByRole("dialog").getByText("Please check the bag count for this order.")).toBeVisible();
  await expectAccessible(owner);
  await owner.context().close();

  await staff.reload();
  await staff.getByRole("button", { name: t("tools.support.close") }).click();
  const dialog = staff.getByRole("dialog");
  await dialog.getByLabel(t("admin.reason.label")).fill(REASON);
  await dialog.getByRole("button", { name: t("tools.support.close") }).click();
  await expect(staff.getByRole("button", { name: t("tools.support.reopen") })).toBeVisible();
  await staff.context().close();
});

test("each role sees its own pages, and everyone starts on the overview", async ({ page }, info) => {
  const { t } = projectLocale(info);
  await signIn(page, "support@test.maple");
  await page.goto("/admin");
  await expect(page.getByRole("heading", { level: 1, name: t("staffConsole.nav.overview") })).toBeVisible();
  await expect(page.getByRole("link", { name: t("tools.nav.fees"), exact: true })).toHaveCount(0);
  for (const path of ["stores", "fees", "audit", "privacy"]) expect((await page.goto(`/admin/${path}`))?.status()).toBe(404);
  await signIn(page, "admin@test.maple");
  await page.goto("/admin/live");
  await expect(page.getByRole("heading", { name: t("tools.live.now") })).toBeVisible();
  await expectAccessible(page);
  await shot(page, "live", info.project.name);
});

test("EC-042: the owner sees a fee change once told, and it can be taken back", async ({ page, browser }, info) => {
  const { t } = projectLocale(info);
  await signIn(page, "admin@test.maple");
  const before = await webCall<{ proposals: { id: string; status: string }[] }>(page, "GET", "/v1/admin/fee-policies");
  for (const p of before.proposals.filter((x) => x.status === "PENDING")) await webCall(page, "POST", `/v1/admin/fee-policies/proposals/${p.id}/decision`, { action: "reject", reason: REASON });
  await page.goto("/admin/fees");
  await page.getByRole("button", { name: t("tools.fees.propose") }).click();
  let dialog = page.getByRole("dialog");
  await dialog.getByLabel(t("tools.fees.where")).selectOption("one");
  await dialog.getByLabel(t("admin.switches.store")).fill(E2E_STORE_ID);
  await dialog.getByLabel(t("tools.fees.amount")).fill("1.75");
  await dialog.getByLabel(t("tools.fees.starts")).fill(new Date(Date.now() + 30 * 86_400_000).toISOString().slice(0, 10));
  await dialog.getByLabel(t("admin.reason.label")).fill(REASON);
  await expectAccessible(page);
  await page.screenshot({ path: join(SHOTS, `fee-form-${info.project.name}.png`) });
  await dialog.getByRole("button", { name: t("tools.fees.submit") }).click();
  await expect(dialog).toBeHidden();
  await page.getByRole("button", { name: t("tools.fees.notify") }).click();
  dialog = page.getByRole("dialog");
  await dialog.getByLabel(t("admin.reason.label")).fill(REASON);
  await dialog.getByRole("button", { name: t("tools.fees.notify") }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByText(t("tools.fees.mine"))).toBeVisible();
  await expect(page.getByRole("button", { name: t("tools.fees.approve"), exact: true })).toHaveCount(0);
  await expectAccessible(page);
  await shot(page, "fees", info.project.name);

  const owner = await (await browser.newContext({ ...info.project.use })).newPage();
  await signIn(owner, "owner@chatime.test");
  await owner.goto("/m");
  await expect(owner.getByText(/(^|\D)1[.,]75/)).toBeVisible();
  await owner.goto("/m/finance");
  await expect(owner.getByText(/(^|\D)1[.,]75/)).toBeVisible();
  await page.getByRole("button", { name: t("tools.fees.takeBack") }).click();
  dialog = page.getByRole("dialog");
  await dialog.getByLabel(t("admin.reason.label")).fill(REASON);
  await dialog.getByRole("button", { name: t("tools.fees.takeBack") }).click();
  await expect(dialog).toBeHidden();
  await owner.reload();
  await expect(owner.getByRole("heading", { level: 1, name: t("shell.nav.finance") })).toBeVisible();
  await expect(owner.getByText(/(^|\D)1[.,]75/)).toHaveCount(0);
  await owner.context().close();
});

test("EC-202: a copy of someone's data is shown once, and the audit log has it", async ({ page }, info) => {
  const { t } = projectLocale(info);
  await signIn(page, "admin@test.maple");
  await page.goto("/admin/privacy");
  await page.getByRole("button", { name: t("tools.privacy.add") }).click();
  let dialog = page.getByRole("dialog");
  await dialog.getByLabel(t("tools.privacy.email")).fill("bob@test.maple");
  await dialog.getByLabel(t("admin.reason.label")).fill(REASON);
  await expectAccessible(page);
  await dialog.getByRole("button", { name: t("tools.privacy.addConfirm") }).click();
  await expect(dialog).toBeHidden();
  await page.getByRole("button", { name: t("tools.privacy.show") }).first().click();
  dialog = page.getByRole("dialog");
  await dialog.getByLabel(t("admin.reason.label")).fill(REASON);
  await dialog.getByRole("button", { name: t("tools.privacy.show") }).click();
  await expect(page.getByRole("heading", { name: t("tools.privacy.copyTitle") })).toBeVisible();
  await expectAccessible(page);
  await shot(page, "privacy", info.project.name);
  await page.emulateMedia({ media: "print" });
  await expect(page.getByRole("heading", { level: 1, name: t("tools.privacy.title") })).toBeHidden(); // paper has one person's data only
  await expect(page.getByRole("heading", { name: t("tools.privacy.copyTitle") })).toBeVisible();
  await page.emulateMedia({ media: "screen" });
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: t("tools.privacy.download") }).click();
  expect((await download).suggestedFilename()).toMatch(/^maple-data-[0-9a-f]{8}\.json$/);
  await page.reload();
  await expect(page.getByRole("heading", { name: t("tools.privacy.copyTitle") })).toHaveCount(0);
  await page.getByRole("button", { name: t("tools.privacy.complete") }).first().click();
  dialog = page.getByRole("dialog");
  await dialog.getByLabel(t("admin.reason.label")).fill(REASON);
  await dialog.getByRole("button", { name: t("tools.privacy.complete") }).click();
  await expect(dialog).toBeHidden();

  await page.goto("/admin/audit");
  await page.getByLabel(t("tools.audit.action")).fill("privacy");
  await page.getByRole("main").getByRole("button", { name: t("tools.audit.find"), exact: true }).click(); // the top bar has a Search too on a phone
  await page.waitForURL(/action=privacy/);
  await expect(page.getByText(REASON).first()).toBeVisible();
  const [log] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: t("tools.audit.export") }).click()]);
  expect(log.suggestedFilename()).toBe("maple-audit.csv");
  await page.getByText(t("tools.audit.show")).first().click();
  await expectAccessible(page);
  await shot(page, "audit", info.project.name);
});

test("EC-165: a food-safety suspension asks why and lists who to call", async ({ page, browser }, info) => {
  test.setTimeout(120_000);
  const { t } = projectLocale(info);
  await signIn(page, "ops@test.maple");
  const store = await webCall<{ stores: { id: string; name: string }[] }>(page, "GET", "/v1/admin/stores?status=LIVE").then((r) => r.stores.find((s) => s.name.startsWith("Pho Linh")));
  if (!store) throw new Error("the seeded store is not live");
  const restaurant = await (await browser.newContext()).newPage();
  const orderId = await payAsGuest(restaurant, t, `ate.${Date.now()}@example.test`, LEMONADE);
  await signIn(restaurant, "owner@pholinh.test");
  const code = await handOver(restaurant, store.id, orderId);
  await restaurant.context().close();
  await page.goto(`/admin/stores/${store.id}`);
  const suspend = t("admin.stores.action.suspend");
  await page.getByRole("button", { name: suspend, exact: true }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel(t("admin.reason.label")).fill(REASON);
  await expect(dialog.getByRole("button", { name: suspend, exact: true })).toBeDisabled(); // nobody gets a cause by default
  await dialog.getByRole("radio", { name: t("tools.store.causes.FOOD_SAFETY") }).check();
  await expectAccessible(page);
  await dialog.getByRole("button", { name: suspend, exact: true }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByRole("heading", { name: t("safety.staff.title") })).toBeVisible();
  // Who ate there: the order, its outcome still open, and the way to the customer's number.
  await expect(page.getByRole("heading", { name: t("safety.staff.orders") })).toBeVisible();
  await expect(page.getByRole("combobox", { name: t("safety.staff.outcome", { code }) })).toHaveValue("");
  await expect(page.locator(`a[href="/admin/orders/${orderId}"]`)).toBeVisible();
  await expectAccessible(page);
  await freshStack(); // live again for the next project
});
