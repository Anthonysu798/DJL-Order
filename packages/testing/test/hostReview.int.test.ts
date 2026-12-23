// The hosts' review script (06 §12), run as the reviewer account through the real tools: P1 find bubble tea, P2 add a
// drink with options, P3 the total, P4 the checkout link, P5 tracking. The test kitchen then accepts by itself after 20 s.
import { fixedClock } from "@maple/domain";
import { readFileSync } from "node:fs";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ALICE, BOBA, call, connected, createWorld, drain, errorCode, pay, type World } from "./mcpFixture.ts";

const REVIEWER = "seed|reviewer@test.maple";
const KITCHEN = "maple-test-kitchen";
let world: World;
beforeAll(async () => { world = await createWorld(); });
afterAll(async () => { await world.db.dispose(); });

const later = (ms: number) => ({ ...world, sys: { ...world.sys, clock: fixedClock(new Date(world.sys.clock.now().getTime() + ms).toISOString()) } });
const orderStatus = async (id: string) => (await world.db.owner.query<{ fulfillment_status: string; payment_status: string }>(
  "SELECT fulfillment_status, payment_status FROM orders WHERE id = $1", [id])).rows[0];

async function reviewerOrder() {
  const client = await connected(world, { sub: REVIEWER });
  const cart = await call(client, "create_cart", { store_slug: KITCHEN, fulfillment: "PICKUP" });
  const edited = await call(client, "update_cart", {
    cart_id: cart.data.cart_id, expected_revision: cart.data.revision,
    operations: [{ op: "add", item_key: "brown_sugar_milk_tea", quantity: 1, options: [
      { group_key: "size", option_key: "l", quantity: 1 }, { group_key: "sugar", option_key: "s50", quantity: 1 }, { group_key: "ice", option_key: "less", quantity: 1 }] }],
  });
  const quote = await call(client, "quote_order", { cart_id: cart.data.cart_id, expected_revision: edited.data.revision, fulfillment: "PICKUP" });
  const link = await call(client, "create_checkout_link", { cart_id: cart.data.cart_id, quote_id: quote.data.quote_id, quote_hash: quote.data.quote_hash });
  expect([cart, edited, quote, link].map((r) => r.isError)).toEqual([false, false, false, false]);
  const { rows: [user] } = await world.db.owner.query<{ id: string }>("SELECT id FROM users WHERE auth_subject = $1", [REVIEWER]);
  await pay(world, { kind: "user", userId: user?.id ?? "" }, link.data.checkout_url as string, link.data.checkout_id as string);
  const { rows: [order] } = await world.db.owner.query<{ id: string }>("SELECT id FROM orders WHERE cart_id = $1", [cart.data.cart_id]);
  return { client, orderId: order?.id ?? "" };
}

describe("host review account", () => {
  it("P1: the search prompt finds the test kitchen and nothing real", async () => {
    const kit = readFileSync(new URL("../../../hosts/openai/plugin.json", import.meta.url), "utf8");
    expect(kit).toContain("Find bubble tea near M5V 2T6 for pickup");
    const client = await connected(world, { sub: REVIEWER });
    const found = await call(client, "search_restaurants", { query: "bubble tea", postal_code: "M5V 2T6", fulfillment: "PICKUP" });
    expect((found.data.results as { store_slug: string }[]).map((r) => r.store_slug)).toEqual([KITCHEN]);
  });

  it("P2–P5: orders, is accepted after 20 s and not before, and the test card is captured", async () => {
    const { client, orderId } = await reviewerOrder();
    expect((await call(client, "get_order_status", { order_id: orderId })).data).toMatchObject({ stage: "WAITING_FOR_RESTAURANT", test_order: true });
    await drain(later(19_000));
    expect((await orderStatus(orderId))?.fulfillment_status).toBe("PLACED");
    await drain(later(21_000));
    expect(await orderStatus(orderId)).toEqual({ fulfillment_status: "ACCEPTED", payment_status: "CAPTURED" });
    expect((await call(client, "get_order_status", { order_id: orderId })).data).toMatchObject({ stage: "PREPARING" });
    const { rows } = await world.db.owner.query("SELECT actor_kind, actor_id FROM order_events WHERE order_id = $1 AND type = 'order.accepted'", [orderId]);
    expect(rows).toEqual([{ actor_kind: "SYSTEM", actor_id: null }]);
  });

  it("never accepts for a real restaurant, even if the effect was queued before the flag changed", async () => {
    const { orderId } = await reviewerOrder();
    await world.db.owner.query("UPDATE stores SET review_only = false, version = version + 1 WHERE slug = $1", [KITCHEN]);
    await drain(later(21_000));
    expect((await orderStatus(orderId))?.fulfillment_status).toBe("PLACED");
    await world.db.owner.query("UPDATE stores SET review_only = true, version = version + 1 WHERE slug = $1", [KITCHEN]);
  });

  it("reviewers cannot order at real restaurants, customers cannot reach the test kitchen", async () => {
    expect(errorCode(await call(await connected(world, { sub: REVIEWER }), "create_cart", { store_slug: BOBA }))).toBe("NOT_FOUND");
    expect(errorCode(await call(await connected(world, { sub: ALICE }), "create_cart", { store_slug: KITCHEN }))).toBe("NOT_FOUND");
    expect(errorCode(await call(await connected(world), "create_cart", { store_slug: KITCHEN }))).toBe("NOT_FOUND");
  });
});
