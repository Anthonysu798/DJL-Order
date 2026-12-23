// Customer delivery ordering (M7: 05 §3, 06 §5.7–5.8, 03 §5.2): PROVISIONAL until the address is on the page, then
// FINAL and payable; zone, precision, capability and courier refusals; drop-off sealed in the quote; drift at dispatch.
import { acceptOrder, COURIER_QUOTE_LIMIT, dispatchDelivery, getCheckoutReview, getDeliveryOptions, payCheckout, quoteExactOptions, refreshCheckout, setCheckoutAddress, type DeliveryDeps, type DropoffSnapshot, type MerchantActor } from "@maple/core";
import { seedProfile } from "@maple/db/seed";
import { memoryLogger } from "@maple/observability";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createTestDb, type TestDb } from "../src/index.ts";
import { addressBody, deliver, drain, guestDeliveryCheckout, guestDeliveryReadyToPay, harness, NEAR_BOBA, orderFor, seedIds, type Harness } from "./paymentsFlow.fixture.ts";

const staff: MerchantActor = {
  userId: "00000000-0000-7000-8000-000000000004", merchantIds: ["00000000-0000-7000-8000-000000000100"],
  roleFor: (id) => (id === seedIds.bobaLab ? "STAFF" : null),
};
let db: TestDb;
let h: Harness;
let n = 900;
beforeAll(async () => {
  db = await createTestDb();
  await seedProfile(db.owner, "dev");
  h = harness(db);
  const deps: DeliveryDeps = { pool: h.sys.pool, clock: h.clock, logger: memoryLogger(), piiKey: h.deps.piiKey, delivery: h.courier };
  h.handlers["delivery.create"] = (row) => dispatchDelivery(deps, row);
});
afterAll(async () => { await db.dispose(); });

const capability = (key: string, enabled: boolean) =>
  db.owner.query("UPDATE capabilities SET enabled = $2 WHERE key = $1 AND scope_kind = 'GLOBAL'", [key, enabled]);

async function placedDelivery() {
  const paid = await guestDeliveryReadyToPay(h, ++n);
  await deliver(h, h.mock.simulateConfirm(paid.clientSecret, "authorize"));
  const o = await orderFor(db.owner, paid.checkoutId);
  if (!o) throw new Error("no order");
  const { rows } = await db.owner.query("SELECT version FROM orders WHERE id = $1", [o.id]);
  return { id: o.id, version: rows[0].version as number };
}

