// P0 edge cases (specs/11) that cross several modules and have no better home: carts, quotes and the kitchen.
import { acceptOrder, cancelApproved, createCart, createCheckout, createQuote, getBoard, markReady, payCheckout, updateCart, verifyPickup, type CustomerActor, type MerchantActor } from "@maple/core";
import { seedProfile } from "@maple/db/seed";
import { MINUTE_MS } from "@maple/domain";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createTestDb, type TestDb } from "../src/index.ts";
import { BOBA_ACCOUNT, BOBA_SLUG, deliver, deliverThin, guestReadyToPay, harness, MILK_TEA_OPTIONS, orderFor, seedIds, type Harness } from "./paymentsFlow.fixture.ts";

const ALICE = "00000000-0000-7000-8000-000000000001";
const CHATIME = "00000000-0000-7000-8000-000000000100";
const staff: MerchantActor = { userId: "00000000-0000-7000-8000-000000000004", merchantIds: [CHATIME], roleFor: (id) => (id === seedIds.bobaLab ? "STAFF" : null) };

let db: TestDb;
let h: Harness;
let n = 500;
beforeAll(async () => {
  db = await createTestDb();
  await seedProfile(db.owner, "dev");
  h = harness(db);
  h.handlers["order.cancel_approved"] = (row) => cancelApproved(h.sys, row);
});
afterAll(async () => { await db.dispose(); });

const codeOf = async (p: Promise<unknown>) => p.then(() => "none", (e: unknown) => (e as { code?: string }).code ?? String(e));
const milkTea = (instructions?: string) => ({ op: "add" as const, item_key: "classic_milk_tea", quantity: 1, options: MILK_TEA_OPTIONS, ...(instructions ? { special_instructions: instructions } : {}) });

async function guestCart(slug = BOBA_SLUG) {
  const { cart } = await createCart(h.deps, { body: { store_slug: slug, fulfillment: "PICKUP" }, channel: "WEB", userId: null });
  const actor: CustomerActor = { kind: "guest_cart", cartId: cart.cart_id };
  return { id: cart.cart_id, revision: cart.revision, actor };
}
type GuestCart = Awaited<ReturnType<typeof guestCart>>;
const add = (c: GuestCart, op: ReturnType<typeof milkTea>) =>
  updateCart(h.deps, c.actor, { cartId: c.id, idempotencyKey: `${c.id}-${n++}`, body: { expected_revision: c.revision, operations: [op] } });
const quoteOf = (c: GuestCart, revision: number) => createQuote(h.deps, c.actor, { cartId: c.id, body: { expected_revision: revision, fulfillment: "PICKUP" } });

async function placed() {
  const c = await guestReadyToPay(h, ++n);
  await deliver(h, h.mock.simulateConfirm(c.clientSecret, "authorize"));
  const o = await orderFor(db.owner, c.checkoutId);
  if (!o) throw new Error("no order");
  return o.id;
}
const versionOf = async (id: string): Promise<number> => (await db.owner.query("SELECT version FROM orders WHERE id = $1", [id])).rows[0].version;

describe("carts", () => {
  it("EC-024: more choices than a group allows are refused with the limit", async () => {
    const c = await guestCart();
    const sizes = [{ group_key: "size", option_key: "m", quantity: 1 }, { group_key: "size", option_key: "l", quantity: 1 }];
    const bad = { ...milkTea(), options: [...sizes, ...MILK_TEA_OPTIONS.filter((o) => o.group_key !== "size")] };
    await expect(add(c, bad)).rejects.toMatchObject({ code: "INVALID_OPTION", message: expect.stringContaining("at most 1") });
  });

  it("EC-027: a dish from another restaurant can't join the cart; it gets its own cart and its own total", async () => {
    const boba = await guestCart();
    const pho = await guestCart("pho-linh-spadina");
    expect(await codeOf(add(pho, milkTea()))).not.toBe("none");
    const cart = await add(boba, milkTea());
    expect(pho.id).not.toBe(boba.id);
    expect((await quoteOf(boba, cart.revision)).total_cents).toBeGreaterThan(0);
  });

  it("EC-028: asking for extra meat in a note reaches the kitchen and never moves the price", async () => {
    const [plain, noted] = [await guestCart(), await guestCart()];
    const a = await quoteOf(plain, (await add(plain, milkTea())).revision);
    const cart = await add(noted, milkTea("add extra meat please"));
    const b = await quoteOf(noted, cart.revision);
    expect(b.total_cents).toBe(a.total_cents);
    expect(JSON.stringify(cart)).toContain("add extra meat please");
  });

  it("EC-034: a fourth open cart puts the least recently used one away and says so", async () => {
    const { rows } = await db.owner.query("SELECT slug FROM stores WHERE status = 'LIVE' AND NOT review_only AND active_menu_version_id IS NOT NULL ORDER BY slug LIMIT 4");
    const slugs = rows.map((r: { slug: string }) => r.slug);
    expect(slugs).toHaveLength(4);
    const carts = [];
    for (const store_slug of slugs) {
      h.clock.advance(1000);
      carts.push((await createCart(h.deps, { body: { store_slug, fulfillment: "PICKUP" }, channel: "WEB", userId: ALICE })).cart);
    }
    expect(carts[2]?.warnings ?? []).toEqual([]);
    expect(carts[3]?.warnings).toEqual([expect.objectContaining({ code: "CART_REPLACED" })]);
    const status = (await db.owner.query("SELECT id, status FROM carts WHERE id = ANY($1)", [carts.map((c) => c.cart_id)])).rows;
    expect(status.filter((r: { status: string }) => r.status === "ABANDONED").map((r: { id: string }) => r.id)).toEqual([carts[0]?.cart_id]);
  });

  it("CART-002: a cart past its time is not handed back, even before the clean-up job has run", async () => {
    const mine = () => createCart(h.deps, { body: { store_slug: BOBA_SLUG, fulfillment: "PICKUP" }, channel: "WEB", userId: ALICE });
    const first = (await mine()).cart;
    expect((await mine()).cart.cart_id).toBe(first.cart_id);
    await db.owner.query("UPDATE carts SET expires_at = $2 WHERE id = $1", [first.cart_id, h.clock.now()]);
    expect((await mine()).cart.cart_id).not.toBe(first.cart_id);
  });

  it("EC-040: an old price can't be paid; a new quote for the same cart can", async () => {
    const c = await guestCart();
    const cart = await add(c, milkTea());
    const old = await quoteOf(c, cart.revision);
    h.clock.advance(16 * MINUTE_MS);
    expect(await codeOf(createCheckout(h.deps, c.actor, { quote_id: old.quote_id, quote_hash: old.quote_hash }))).toBe("QUOTE_EXPIRED");
    const fresh = await quoteOf(c, cart.revision);
    expect(fresh.quote_id).not.toBe(old.quote_id);
    expect((await createCheckout(h.deps, c.actor, { quote_id: fresh.quote_id, quote_hash: fresh.quote_hash })).total_cents).toBe(fresh.total_cents);
  });
});

