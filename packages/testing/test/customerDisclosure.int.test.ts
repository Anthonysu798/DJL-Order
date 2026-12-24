// What a customer is told before paying, and what the order keeps of it (M11 S4, S6, S7): the service fee beside the prices,
// the legal seller, the terms agreed to, and cutlery that is asked for and never assumed.
import { seedProfile } from "@maple/db/seed";
import {
  confirmSavedPayment, createQuote, getBoard, getCart, getCheckoutReview, offerSavedPay, orderReceipt, payCheckout, readPublicMenu, saveCard, setCheckoutCutlery, trackingToken, updateCart,
  type CustomerActor, type MerchantActor,
} from "@maple/core";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createTestDb, type TestDb } from "../src/index.ts";
import { ALICE, call, connected, createWorld, errorCode, MILK_TEA, BOBA, type World } from "./mcpFixture.ts";
import { BOBA_SLUG, deliver, guestReadyToPay, harness, orderFor, seedIds, type Harness, type PaidCheckout } from "./paymentsFlow.fixture.ts";

let db: TestDb;
let h: Harness;
let n = 500;
beforeAll(async () => {
  db = await createTestDb();
  await seedProfile(db.owner, "dev");
  h = harness(db);
}, 60_000);
afterAll(async () => { await db.dispose(); });

const staff: MerchantActor = { userId: "00000000-0000-7000-8000-000000000004", merchantIds: ["00000000-0000-7000-8000-000000000100"], roleFor: (id) => (id === seedIds.bobaLab ? "STAFF" : null) };
async function authorize(c: PaidCheckout): Promise<string> {
  await deliver(h, h.mock.simulateConfirm(c.clientSecret, "authorize"));
  const order = await orderFor(db.owner, c.checkoutId);
  if (!order) throw new Error("no order");
  return order.id;
}
const orderRow = async (id: string) => (await db.owner.query("SELECT cutlery, terms_version FROM orders WHERE id = $1", [id])).rows[0];
const feeOnMenu = async () => (await readPublicMenu({ pool: h.deps.pool }, { slug: BOBA_SLUG, now: h.clock.now(), reviewer: false })).store.service_fee_cents;

describe("S4: the service fee stands with the prices", () => {
  it("the menu names the fee a quote charges, and 0 when the restaurant pays it", async () => {
    const c = await guestReadyToPay(h, n++);
    const { quote } = await getCheckoutReview(h.deps, c.actor, c.checkoutId);
    expect(quote.service_fee_cents).toBeGreaterThan(0);
    expect(await feeOnMenu()).toBe(quote.service_fee_cents);
    const added = await db.owner.query(
      `INSERT INTO fee_policies (id, store_id, payer, amount_cents, effective_from, approved_by) SELECT gen_random_uuid(), $1, 'MERCHANT', 100, $2, id FROM users WHERE id = $3 RETURNING id`,
      [seedIds.bobaLab, new Date(h.clock.now().getTime() - 1000), "00000000-0000-7000-8000-000000000005"]);
    expect(await feeOnMenu()).toBe(0);
    await db.owner.query("DELETE FROM fee_policies WHERE id = $1", [added.rows[0].id]);
  });
});

describe("S6: the seller and the terms", () => {
  it("the checkout page names the legal seller, only to the holder of that cart", async () => {
    const c = await guestReadyToPay(h, n++);
    expect((await getCheckoutReview(h.deps, c.actor, c.checkoutId)).seller).toEqual({ legal_name: "Boba Lab Test Ltd", address: "100 King St W, Toronto, ON M5X 1A9", phone: "+14165550101" });
    const other = await guestReadyToPay(h, n++);
    await expect(getCheckoutReview(h.deps, other.actor, c.checkoutId)).rejects.toMatchObject({ code: "NOT_FOUND" });
  });

  it("tapping Pay keeps the terms' version; the order and its receipt carry it, with the seller's phone", async () => {
    const c = await guestReadyToPay(h, n++);
    // The text changed while the payment form was open: a new tap agrees to the new text.
    await payCheckout({ ...h.deps, termsVersion: "test-terms-2" }, c.actor, c.checkoutId);
    const orderId = await authorize(c);
    expect(await orderRow(orderId)).toMatchObject({ terms_version: "test-terms-2" });
    const receipt = await orderReceipt(h.deps, orderId, { token: trackingToken(h.deps.tokenPepper, orderId, c.cartId), sessionUserId: null });
    expect(receipt).toMatchObject({ terms_version: "test-terms-2", seller: { legal_name: "Boba Lab Test Ltd", phone: "+14165550101" } });
  });
});