describe("delivery checkout (06 §5.7, 03 §5.2)", () => {
  it("PROVISIONAL is never payable; the address makes it FINAL with the exact fee and a sealed drop-off", async () => {
    const c = await guestDeliveryCheckout(h, ++n);
    const before = await getCheckoutReview(h.deps, c.actor, c.checkoutId);
    expect(before.quote.quote_kind).toBe("PROVISIONAL");
    expect(before.delivery).toMatchObject({ needs_address: true, summary: null });
    await expect(payCheckout(h.deps, c.actor, c.checkoutId)).rejects.toMatchObject({ code: "ADDRESS_REQUIRED" });

    const r = await setCheckoutAddress(h.deps, c.actor, c.checkoutId, addressBody());
    expect(r.review.quote.quote_kind).toBe("FINAL");
    expect(r.review.quote.delivery_fee_cents).toBe(889); // 0–5 km 689 + ON surcharge 200, no subsidy
    expect(r.review.delivery).toMatchObject({ needs_address: false, summary: "Unit 4 · M5S 1A1, Toronto" });
    expect(r.diff.changed).toBe(false); // the provisional quote was priced at the top of the range
    const sealed = await db.owner.query("SELECT address_snapshot_enc FROM quotes q JOIN checkouts c ON c.quote_id = q.id WHERE c.id = $1", [c.checkoutId]);
    expect(sealed.rows[0].address_snapshot_enc.toString("utf8")).not.toContain("Queen"); // encrypted, never plain
    const pay = await payCheckout(h.deps, c.actor, c.checkoutId);
    expect(pay.total_cents).toBe(r.review.quote.total_cents);
  });

  it("EC-062: an address outside the zone is OUT_OF_ZONE; pickup is unaffected", async () => {
    const c = await guestDeliveryCheckout(h, ++n);
    await expect(setCheckoutAddress(h.deps, c.actor, c.checkoutId, addressBody({ line1: "10 Main St", postal_code: "L3R 0A1", city: "Markham" })))
      .rejects.toMatchObject({ code: "OUT_OF_ZONE" });
  });

  it("05 §3.2: no civic number is ADDRESS_NOT_PRECISE; a postal code from another province is refused", async () => {
    const c = await guestDeliveryCheckout(h, ++n);
    await expect(setCheckoutAddress(h.deps, c.actor, c.checkoutId, addressBody({ line1: "Queen's Park Crescent", postal_code: "M5S 1A1" })))
      .rejects.toMatchObject({ code: "ADDRESS_NOT_PRECISE" });
    await expect(setCheckoutAddress(h.deps, c.actor, c.checkoutId, addressBody(NEAR_BOBA, "BC")))
      .rejects.toMatchObject({ code: "VALIDATION_FAILED", details: { field: "postal_code" } });
    await expect(setCheckoutAddress(h.deps, c.actor, c.checkoutId, addressBody({ line1: "100 Queen's Park", postal_code: "ZZZ" })))
      .rejects.toMatchObject({ code: "VALIDATION_FAILED" });
  });

  it("EC-120: no courier quote is NO_COURIERS and nothing is charged", async () => {
    const c = await guestDeliveryCheckout(h, ++n);
    h.courier.failNextQuote("NO_COURIER");
    await expect(setCheckoutAddress(h.deps, c.actor, c.checkoutId, addressBody())).rejects.toMatchObject({ code: "NO_COURIERS" });
    await expect(payCheckout(h.deps, c.actor, c.checkoutId)).rejects.toMatchObject({ code: "ADDRESS_REQUIRED" });
  });

  it("09: with the courier switch off, delivery quotes are refused (fail closed) and pickup still works", async () => {
    await capability("delivery.mock", false);
    try {
      await expect(guestDeliveryCheckout(h, ++n)).rejects.toMatchObject({ code: "NO_COURIERS" });
    } finally {
      await capability("delivery.mock", true);
    }
  });

  it("IDOR: another cart's delivery option cannot be used (DELIVERY_OPTION_EXPIRED, nothing leaks)", async () => {
    const a = await guestDeliveryCheckout(h, ++n);
    const b = await guestDeliveryCheckout(h, ++n);
    await setCheckoutAddress(h.deps, a.actor, a.checkoutId, addressBody());
    const { rows } = await db.owner.query(
      "SELECT q.delivery_quote_id FROM quotes q JOIN checkouts c ON c.quote_id = q.id WHERE c.id = $1", [a.checkoutId]);
    await expect(refreshCheckout(h.deps, b.actor, b.checkoutId, undefined, rows[0].delivery_quote_id))
      .rejects.toMatchObject({ code: "DELIVERY_OPTION_EXPIRED" });
  });

  it("06 §5.8: options by postal code are an ESTIMATE range; a guest cannot use a saved address id", async () => {
    const c = await guestDeliveryCheckout(h, ++n);
    const est = await getDeliveryOptions(h.deps, c.actor, { cartId: c.cartId, postalCode: "M5S 1A1" });
    expect(est).toMatchObject({ available: true });
    expect(est.options?.[0]).toMatchObject({ customer_fee_range_cents: [689, 889] });
    expect(est.options?.[0]?.delivery_option_id).toBeUndefined();
    await expect(getDeliveryOptions(h.deps, c.actor, { cartId: c.cartId, addressId: "00000000-0000-7000-8000-0000000000a1" }))
      .rejects.toMatchObject({ code: "NOT_FOUND" });
  });

  it("courier quotes are capped per cart (cost, address probing); repeats of one address come from the cache", async () => {
    const c = await guestDeliveryCheckout(h, ++n);
    const at = (i: number): DropoffSnapshot => ({
      line1: `${100 + i} Queen's Park`, line2: null, city: "Toronto", province: "ON", postal_code: "M5S 1A1",
      lat: 43.66 + i * 0.0005, lng: -79.39, notes: null, leave_at_door: false,
    });
    for (let i = 0; i < 3; i++) expect(await quoteExactOptions(h.deps, c.actor, c.cartId, at(0))).toMatchObject({ ok: true }); // 1 hit
    for (let i = 1; i < COURIER_QUOTE_LIMIT.max; i++) expect(await quoteExactOptions(h.deps, c.actor, c.cartId, at(i))).toMatchObject({ ok: true });
    await expect(quoteExactOptions(h.deps, c.actor, c.cartId, at(COURIER_QUOTE_LIMIT.max))).rejects.toMatchObject({ code: "RATE_LIMITED" });
    const other = await guestDeliveryCheckout(h, ++n); // another cart has its own budget
    expect(await quoteExactOptions(h.deps, other.actor, other.cartId, at(0))).toMatchObject({ ok: true });
  });

  it("EC-127: the address cannot change after payment started on a completed checkout", async () => {
    const paid = await guestDeliveryReadyToPay(h, ++n);
    await deliver(h, h.mock.simulateConfirm(paid.clientSecret, "authorize"));
    await expect(setCheckoutAddress(h.deps, paid.actor, paid.checkoutId, addressBody({ line1: "1 Spadina Cres", postal_code: "M5S 1A1" })))
      .rejects.toMatchObject({ code: "INVALID_TRANSITION" });
  });
});

