// Cart → quote → checkout guards against real Postgres + RLS (specs/03 CART-, QUOTE-, CHK-; AGENTS §5 tenancy).
import { seedProfile } from "@maple/db/seed";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  checkoutActor, createCart, createCheckout, createQuote, type CustomerActor, getCart, getCheckoutReview, openCheckoutSession, payCheckout, refreshCheckout, setCheckoutContact, updateCart,
} from "@maple/core";
import { createTestDb, type TestDb } from "../src/index.ts";
import { BOBA_SLUG, guestReadyToPay, harness, type Harness } from "./paymentsFlow.fixture.ts";

let db: TestDb;
let h: Harness;
let n = 100;
beforeAll(async () => {
  db = await createTestDb();
  await seedProfile(db.owner, "dev");
  h = harness(db);
});
afterAll(async () => { await db.dispose(); });

const OPTS = [{ group_key: "size", option_key: "m", quantity: 1 }, { group_key: "sugar", option_key: "s70", quantity: 1 }, { group_key: "ice", option_key: "regular", quantity: 1 }];

async function guestCart(): Promise<{ cartId: string; actor: CustomerActor; revision: number }> {
  const created = await createCart(h.deps, { body: { store_slug: BOBA_SLUG, fulfillment: "PICKUP" }, channel: "CHATGPT", userId: null });
  const actor: CustomerActor = { kind: "guest_cart", cartId: created.cart.cart_id };
  const cart = await updateCart(h.deps, actor, {
    cartId: created.cart.cart_id, idempotencyKey: `k-${created.cart.cart_id}`,
    body: { expected_revision: created.cart.revision, operations: [{ op: "add", item_key: "taro_milk_tea", quantity: 1, options: OPTS }] },
  });
  return { cartId: cart.cart_id, actor, revision: cart.revision };
}

describe("tenancy", () => {
  it("IDOR: another guest's cart and checkout answer NOT_FOUND (404), never ROLE_NOT_ALLOWED", async () => {
    const a = await guestCart();
    const b = await guestCart();
    await expect(getCart(h.deps, b.actor, a.cartId)).rejects.toMatchObject({ code: "NOT_FOUND" });
    const quote = await createQuote(h.deps, a.actor, { cartId: a.cartId, body: { expected_revision: a.revision, fulfillment: "PICKUP" } });
    const checkout = await createCheckout(h.deps, a.actor, { quote_id: quote.quote_id, quote_hash: quote.quote_hash });
    await expect(getCheckoutReview(h.deps, b.actor, checkout.checkout_id)).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(createCheckout(h.deps, b.actor, { quote_id: quote.quote_id, quote_hash: quote.quote_hash })).rejects.toMatchObject({ code: "NOT_FOUND" });
  });

  it("guest create returns the cart token once and stores only its hash", async () => {
    const created = await createCart(h.deps, { body: { store_slug: BOBA_SLUG }, channel: "WEB", userId: null });
    expect(created.cart_token).toHaveLength(43);
    const row = (await db.owner.query("SELECT guest_token_hash FROM carts WHERE id = $1", [created.cart.cart_id])).rows[0];
    expect(Buffer.isBuffer(row.guest_token_hash)).toBe(true);
    expect(row.guest_token_hash.toString("utf8")).not.toContain(created.cart_token);
  });
});

