// No courier can be found (05 §6.1, EC-121, EC-122): the customer collects the order or cancels it, on real Postgres.
import { acceptOrder, cancelApproved, chooseWithoutCourier, dispatchDelivery, orderReceipt, pickupInstead, trackingToken, trackOrder, type MerchantActor } from "@maple/core";
import { seedProfile } from "@maple/db/seed";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createTestDb, type TestDb } from "../src/index.ts";
import { deliver, drain, guestDeliveryReadyToPay, harness, orderFor, type Harness } from "./paymentsFlow.fixture.ts";

const owner: MerchantActor = { userId: "00000000-0000-7000-8000-000000000003", merchantIds: ["00000000-0000-7000-8000-000000000100"], roleFor: () => "OWNER" };

let db: TestDb;
let h: Harness;
beforeAll(async () => {
  db = await createTestDb();
  await seedProfile(db.owner, "dev");
  h = harness(db);
  h.handlers["delivery.create"] = (row) => dispatchDelivery({ ...h.sys, delivery: h.courier }, row);
  h.handlers["order.cancel_approved"] = (row) => cancelApproved(h.sys, row);
  h.handlers["order.pickup_instead"] = (row) => pickupInstead(h.sys, row);
});
afterAll(async () => { await db.dispose(); });

/** An accepted, charged delivery order the courier company refused, and its customer's link. */
async function refused(n: number): Promise<{ id: string; proof: { token: string; sessionUserId: null } }> {
  const c = await guestDeliveryReadyToPay(h, n);
  await deliver(h, h.mock.simulateConfirm(c.clientSecret, "authorize"));
  const o = await orderFor(db.owner, c.checkoutId);
  if (!o) throw new Error("no order");
  const v = (await db.owner.query<{ version: number }>("SELECT version FROM orders WHERE id = $1", [o.id])).rows[0]?.version ?? 0;
  h.courier.failNext("REJECT");
  await acceptOrder(h.deps, owner, { orderId: o.id, expectedVersion: v, prepMinutes: 15 });
  for (let i = 0; i < 4; i++) await drain(h);
  return { id: o.id, proof: { token: trackingToken(h.deps.tokenPepper, o.id, c.cartId), sessionUserId: null } };
}

const row = async (id: string) => (await db.owner.query(
  `SELECT o.fulfillment_type, o.fulfillment_status, o.pickup_code, o.exception_status, o.cancel_reason, o.refund_status, o.delivery_fee_cents::int AS fee, o.tax_cents::int AS tax, o.tip_cents::int AS tip, o.total_cents::int AS total,
     (SELECT sum(i.line_tax_cents)::int FROM order_items i WHERE i.order_id = o.id) AS food_tax, o.service_fee_cents::int AS service,
     (SELECT string_agg(x.status, ',') FROM order_exceptions x WHERE x.order_id = o.id) AS items
   FROM orders o WHERE o.id = $1`, [id])).rows[0];
const refunds = async (id: string) => (await db.owner.query(
  "SELECT amount_cents::int AS amount, allocation, responsibility, refund_application_fee_cents::int AS fee, platform_credit_cents::int AS credit, status FROM refunds WHERE order_id = $1", [id])).rows;

describe("no courier found", () => {
  it("EC-121: the customer collects it: a pickup order with a code, and the delivery fee with its tax comes back once", async () => {
    const { id, proof } = await refused(901);
    expect((await trackOrder(h.deps, id, proof)).no_courier).toBe(true);
    await chooseWithoutCourier(h.deps, id, proof, "PICKUP");
    await expect(chooseWithoutCourier(h.deps, id, proof, "CANCEL")).rejects.toMatchObject({ code: "INVALID_TRANSITION" }); // the first choice wins
    for (let i = 0; i < 3; i++) await drain(h);

    const o = await row(id);
    expect(o).toMatchObject({ fulfillment_type: "PICKUP", exception_status: "CLEAR", items: "RESOLVED", refund_status: "PARTIAL" });
    const serviceTax = Math.round(o.service * 0.13);
    const paid = o.fee + (o.tax - o.food_tax - serviceTax) + o.tip;
    expect(await refunds(id)).toMatchObject([{ amount: paid, fee: paid, credit: 0, responsibility: "COURIER", status: "SUCCEEDED" }]);
    const now = await trackOrder(h.deps, id, proof);
    expect(now.pickup_address).toMatch(/Toronto, ON M\d/);
    expect(now).toMatchObject({ fulfillment: "PICKUP", pickup_code: o.pickup_code, charged: "PARTIALLY_REFUNDED" });
    expect(now.no_courier).toBeUndefined();
    expect((await orderReceipt(h.deps, id, proof)).refunds.map((r) => r.amount_cents)).toEqual([paid]);
  });

  it("EC-122: or cancels it: everything comes back, and DJL Order carries it because the food was made", async () => {
    const { id, proof } = await refused(902);
    await chooseWithoutCourier(h.deps, id, proof, "CANCEL");
    for (let i = 0; i < 3; i++) await drain(h);
    const o = await row(id);
    expect(o).toMatchObject({ fulfillment_status: "CANCELED", cancel_reason: "DELIVERY_UNAVAILABLE", refund_status: "FULL" });
    const [r] = await refunds(id);
    expect(r).toMatchObject({ amount: o.total, responsibility: "COURIER", status: "SUCCEEDED" });
    expect(r.fee + r.credit).toBe(o.total);
  });

  it("nobody else can choose, and nothing can be chosen while a courier may still come", async () => {
    const a = await refused(903);
    const b = await refused(904);
    await expect(chooseWithoutCourier(h.deps, a.id, b.proof, "CANCEL")).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(chooseWithoutCourier(h.deps, a.id, { token: undefined, sessionUserId: owner.userId }, "CANCEL")).rejects.toMatchObject({ code: "NOT_FOUND" });
    await db.owner.query("UPDATE deliveries SET status = 'REQUESTED', version = version + 1 WHERE order_id = $1", [a.id]);
    expect((await trackOrder(h.deps, a.id, a.proof)).no_courier).toBeUndefined();
    await expect(chooseWithoutCourier(h.deps, a.id, a.proof, "PICKUP")).rejects.toMatchObject({ code: "INVALID_TRANSITION" });
    expect((await row(a.id)).fulfillment_type).toBe("DELIVERY");
  });

  it("a choice that came too late changes nothing, and can be made again when that courier falls through too", async () => {
    const { id, proof } = await refused(905);
    await chooseWithoutCourier(h.deps, id, proof, "PICKUP");
    await db.owner.query("UPDATE deliveries SET status = 'REQUESTED', version = version + 1 WHERE order_id = $1", [id]); // ops found one after all
    for (let i = 0; i < 2; i++) await drain(h);
    expect(await row(id)).toMatchObject({ fulfillment_type: "DELIVERY", refund_status: "NONE" });
    await db.owner.query("UPDATE deliveries SET status = 'FAILED', version = version + 1 WHERE order_id = $1", [id]);
    expect((await trackOrder(h.deps, id, proof)).no_courier).toBe(true);
    h.clock.advance(60_000);
    await chooseWithoutCourier(h.deps, id, proof, "PICKUP");
    for (let i = 0; i < 3; i++) await drain(h);
    expect(await row(id)).toMatchObject({ fulfillment_type: "PICKUP", refund_status: "PARTIAL" });
    expect(await refunds(id)).toHaveLength(1);
  });
});
