// Bugs the P0 audit found (tasks/P0-GAPS.md), each on real Postgres + RLS.
import {
  confirmAlertPhone, createCart, createQuote, getCheckoutReview, isReviewer, listAlertPhones, openCaseItem, payCheckout, readPublicMenu, reconcileFeesForDay, removeAlertPhone,
  searchStores, sendAlertPhoneCode, sendMerchantNotification, updateCart, updateStoreSettings, type AuthCrypto, type CustomerActor, type IdentityPolicy, type MerchantActor, type NotifyDeps, type OutboxRow,
} from "@maple/core";
import { mockGeocoder } from "@maple/adapters";
import { seedProfile } from "@maple/db/seed";
import { memoryLogger } from "@maple/observability";
import { createHmac } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createTestDb, type TestDb } from "../src/index.ts";
import { BOBA_SLUG, deliver, guestReadyToPay, harness, MILK_TEA_OPTIONS, orderFor, seedIds, type Harness } from "./paymentsFlow.fixture.ts";

const STORE = seedIds.bobaLab;
const CHATIME = "00000000-0000-7000-8000-000000000100";
const as = (n: number, role: "OWNER" | "MANAGER" | "STAFF"): MerchantActor =>
  ({ userId: `00000000-0000-7000-8000-00000000000${n}`, merchantIds: [CHATIME], roleFor: (id) => (id === STORE ? role : null) });
const stranger: MerchantActor = { userId: "00000000-0000-7000-8000-000000000001", merchantIds: [], roleFor: () => null };
const REVIEWER = "00000000-0000-7000-8000-000000000009";

let db: TestDb;
let h: Harness;
beforeAll(async () => { db = await createTestDb(); await seedProfile(db.owner, "dev"); h = harness(db); });
afterAll(async () => { await db.dispose(); });

const crypto: AuthCrypto = {
  issueOtp: (id) => ({ code: "424242", hash: createHmac("sha256", "t").update(`${id}|424242`).digest() }),
  otpMatches: (code, id, hash) => createHmac("sha256", "t").update(`${id}|${code}`).digest().equals(hash),
  destinationHash: (d) => createHmac("sha256", "d").update(d).digest(),
} as AuthCrypto;
const policy = { otpTtlMs: 600_000, otpMaxAttempts: 5 } as IdentityPolicy;

const codeOf = async (p: Promise<unknown>) => p.then(() => "none", (e: unknown) => (e as { code?: string }).code ?? String(e));
const soldOut = (kind: "ITEM" | "OPTION", keys: readonly string[]) => db.owner.query(
  "INSERT INTO item_availability (store_id, kind, stable_key) SELECT $1, $2, unnest($3::text[]) ON CONFLICT DO NOTHING", [STORE, kind, keys]);
const restock = () => db.owner.query("DELETE FROM item_availability WHERE store_id = $1", [STORE]);
const menu = (reviewer = false) => readPublicMenu(h.deps, { slug: BOBA_SLUG, now: h.clock.now(), reviewer });

/** A published menu can't change; for this test only, one price is moved with the triggers off. Returns the old one. */
async function priceTea(cents: number): Promise<number> {
  const where = "stable_key = 'classic_milk_tea' AND menu_version_id = (SELECT active_menu_version_id FROM stores WHERE id = $1)";
  const old = (await db.owner.query(`SELECT price_cents::int AS c FROM menu_items WHERE ${where}`, [STORE])).rows[0].c as number;
  await db.owner.query("SET session_replication_role = replica");
  await db.owner.query(`UPDATE menu_items SET price_cents = $2 WHERE ${where}`, [STORE, cents]);
  await db.owner.query("SET session_replication_role = origin");
  return old;
}

async function cartWithTea(quantity = 1) {
  const created = await createCart(h.deps, { body: { store_slug: BOBA_SLUG, fulfillment: "PICKUP" }, channel: "WEB", userId: null });
  const cartId = created.cart.cart_id;
  const actor: CustomerActor = { kind: "guest_cart", cartId };
  const cart = await updateCart(h.deps, actor, { cartId, idempotencyKey: `k-${cartId}`,
    body: { expected_revision: created.cart.revision, operations: [{ op: "add", item_key: "classic_milk_tea", quantity, options: MILK_TEA_OPTIONS }] } });
  return { cartId, actor, cart };
}

