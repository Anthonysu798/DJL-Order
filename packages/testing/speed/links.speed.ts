// What someone waits for after tapping a checkout or tracking link (07 §6: 2.0 s).
import { expect, test } from "@playwright/test";
import { freshStack } from "../e2e/localStack.ts";
import { checkoutLink } from "../e2e/placeOrder.ts";
import { firstOpen } from "./firstOpen.ts";
import { paidOrder } from "./samples.ts";

const LIMIT_MS = 2_000;
const SITE = "http://localhost:3100";
test.beforeAll(freshStack); // Lighthouse takes minutes: by now the store may have paused itself over unanswered orders

test("a checkout link shows the order in time", async ({ browser }) => {
  const link = async () => { const u = new URL(await checkoutLink()); return u.pathname + u.hash; };
  expect(await firstOpen(browser, "Checkout link", SITE, link)).toBeLessThan(LIMIT_MS);
});

test("a tracking link shows the order in time", async ({ browser }) => {
  const order = await paidOrder();
  expect(await firstOpen(browser, "Tracking link", SITE, () => Promise.resolve(order))).toBeLessThan(LIMIT_MS);
});
