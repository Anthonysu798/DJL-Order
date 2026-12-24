// Orders for browser tests: the cart steps an assistant takes over the API, then the customer's own steps on the page.
import { expect, type Page } from "@playwright/test";
import type { projectLocale } from "./a11y.ts";
import { webCall } from "./session.ts";

const API = process.env["E2E_API_URL"] ?? "http://localhost:4000";
const MILK_TEA = [
  { group_key: "size", option_key: "m", quantity: 1 }, { group_key: "sugar", option_key: "s70", quantity: 1 }, { group_key: "ice", option_key: "regular", quantity: 1 },
];
let seq = 0;

export async function api<T>(method: string, path: string, body: unknown, headers: Record<string, string> = {}): Promise<T> {
  const res = await fetch(API + path, {
    method,
    headers: { "Content-Type": "application/json", Origin: process.env["E2E_WEB_URL"] ?? "http://localhost:3000", "Idempotency-Key": `e2e-${Date.now()}-${++seq}`, ...headers },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`${method} ${path} → ${res.status} ${await res.text()}`);
  return (await res.json()) as T;
}

interface Basket { readonly slug: string; readonly item: string; readonly options: typeof MILK_TEA; readonly fulfillment: "PICKUP" | "DELIVERY" }
export const TWO_TEAS: Basket = { slug: "boba-lab-king", item: "classic_milk_tea", options: MILK_TEA, fulfillment: "PICKUP" };

/** What an assistant does before it hands the customer a link (the MCP tools call these same use cases). */
export async function checkoutLink(b: Basket = TWO_TEAS): Promise<string> {
  const c = await api<{ cart: { cart_id: string; revision: number }; cart_token: string }>("POST", "/v1/carts", { store_slug: b.slug, fulfillment: b.fulfillment });
  const tok = { "X-Cart-Token": c.cart_token };
  const id = c.cart.cart_id;
  const cart = await api<{ revision: number }>("PATCH", `/v1/carts/${id}`, {
    expected_revision: c.cart.revision, operations: [{ op: "add", item_key: b.item, quantity: 2, options: b.options }],
  }, tok);
  const q = await api<{ quote_id: string; quote_hash: string }>("POST", `/v1/carts/${id}/quotes`, { expected_revision: cart.revision, fulfillment: b.fulfillment }, tok);
  const ck = await api<{ checkout_url: string }>("POST", `/v1/carts/${id}/checkouts`, { quote_id: q.quote_id, quote_hash: q.quote_hash }, tok);
  return ck.checkout_url;
}

/** Waits until a checkout can be used: the server draws the form before React runs, and until then its fields can't take
 * focus, so a test that types at once types into nothing. */
export const checkoutReady = (page: Page): Promise<void> => page.locator("h2:not([inert] *)").first().waitFor();

export async function openCheckout(page: Page, link: string): Promise<void> {
  const url = new URL(link);
  await page.goto(url.pathname + url.hash);
  await checkoutReady(page);
}

/** The same store's lemonade, collected at the counter: nobody else's test uses it. */
export const LEMONADE: Basket = { slug: "pho-linh-spadina", item: "drinks_fresh_lemonade", options: [], fulfillment: "PICKUP" };

/** Pays as a guest with the test card and returns the order id; the page ends on /o/{id}. */
export async function payAsGuest(page: Page, t: ReturnType<typeof projectLocale>["t"], email: string, basket: Basket = TWO_TEAS): Promise<string> {
  await openAsGuest(page, t, email, await checkoutLink(basket));
  return pay(page, t);
}

/** A delivery from the store with its own drivers, near its door, with a unit and a note. */
const OWN_DRIVER_DRINK: Basket = { slug: "pho-linh-spadina", item: "drinks_fresh_lemonade", options: [], fulfillment: "DELIVERY" };
export async function deliveryAsGuest(page: Page, t: ReturnType<typeof projectLocale>["t"], email: string, basket: Basket = OWN_DRIVER_DRINK): Promise<string> {
  const link = await checkoutLink(basket);
  await openAsGuest(page, t, email, link, true);
  await page.getByLabel(t("checkout.address.line1"), { exact: true }).fill("100 Queen's Park");
  await page.getByLabel(t("checkout.address.line2"), { exact: true }).fill("Unit 4");
  await page.getByLabel(t("checkout.address.city"), { exact: true }).fill("Toronto");
  await page.getByLabel(t("checkout.address.postal"), { exact: true }).fill("M5S 1A1");
  await page.getByLabel(t("checkout.address.notes"), { exact: true }).fill("Buzz 104");
  await page.getByRole("button", { name: t("checkout.address.save") }).click();
  return pay(page, t);
}

interface OnBoard { readonly order_id: string; readonly store_id: string; readonly short_code: string; readonly version: number }
/** The restaurant's side of a pickup order, from accepted to handed over, as its signed-in manager. Returns its code. */
export async function handOver(manager: Page, storeId: string, orderId: string): Promise<string> {
  const now = async () => {
    const o = (await webCall<{ orders: OnBoard[] }>(manager, "GET", `/v1/merchant/orders?store_id=${storeId}&view=live`)).orders.find((x) => x.order_id === orderId);
    if (!o) throw new Error("order is not on the board");
    return o;
  };
  // The bank's answer changes the order a moment after it is accepted; a step that met it is taken again on the new version.
  const act = async (action: string, body: object, tries = 5): Promise<void> => {
    try {
      await webCall(manager, "POST", `/v1/merchant/orders/${orderId}/${action}`, { expected_version: (await now()).version, ...body });
    } catch (e) {
      if (tries <= 1 || !String(e).includes("ORDER_CHANGED")) throw e;
      await act(action, body, tries - 1);
    }
  };
  const code = (await now()).short_code;
  await act("accept", { prep_minutes: 15 });
  await act("ready", {});
  await act("handover-override", { reason: "Browser test" });
  return code;
}

export async function openAsGuest(page: Page, t: ReturnType<typeof projectLocale>["t"], email: string, link: string, delivery = false): Promise<void> {
  await openCheckout(page, link);
  await page.getByLabel(t("checkout.contact.firstName"), { exact: true }).fill("Wei");
  await page.getByLabel(t("checkout.contact.lastInitial"), { exact: true }).fill("L");
  await page.getByLabel(t("checkout.contact.email"), { exact: true }).fill(email);
  if (delivery) await page.getByLabel(t("checkout.contact.phone"), { exact: true }).fill("4165550199");
  await page.getByRole("button", { name: t("checkout.contact.save") }).click();
}

async function pay(page: Page, t: ReturnType<typeof projectLocale>["t"]): Promise<string> {
  await page.getByRole("button", { name: /\$\d+\.\d{2}/ }).click();
  await page.getByRole("button", { name: t("checkout.mock.approve") }).click();
  await page.waitForURL(/\/o\/[0-9a-f-]{36}$/, { timeout: 20_000 });
  return new URL(page.url()).pathname.split("/").at(-1) ?? "";
}

/** On a page with the bubble tea menu: the first choice of everything, then add. */
export async function chooseMilkTea(page: Page, t: ReturnType<typeof projectLocale>["t"]): Promise<void> {
  await page.getByRole("button", { name: "Classic Milk Tea", exact: true }).click();
  const sheet = page.getByRole("dialog");
  await expect(sheet).toBeVisible();
  for (const name of await sheet.getByRole("group").all()) {
    const radio = name.getByRole("radio").first();
    if (await radio.count()) await radio.check();
  }
  await sheet.getByRole("button", { name: new RegExp(t("shop.item.add", { price: "" }).trim().slice(0, 2)) }).last().click();
  await expect(sheet).toBeHidden();
}