describe("what can be ordered", () => {
  it("EC-021: a required choice with nothing left makes the item sold out, on the menu and in the cart", async () => {
    const view = await menu();
    const item = view.categories.flatMap((c) => c.items).find((i) => i.stable_key === "classic_milk_tea");
    const size = view.groups.find((g) => g.stable_key === "size");
    expect(item?.available).toBe(true);
    await soldOut("OPTION", size?.options.map((o) => o.stable_key) ?? []);
    const after = (await menu()).categories.flatMap((c) => c.items).find((i) => i.stable_key === "classic_milk_tea");
    expect(after).toMatchObject({ available: false, unavailable_reason: "SOLD_OUT" });
    expect(await codeOf(cartWithTea())).toBe("ITEM_UNAVAILABLE");
    await restock();
  });
  it("EC-010: a restaurant with every item sold out is not in search, and is back once something is", async () => {
    const find = async () => (await searchStores({ pool: h.deps.pool, clock: h.clock, geocoder: mockGeocoder() },
      { location: { postal_code: "M5S 1A1" }, fulfillment: "PICKUP", page_size: 10 } as Parameters<typeof searchStores>[1])).results.map((r) => r.slug);
    expect(await find()).toContain(BOBA_SLUG);
    await soldOut("ITEM", (await menu()).categories.flatMap((c) => c.items).map((i) => i.stable_key));
    expect(await find()).not.toContain(BOBA_SLUG);
    await restock();
    expect(await find()).toContain(BOBA_SLUG);
  });
  it("EC-045: an Ontario order of $4.00 or less is below the minimum, whatever the store set", async () => {
    const usual = await priceTea(400);
    const { cartId, actor, cart } = await cartWithTea();
    expect(cart.subtotal_cents).toBe(400);
    expect(await codeOf(createQuote(h.deps, actor, { cartId, body: { expected_revision: cart.revision, fulfillment: "PICKUP" } }))).toBe("BELOW_MINIMUM");
    await priceTea(usual);
  });
});

describe("around the payment", () => {
  it("EC-071: a reload after the bank's yes says the payment is in; before it, nothing changes", async () => {
    const c = await guestReadyToPay(h, 2101);
    expect((await getCheckoutReview(h.deps, c.actor, c.checkoutId)).payment_received).toBe(false);
    const events = h.mock.simulateConfirm(c.clientSecret, "authorize"); // the webhook is still on its way
    expect(await getCheckoutReview(h.deps, c.actor, c.checkoutId)).toMatchObject({ order_id: null, payment_received: true });
    await deliver(h, events);
    const review = await getCheckoutReview(h.deps, c.actor, c.checkoutId);
    expect(review.order_id).not.toBeNull();
    expect(review.payment_received).toBeUndefined();
  });
  it("a Pay tap over the limit never reaches the payment company", async () => {
    const c = await guestReadyToPay(h, 2110);
    let asked = 0;
    const payments = Object.create(h.deps.payments, { accountReadiness: { value: async (id: string) => { asked++; return h.deps.payments.accountReadiness(id); } } }) as typeof h.deps.payments;
    await db.owner.query("UPDATE stripe_accounts SET readiness_checked_at = NULL");
    const taps: string[] = [];
    for (let i = 0; i < 15; i++) taps.push(await codeOf(payCheckout({ ...h.deps, payments }, c.actor, c.checkoutId)));
    expect(taps.at(-1)).toBe("RATE_LIMITED");
    expect(asked).toBeGreaterThan(0);
    expect(asked).toBeLessThanOrEqual(12);
  });
  it("EC-076: test orders never enter finance once the provider is real", async () => {
    const live = { ...h.sys, payments: { ...h.mock, provider: "stripe" as const, listApplicationFees: async () => [
      { feeId: "fee_test", accountId: "acct_x", paymentIntentId: null, amountCents: 100, refundedCents: 0, createdAt: h.clock.now(), livemode: false },
    ] } } as unknown as Parameters<typeof reconcileFeesForDay>[0];
    expect(await reconcileFeesForDay(live, h.clock.now())).toMatchObject({ checked: 0, changed: 0 });
  });
});

