// M7 security review fixes (DECISIONS-LOG 2026-12-21): address book writes need the owner's own session (M-1), /pay
// re-checks the courier switch (M-2), address attempts are bounded before any geocode (L-1), an edited note is a new
// courier quote (L-2), the geocoder's postal code must agree with the typed one (L-3), dispatch fails closed (L-4).
import { acceptOrder, ADDRESS_ATTEMPT_LIMIT, dispatchDelivery, payCheckout, setCheckoutAddress, type CommerceDeps, type DeliveryDeps, type MerchantActor } from "@maple/core";
import { seedProfile } from "@maple/db/seed";
import { memoryLogger } from "@maple/observability";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createTestDb, type TestDb } from "../src/index.ts";
import { addressBody, deliver, drain, guestDeliveryCheckout, guestDeliveryReadyToPay, harness, NEAR_BOBA, orderFor, seedIds, type Harness } from "./paymentsFlow.fixture.ts";

const OWNER_USER = "00000000-0000-7000-8000-000000000004"; // a seeded user, used here as the cart's customer
const staff: MerchantActor = {
  userId: OWNER_USER, merchantIds: ["00000000-0000-7000-8000-000000000100"], roleFor: (id) => (id === seedIds.bobaLab ? "STAFF" : null),
};

let db: TestDb;
let h: Harness;
let n = 1900;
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
const savedCount = async () => Number((await db.owner.query("SELECT count(*) FROM addresses WHERE user_id = $1", [OWNER_USER])).rows[0].count);
const deliveryQuoteOf = async (checkoutId: string) => (await db.owner.query(
  "SELECT q.delivery_quote_id FROM quotes q JOIN checkouts c ON c.quote_id = q.id WHERE c.id = $1", [checkoutId])).rows[0].delivery_quote_id as string;

describe("address step hardening", () => {
  it("M-1: the checkout cookie alone never writes to the cart owner's address book; the owner's own session can", async () => {
    const c = await guestDeliveryCheckout(h, ++n);
    await db.owner.query("UPDATE carts SET user_id = $2 WHERE id = $1", [c.cartId, OWNER_USER]); // a linked (signed-in) cart
    const before = await savedCount();
    const body = { ...addressBody(), save: true };
    await setCheckoutAddress(h.deps, c.actor, c.checkoutId, body); // link holder, no session
    await setCheckoutAddress(h.deps, c.actor, c.checkoutId, body, "00000000-0000-7000-8000-0000000000ff"); // someone else's session
    expect(await savedCount()).toBe(before);
    await setCheckoutAddress(h.deps, c.actor, c.checkoutId, body, OWNER_USER);
    expect(await savedCount()).toBe(before + 1);
  });

  it("L-2: the same street with new drop-off notes is a new courier quote, so the courier never gets stale notes", async () => {
    const c = await guestDeliveryCheckout(h, ++n);
    await setCheckoutAddress(h.deps, c.actor, c.checkoutId, addressBody());
    const first = await deliveryQuoteOf(c.checkoutId);
    await setCheckoutAddress(h.deps, c.actor, c.checkoutId, addressBody({ ...NEAR_BOBA, notes: "Buzz 207", leave_at_door: true }));
    expect(await deliveryQuoteOf(c.checkoutId)).not.toBe(first);
  });

  it("L-3: a geocoder answer in another FSA or province is refused as ADDRESS_NOT_FOUND (no cross-border slip)", async () => {
    const f = h.deps.fulfillment;
    const real = f?.geocodeAddress;
    if (!f || !real) throw new Error("harness has a geocoder");
    const snapped: CommerceDeps = {
      ...h.deps,
      fulfillment: { ...f, geocodeAddress: async (q) => { const g = await real(q); return g && { ...g, postalCode: "J8X 1A1" }; } },
    };
    const c = await guestDeliveryCheckout(h, ++n);
    await expect(setCheckoutAddress(snapped, c.actor, c.checkoutId, addressBody())).rejects.toMatchObject({ code: "ADDRESS_NOT_FOUND" });
  });

  it("L-1: address attempts are bounded per checkout, out-of-zone answers included", async () => {
    const c = await guestDeliveryCheckout(h, ++n);
    const far = addressBody({ line1: "10 Main St", postal_code: "L3R 0A1", city: "Markham" });
    for (let i = 0; i < ADDRESS_ATTEMPT_LIMIT.max; i++) {
      await expect(setCheckoutAddress(h.deps, c.actor, c.checkoutId, far)).rejects.toMatchObject({ code: "OUT_OF_ZONE" });
    }
    await expect(setCheckoutAddress(h.deps, c.actor, c.checkoutId, addressBody())).rejects.toMatchObject({ code: "RATE_LIMITED" });
  });
});

describe("fail closed after the quote", () => {
  it("M-2 / EC-128: a FINAL delivery quote cannot be paid once the courier switch is off; nothing is charged", async () => {
    const c = await guestDeliveryCheckout(h, ++n);
    await setCheckoutAddress(h.deps, c.actor, c.checkoutId, addressBody());
    await capability("delivery.mock", false);
    try {
      await expect(payCheckout(h.deps, c.actor, c.checkoutId)).rejects.toMatchObject({ code: "NO_COURIERS" });
    } finally {
      await capability("delivery.mock", true);
    }
    const ck = await db.owner.query("SELECT status, stripe_payment_intent_id FROM checkouts WHERE id = $1", [c.checkoutId]);
    expect(ck.rows[0]).toMatchObject({ status: "OPEN", stripe_payment_intent_id: null }); // refused before any payment session
  });

  it("L-4: a provider switched off after payment gets no courier call; ops get DELIVERY_NO_COURIER", async () => {
    const paid = await guestDeliveryReadyToPay(h, ++n);
    await deliver(h, h.mock.simulateConfirm(paid.clientSecret, "authorize"));
    const o = await orderFor(db.owner, paid.checkoutId);
    if (!o) throw new Error("no order");
    const { rows } = await db.owner.query("SELECT version FROM orders WHERE id = $1", [o.id]);
    await capability("delivery.mock", false);
    try {
      await acceptOrder({ pool: h.deps.pool, clock: h.clock }, staff, { orderId: o.id, expectedVersion: rows[0].version, prepMinutes: 15 });
      await drain(h);
    } finally {
      await capability("delivery.mock", true);
    }
    const d = await db.owner.query("SELECT status, failure_reason FROM deliveries WHERE order_id = $1", [o.id]);
    expect(d.rows[0]).toMatchObject({ status: "FAILED", failure_reason: "PROVIDER_OFF" });
    const ex = await db.owner.query("SELECT type FROM order_exceptions WHERE order_id = $1", [o.id]);
    expect(ex.rows.map((r) => r.type)).toContain("DELIVERY_NO_COURIER");
    expect(h.courier.created.some((r) => r.externalId === `mpl-${o.id}-1`)).toBe(false);
  });
});
