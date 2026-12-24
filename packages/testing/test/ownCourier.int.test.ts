// Couriers on the restaurant's own account (M11 §4.6, EC-260, EC-261): connecting, booking, the price question, disconnecting.
import {
  assignDriver, bookAnyway, connectCourier, disconnectCourier, eraseIdleCourierKeys, getBoard, getDeliveryOptions, getStoreCouriers, payCheckout, pollDeliveries, quoteExactOptions, recheckCourier, setCheckoutAddress, stopStore,
  type DropoffSnapshot,
} from "@maple/core";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createTestDb, type TestDb } from "../src/index.ts";
import { KEYS, manager, ownCourier, owner, staff, STORE, type OwnCourier } from "./ownCourier.fixture.ts";
import { addressBody, drain, guestDeliveryCheckout, guestDeliveryReadyToPay } from "./paymentsFlow.fixture.ts";

let db: TestDb;
let w: OwnCourier;
let account = "";
beforeAll(async () => {
  db = await createTestDb();
  w = await ownCourier(db);
});
afterAll(async () => { await db.dispose(); });
beforeEach(async () => {
  w.h.courier.priceDriftCents = 0;
  w.h.courier.refuseKeys = false;
  await db.owner.query("DELETE FROM safety_order_reviews");
  await db.owner.query("DELETE FROM safety_incidents");
  await db.owner.query("UPDATE stores SET status = 'LIVE', pause_reason = NULL, version = version + 1 WHERE id = $1", [STORE]);
  await db.owner.query("DELETE FROM rate_limit_windows");
  await db.owner.query("UPDATE deliveries SET status = 'CANCELED', version = version + 1 WHERE status NOT IN ('DELIVERED','CANCELED','FAILED','RETURNED')"); // earlier tests' couriers
  w.h.clock.advance(60_000);
  account = await w.connect();
});

const failure = async (p: Promise<unknown>) => p.then(() => ({ code: "none", details: {} as Record<string, unknown> }), (e: unknown) => e as { code: string; details: Record<string, unknown> });
const attempts = async (id: string) => (await db.owner.query(
  `SELECT attempt, status, failure_reason, billed_to, courier_account_id, provider, restaurant_extra_cents::int AS extra, platform_absorbed_cents::int AS absorbed, price_rise_cents::int AS rise
   FROM deliveries WHERE order_id = $1 ORDER BY attempt`, [id])).rows;
const problems = async (id: string) => (await db.owner.query("SELECT type, details FROM order_exceptions WHERE order_id = $1 AND status <> 'RESOLVED'", [id])).rows as { type: string; details: Record<string, unknown> }[];
const card = async (id: string) => (await getBoard(w.board, staff, { storeId: STORE, view: "live" })).orders.find((o) => o.order_id === id);
const booked = (id: string) => w.h.courier.created.filter((r) => r.externalId.startsWith(`mpl-${id}`));
/** The provider quote made before payment runs out, so the price is asked again at booking. */
async function acceptLater(o: { id: string; version: number }): Promise<void> {
  await db.owner.query("UPDATE delivery_quotes SET expires_at = $2 WHERE id = (SELECT q.delivery_quote_id FROM orders o JOIN quotes q ON q.id = o.quote_id WHERE o.id = $1)", [o.id, w.h.clock.now()]);
  await w.accept(o);
}

