// The money of an order whose courier the restaurant pays itself (04 §3.3, §7.1), to the cent, next to the same order on DJL
// Order's account: charge, fee, accept with changes, refunds, "collect it instead", cancel, statement. And the courier
// company's calls to us (05 §4.6), with Uber's real signature check.
import { createHmac } from "node:crypto";
import { mockGeocoder, verifyDoorDashDriveWebhook, verifyUberDirectWebhook } from "@maple/adapters";
import { buildApp, buildServices, loadConfig } from "@maple/app-api/testkit";
import {
  acceptWithChanges, bookAnyway, cannotFulfil, chooseWithoutCourier, getBoard, getMerchantRefunds, issueStaffRefund, listStatementMonths, orderTimeline, previewStaffRefund, readStatement, recordCourierWebhook, setCourierUpdates,
  trackingToken, type AdminActor, type AdminDeps, type CourierWebhookDeps,
} from "@maple/core";
import { memoryLogger } from "@maple/observability";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createTestDb, type TestDb } from "../src/index.ts";
import { KEYS, manager, ownCourier, owner, staff, STORE, type OwnCourier } from "./ownCourier.fixture.ts";
import { drain } from "./paymentsFlow.fixture.ts";

let db: TestDb;
let w: OwnCourier;
let account = "";
let admin: AdminDeps;
beforeAll(async () => {
  db = await createTestDb();
  w = await ownCourier(db);
  account = await w.connect();
  admin = { ...w.h.sys, requireMfa: false };
});
afterAll(async () => { await db.dispose(); });

const support = (): AdminActor => ({ userId: "00000000-0000-7000-8000-000000000005", role: "ADMIN", requestId: "req_test", ip: null, recentAuthAt: w.h.clock.now() });
const settle = async () => { for (let i = 0; i < 4; i++) await drain(w.h); };
interface Money { total: number; food: number; service: number; delivery: number; tax: number; tip: number; fee: number; captured: number; provider_fee: number; billed: string | null }
const money = async (id: string) => await w.one(
  `SELECT o.total_cents::int AS total, o.subtotal_cents::int AS food, o.service_fee_cents::int AS service, o.delivery_fee_cents::int AS delivery, o.tax_cents::int AS tax, o.tip_cents::int AS tip,
     p.application_fee_cents::int AS fee, p.amount_captured_cents::int AS captured, (q.body->'delivery'->>'provider_fee_cents')::int AS provider_fee, q.body->'delivery'->>'billed_to' AS billed
   FROM orders o JOIN payments p ON p.order_id = o.id JOIN quotes q ON q.id = o.quote_id WHERE o.id = $1`, [id]) as unknown as Money;
const refund = (id: string) => w.one("SELECT amount_cents::int AS amount, refund_application_fee_cents::int AS fee, platform_credit_cents::int AS credit, status FROM refunds WHERE order_id = $1", [id]);
/** $1.00 and its 13% HST. */
const OUR_FEE = 113;