describe("S7: cutlery is asked for, never assumed", () => {
  it("off by default; changing it at checkout, even with the payment form open, keeps price, quote and session", async () => {
    const c = await guestReadyToPay(h, n++);
    const before = await getCheckoutReview(h.deps, c.actor, c.checkoutId);
    expect(before.cutlery).toBe(false);
    const after = await setCheckoutCutlery(h.deps, c.actor, c.checkoutId, true);
    expect(after.cutlery).toBe(true);
    expect(after.quote).toEqual(before.quote);
    expect((await payCheckout(h.deps, c.actor, c.checkoutId)).client_secret).toBe(c.clientSecret);
    const orderId = await authorize(c);
    expect(await orderRow(orderId)).toMatchObject({ cutlery: true });
    const board = await getBoard({ pool: h.deps.pool, clock: h.clock }, staff, { storeId: seedIds.bobaLab, view: "live" });
    expect(board.orders.find((o) => o.order_id === orderId)?.cutlery).toBe(true);
    await expect(setCheckoutCutlery(h.deps, c.actor, c.checkoutId, false)).rejects.toMatchObject({ code: "CART_LOCKED" });
  });

  it("an order nobody asked cutlery for says so", async () => {
    expect(await orderRow(await authorize(await guestReadyToPay(h, n++)))).toMatchObject({ cutlery: false });
  });

  it("another guest can't change it", async () => {
    const [a, b] = [await guestReadyToPay(h, n++), await guestReadyToPay(h, n++)];
    await expect(setCheckoutCutlery(h.deps, b.actor, a.checkoutId, true)).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(updateCart(h.deps, b.actor, { cartId: a.cartId, idempotencyKey: "cutlery-not-mine", body: { expected_revision: 1, cutlery: true } })).rejects.toMatchObject({ code: "NOT_FOUND" });
    expect((await getCart(h.deps, a.actor, a.cartId)).cutlery).toBe(false);
  });
});

describe("the same from a chat", () => {
  let w: World;
  beforeAll(async () => { w = await createWorld(); }, 60_000);
  afterAll(async () => { await w.db.dispose(); });

  it("S4, S7: the menu states the fee; cutlery goes alone, on and off and on again, and an open total stays good", async () => {
    const client = await connected(w);
    const menu = await client.callTool({ name: "get_restaurant_menu", arguments: { store_slug: BOBA } });
    expect(menu.structuredContent).toMatchObject({ store: { service_fee_cents: 100 } });
    expect(JSON.stringify(menu.content)).toContain("$1.00 service fee per order");
    const made = await call(client, "create_cart", { store_slug: BOBA, fulfillment: "PICKUP" });
    const ref = { cart_id: made.data.cart_id, cart_token: made.data.cart_token };
    const cart = await call(client, "update_cart", { ...ref, expected_revision: made.data.revision, operations: [{ op: "add", item_key: "classic_milk_tea", quantity: 1, options: MILK_TEA }] });
    expect(cart.data.cutlery).toBe(false);
    const quote = await call(client, "quote_order", { ...ref, expected_revision: cart.data.revision, fulfillment: "PICKUP" });
    for (const cutlery of [true, false, true]) {
      const r = await call(client, "update_cart", { ...ref, expected_revision: cart.data.revision, cutlery });
      expect(r.data).toMatchObject({ cutlery, revision: cart.data.revision });
    }
    const link = await call(client, "create_checkout_link", { ...ref, quote_id: quote.data.quote_id, quote_hash: quote.data.quote_hash });
    expect(link.isError, JSON.stringify(link.data)).toBe(false);
    expect((await call(client, "update_cart", { ...ref, expected_revision: cart.data.revision, cutlery: false })).data).toMatchObject({ cutlery: false, status: "LOCKED" });
    expect(errorCode(await call(client, "update_cart", { ...ref, expected_revision: cart.data.revision }))).toBe("VALIDATION_FAILED");
  });

  it("S6: the seller's legal name and phone stay out of chat answers", async () => {
    const client = await connected(w);
    const said = [await call(client, "get_restaurant_menu", { store_slug: BOBA }), await call(client, "get_menu_item", { store_slug: BOBA, item_key: "classic_milk_tea" }), await call(client, "create_cart", { store_slug: BOBA })];
    expect(JSON.stringify(said.map((s) => [s.data, s.meta]))).not.toMatch(/Boba Lab Test Ltd|4165550101/);
  });

  it("S6: a payment from the chat keeps the terms' version, and the Pay button comes with the terms", async () => {
    const alice = await connected(w, { sub: ALICE, scope: "orders:read orders:write addresses:read payments:use_saved", userAgent: "Claude-User/1.0" });
    const { rows } = await w.db.owner.query("SELECT id, email FROM users WHERE auth_subject = $1", [ALICE]);
    const userId = rows[0].id as string;
    const actor: CustomerActor = { kind: "user", userId };
    await saveCard(w.commerce, { userId, recentAuthAt: w.clock.now() }, { card_token: "ctoken_mock_works", allow_chat: true, locale: "en-CA" }, crypto.randomUUID());
    const made = await call(alice, "create_cart", { store_slug: BOBA, fulfillment: "PICKUP" });
    const cartId = made.data.cart_id as string;
    const cart = await call(alice, "update_cart", { cart_id: cartId, expected_revision: made.data.revision, operations: [{ op: "add", item_key: "classic_milk_tea", quantity: 1, options: MILK_TEA }] });
    const quote = await call(alice, "quote_order", { cart_id: cartId, expected_revision: cart.data.revision, fulfillment: "PICKUP", locale: "fr-CA" });
    expect(quote.meta["maple/saved_pay"]).toMatchObject({ terms_url: "https://www.maple.test/fr/legal/terms" });
    const q = await createQuote(w.commerce, actor, { cartId, body: { expected_revision: cart.data.revision as number, fulfillment: "PICKUP" } });
    const offer = await offerSavedPay(w.commerce, { userId, app: "CLAUDE" }, q.quote_id);
    if (!offer) throw new Error("no offer");
    await confirmSavedPayment(w.commerce, { userId, app: "CLAUDE", cartId, quoteId: q.quote_id, quoteHash: q.quote_hash, cardId: offer.payment_method_ref, code: offer.confirm_nonce });
    expect((await w.db.owner.query("SELECT terms_version FROM checkouts WHERE cart_id = $1", [cartId])).rows).toEqual([{ terms_version: "test-terms-1" }]);
  });
});