describe("connecting (OWNER, recent sign-in)", () => {
  it("only the owner, only shortly after signing in; others may look, strangers see nothing", async () => {
    expect((await failure(connectCourier(w.settings, w.step(manager), KEYS))).code).toBe("ROLE_NOT_ALLOWED");
    expect((await failure(connectCourier(w.settings, { ...w.step(), recentAuthAt: new Date(w.h.clock.now().getTime() - 11 * 60_000) }, KEYS))).code).toBe("STEP_UP_REQUIRED");
    expect((await failure(disconnectCourier(w.settings, { ...w.step(), recentAuthAt: null }, account))).code).toBe("STEP_UP_REQUIRED");
    expect((await failure(getStoreCouriers(w.settings, staff, STORE))).code).toBe("ROLE_NOT_ALLOWED");
    expect((await failure(getStoreCouriers(w.settings, { ...owner, roleFor: () => null }, STORE))).code).toBe("NOT_FOUND");
    expect((await getStoreCouriers(w.settings, manager, STORE)).accounts).toHaveLength(1);
  });

  it("keys are checked first, sealed, and in no answer, log or audit row", async () => {
    const before = await w.one("SELECT count(*)::int AS n FROM provider_credentials");
    w.h.courier.refuseKeys = true;
    expect(await failure(connectCourier(w.settings, w.step(), { ...KEYS, client_secret: "wrong-secret" }))).toMatchObject({ code: "VALIDATION_FAILED", details: { reason: "KEYS_REFUSED" } });
    expect(await w.one("SELECT count(*)::int AS n FROM provider_credentials")).toEqual(before);
    w.h.courier.refuseKeys = false;
    const view = await getStoreCouriers(w.settings, owner, STORE);
    expect(view.accounts[0]).toMatchObject({ provider: "UBER_DIRECT", state: "ACTIVE", ends_with: "abcd", livemode: false, updates: { on: false } });
    const audit = await db.owner.query("SELECT * FROM audit_log WHERE channel = 'couriers'");
    const sealed = await db.owner.query<{ sealed: Buffer }>("SELECT sealed FROM provider_credentials WHERE sealed IS NOT NULL");
    for (const text of [JSON.stringify(view), JSON.stringify(audit.rows), ...sealed.rows.map((r) => r.sealed.toString("latin1"))]) {
      expect(text).not.toContain(KEYS.client_secret);
      expect(text).not.toContain(KEYS.client_id);
      expect(text).not.toContain(KEYS.customer_id);
    }
    expect(w.opened.at(0)).toMatchObject({ externalCustomerId: KEYS.customer_id, credentials: { clientId: KEYS.client_id, clientSecret: KEYS.client_secret } });
  });

  it("another account number must be disconnected first; the restaurant's database role reads neither table", async () => {
    expect(await failure(connectCourier(w.settings, w.step(), { ...KEYS, customer_id: "someone-else" }))).toMatchObject({ code: "INVALID_TRANSITION", details: { reason: "OTHER_ACCOUNT" } });
    await expect(w.h.deps.pool.query("SELECT 1 FROM courier_accounts")).rejects.toThrow(/permission denied/);
  });
});

