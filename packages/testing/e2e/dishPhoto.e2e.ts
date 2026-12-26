// CAT-016: a photo a restaurant uploads and publishes is what a customer sees on the menu, with no photo host set
// (specs/02 §5.1a). It is drawn through the site's own image optimizer, and leaves the menu when the restaurant removes it.
import { expect, test, type Page } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { expectAccessible } from "./a11y.ts";
import { E2E_STORE_ID, freshStack } from "./localStack.ts";
import { signIn, webCall } from "./session.ts";

const PICTURE = join(import.meta.dirname, "../../../apps/web/public/shop/wall/cover-bakery.jpg");
const MENU = `/v1/merchant/stores/${E2E_STORE_ID}/menu`;
interface Draft { readonly content_hash: string; readonly draft_version_id: string; readonly menu: { readonly items: readonly Record<string, unknown>[] } }
test.beforeAll(async () => { await freshStack(); });

/** Sends the file as the dashboard does: the raw bytes are the body. */
async function upload(page: Page, file: Buffer): Promise<string> {
  const { status, body } = await page.evaluate(async ([path, base64]) => {
    const csrf = document.cookie.split("; ").find((c) => c.startsWith("__Host-maple_csrf="))?.split("=")[1] ?? "";
    const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
    const res = await fetch(path, { method: "POST", headers: { "Content-Type": "application/octet-stream", "X-CSRF-Token": csrf }, body: bytes });
    return { status: res.status, body: await res.text() };
  }, [`${MENU}/images`, file.toString("base64")] as const);
  expect(status, body).toBe(200);
  return (JSON.parse(body) as { image_url: string }).image_url;
}

/** Puts a photo on the first dish (or takes it off) and publishes. Returns the dish's name. */
async function publishPhoto(page: Page, image_url: string | null): Promise<string> {
  const draft = await webCall<Draft>(page, "GET", `${MENU}/draft`);
  const item = Object.fromEntries(Object.entries(draft.menu.items[0] ?? {}).filter(([key]) => key !== "sort"));
  await webCall(page, "PATCH", `${MENU}/draft`, { expected_hash: draft.content_hash, operations: [{ op: "upsert_item", item: { ...item, image_url } }] });
  const { draft_version_id } = await webCall<Draft>(page, "GET", `${MENU}/draft`);
  await webCall(page, "POST", `${MENU}/publish`, { draft_version_id });
  return String(item["name"]);
}

test("a dish photo goes from the restaurant to the customer's menu, and off it again", async ({ page, browser }) => {
  await signIn(page, "owner@chatime.test");
  const url = await upload(page, await readFile(PICTURE));
  const dish = await publishPhoto(page, url);
  const guest = await browser.newContext();
  try {
    const shop = await guest.newPage();
    await shop.goto("/s/boba-lab-king");
    const card = shop.getByRole("listitem").filter({ has: shop.getByRole("button", { name: dish, exact: true }) }).first();
    const photo = card.locator("img");
    await photo.scrollIntoViewIfNeeded();
    await expect(photo).toHaveAttribute("src", new RegExp(`/_next/image\\?url=${encodeURIComponent(url)}`));
    await expect.poll(() => photo.evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth > 0)).toBe(true);
    await expectAccessible(shop);
  } finally {
    await guest.close();
    await publishPhoto(page, null);
  }
  expect(await page.evaluate(async (path) => (await fetch(path, { cache: "no-store" })).status, url)).toBe(404);
});
