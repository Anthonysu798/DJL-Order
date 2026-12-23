// Checkout and tracking links drawn by the server (07 §6): the link's secret becomes a cookie before React runs, the page
// loads itself again with its words in it, and the secret never appears in an address (AGENTS §5).
import { expect, test, type Page } from "@playwright/test";
import { paidOrder } from "../speed/samples.ts";
import { projectLocale } from "./a11y.ts";
import { freshStack } from "./localStack.ts";
import { checkoutLink } from "./placeOrder.ts";

const STORE = "Boba Lab King St";
const linkPath = async () => { const u = new URL(await checkoutLink()); return u.pathname + u.hash; };
const main = (page: Page) => page.getByRole("heading", { level: 1 });

test.beforeAll(freshStack);

/** Everything a page asked for, and anything React or the browser complained about. */
function watch(page: Page) {
  const urls: string[] = [];
  const complaints: string[] = [];
  page.on("request", (r) => urls.push(`${r.method()} ${r.url()}`));
  page.on("pageerror", (e) => complaints.push(e.message));
  page.on("console", (m) => { if (m.type() === "error" && /hydrat|did not match|script tag/i.test(m.text())) complaints.push(m.text()); });
  return { urls, complaints };
}

test("a checkout link is exchanged once, and the page that stays was drawn by the server", async ({ page }) => {
  const seen = watch(page);
  const path = await linkPath();
  await page.goto(path);
  await expect(main(page)).toHaveText(STORE);
  await expect(page).toHaveURL(/\/c\/[0-9a-f-]{36}$/);
  expect(seen.urls.filter((u) => u.startsWith("POST") && u.endsWith("/session"))).toHaveLength(1);
  const again = await page.reload();
  expect(again?.headers()["cache-control"]).toContain("no-store");
  expect(await again?.text()).toContain(STORE);
  expect(seen.urls.join(" ")).not.toContain(path.split("#k=")[1] ?? "?");
  expect(seen.complaints).toEqual([]);
});

test("opened with a language in the address, it stays in that language", async ({ page }) => {
  await page.goto(`/fr${await linkPath()}`);
  await expect(main(page)).toHaveText(STORE);
  await expect(page.locator("html")).toHaveAttribute("lang", "fr-CA");
});

test("until React runs the order can be read, but nothing in it can be pressed or sent", async ({ page }) => {
  await page.route("**/_next/static/chunks/**/*.js", (r) => r.abort());
  await page.route("**/_next/static/chunks/*.js", (r) => r.abort());
  await page.goto(await linkPath());
  await expect(main(page)).toHaveText(STORE);
  expect(await page.locator("form[method=post]").evaluateAll((f) => f.length > 0 && f.every((x) => x.closest("[inert]") !== null))).toBe(true);
});

test("a tracking link shows the order from the first page, also after a reload, and its token stays out of addresses", async ({ page, context }) => {
  const seen = watch(page);
  const path = await paidOrder();
  const id = path.split("#")[0]?.split("/").at(-1) ?? "";
  await page.goto(path);
  await expect(main(page)).toContainText(STORE);
  await expect(page).toHaveURL(new RegExp(`/o/${id}$`));
  await context.clearCookies(); // the one-minute cookie has run out
  await page.reload();
  await expect(main(page)).toContainText(STORE);
  expect(seen.urls.join(" ")).not.toContain(decodeURIComponent(path.split("#t=")[1] ?? "?"));
  expect((await context.cookies()).filter((c) => c.name.startsWith("maple_trk_")).map((c) => [c.path, c.sameSite])).toEqual([[`/o/${id}`, "Strict"]]);
  expect(seen.complaints).toEqual([]);
});

test("a browser that keeps no cookies still shows the order, without loading again and again", async ({ page }, info) => {
  const { t } = projectLocale(info);
  await page.addInitScript(() => { Object.defineProperty(document, "cookie", { get: () => "", set: () => undefined }); });
  let loads = 0;
  page.on("request", (r) => { if (r.isNavigationRequest()) loads += 1; });
  await page.goto(await paidOrder());
  await expect(main(page)).toContainText(STORE);
  expect(loads).toBe(1);
  await page.goto(`/o/01a29c4a-050f-79fb-ad4e-5647d477ac8f#t=${"x".repeat(40)}`);
  await expect(page.getByText(t("track.invalid.title"))).toBeVisible();
});
