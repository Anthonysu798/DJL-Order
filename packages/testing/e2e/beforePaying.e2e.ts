// What a customer is told before paying (M11 S3, S4, S6, S7): a topping's allergens from the restaurant's editor to the dish,
// the service fee beside the prices, cutlery that is asked for, and who sells the food.
import { expect, test, type Page } from "@playwright/test";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { expectAccessible, projectLocale } from "./a11y.ts";
import { E2E_STORE_ID, freshStack } from "./localStack.ts";
import { checkoutReady } from "./placeOrder.ts";
import { signIn, webCall } from "./session.ts";

const SHOTS = join(import.meta.dirname, "../../../docs/screens/m11");
test.beforeAll(async () => { await freshStack(); await mkdir(SHOTS, { recursive: true }); });

const MENU = `/v1/merchant/stores/${E2E_STORE_ID}/menu`;
interface Option { stable_key: string; name: string; price_delta_cents: number; is_default: boolean; allergens: string[] | null; nested_group_key: string | null }
interface Draft { draft_version_id: string; content_hash: string; changes_count: number; menu: { groups: { stable_key: string; name: string; min_select: number; max_select: number; max_qty_per_option: number; options: Option[] }[] } }

/** The live menu says nothing about any topping: where every run starts and ends. */
async function toppingsUnanswered(owner: Page): Promise<void> {
  await webCall(owner, "GET", `${MENU}/draft`);
  await webCall(owner, "DELETE", `${MENU}/draft`);
  const draft = await webCall<Draft>(owner, "GET", `${MENU}/draft`);
  const group = draft.menu.groups.find((g) => g.stable_key === "toppings");
  if (!group) throw new Error("the seeded menu has toppings");
  if (group.options.every((o) => o.allergens === null)) return;
  const saved = await webCall<Draft>(owner, "PATCH", `${MENU}/draft`, { expected_hash: draft.content_hash, operations: [{ op: "upsert_group", group: { ...group,
    options: group.options.map((o) => ({ stable_key: o.stable_key, name: o.name, price_delta_cents: o.price_delta_cents, is_default: o.is_default, nested_group_key: o.nested_group_key, allergens: null })) } }] });
  await webCall(owner, "POST", `${MENU}/publish`, { draft_version_id: saved.draft_version_id });
}

test("S3: a topping's allergens go from the restaurant's editor to the dish a customer opens", async ({ page, browser }, info) => {
  test.setTimeout(120_000);
  const { t } = projectLocale(info);
  const project = info.project.name;
  await signIn(page, "owner@chatime.test");
  await toppingsUnanswered(page);
  const before = await webCall<Draft>(page, "GET", `${MENU}/draft`);
  await page.goto("/m/menu");
  await page.getByRole("button", { name: t("menu.library.open", { quantity: before.menu.groups.length }) }).click();
  const sheet = page.getByRole("dialog");
  await sheet.getByRole("button", { name: t("menu.library.editOne", { name: "Toppings" }) }).click();
  await expect(sheet.getByText(t("menu.library.allergens", { answer: t("menu.editor.allergensUnknown") })).first()).toBeVisible();
  const pearls = sheet.locator("details").filter({ hasText: "(Pearls)" });
  await pearls.locator("summary").click();
  await pearls.getByRole("radio", { name: t("menu.editor.allergensSome") }).click();
  await expect(pearls.getByText(t("menu.editor.allergensPick"))).toBeVisible();
  const milkBox = pearls.getByRole("checkbox", { name: t("menu.allergen.MILK") });
  await milkBox.check();
  await milkBox.uncheck();
  await expect(pearls.getByRole("radio", { name: t("menu.editor.allergensNone") })).not.toBeChecked(); // taking the last tick back never says "none"
  await pearls.getByRole("checkbox", { name: t("menu.allergen.PEANUTS") }).check();
  await pearls.scrollIntoViewIfNeeded();
  await expectAccessible(page);
  await page.screenshot({ path: join(SHOTS, `option-allergens-${project}.png`) });
  await sheet.getByRole("button", { name: t("menu.library.save") }).click();
  await expect(sheet.getByRole("button", { name: t("menu.library.editOne", { name: "Toppings" }) })).toBeVisible(); // back in the list: it is saved
  await page.keyboard.press("Escape");
  const draft = await webCall<Draft>(page, "GET", `${MENU}/draft`);
  expect(draft.menu.groups.find((g) => g.stable_key === "toppings")?.options.map((o) => [o.stable_key, o.allergens])).toEqual([["pearls", ["PEANUTS"]], ["pudding", null], ["no_pearls", null]]);
  await webCall(page, "POST", `${MENU}/publish`, { draft_version_id: draft.draft_version_id });

  const guest = await (await browser.newContext({ ...info.project.use })).newPage();
  await guest.goto("/s/boba-lab-king");
  await guest.getByRole("button", { name: "Classic Milk Tea", exact: true }).click();
  const dish = guest.getByRole("dialog");
  const milk = t("menu.allergen.MILK");
  await expect(dish.getByText(t("shop.store.allergens", { list: t("menu.allergen.PEANUTS") }))).toBeVisible(); // beside Pearls
  await expect(dish.getByText(t("shop.store.allergensPartly", { list: milk }))).toBeVisible(); // size, sugar and ice have no answer
  await dish.getByRole("button", { name: t("shop.item.more", { name: "Pearls" }) }).click();
  await expect(dish.getByText(new RegExp(`${milk}.*${t("menu.allergen.PEANUTS")}`))).toBeVisible();
  await expectAccessible(guest);
  await guest.screenshot({ path: join(SHOTS, `dish-allergens-${project}.png`) });
  await guest.context().close();
  await toppingsUnanswered(page);
});