describe("booking on the restaurant's account", () => {
  it("prices with the full address, and books on that account", async () => {
    const o = await w.paid();
    expect(w.uber.quotes.at(-1)).toMatchObject({ pickup: { city: "Toronto", addressLine1: expect.any(String) }, dropoff: { line1: "100 Queen's Park", line2: "Unit 4", city: "Toronto" } });
    await w.accept(o);
    expect(await attempts(o.id)).toEqual([{ attempt: 1, status: "REQUESTED", failure_reason: null, billed_to: "RESTAURANT", courier_account_id: account, provider: "UBER_DIRECT", extra: 0, absorbed: 0, rise: null }]);
    expect(booked(o.id)).toHaveLength(1);
  });

  it("up to $1.00 more books, and the restaurant pays the difference, not DJL Order", async () => {
    const o = await w.paid();
    w.h.courier.priceDriftCents = 100;
    await acceptLater(o);
    expect(await attempts(o.id)).toMatchObject([{ status: "REQUESTED", extra: 100, absorbed: 0 }]);
  });

  it("more than $1.00 asks the restaurant; a manager says yes to the price on the screen and only to that", async () => {
    const o = await w.paid();
    w.h.courier.priceDriftCents = 150;
    await acceptLater(o);
    expect(await attempts(o.id)).toMatchObject([{ status: "FAILED", failure_reason: "PRICE_DRIFT", rise: 150 }]);
    expect(booked(o.id)).toHaveLength(0);
    expect((await card(o.id))?.delivery).toMatchObject({ step: "WAITING", can_assign: true, price_rise_cents: 150 });
    const say = async (who: typeof owner, priceRiseCents: number) => bookAnyway(w.board, who, { orderId: o.id, expectedVersion: await w.versionOf(o.id), priceRiseCents });
    expect((await failure(say(staff, 150))).code).toBe("ROLE_NOT_ALLOWED");
    expect(await failure(say(manager, 10))).toMatchObject({ code: "INVALID_TRANSITION", details: { reason: "NO_QUESTION" } });
    expect((await say(manager, 150)).delivery?.price_rise_cents).toBeUndefined();
    expect((await failure(say(manager, 150))).code).toBe("INVALID_TRANSITION"); // a second tap books nothing more
    w.h.courier.priceDriftCents = 200; // it rose again before we asked: a new question, no courier
    for (let i = 0; i < 3; i++) await drain(w.h);
    expect(await attempts(o.id)).toMatchObject([{ rise: null }, { status: "FAILED", rise: 200 }]);
    await say(manager, 200);
    for (let i = 0; i < 3; i++) await drain(w.h);
    expect((await attempts(o.id))[2]).toMatchObject({ status: "REQUESTED", extra: 200, absorbed: 0 });
    expect(booked(o.id)).toHaveLength(1);
  });

  it("or the restaurant's own driver takes it, and then no courier can be booked", async () => {
    const o = await w.paid();
    w.h.courier.priceDriftCents = 300;
    await acceptLater(o);
    const driver = "00000000-0000-7000-8000-00000000d001";
    await db.owner.query(
      "INSERT INTO store_drivers (id, store_id, display_name, phone_e164_enc, phone_hash, status, invited_by) VALUES ($1, $2, 'Sam', '\\x00', '\\x01', 'ACTIVE', $3)", [driver, STORE, owner.userId]);
    await assignDriver({ ...w.board, tokenPepper: w.h.deps.tokenPepper }, manager, { orderId: o.id, expectedVersion: await w.versionOf(o.id), driverId: driver });
    expect((await failure(bookAnyway(w.board, manager, { orderId: o.id, expectedVersion: await w.versionOf(o.id), priceRiseCents: 300 }))).code).toBe("INVALID_TRANSITION");
  });

  it("costs more than agreed only after booking (DoorDash sets the price then): the courier comes, staff get a case", async () => {
    const o = await w.paid();
    const real = w.h.courier.create.bind(w.h.courier);
    w.h.courier.create = async (req) => { const s = await real(req); return { ...s, costCents: (s.costCents ?? 0) + 175 }; };
    try { await w.accept(o); } finally { w.h.courier.create = real; }
    expect(await attempts(o.id)).toMatchObject([{ status: "REQUESTED", extra: 175, absorbed: 0 }]);
    expect(await problems(o.id)).toMatchObject([{ type: "DELIVERY_PRICE", details: { paid_cents: 889, cost_cents: 1064, extra_cents: 175 } }]);
  });

  it("a server without keys (chat) says a price range, and the page asks for the exact price", async () => {
    const c = await guestDeliveryCheckout(w.h, 650);
    const chat = { ...w.h.deps, fulfillment: { ...w.h.deps.fulfillment, courier: null, geocodeAddress: null, resolvePostal: null, ownCourier: null } };
    const drop: DropoffSnapshot = { line1: "100 Queen's Park", line2: null, city: "Toronto", province: "ON", postal_code: "M5S 1A1", lat: 43.6677, lng: -79.3948, notes: null, leave_at_door: false };
    expect(await quoteExactOptions(chat, c.actor, c.cartId, drop)).toEqual({ ok: false, reason: "NO_COURIERS", unasked: true });
    expect(await getDeliveryOptions(chat, c.actor, { cartId: c.cartId })).toMatchObject({ available: true, precision: "ESTIMATE", options: [{ delivered_by: "COURIER" }] });
    expect(await quoteExactOptions(w.h.deps, c.actor, c.cartId, drop)).toMatchObject({ ok: true, options: [{ row: { billedTo: "RESTAURANT", courierAccountId: account } }] });
  });

  it("EC-261: Uber books but our call times out → looked up with what we know, never booked twice", async () => {
    const o = await w.paid();
    w.h.courier.failNext("TIMEOUT_AFTER_CREATE");
    await w.accept(o);
    expect(await attempts(o.id)).toMatchObject([{ status: "UNKNOWN" }]);
    w.uber.hints.length = 0;
    w.h.clock.advance(10 * 60_000);
    for (let i = 0; i < 3; i++) await drain(w.h);
    expect(w.uber.hints[0]).toMatchObject({ providerDeliveryId: null, requestedAt: expect.any(Date) });
    expect(await attempts(o.id)).toMatchObject([{ status: "REQUESTED" }]);
    expect(booked(o.id)).toHaveLength(1);
    await pollDeliveries(w.delivery);
  });
});

