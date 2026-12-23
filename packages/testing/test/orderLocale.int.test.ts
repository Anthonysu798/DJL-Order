// M8 (07 §8, LEGAL-006): an order keeps the language it was placed in. The checkout link opens with the locale prefix,
// the page language is stored on the checkout, a new guest account takes it, the customer's receipt is written in it,
// and the store's alerts go out in the owner's account language. EC-231…EC-233.
import { MemoryNotifier } from "@maple/adapters";
import {
  createCart, createCheckout, createQuote, openCheckoutSession, payCheckout, sendCustomerNotification, sendMerchantNotification,
  setCheckoutContact, updateCart, type CustomerActor, type NotifyDeps,
} from "@maple/core";
import { seedProfile } from "@maple/db/seed";
import { memoryLogger } from "@maple/observability";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createTestDb, type TestDb } from "../src/index.ts";
import { BOBA_SLUG, MILK_TEA_OPTIONS, deliver, drain, harness, orderFor, type Harness } from "./paymentsFlow.fixture.ts";

type LocaleCodeValue = NonNullable<Parameters<typeof createCheckout>[2]["locale"]>;
const OWNER = "00000000-0000-7000-8000-000000000003";
let db: TestDb;
let h: Harness;
let sender: MemoryNotifier;
let n = 700;

beforeAll(async () => {
  db = await createTestDb();
  await seedProfile(db.owner, "dev");
  h = harness(db);
  sender = new MemoryNotifier();
  const notify: NotifyDeps = {
    pool: h.sys.pool, clock: h.clock, logger: memoryLogger(), piiKey: h.deps.piiKey, tokenPepper: h.deps.tokenPepper, sender, webOrigin: "https://www.maple.test",
    render: (_who, template, locale, channel, vars) => ({ subject: channel === "EMAIL" ? template : null, body: `[${locale}] ${template} ${vars["code"]}` }),
  };
  h.handlers["notify.send"] = (row) => sendCustomerNotification(notify, row);
  h.handlers["merchant.notify"] = (row) => sendMerchantNotification(notify, row);
});
afterAll(async () => { await db.dispose(); });

async function order(link: LocaleCodeValue | undefined, page: LocaleCodeValue | undefined) {
  const created = await createCart(h.deps, { body: { store_slug: BOBA_SLUG, fulfillment: "PICKUP" }, channel: "WEB", userId: null });
  const cartId = created.cart.cart_id;
  const actor: CustomerActor = { kind: "guest_cart", cartId };
  const cart = await updateCart(h.deps, actor, {
    cartId, idempotencyKey: `add-${cartId}`, body: { expected_revision: created.cart.revision, operations: [{ op: "add", item_key: "classic_milk_tea", quantity: 1, options: MILK_TEA_OPTIONS }] },
  });
  const quote = await createQuote(h.deps, actor, { cartId, body: { expected_revision: cart.revision, fulfillment: "PICKUP" } });
  const checkout = await createCheckout(h.deps, actor, { quote_id: quote.quote_id, quote_hash: quote.quote_hash, ...(link ? { locale: link } : {}) });
  const url = new URL(checkout.checkout_url);
  await openCheckoutSession(h.deps, checkout.checkout_id, url.hash.replace("#k=", ""));
  const email = `locale${++n}@example.test`;
  await setCheckoutContact(h.deps, actor, checkout.checkout_id, {
    email, phone: null, first_name: "Mei", last_initial: "C", marketing_opt_in: false, ...(page ? { locale: page } : {}),
  });
  const pay = await payCheckout(h.deps, actor, checkout.checkout_id);
  await deliver(h, h.mock.simulateConfirm(pay.client_secret, "authorize"));
  await drain(h);
  const o = await orderFor(db.owner, checkout.checkout_id);
  if (!o) throw new Error("no order");
  return { url, checkoutId: checkout.checkout_id, orderId: o.id };
}

const storedLocale = async (checkoutId: string) =>
  (await db.owner.query("SELECT locale FROM checkouts WHERE id = $1", [checkoutId])).rows[0]?.locale as string | null;
const sentTo = (orderId: string, kind: "CUSTOMER" | "STORE") =>
  db.owner.query("SELECT locale, channel FROM notifications WHERE order_id = $1 AND recipient_kind = $2", [orderId, kind]);