describe("telling the restaurant", () => {
  const sent: Array<{ to: string; channel: string; body: string }> = [];
  const notify = (): NotifyDeps => ({
    pool: h.sys.pool, clock: h.clock, logger: memoryLogger(), piiKey: h.sys.piiKey, tokenPepper: h.deps.tokenPepper, webOrigin: "https://www.maple.test",
    sender: { supports: () => true, send: async (m: { to: string; channel: string; body: string }) => { sent.push(m); return { providerMessageId: "m" }; } },
    render: (_w: string, template: string, _l: string, _c: string, v: Record<string, string>) => ({ subject: "s", body: `${template} ${v["code"] ?? ""}` }),
  }) as unknown as NotifyDeps;

  it("MRC-009: managers keep up to three alert numbers, shown by their last four digits; staff and strangers can't see them", async () => {
    const owner = as(3, "OWNER");
    const texts: { to: string; code: string }[] = [];
    const deps = { ...h.deps, crypto, policy, phoneCodes: { sendStorePhoneCode: async (m: { to: string; code: string }) => { texts.push(m); } } };
    const addAlertPhone = async (_: unknown, who: MerchantActor, store: string, phone: string) => {
      const { challenge_id } = await sendAlertPhoneCode(deps, who, store, phone, "en-CA");
      return confirmAlertPhone(deps, who, store, { phone_e164: phone, challenge_id, code: texts.at(-1)?.code ?? "" });
    };
    const first = await addAlertPhone(deps, owner, STORE, "+14165550111");
    expect(first.phones.map((p) => p.last4)).toEqual(["0111"]);
    expect(await codeOf(addAlertPhone(deps, owner, STORE, "+14165550111"))).toBe("VALIDATION_FAILED"); // already there
    // Nobody is texted without having read the code out: a wrong code, a code for another number or another person's code adds nothing.
    const open = await sendAlertPhoneCode(deps, owner, STORE, "+14165550119", "en-CA");
    const code = texts.at(-1)?.code ?? "";
    const wrong = code === "000000" ? "111111" : "000000";
    expect(await codeOf(confirmAlertPhone(deps, owner, STORE, { phone_e164: "+14165550119", challenge_id: open.challenge_id, code: wrong }))).toBe("OTP_INVALID");
    expect(await codeOf(confirmAlertPhone(deps, owner, STORE, { phone_e164: "+14165550118", challenge_id: open.challenge_id, code }))).toBe("OTP_INVALID");
    expect(await codeOf(confirmAlertPhone(deps, as(8, "MANAGER"), STORE, { phone_e164: "+14165550119", challenge_id: open.challenge_id, code }))).toBe("OTP_INVALID");
    // The text named this store, so the code fits no other one, even for somebody who runs both.
    const other = (await db.owner.query<{ id: string; merchant_id: string }>("SELECT id, merchant_id FROM stores WHERE id <> $1 AND status = 'LIVE' ORDER BY id LIMIT 1", [STORE])).rows[0];
    const runsBoth: MerchantActor = { ...owner, merchantIds: [...owner.merchantIds, other?.merchant_id ?? ""], roleFor: () => "OWNER" };
    expect(await codeOf(confirmAlertPhone(deps, runsBoth, other?.id ?? "", { phone_e164: "+14165550119", challenge_id: open.challenge_id, code }))).toBe("OTP_INVALID");
    expect(await codeOf(sendAlertPhoneCode(deps, as(4, "STAFF"), STORE, "+14165550119", "en-CA"))).toBe("ROLE_NOT_ALLOWED");
    expect((await listAlertPhones(deps, owner, STORE)).phones).toHaveLength(1);
    await addAlertPhone(deps, as(8, "MANAGER"), STORE, "+14165550112");
    await addAlertPhone(deps, owner, STORE, "+14165550113");
    expect(await codeOf(addAlertPhone(deps, owner, STORE, "+14165550114"))).toBe("VALIDATION_FAILED");
    expect((await removeAlertPhone(deps, owner, STORE, first.phones[0]?.id ?? "")).phones.map((p) => p.last4)).toEqual(["0112", "0113"]);
    expect(await codeOf(listAlertPhones(deps, as(4, "STAFF"), STORE))).toBe("ROLE_NOT_ALLOWED");
    expect(await codeOf(listAlertPhones(deps, stranger, STORE))).toBe("NOT_FOUND");
    const raw = (await db.owner.query("SELECT notify_sms_e164_enc AS s FROM stores WHERE id = $1", [STORE])).rows[0].s as Buffer[];
    expect(raw.some((b) => b.toString("latin1").includes("5550112"))).toBe(false);
  });
  it("codes asked for at the same moment, from two restaurants, still stop at three an hour per number", async () => {
    const deps = { ...h.deps, crypto, policy, phoneCodes: { sendStorePhoneCode: async () => {} } };
    const other = (await db.owner.query<{ id: string; merchant_id: string }>("SELECT id, merchant_id FROM stores WHERE id <> $1 AND status = 'LIVE' ORDER BY id LIMIT 1", [STORE])).rows[0];
    const one = as(4, "STAFF");
    const both: MerchantActor = { ...one, merchantIds: [...one.merchantIds, other?.merchant_id ?? ""], roleFor: () => "OWNER" };
    const asked = await Promise.all([STORE, other?.id ?? "", STORE, other?.id ?? "", STORE, other?.id ?? ""].map((s) => codeOf(sendAlertPhoneCode(deps, both, s, "+14165550177", "en-CA"))));
    expect(asked.filter((c) => c === "none")).toHaveLength(3);
    expect(asked.filter((c) => c === "RATE_LIMITED")).toHaveLength(3);
  });
  it("only an owner may change the store's phone", async () => {
    const version = (await db.owner.query("SELECT version FROM stores WHERE id = $1", [STORE])).rows[0].version as number;
    const patch = { expected_version: version, phone_e164: "+14165550777" };
    expect(await codeOf(updateStoreSettings(h.deps, as(8, "MANAGER"), STORE, patch))).toBe("ROLE_NOT_ALLOWED");
    expect((await updateStoreSettings(h.deps, as(3, "OWNER"), STORE, patch)).phone_e164).toBe("+14165550777");
  });
  it("EC-164: an allergy report reaches the restaurant by email and text, without the customer's words", async () => {
    const c = await guestReadyToPay(h, 2102);
    await deliver(h, h.mock.simulateConfirm(c.clientSecret, "authorize"));
    const o = await orderFor(db.owner, c.checkoutId);
    const caseId = "0190a000-0000-7000-8000-0000000000aa";
    await db.owner.query(
      `INSERT INTO support_cases (id, order_id, store_id, user_id, category, priority, channel, description, status)
       SELECT $1, id, store_id, user_id, 'ALLERGY', 'URGENT', 'WEB', 'my throat is closing', 'OPEN' FROM orders WHERE id = $2`, [caseId, o?.id]);
    await openCaseItem(h.sys, { payload: { case_id: caseId }, effectKey: "case:1" } as unknown as OutboxRow);
    const { rows } = await db.owner.query("SELECT payload, effect_key FROM outbox WHERE topic = 'merchant.notify' AND aggregate_id = $1 AND payload->>'template' = 'merchant.allergy_report' ORDER BY id", [o?.id]);
    expect(rows.map((r) => r.payload.channel).sort()).toEqual(["EMAIL", "SMS"]);
    for (const r of rows) await sendMerchantNotification(notify(), { payload: r.payload, effectKey: r.effect_key } as unknown as OutboxRow);
    expect(sent.filter((m) => m.channel === "SMS").map((m) => m.to).sort()).toEqual(["+14165550112", "+14165550113"]);
    expect(sent.some((m) => m.channel === "EMAIL")).toBe(true);
    expect(JSON.stringify(rows) + JSON.stringify(sent)).not.toContain("throat");
  });
});

describe("ADM-012: platform reviewers", () => {
  it("see the test stores on the web too, and real stores never", async () => {
    expect(await isReviewer(h.deps, REVIEWER, h.clock.now())).toBe(true);
    expect(await isReviewer(h.deps, null, h.clock.now())).toBe(false);
    expect(await codeOf(menu(true))).toBe("NOT_FOUND");
    expect((await readPublicMenu(h.deps, { slug: "maple-test-kitchen", now: h.clock.now(), reviewer: true })).store.slug).toBe("maple-test-kitchen");
  });
});
