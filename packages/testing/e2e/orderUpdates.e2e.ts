// Order updates in the browser (07 §7): the card on the order page, and what our service worker does with a message. The
// push service itself is outside this machine, so its address and the message are handed over by hand.
import { join } from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { expectAccessible, projectLocale } from "./a11y.ts";
import { freshStack } from "./localStack.ts";
import { payAsGuest } from "./placeOrder.ts";

test.beforeAll(freshStack);

const SHOTS = join(import.meta.dirname, "../../../docs/screens/p0");
const KEY = "BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4"; // gitleaks:allow (RFC 8291 example key)
const ENDPOINT = "https://fcm.googleapis.com/fcm/send/e2e";

/** The helper only registers in production builds; here the page does it. `answer` is what the person tells the browser. */
async function withHelper(page: Page, answer: "granted" | "denied"): Promise<void> {
  await page.addInitScript(({ answer: said, endpoint, key }) => {
    void navigator.serviceWorker.register("/sw.js", { scope: "/" });
    let permission = "default";
    const sub = { endpoint, toJSON: () => ({ endpoint, keys: { p256dh: key, auth: "BTBZMqHH6r4Tts7J_aSIgg" } }), unsubscribe: async () => true }; // gitleaks:allow (RFC 8291 example key)
    Object.defineProperty(Notification, "permission", { get: () => permission });
    Notification.requestPermission = async () => { permission = said; return said; };
    PushManager.prototype.subscribe = async () => sub as unknown as PushSubscription;
    PushManager.prototype.getSubscription = async () => sub as unknown as PushSubscription;
  }, { answer, endpoint: ENDPOINT, key: KEY });
  await page.route("**/v1/push", (r) => r.fulfill({ json: { public_key: KEY } }));
}

test("someone turns on updates for their order, and off again", async ({ page }, info) => {
  const { t } = projectLocale(info);
  const project = info.project.name;
  const calls: { method: string; body: unknown }[] = [];
  await withHelper(page, "granted");
  await page.route("**/track/push", async (r) => {
    calls.push({ method: r.request().method(), body: r.request().postDataJSON() });
    return r.fulfill({ status: 204 });
  });
  await payAsGuest(page, t, `updates.${project}@example.test`);
  const card = page.getByRole("region", { name: t("track.updates.title") });
  await expect(card.getByText(t("track.updates.body"))).toBeVisible();
  expect(calls).toHaveLength(0); // nothing happens before the tap
  await card.getByRole("button", { name: t("track.updates.on") }).click();
  await expect(card.getByText(t("track.updates.active"))).toBeVisible();
  await expectAccessible(page);
  await page.screenshot({ path: join(SHOTS, `order-updates-${project}.png`) });
  await card.getByRole("button", { name: t("track.updates.off") }).click();
  await expect(card.getByText(t("track.updates.body"))).toBeVisible();
  expect(calls).toEqual([
    { method: "POST", body: { endpoint: ENDPOINT, keys: { p256dh: KEY, auth: "BTBZMqHH6r4Tts7J_aSIgg" } } }, // gitleaks:allow (RFC 8291 example key)
    { method: "DELETE", body: { endpoint: ENDPOINT } },
  ]);
});

test("a no in the browser is explained", async ({ page }, info) => {
  const { t } = projectLocale(info);
  const project = info.project.name;
  await withHelper(page, "denied");
  await payAsGuest(page, t, `updates.no.${project}@example.test`);
  const card = page.getByRole("region", { name: t("track.updates.title") });
  await card.getByRole("button", { name: t("track.updates.on") }).click();
  await expect(card.getByRole("alert")).toHaveText(t("track.updates.blocked"));
  await expectAccessible(page);
});

test("the service worker shows the news and only ever opens an order page", async ({ page, context }, info) => {
  test.skip(info.project.name !== "en-light-1280", "the worker is the same file in every project");
  await page.goto("/offline");
  const [worker] = await Promise.all([context.waitForEvent("serviceworker"), page.evaluate(async () => { await navigator.serviceWorker.register("/sw.js", { scope: "/" }); await navigator.serviceWorker.ready; })]);
  const url = `/o/00000000-0000-7000-8000-000000000001#t=${"a".repeat(32)}.${"b".repeat(43)}`;
  const seen = await worker.evaluate(async (good) => {
    interface Shown { title: string; options: { body?: string; tag?: string; data?: { url: string } } }
    const scope = globalThis as unknown as EventTarget & { registration: object; clients: object };
    const shown: Shown[] = [];
    const opened: string[] = [];
    Object.defineProperty(scope.registration, "showNotification", { value: async (title: string, options: Shown["options"]) => { shown.push({ title, options }); } });
    Object.defineProperty(scope.clients, "openWindow", { value: async (to: string) => { opened.push(to); } });
    const fire = async (type: string, extra: object) => {
      const waits: Promise<unknown>[] = [];
      scope.dispatchEvent(Object.assign(new Event(type), { waitUntil: (p: Promise<unknown>) => { waits.push(p); }, ...extra }));
      await Promise.all(waits);
    };
    const push = (data: unknown) => fire("push", { data: { json: () => { if (data === "junk") throw new Error("not json"); return data; } } });
    const update = { title: "Order K7P-2QX", body: "Your order is ready.", tag: "o1", url: good };
    await push(update);
    for (const bad of ["https://evil.test/o/x", "//evil.test", "/o/../admin", "javascript:alert(1)", 5]) await push({ ...update, url: bad });
    await push("junk");
    for (const to of [good, "https://evil.test/"]) await fire("notificationclick", { notification: { close: () => undefined, data: { url: to } } });
    return { shown, opened };
  }, url);
  expect(seen.shown[0]).toMatchObject({ title: "Order K7P-2QX", options: { body: "Your order is ready.", tag: "o1", data: { url } } });
  expect(seen.shown.slice(1).map((s) => s.title)).toEqual(Array(6).fill("DJL Order"));
  expect(seen.opened).toEqual([url, "/"]);
});
