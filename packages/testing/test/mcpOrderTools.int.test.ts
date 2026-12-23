// MCP order tools on real Postgres (specs/06 §5.10–5.15): status for guests (cart + token, 24 h) and linked users,
// cancel before acceptance voids the hold (ADR-007), after acceptance asks the restaurant (EC-163), reorder at today's
// prices, issue reports, saved addresses without street lines.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  ALICE, BOB, BOBA, call, connected, createWorld, drain, errorCode, guestCheckoutLink, MILK_TEA, pay, type World,
} from "./mcpFixture.ts";

let world: World;
beforeAll(async () => { world = await createWorld(); });
afterAll(async () => { await world.db.dispose(); });

async function guestOrder() {
  const client = await connected(world);
  const g = await guestCheckoutLink(client);
  await pay(world, { kind: "guest_cart", cartId: g.cartId }, g.link.data.checkout_url as string, g.link.data.checkout_id as string);
  return { client, ...g };
}

async function aliceOrder() {
  const alice = await connected(world, { sub: ALICE });
  const cart = await call(alice, "create_cart", { store_slug: BOBA, fulfillment: "PICKUP" });
  const edited = await call(alice, "update_cart", {
    cart_id: cart.data.cart_id, expected_revision: cart.data.revision,
    operations: [{ op: "add", item_key: "classic_milk_tea", quantity: 1, options: MILK_TEA }],
  });
  const quote = await call(alice, "quote_order", { cart_id: cart.data.cart_id, expected_revision: edited.data.revision, fulfillment: "PICKUP" });
  const link = await call(alice, "create_checkout_link", { cart_id: cart.data.cart_id, quote_id: quote.data.quote_id, quote_hash: quote.data.quote_hash });
  const userId = (await world.db.owner.query<{ id: string }>("SELECT id FROM users WHERE auth_subject = $1", [ALICE])).rows[0]?.id ?? "";
  await pay(world, { kind: "user", userId }, link.data.checkout_url as string, link.data.checkout_id as string);
  const order = await world.db.owner.query<{ id: string }>("SELECT id FROM orders WHERE cart_id = $1", [cart.data.cart_id]);
  return { alice, orderId: order.rows[0]?.id ?? "" };
}

describe("get_order_status", () => {
  it("a guest sees their paid order by cart + token: waiting for the restaurant, card on hold, test order", async () => {
    const { client, cartId, cartToken } = await guestOrder();
    const status = await call(client, "get_order_status", { cart_id: cartId, cart_token: cartToken });
    expect(status.isError).toBe(false);
    expect(status.data).toMatchObject({ stage: "WAITING_FOR_RESTAURANT", charged: "AUTHORIZED_HOLD", can_cancel: true, test_order: true });
    expect(JSON.stringify(status.data)).not.toMatch(/payer@example|4165550199/); // no PII in structuredContent
  });

  it("RT-101: another user's order id is NOT_FOUND; a guest naming an order id must link first", async () => {
    const { orderId } = await aliceOrder();
    const bob = await connected(world, { sub: BOB });
    expect(errorCode(await call(bob, "get_order_status", { order_id: orderId }))).toBe("NOT_FOUND");
    expect(errorCode(await call(await connected(world), "get_order_status", { order_id: orderId }))).toBe("ACCOUNT_LINK_REQUIRED");
  });

  it("guest tokens stop working for cart edits once the cart is converted", async () => {
    const { client, cartId, cartToken } = await guestOrder();
    const edit = await call(client, "update_cart", {
      cart_id: cartId, cart_token: cartToken, expected_revision: 99, operations: [{ op: "remove", line_id: "00000000-0000-7000-8000-000000000999" }],
    });
    expect(edit.isError).toBe(true);
  });
});

describe("cancel_order", () => {
  it("ADR-007: before acceptance → canceled, not charged, and the hold is voided once", async () => {
    const { client, cartId, cartToken } = await guestOrder();
    const res = await call(client, "cancel_order", { cart_id: cartId, cart_token: cartToken, reason: "CHANGED_MIND" });
    expect(res.data).toMatchObject({ result: "CANCELED_NOT_CHARGED", stage: "CANCELED" });
    const again = await call(client, "cancel_order", { cart_id: cartId, cart_token: cartToken, reason: "CHANGED_MIND" });
    expect(again.data.result).toBe("CANCELED_NOT_CHARGED"); // replay, no second effect
    const voids = await world.db.owner.query("SELECT count(*)::int AS n FROM outbox WHERE topic = 'payment.void' AND effect_key LIKE 'void:%' AND aggregate_id = (SELECT id FROM orders WHERE cart_id = $1)", [cartId]);
    expect(voids.rows[0]).toEqual({ n: 1 });
    await drain(world);
    const pay = await world.db.owner.query("SELECT payment_status FROM orders WHERE cart_id = $1", [cartId]);
    expect(pay.rows[0]).toEqual({ payment_status: "VOIDED" });
  });

  it("EC-163: after acceptance → the restaurant is asked (CANCEL_REQUESTED), nothing changes yet", async () => {
    const { client, cartId, cartToken } = await guestOrder();
    await world.db.owner.query("UPDATE orders SET fulfillment_status = 'ACCEPTED', version = version + 1 WHERE cart_id = $1", [cartId]);
    const res = await call(client, "cancel_order", { cart_id: cartId, cart_token: cartToken, reason: "TOO_SLOW" });
    expect(res.data).toMatchObject({ result: "CANCEL_REQUESTED", stage: "PREPARING" });
    const ev = await world.db.owner.query("SELECT count(*)::int AS n FROM order_events WHERE type = 'order.cancel_requested' AND order_id = (SELECT id FROM orders WHERE cart_id = $1)", [cartId]);
    expect(ev.rows[0]).toEqual({ n: 1 });
  });
});

describe("linked-only tools", () => {
  it("list_my_orders, reorder at today's prices, report_order_issue (allergy → URGENT)", async () => {
    const { alice, orderId } = await aliceOrder();
    const list = await call(alice, "list_my_orders", {});
    expect((list.data.orders as Array<{ order_id: string }>).map((o) => o.order_id)).toContain(orderId);
    const again = await call(alice, "reorder", { order_id: orderId });
    expect(again.isError).toBe(false);
    expect(again.data.item_count).toBe(1);
    expect(again.data.changes).toEqual([]);
    const issue = await call(alice, "report_order_issue", { order_id: orderId, category: "ALLERGY_REACTION", description: "Reaction after drinking" });
    expect(issue.data).toMatchObject({ priority: "URGENT" });
    const bob = await connected(world, { sub: BOB });
    expect(errorCode(await call(bob, "report_order_issue", { order_id: orderId, category: "OTHER", description: "x" }))).toBe("NOT_FOUND");
  });

  it("list_saved_addresses returns labels, city and a 3-character postal prefix only", async () => {
    const alice = await connected(world, { sub: ALICE });
    const res = await call(alice, "list_saved_addresses", {});
    const addresses = res.data.addresses as Array<Record<string, unknown>>;
    expect(addresses.length).toBeGreaterThan(0);
    for (const a of addresses) {
      expect(Object.keys(a).sort()).toEqual(["address_id", "city", "is_default", "label", "postal_prefix"]);
      expect(String(a.postal_prefix)).toHaveLength(3);
    }
  });

  it("anonymous callers get ACCOUNT_LINK_REQUIRED from scoped tools", async () => {
    const anon = await connected(world);
    for (const name of ["list_my_orders", "list_saved_addresses"]) {
      expect(errorCode(await call(anon, name, {}))).toBe("ACCOUNT_LINK_REQUIRED");
    }
  });
});