test("S4, S6, S7: the fee, cutlery and the seller are on the way to the Pay button", async ({ page }, info) => {
  test.setTimeout(90_000);
  const { t } = projectLocale(info);
  const project = info.project.name;
  await page.goto("/s/boba-lab-king");
  const fee = page.getByRole("main").getByText(t("store.facts.feeLabel"));
  await expect(fee).toBeVisible();
  await expect(fee.locator("..")).toContainText("$1.00");
  await page.getByRole("button", { name: "Classic Milk Tea", exact: true }).click();
  const dish = page.getByRole("dialog");
  for (const group of await dish.getByRole("group").all()) if (await group.getByRole("radio").count()) await group.getByRole("radio").first().check();
  await dish.getByRole("button", { name: /\$\d+\.\d{2}/ }).last().click();
  await expect(dish).toBeHidden();

  await page.goto("/cart");
  const inCart = page.getByRole("switch", { name: t("shop.cart.cutlery") });
  await expect(inCart).not.toBeChecked(); // asked for, never assumed
  const go = page.getByRole("button", { name: new RegExp(`${t("shop.cart.checkout")}.*\\d`) });
  await expect(go).toBeEnabled({ timeout: 10_000 });
  const total = await go.textContent();
  await inCart.click();
  await expect(inCart).toBeChecked();
  await expect(go).toBeEnabled();
  expect(await go.textContent()).toBe(total);
  await expectAccessible(page);
  await page.screenshot({ path: join(SHOTS, `cart-cutlery-${project}.png`), fullPage: true });
  await go.click();

  await page.waitForURL(/\/c\/[0-9a-f-]{36}$/);
  await checkoutReady(page);
  const cutlery = page.getByRole("switch", { name: t("checkout.cutlery.label") });
  await expect(cutlery).toBeChecked(); // what the cart said
  await cutlery.click();
  await expect(cutlery).not.toBeChecked();
  await expect(page.getByRole("heading", { name: t("checkout.seller.title") })).toBeVisible();
  await expect(page.getByText(t("checkout.seller.soldBy", { name: "Boba Lab Test Ltd" }))).toBeVisible();
  await expect(page.getByText("100 King St W, Toronto, ON M5X 1A9")).toBeVisible();
  await expect(page.getByRole("link", { name: t("checkout.seller.phone", { number: "(416) 555-0101" }) })).toHaveAttribute("href", "tel:+14165550101");
  await expect(page.getByRole("link", { name: new RegExp(t("checkout.pay.terms")) })).toHaveAttribute("href", "/legal/terms");
  await expectAccessible(page);
  await page.screenshot({ path: join(SHOTS, `checkout-seller-${project}.png`), fullPage: true });
});