describe("while the price is being asked", () => {
  it("EC-243: a food-safety stop books nothing", async () => {
    const o = await w.paid();
    w.uber.meanwhile = async () => { await stopStore(w.h.sys, manager, STORE, { note: "glass in the ice machine", orders_since: new Date(w.h.clock.now().getTime() - 60_000).toISOString() }, `stop-${o.id}`); };
    await acceptLater(o);
    expect(await attempts(o.id)).toMatchObject([{ status: "FAILED", failure_reason: "SAFETY_STOP" }]);
    expect(booked(o.id)).toHaveLength(0);
    expect((await problems(o.id)).map((p) => p.type)).toContain("SAFETY_STOP");
  });

  it("EC-260: a disconnect books nothing, erases the keys, and staff and board hear of it", async () => {
    const o = await w.paid();
    w.uber.meanwhile = async () => { await disconnectCourier(w.settings, w.step(), account); };
    await acceptLater(o);
    expect(await attempts(o.id)).toMatchObject([{ status: "FAILED", failure_reason: "ACCOUNT_OFF" }]);
    expect(booked(o.id)).toHaveLength(0);
    expect(await problems(o.id)).toMatchObject([{ type: "DELIVERY_NO_COURIER", details: { reason: "account_off" } }]);
    expect((await card(o.id))?.delivery?.can_assign).toBe(true);
    await eraseIdleCourierKeys(w.settings);
    expect(await w.one("SELECT count(*)::int AS n FROM provider_credentials c JOIN courier_accounts a ON a.credentials_id = c.id WHERE a.id = $1 AND c.sealed IS NOT NULL", [account])).toEqual({ n: 0 });
  });
});

