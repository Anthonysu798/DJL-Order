// Stars for a finished order (07 §15): who may give them, what the restaurant learns, and what the search does with them.
import { mockGeocoder } from "@maple/adapters";
import { acceptOrder, markReady, rateTrackedOrder, readTodayFigures, readTrackedRating, refreshRatings, searchStores, trackingToken, verifyPickup, type MerchantActor } from "@maple/core";
import { seedProfile } from "@maple/db/seed";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createTestDb, type TestDb } from "../src/index.ts";
import { deliver, drain, guestReadyToPay, harness, orderFor, seedIds, type Harness } from "./paymentsFlow.fixture.ts";

const owner: MerchantActor = { userId: "00000000-0000-7000-8000-000000000003", merchantIds: ["00000000-0000-7000-8000-000000000100"], roleFor: () => "OWNER" };
let db: TestDb;
let h: Harness;
let n = 1200;
beforeAll(async () => { db = await createTestDb(); await seedProfile(db.owner, "dev"); h = harness(db); });
afterAll(async () => { await db.dispose(); });

type Placed = { id: string; proof: { token: string; sessionUserId: null } };
async function placed(): Promise<Placed> {
  const c = await guestReadyToPay(h, ++n);
  await deliver(h, h.mock.simulateConfirm(c.clientSecret, "authorize"));
  const id = (await orderFor(db.owner, c.checkoutId))?.id ?? "";
  return { id, proof: { token: trackingToken(h.deps.tokenPepper, id, c.cartId), sessionUserId: null } };
}
const row = async (id: string) => (await db.owner.query("SELECT version, pickup_code FROM orders WHERE id = $1", [id])).rows[0];
async function collected(): Promise<Placed> {
  const o = await placed();
  await acceptOrder(h.deps, owner, { orderId: o.id, expectedVersion: (await row(o.id)).version, prepMinutes: 10 });
  await drain(h);
  await markReady(h.deps, owner, { orderId: o.id, expectedVersion: (await row(o.id)).version });
  expect((await verifyPickup(h.deps, owner, o.id, (await row(o.id)).pickup_code)).result).toBe("VERIFIED");
  return o;
}
const rate = (o: Placed, food: number) => rateTrackedOrder(h.deps, o.id, o.proof, { food });
const today = async () => (await readTodayFigures({ pool: h.deps.pool, clock: h.clock, env: "ci" }, owner, seedIds.bobaLab)).rating;

describe("stars", () => {
  it("a stranger who is signed in can't use up the tries of somebody else's order", async () => {
    const o = await collected();
    const stranger = { token: undefined, sessionUserId: owner.userId };
    for (let i = 0; i < 12; i++) await expect(rateTrackedOrder(h.deps, o.id, stranger, { food: 1 })).rejects.toMatchObject({ code: "NOT_FOUND" });
    expect(await rate(o, 5)).toEqual({ food: 5 });
  });

  it("only for a finished order, once per order, and they can be changed", async () => {
    const waiting = await placed();
    expect(await readTrackedRating(h.deps, waiting.id, waiting.proof)).toBeNull();
    await expect(rate(waiting, 5)).rejects.toMatchObject({ code: "NOT_FOUND" });
    const o = await collected();
    expect(await readTrackedRating(h.deps, o.id, o.proof)).toEqual({ food: null });
    expect(await rateTrackedOrder(h.deps, o.id, o.proof, { food: 5, delivery: 1 })).toEqual({ food: 5 }); // nobody delivered it
    expect(await rate(o, 3)).toEqual({ food: 3 });
    expect((await db.owner.query("SELECT count(*)::int AS n FROM reviews WHERE order_id = $1", [o.id])).rows[0].n).toBe(1);
  });

  it("RT-214: not with another order's link, not by the restaurant's own people, not after thirty days, and never by writing the table", async () => {
    const [a, b] = [await collected(), await collected()];
    await expect(rateTrackedOrder(h.deps, a.id, b.proof, { food: 1 })).rejects.toMatchObject({ code: "NOT_FOUND" });
    const buyer = (await db.owner.query("SELECT user_id FROM orders WHERE id = $1", [a.id])).rows[0].user_id;
    await db.owner.query("INSERT INTO merchant_members (merchant_id, user_id, role) VALUES ($1, $2, 'STAFF')", [owner.merchantIds[0], buyer]);
    await expect(rate(a, 5)).rejects.toMatchObject({ code: "NOT_FOUND" });
    const guest = await collected();
    const now = h.clock.now().toISOString();
    h.clock.advance(25 * 3_600_000); // RT-022: the link in a guest's hands is over after a day
    await expect(rate(guest, 5)).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(readTrackedRating(h.deps, guest.id, guest.proof)).rejects.toMatchObject({ code: "NOT_FOUND" });
    h.clock.set(now);
    await db.owner.query("UPDATE orders SET completed_at = now() - interval '31 days', version = version + 1 WHERE id = $1", [b.id]); // the database's own clock counts
    await expect(rate(b, 5)).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(db.poolAs("app_rw").query("UPDATE reviews SET food_rating = 5")).rejects.toMatchObject({ code: "42501" });
  });

  it("the restaurant and the search see an average from five on, without the hidden ones, and never whose it was", async () => {
    await db.owner.query("DELETE FROM reviews");
    const orders: Placed[] = [];
    for (const stars of [5, 4, 4, 5]) { const o = await collected(); await rate(o, stars); orders.push(o); }
    await refreshRatings({ ...h.sys, env: "ci" });
    expect(await today()).toBeNull();
    const last = await collected();
    await rate(last, 1);
    await refreshRatings({ ...h.sys, env: "ci" });
    expect(await today()).toEqual({ average: 3.8, count: 5 });
    // One more order must not give itself away: the average stands still until there are five more.
    const sixth = await collected();
    await rate(sixth, 1);
    await refreshRatings({ ...h.sys, env: "ci" });
    expect(await today()).toEqual({ average: 3.8, count: 5 });
    await db.owner.query("UPDATE orders SET refund_status = 'FULL', version = version + 1 WHERE id = $1", [sixth.id]);
    const found = await searchStores({ pool: h.deps.pool, clock: h.clock, geocoder: mockGeocoder() }, { location: { postal_code: "M5T 2G4" }, fulfillment: "PICKUP", page_size: 10 });
    expect(found.results.find((r) => r.slug === "boba-lab-king")?.rating).toEqual({ avg: 3.8, count: 5 });
    await db.owner.query("UPDATE reviews SET status = 'HIDDEN' WHERE order_id = $1", [last.id]);
    await rate(last, 1); // changing it doesn't bring it back
    await refreshRatings({ ...h.sys, env: "ci" });
    expect(await today()).toBeNull();
    const c = await db.poolAs("app_rw").connect();
    try {
      await c.query("BEGIN");
      await c.query("SELECT set_config('app.user_id', $1, true), set_config('app.merchant_ids', $2, true)", [owner.userId, `{${owner.merchantIds[0]}}`]);
      expect((await c.query("SELECT * FROM reviews")).rows).toEqual([]);
      await c.query("ROLLBACK");
    } finally { c.release(); }
  });
});