describe("paying", () => {
  it("EC-060, EC-064: tapping Pay again, or leaving the bank's page, comes back to the same payment", async () => {
    const c = await guestReadyToPay(h, ++n);
    const again = await payCheckout(h.deps, c.actor, c.checkoutId);
    expect(again.client_secret).toBe(c.clientSecret);
    expect(await orderFor(db.owner, c.checkoutId)).toBeUndefined(); // nothing was charged while the bank waited
    await deliver(h, h.mock.simulateConfirm(again.client_secret, "authorize"));
    expect(await orderFor(db.owner, c.checkoutId)).toMatchObject({ payment_status: "AUTHORIZED" });
  });
});

describe("the kitchen", () => {
  it("EC-085, EC-141: ready needs an accept first; food handed over early still completes", async () => {
    const id = await placed();
    expect(await codeOf(markReady({ pool: h.deps.pool, clock: h.clock }, staff, { orderId: id, expectedVersion: await versionOf(id) }))).toBe("INVALID_TRANSITION");
    const board = { pool: h.deps.pool, clock: h.clock };
    await acceptOrder(board, staff, { orderId: id, expectedVersion: await versionOf(id), prepMinutes: 30 });
    await markReady(board, staff, { orderId: id, expectedVersion: await versionOf(id) }); // 30 minutes ahead of the promise
    const code = (await db.owner.query("SELECT pickup_code FROM orders WHERE id = $1", [id])).rows[0].pickup_code as string;
    await verifyPickup(board, staff, id, code);
    expect((await db.owner.query("SELECT fulfillment_status FROM orders WHERE id = $1", [id])).rows[0].fulfillment_status).toBe("COMPLETED");
  });

  // Last: it leaves the store paused and its card payments off.
  it("EC-069, EC-089: a payment block stops new payments and pauses the store, but the order already in is still accepted", async () => {
    const waiting = await guestReadyToPay(h, ++n);
    const unpaid = await guestCart();
    const quote = await quoteOf(unpaid, (await add(unpaid, milkTea())).revision);
    const link = await createCheckout(h.deps, unpaid.actor, { quote_id: quote.quote_id, quote_hash: quote.quote_hash });
    const id = await placed();
    await deliverThin(h, h.mock.simulateAccountRestricted(BOBA_ACCOUNT));
    expect((await db.owner.query("SELECT status, pause_reason FROM stores WHERE id = $1", [seedIds.bobaLab])).rows[0]).toEqual({ status: "PAUSED", pause_reason: "PAYMENTS_RESTRICTED" });
    expect(["MERCHANT_PAYMENTS_UNAVAILABLE", "STORE_PAUSED"]).toContain(await codeOf(payCheckout(h.deps, waiting.actor, waiting.checkoutId)));
    expect(await codeOf(payCheckout(h.deps, unpaid.actor, link.checkout_id))).not.toBe("none");
    expect(await codeOf(quoteOf(unpaid, 1))).not.toBe("none");
    const board = { pool: h.deps.pool, clock: h.clock };
    expect((await getBoard(board, staff, { storeId: seedIds.bobaLab, view: "live" })).orders.map((o) => o.order_id)).toContain(id);
    expect((await acceptOrder(board, staff, { orderId: id, expectedVersion: await versionOf(id), prepMinutes: 15 })).status).toBe("ACCEPTED");
  });
});