describe("EC-260: the account goes away", () => {
  it("disconnected with a courier on the road: no new offers, that delivery is followed to the door, then the keys are erased", async () => {
    const o = await w.paid();
    await w.accept(o);
    const view = await disconnectCourier(w.settings, w.step(), account);
    expect(view).toMatchObject({ accounts: [], finishing: 1, can_connect: expect.arrayContaining(["UBER_DIRECT"]) });
    expect(await eraseIdleCourierKeys(w.settings)).toBe(0);
    const c = await guestDeliveryCheckout(w.h, 700).then(() => "none", (e: { code?: string }) => e.code);
    expect(c).toBe("NO_COURIERS"); // hidden; pickup still works
    for (const status of ["PICKED_UP", "DELIVERED"] as const) {
      w.h.courier.advance(`mpl-${o.id}-1`, status);
      w.h.clock.advance(5 * 60_000);
      await pollDeliveries(w.delivery);
    }
    expect(await w.one("SELECT fulfillment_status FROM orders WHERE id = $1", [o.id])).toEqual({ fulfillment_status: "DELIVERED" });
    expect(await eraseIdleCourierKeys(w.settings)).toBe(1);
    expect(await w.one("SELECT c.sealed, c.revoked_at IS NOT NULL AS gone FROM provider_credentials c JOIN courier_accounts a ON a.credentials_id = c.id WHERE a.id = $1", [account])).toEqual({ sealed: null, gone: true });
    expect((await getStoreCouriers(w.settings, owner, STORE)).finishing).toBe(0);
  });

  it("disconnected after the customer paid: no courier is asked, nobody is charged more, staff and board hear of it", async () => {
    const o = await w.paid();
    await disconnectCourier(w.settings, w.step(), account);
    await w.accept(o);
    expect(await attempts(o.id)).toEqual([]);
    expect(await problems(o.id)).toMatchObject([{ type: "DELIVERY_NO_COURIER", details: { reason: "account_off" } }]);
  });

  it("a payment page left open can't pay for a courier who will not come", async () => {
    const c = await guestDeliveryCheckout(w.h, 701);
    await setCheckoutAddress(w.h.deps, c.actor, c.checkoutId, addressBody());
    await disconnectCourier(w.settings, w.step(), account);
    expect((await failure(payCheckout(w.h.deps, c.actor, c.checkoutId))).code).toBe("NO_COURIERS");
  });

  it("suspended by Uber: hidden from the next customer, the owner gets one email, and 'check again' brings it back", async () => {
    const o = await w.paid();
    await w.accept(o);
    w.h.courier.refuseKeys = true;
    expect(await failure(guestDeliveryReadyToPay(w.h, 702))).toMatchObject({ code: "NO_COURIERS" });
    expect((await getStoreCouriers(w.settings, owner, STORE)).accounts[0]).toMatchObject({ state: "SUSPENDED", on_the_road: expect.any(Number) });
    expect(await failure(guestDeliveryCheckout(w.h, 703))).toMatchObject({ code: "NO_COURIERS" });
    expect(await w.one("SELECT count(*)::int AS n FROM outbox WHERE payload->>'template' = 'store.courier_stopped' AND effect_key LIKE $1", [`courier-stopped:${account}:%`])).toEqual({ n: 1 });
    expect((await recheckCourier(w.settings, w.step(), account)).accounts[0]?.state).toBe("SUSPENDED");
    w.h.courier.refuseKeys = false;
    expect((await recheckCourier(w.settings, w.step(), account)).accounts[0]?.state).toBe("ACTIVE");
  });
});

describe("the practice courier (local demo) in both billing modes", () => {
  it("bills DJL Order by default, and the restaurant once it is connected; the same total either way", async () => {
    await disconnectCourier(w.settings, w.step(), account);
    await db.owner.query("UPDATE capabilities SET enabled = true WHERE key = 'delivery.mock' AND scope_kind = 'GLOBAL'");
    Object.assign(w.h.deps.fulfillment ?? {}, { courier: w.h.courier }); // last in this file: from here on as on a developer's computer
    Object.assign(w.delivery, { delivery: w.h.courier });
    const feeOf = async (id: string) => w.one("SELECT p.application_fee_cents::int AS fee, o.total_cents::int AS total, d.billed_to, d.provider, d.status FROM orders o JOIN payments p ON p.order_id = o.id JOIN deliveries d ON d.order_id = o.id WHERE o.id = $1", [id]);
    const ours = await w.paid();
    await w.accept(ours);
    const view = await connectCourier(w.settings, w.step(), { provider: "MOCK" });
    expect(view.accounts).toMatchObject([{ provider: "MOCK", state: "ACTIVE", updates: { on: false } }]);
    const theirs = await w.paid();
    await w.accept(theirs);
    const [a, b] = [await feeOf(ours.id), await feeOf(theirs.id)];
    expect(a).toEqual({ fee: 113 + 889 + 116, total: b["total"], billed_to: "PLATFORM", provider: "MOCK", status: "REQUESTED" });
    expect(b).toMatchObject({ fee: 113, billed_to: "RESTAURANT", provider: "MOCK", status: "REQUESTED" });
  });
});