describe("order language (M8)", () => {
  it("EC-231: an agent's zh-Hans link opens at /zh/c/<id>, key still in the fragment; the receipt is in Simplified Chinese", async () => {
    const o = await order("zh-Hans", undefined);
    expect(o.url.pathname).toBe(`/zh/c/${o.checkoutId}`);
    expect(o.url.search).toBe("");
    expect(o.url.hash).toMatch(/^#k=[A-Za-z0-9_-]{43}$/);
    expect(await storedLocale(o.checkoutId)).toBe("zh-Hans");
    const customer = await sentTo(o.orderId, "CUSTOMER");
    expect(customer.rows.length).toBeGreaterThan(0);
    expect(customer.rows.every((r) => r.locale === "zh-Hans")).toBe(true);
    const user = await db.owner.query("SELECT u.locale FROM orders o JOIN users u ON u.id = o.user_id WHERE o.id = $1", [o.orderId]);
    expect(user.rows[0]?.locale).toBe("zh-Hans");
  });

  it("EC-232: the language the page was read in (contact step) wins over the link's; en-CA links carry no prefix", async () => {
    const o = await order(undefined, "zh-Hant");
    expect(o.url.pathname).toBe(`/c/${o.checkoutId}`);
    expect(await storedLocale(o.checkoutId)).toBe("zh-Hant");
    expect((await sentTo(o.orderId, "CUSTOMER")).rows.every((r) => r.locale === "zh-Hant")).toBe(true);
    const switched = await order("fr-CA", "zh-Hans");
    expect(switched.url.pathname).toBe(`/fr/c/${switched.checkoutId}`);
    expect(await storedLocale(switched.checkoutId)).toBe("zh-Hans");
  });

  it("EC-233: store alerts use the owner's account language, not the customer's", async () => {
    await db.owner.query("UPDATE users SET locale = 'fr-CA', version = version + 1 WHERE id = $1", [OWNER]);
    try {
      const o = await order("zh-Hans", undefined);
      const store = await sentTo(o.orderId, "STORE");
      expect(store.rows.length).toBeGreaterThan(0);
      expect(store.rows.every((r) => r.locale === "fr-CA")).toBe(true);
    } finally {
      await db.owner.query("UPDATE users SET locale = 'en-CA', version = version + 1 WHERE id = $1", [OWNER]);
    }
  });

  it("a locale outside the registry is refused by the database, not stored", async () => {
    const o = await order(undefined, undefined);
    expect(await storedLocale(o.checkoutId)).toBeNull();
    await expect(db.owner.query("UPDATE checkouts SET locale = 'de-DE', version = version + 1 WHERE id = $1", [o.checkoutId])).rejects.toThrow(/checkouts_locale_check/);
  });
});

describe("account language (PUT /v1/auth/locale core)", () => {
  it("saves the caller's own language, bumps the row version, and is a no-op when unchanged", async () => {
    const { setUserLocale } = await import("@maple/core");
    const before = (await db.owner.query("SELECT version FROM users WHERE id = $1", [OWNER])).rows[0].version as number;
    await setUserLocale(h.deps.pool, OWNER, "zh-Hant", h.clock.now());
    await setUserLocale(h.deps.pool, OWNER, "zh-Hant", h.clock.now());
    const after = (await db.owner.query("SELECT locale, version FROM users WHERE id = $1", [OWNER])).rows[0];
    expect(after).toMatchObject({ locale: "zh-Hant", version: before + 1 });
    await setUserLocale(h.deps.pool, OWNER, "en-CA", h.clock.now());
  });

  it("RLS: a user's session cannot change another user's language (users policy `own`)", async () => {
    const { withActor } = await import("@maple/db");
    const OTHER = "00000000-0000-7000-8000-000000000001";
    const before = (await db.owner.query("SELECT locale, version FROM users WHERE id = $1", [OTHER])).rows[0];
    const touched = await withActor(h.deps.pool, { kind: "customer", userId: OWNER, actorKey: `user:${OWNER}` }, async (tx) =>
      (await tx.query("UPDATE users SET locale = 'fr-CA', version = version + 1 WHERE id = $1", [OTHER])).rowCount);
    expect(touched).toBe(0);
    expect((await db.owner.query("SELECT locale, version FROM users WHERE id = $1", [OTHER])).rows[0]).toEqual(before);
  });
});