describe("cart and quote", () => {
  it("CART-005: a stale expected_revision is a REVISION_CONFLICT carrying the current cart", async () => {
    const a = await guestCart();
    await expect(updateCart(h.deps, a.actor, {
      cartId: a.cartId, idempotencyKey: `stale-${a.cartId}`, body: { expected_revision: a.revision - 1, operations: [{ op: "set_kitchen_note", note: "x" }] },
    })).rejects.toMatchObject({ code: "REVISION_CONFLICT" });
  });

  it("QUOTE-006: quoting the same cart twice returns the same quote", async () => {
    const a = await guestCart();
    const q1 = await createQuote(h.deps, a.actor, { cartId: a.cartId, body: { expected_revision: a.revision, fulfillment: "PICKUP" } });
    const q2 = await createQuote(h.deps, a.actor, { cartId: a.cartId, body: { expected_revision: a.revision, fulfillment: "PICKUP" } });
    expect(q2.quote_id).toBe(q1.quote_id);
    expect(q2.quote_hash).toBe(q1.quote_hash);
  });

  it("06 §5.7: a delivery quote without an address is PROVISIONAL, with a fee range priced at its top", async () => {
    const a = await guestCart();
    const q = await createQuote(h.deps, a.actor, { cartId: a.cartId, body: { expected_revision: a.revision, fulfillment: "DELIVERY" } });
    expect(q.quote_kind).toBe("PROVISIONAL");
    expect(q.delivery_fee_range_cents).toEqual([689, 889]); // 0–5 km band; the store's zone is 5 km
    expect(q.delivery_fee_cents).toBe(889);
  });

  it("CHK-001: a wrong quote hash is QUOTE_MISMATCH", async () => {
    const a = await guestCart();
    const q = await createQuote(h.deps, a.actor, { cartId: a.cartId, body: { expected_revision: a.revision, fulfillment: "PICKUP" } });
    const flipped = `${q.quote_hash.slice(0, -1)}${q.quote_hash.endsWith("0") ? "1" : "0"}`;
    await expect(createCheckout(h.deps, a.actor, { quote_id: q.quote_id, quote_hash: flipped })).rejects.toMatchObject({ code: "QUOTE_MISMATCH" });
  });
});