describe("money on the restaurant's own courier account", () => {
  it("our fee is $1.13; delivery fee, its tax and the tip stay in the restaurant's charge, also after a removed dish", async () => {
    const o = await w.paid();
    const before = await money(o.id);
    expect(before).toMatchObject({ billed: "RESTAURANT", fee: OUR_FEE, delivery: 889, provider_fee: 889, service: 100 });
    const line = await w.one("SELECT id FROM order_items WHERE order_id = $1", [o.id]);
    await acceptWithChanges(w.board, staff, { orderId: o.id, expectedVersion: await w.versionOf(o.id), prepMinutes: 15, removals: [{ orderItemId: String(line["id"]), quantity: 1 }] });
    await settle();
    const after = await money(o.id);
    expect(after).toMatchObject({ fee: OUR_FEE, delivery: 889, service: 100, food: before.food / 2, captured: after.total });
    expect(w.h.mock.store.read().intents[String((await w.one("SELECT payment_intent_id AS pi FROM payments WHERE order_id = $1", [o.id]))["pi"])]?.applicationFeeAmount).toBe(OUR_FEE);
    const net = after.captured - after.fee; // what reaches the restaurant, before Stripe: food, delivery, tip and all their tax
    expect(net).toBe(after.food + after.delivery + after.tip + after.tax - 13);
  });

  it("a courier's mistake: we give back our fee and nothing more; the restaurant sees which delivery to claim", async () => {
    const o = await w.paid();
    await w.accept(o);
    const m = await money(o.id);
    const want = { amount_cents: m.captured };
    expect(await previewStaffRefund(admin, support(), o.id, want, "COURIER")).toMatchObject({ amount_cents: m.captured, fee_returned_cents: OUR_FEE, owed_to_restaurant_cents: 0 });
    expect(await previewStaffRefund(admin, support(), o.id, want, "PLATFORM")).toMatchObject({ fee_returned_cents: OUR_FEE, owed_to_restaurant_cents: m.captured - OUR_FEE }); // our own mistake stays ours
    await issueStaffRefund(admin, support(), { orderId: o.id, expectedVersion: await w.versionOf(o.id), want, reason: "NOT_DELIVERED", fault: "COURIER", note: "courier never arrived" });
    await settle();
    expect(await refund(o.id)).toEqual({ amount: m.captured, fee: OUR_FEE, credit: 0, status: "SUCCEEDED" });
    expect((await getMerchantRefunds(w.board, manager, o.id)).courier_claim).toEqual({ provider: "UBER_DIRECT", delivery_number: expect.stringMatching(/^dlv_mock_/) });
  });

  it("collected instead: the restaurant gives back the delivery it kept, and our fee for the order stays", async () => {
    const o = await w.paid();
    w.h.courier.failNext("REJECT");
    await w.accept(o);
    const m = await money(o.id);
    await chooseWithoutCourier(w.h.deps, o.id, { token: trackingToken(w.h.deps.tokenPepper, o.id, o.cartId), sessionUserId: null }, "PICKUP");
    await settle();
    expect(await refund(o.id)).toEqual({ amount: m.delivery + 116 + m.tip, fee: 0, credit: 0, status: "SUCCEEDED" }); // 8.89 + 1.16 HST
  });

  it("canceled after accepting: everything back to the customer, our whole fee back to the restaurant", async () => {
    const o = await w.paid();
    await w.accept(o);
    const m = await money(o.id);
    await cannotFulfil(w.board, manager, { orderId: o.id, expectedVersion: await w.versionOf(o.id), reason: "OTHER", recentAuthAt: w.h.clock.now() });
    await settle();
    expect(await refund(o.id)).toEqual({ amount: m.captured, fee: OUR_FEE, credit: 0, status: "SUCCEEDED" });
    expect(await w.one("SELECT status FROM deliveries WHERE order_id = $1", [o.id])).toEqual({ status: "CANCELED" });
  });

  it("the statement shows the delivery money and a fee without it", async () => {
    const { csv } = await readStatement({ ...w.h.deps }, owner, STORE, "2027-01");
    const [head = "", ...rows] = csv.replace("\uFEFF", "").trim().split("\r\n");
    const col = (row: string, name: string) => row.split(",")[head.split(",").indexOf(name)];
    const row = rows.find((r) => col(r, "delivery_fee") === "8.89" && col(r, "application_fee_refunded") === "0.00") ?? "";
    expect({ fee: col(row, "application_fee_total"), tax: col(row, "delivery_tax"), service: col(row, "service_fee"), credit: col(row, "platform_credit") }).toEqual({ fee: "1.13", tax: "1.16", service: "1.00", credit: "0.00" });
  });

  it("a rise the manager agreed to costs the restaurant, never the customer or us", async () => {
    const o = await w.paid();
    await db.owner.query("UPDATE delivery_quotes SET expires_at = $2 WHERE id = (SELECT q.delivery_quote_id FROM orders o JOIN quotes q ON q.id = o.quote_id WHERE o.id = $1)", [o.id, w.h.clock.now()]);
    w.h.courier.priceDriftCents = 250;
    await w.accept(o);
    await bookAnyway(w.board, manager, { orderId: o.id, expectedVersion: await w.versionOf(o.id), priceRiseCents: 250 });
    await settle();
    w.h.courier.priceDriftCents = 0;
    expect(await money(o.id)).toMatchObject({ fee: OUR_FEE, captured: o.totalCents, total: o.totalCents });
    expect(await w.one("SELECT restaurant_extra_cents::int AS extra, platform_absorbed_cents::int AS ours, cost_cents::int AS cost FROM deliveries WHERE order_id = $1 ORDER BY attempt DESC LIMIT 1", [o.id])).toEqual({ extra: 250, ours: 0, cost: 1139 });

    // The restaurant sees both on the order, staff see it on theirs, and the statement names who the courier bills.
    const bill = { company: "UBER_DIRECT", extra_cents: 250 };
    expect((await getBoard(w.board, staff, { storeId: STORE, view: "live" })).orders.find((x) => x.order_id === o.id)?.delivery?.own_bill).toEqual(bill);
    expect((await orderTimeline(admin, support(), o.id)).own_bill).toEqual(bill);
    const { csv } = await readStatement({ ...w.h.deps }, owner, STORE, "2027-01");
    const [head = [], ...rows] = csv.replace("\uFEFF", "").trim().split("\r\n").map((r) => r.split(","));
    const col = (row: readonly string[] | undefined, name: string) => row?.[head.indexOf(name)];
    expect(rows.every((r) => r.length === head.length)).toBe(true);
    const line = rows.find((r) => col(r, "order_id") === o.id);
    expect([col(line, "courier_billed_to"), col(line, "courier_extra")]).toEqual(["RESTAURANT", "2.50"]);
    const { couriers } = await listStatementMonths(w.h.deps, owner, STORE);
    const all = await w.one("SELECT count(*)::int AS n, sum(restaurant_extra_cents)::int AS extra FROM deliveries WHERE billed_to = 'RESTAURANT' AND provider_delivery_id IS NOT NULL");
    expect(couriers).toEqual([{ month: "2027-01", deliveries: all["n"], extra_cents: all["extra"] }]);
    const totals = rows.find((r) => r[1] === "TOTAL");
    expect(col(totals, "courier_extra")).toBe(`${Math.floor(Number(all["extra"]) / 100)}.${String(Number(all["extra"]) % 100).padStart(2, "0")}`);
    // Nobody was booked for an order without a courier: nothing is billed.
    const waiting = await w.paid();
    expect((await orderTimeline(admin, support(), waiting.id)).own_bill).toBeNull();
  });
});