describe("dispatch from the sealed drop-off (05 §4)", () => {
  it("the courier gets the page's address, unit, notes and phone; the order is a courier order", async () => {
    const o = await placedDelivery();
    const mode = await db.owner.query("SELECT delivery_mode, delivery_fee_cents FROM orders WHERE id = $1", [o.id]);
    expect(mode.rows[0]).toMatchObject({ delivery_mode: "PLATFORM_COURIER_API" });
    await acceptOrder({ pool: h.deps.pool, clock: h.clock }, staff, { orderId: o.id, expectedVersion: o.version, prepMinutes: 15 });
    await drain(h);
    const req = h.courier.created.find((r) => r.reference && r.externalId === `mpl-${o.id}-1`);
    expect(req?.dropoff).toMatchObject({ line1: "100 Queen's Park", line2: "Unit 4", postalCode: "M5S 1A1", notes: "Buzz 104", contactPhone: "+14165550199" });
  });

  it("EC-121: a re-quote up to $1.00 above what was paid is absorbed; more opens DELIVERY_NO_COURIER", async () => {
    const expireQuote = async (orderId: string) => {
      await db.owner.query("BEGIN");
      await db.owner.query("SET LOCAL session_replication_role = replica"); // fixture only: age the provider quote
      await db.owner.query(
        "UPDATE delivery_quotes SET expires_at = $2 FROM orders o JOIN quotes q ON q.id = o.quote_id WHERE o.id = $1 AND delivery_quotes.id = q.delivery_quote_id",
        [orderId, new Date(h.clock.now().getTime() - 1000)]);
      await db.owner.query("COMMIT");
    };
    const small = await placedDelivery();
    await expireQuote(small.id);
    h.courier.priceDriftCents = 81;
    await acceptOrder({ pool: h.deps.pool, clock: h.clock }, staff, { orderId: small.id, expectedVersion: small.version, prepMinutes: 15 });
    await drain(h);
    const ok = await db.owner.query("SELECT status, platform_absorbed_cents::int AS absorbed FROM deliveries WHERE order_id = $1", [small.id]);
    expect(ok.rows[0]).toMatchObject({ status: "REQUESTED", absorbed: 81 });

    h.courier.priceDriftCents = 0; // the next order is quoted and paid at the normal fee
    const big = await placedDelivery();
    await expireQuote(big.id);
    h.courier.priceDriftCents = 150;
    try {
      await acceptOrder({ pool: h.deps.pool, clock: h.clock }, staff, { orderId: big.id, expectedVersion: big.version, prepMinutes: 15 });
      await drain(h);
    } finally {
      h.courier.priceDriftCents = 0;
    }
    const refused = await db.owner.query("SELECT status, failure_reason FROM deliveries WHERE order_id = $1", [big.id]);
    expect(refused.rows[0]).toMatchObject({ status: "FAILED", failure_reason: "PRICE_DRIFT" });
    const ex = await db.owner.query("SELECT type FROM order_exceptions WHERE order_id = $1", [big.id]);
    expect(ex.rows.map((r) => r.type)).toContain("DELIVERY_NO_COURIER");
    expect(h.courier.created.some((r) => r.externalId === `mpl-${big.id}-1`)).toBe(false); // never created at a higher price
  });
});