describe("checkout link and pay", () => {
  it("the link key works once; the URL carries it only in the fragment; the cookie session maps to the cart", async () => {
    const a = await guestCart();
    const q = await createQuote(h.deps, a.actor, { cartId: a.cartId, body: { expected_revision: a.revision, fulfillment: "PICKUP" } });
    const c = await createCheckout(h.deps, a.actor, { quote_id: q.quote_id, quote_hash: q.quote_hash });
    const url = new URL(c.checkout_url);
    expect(url.search).toBe("");
    const key = url.hash.replace("#k=", "");
    const opened = await openCheckoutSession(h.deps, c.checkout_id, key);
    expect(await checkoutActor(h.deps, c.checkout_id, opened.sessionToken)).toEqual({ kind: "guest_cart", cartId: a.cartId });
    await expect(openCheckoutSession(h.deps, c.checkout_id, key)).rejects.toMatchObject({ code: "CHECKOUT_LINK_USED" });
    await expect(openCheckoutSession(h.deps, c.checkout_id, "x".repeat(43))).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(checkoutActor(h.deps, c.checkout_id, "y".repeat(43))).rejects.toMatchObject({ code: "NOT_FOUND" });
  });

  it("CHK-007: pay without contact details is CONTACT_REQUIRED; contact is stored encrypted, masked for display", async () => {
    const a = await guestCart();
    const q = await createQuote(h.deps, a.actor, { cartId: a.cartId, body: { expected_revision: a.revision, fulfillment: "PICKUP" } });
    const c = await createCheckout(h.deps, a.actor, { quote_id: q.quote_id, quote_hash: q.quote_hash });
    await expect(payCheckout(h.deps, a.actor, c.checkout_id)).rejects.toMatchObject({ code: "VALIDATION_FAILED", details: { reason: "CONTACT_REQUIRED" } });
    await setCheckoutContact(h.deps, a.actor, c.checkout_id, { email: "Pat@Example.test", phone: null, first_name: "Pat", last_initial: "q", marketing_opt_in: false });
    const row = (await db.owner.query("SELECT contact_email_enc, contact_email_masked, marketing_consent_at FROM checkouts WHERE id = $1", [c.checkout_id])).rows[0];
    expect(row.contact_email_enc.toString("utf8")).not.toContain("example.test");
    expect(row.contact_email_masked).toBe("p•••@example.test");
    expect(row.marketing_consent_at).toBeNull();
  });

  it("CHK-003: five concurrent Pay taps create one provider session and one PaymentIntent", async () => {
    const ready = await guestReadyToPay(h, ++n);
    const again = await Promise.allSettled(Array.from({ length: 5 }, () => payCheckout(h.deps, ready.actor, ready.checkoutId)));
    const secrets = new Set(again.flatMap((r) => (r.status === "fulfilled" ? [r.value.client_secret] : [])));
    expect(secrets).toEqual(new Set([ready.clientSecret]));
    const sessions = Object.values(h.mock.store.read().sessions).filter((s) => s.metadata["checkout_id"] === ready.checkoutId);
    expect(sessions).toHaveLength(1);
  });

  it("CHK-002 / review H1: re-issuing the link for the same quote expires the open session first and signs the old page out", async () => {
    const ready = await guestReadyToPay(h, ++n);
    const sessionsFor = () => Object.values(h.mock.store.read().sessions).filter((s) => s.metadata["checkout_id"] === ready.checkoutId);
    const q = (await db.owner.query<{ id: string; hash: string }>(
      "SELECT q.id, encode(q.hash, 'hex') AS hash FROM checkouts c JOIN quotes q ON q.id = c.quote_id WHERE c.id = $1", [ready.checkoutId])).rows[0];
    if (!q) throw new Error("no quote");
    await createCheckout(h.deps, ready.actor, { quote_id: q.id, quote_hash: q.hash });
    expect(sessionsFor().map((s) => s.status)).toEqual(["expired"]);
    const row = (await db.owner.query("SELECT status, page_session_hash FROM checkouts WHERE id = $1", [ready.checkoutId])).rows[0];
    expect(row).toMatchObject({ status: "OPEN", page_session_hash: null });
  });

  it("review M1: a Pay whose attempt moved on while the provider answered returns no secret and expires that session", async () => {
    const ready = await guestReadyToPay(h, ++n);
    await refreshCheckout(h.deps, ready.actor, ready.checkoutId); // OPEN again, first session expired
    const create: typeof h.mock.createCheckoutSession = async (req, key) => {
      const session = await h.mock.createCheckoutSession(req, key);
      await db.owner.query("UPDATE checkouts SET status = 'OPEN', payment_attempt = payment_attempt + 1, version = version + 1 WHERE id = $1", [ready.checkoutId]);
      return session;
    };
    const racing = new Proxy(h.mock, {
      get: (target, prop) => {
        if (prop === "createCheckoutSession") return create;
        const value: unknown = Reflect.get(target, prop, target);
        return typeof value === "function" ? value.bind(target) : value;
      },
    });
    await expect(payCheckout({ ...h.deps, payments: racing }, ready.actor, ready.checkoutId))
      .rejects.toMatchObject({ code: "CART_LOCKED", details: { reason: "PAYMENT_IN_PROGRESS" } });
    const sessions = Object.values(h.mock.store.read().sessions).filter((s) => s.metadata["checkout_id"] === ready.checkoutId);
    expect(sessions.map((s) => s.status)).toEqual(["expired", "expired"]);
  });

  it("CHK-002: refreshing the price while a session is open expires that session, then binds a new quote and a new attempt", async () => {
    const ready = await guestReadyToPay(h, ++n);
    const sessionsFor = () => Object.values(h.mock.store.read().sessions).filter((s) => s.metadata["checkout_id"] === ready.checkoutId);
    expect(sessionsFor().map((s) => s.status)).toEqual(["open"]);
    const refreshed = await refreshCheckout(h.deps, ready.actor, ready.checkoutId);
    expect(refreshed.review.status).toBe("OPEN");
    expect(sessionsFor().map((s) => s.status)).toEqual(["expired"]);
    const pay = await payCheckout(h.deps, ready.actor, ready.checkoutId);
    expect(pay.client_secret).not.toBe(ready.clientSecret);
    expect(sessionsFor().map((s) => s.status).sort()).toEqual(["expired", "open"]);
  });
});