describe("the courier company's calls (05 §4.6)", () => {
  const SIGNING = "whsec-from-uber";
  let deps: CourierWebhookDeps;
  const event = (o: { id: string }, over: Record<string, unknown> = {}) => JSON.stringify({
    kind: "event.delivery_status", id: `evt-${o.id.slice(-6)}`, created: w.h.clock.now().toISOString(), status: "delivered", delivery_id: "del_abc-1", customer_id: KEYS.customer_id, live_mode: false,
    data: { external_id: `mpl-${o.id}-1` }, ...over,
  });
  const call = (raw: string, to = account, secret = SIGNING) => recordCourierWebhook(deps, to, raw, { "x-uber-signature": createHmac("sha256", secret).update(raw).digest("hex") });
  const statusOf = async (id: string) => (await w.one("SELECT status FROM deliveries WHERE order_id = $1", [id]))["status"];

  beforeAll(() => {
    deps = { pool: w.settings.pool, clock: w.h.clock, key: w.settings.access.key, verify: { UBER_DIRECT: verifyUberDirectWebhook, DOORDASH_DRIVE: verifyDoorDashDriveWebhook } };
  });

  it("without a signing key nothing is believed; the owner sets it, and it is in no answer", async () => {
    const o = await w.paid();
    expect(await call(event(o))).toBe("UNKNOWN_ACCOUNT");
    const set = await setCourierUpdates(w.settings, w.step(), account, SIGNING);
    expect(set).toMatchObject({ password: null, couriers: { accounts: [{ updates: { on: true, url: `https://www.maple.test/v1/webhooks/couriers/${account}` } }] } });
    expect(JSON.stringify(set)).not.toContain(SIGNING);
    await expect(setCourierUpdates(w.settings, w.step(manager), account, "x-y-z")).rejects.toMatchObject({ code: "ROLE_NOT_ALLOWED" });
  });

  it("refuses a wrong signature, an old event, another customer, live events on a test account, and an unknown address", async () => {
    const o = await w.paid();
    expect(await call(event(o), account, "other")).toBe("SIGNATURE");
    expect(await recordCourierWebhook(deps, account, event(o), {})).toBe("SIGNATURE");
    expect(await call(event(o, { created: new Date(w.h.clock.now().getTime() - 6 * 60_000).toISOString() }))).toBe("STALE");
    expect(await call(event(o, { customer_id: "someone-else" }))).toBe("OTHER_ACCOUNT");
    expect(await call(event(o, { live_mode: true }))).toBe("OTHER_ACCOUNT");
    expect(await call(event(o), "00000000-0000-7000-8000-000000000999")).toBe("UNKNOWN_ACCOUNT");
    expect(await call(event(o), "../x")).toBe("UNKNOWN_ACCOUNT");
    expect(await w.one("SELECT count(*)::int AS n FROM inbound_webhooks WHERE provider = 'uber_direct'")).toEqual({ n: 0 });
  });

  it("over HTTP: the raw body is what is checked, refusals look alike, and nothing secret is logged", async () => {
    const o = await w.paid();
    const log = memoryLogger("api");
    const services = buildServices({
      pool: w.h.deps.pool, pepper: new Uint8Array(32).fill(7), geocoder: mockGeocoder(), clock: w.h.clock, secureCookies: false, sender: { sendSignInCode: async () => undefined }, payments: w.h.mock,
      piiKey: w.h.sys.piiKey, webOrigin: "http://localhost:3000", env: "ci", admin, couriers: { access: w.settings.access, verify: deps.verify, livemode: false },
    });
    const app = buildApp({ config: loadConfig({ MAPLE_ENV: "local" }), logger: log, ready: async () => true, services });
    const raw = event(o, { id: "evt-http" }).replace(/^{/, "{ "); // bytes as sent, not as JSON.stringify would write them
    const post = (to: string, secret: string) => app.request(`/v1/webhooks/couriers/${to}`, { method: "POST", headers: { "x-uber-signature": createHmac("sha256", secret).update(raw).digest("hex") }, body: raw });
    expect((await post(account, SIGNING)).status).toBe(200);
    const [bad, unknown] = [await post(account, "wrong"), await post("00000000-0000-7000-8000-000000000999", SIGNING)];
    expect([bad.status, unknown.status]).toEqual([401, 401]);
    expect(await bad.text()).toBe(await unknown.text());
    expect((await app.request(`/v1/merchant/stores/${STORE}/couriers`)).status).toBe(401);
    expect(JSON.stringify(log.lines)).not.toMatch(/whsec-from-uber|uber-top-secret|cus-7788/);
    await db.owner.query("DELETE FROM inbound_webhooks WHERE provider = 'uber_direct'");
    await db.owner.query("DELETE FROM outbox WHERE topic = 'delivery.refresh'");
  });

  it("records an event once, reads the delivery again, and never uses the status in the call", async () => {
    const o = await w.paid();
    await w.accept(o);
    w.h.courier.advance(`mpl-${o.id}-1`, "ASSIGNED"); // the truth; the call says "delivered"
    expect(await call(event(o))).toBe("RECORDED");
    expect(await call(event(o))).toBe("DUPLICATE");
    expect(await call(event(o, { id: "evt-2nd", status: "pickup" }))).toBe("RECORDED");
    expect(await w.one("SELECT count(*)::int AS n FROM outbox WHERE topic = 'delivery.refresh'")).toEqual({ n: 1 }); // two events, one read
    w.h.clock.advance(6_000);
    await settle();
    expect(await statusOf(o.id)).toBe("ASSIGNED");
    const kept = await w.one("SELECT payload, account_ref FROM inbound_webhooks WHERE provider = 'uber_direct' ORDER BY id LIMIT 1");
    expect(kept).toEqual({ account_ref: account, payload: { external_id: `mpl-${o.id}-1`, provider_delivery_id: "del_abc-1", livemode: false, says: "DELIVERED" } });
  });
});
