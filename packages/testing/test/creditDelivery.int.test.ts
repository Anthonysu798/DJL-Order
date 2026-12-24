// Delivery orders: whose fee the restaurant's delivery subsidy belongs to when a dish is taken off (04 §3), and a credit on
// top of a courier fee (M11 §4.3).
import { acceptWithChanges, refreshCheckout } from "@maple/core";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { creditWorld, staff, STORE, type CreditWorld } from "./credits.fixture.ts";
import { addressBody, guestDeliveryCheckout, orderFor } from "./paymentsFlow.fixture.ts";
import { chooseWithoutCourier, dispatchDelivery, setCheckoutAddress, trackingToken, type DeliveryDeps } from "@maple/core";
import { memoryLogger } from "@maple/observability";

let w: CreditWorld;
beforeAll(async () => {
  w = await creditWorld();
  const delivery: DeliveryDeps = { pool: w.h.sys.pool, clock: w.h.clock, logger: memoryLogger(), piiKey: w.h.sys.piiKey, delivery: w.h.courier };
  w.h.handlers["delivery.create"] = (row) => dispatchDelivery(delivery, row);
});
afterAll(async () => { await w.db.dispose(); });
afterEach(async () => { await w.check(); });

let n = 0;
/** 4 teas ($25.00) brought by our courier account; the person has a credit if they are given. */
async function delivered(userId: string | null) {
  const c = await guestDeliveryCheckout(w.h, ++n);
  await w.db.owner.query("UPDATE cart_items SET quantity = 4 WHERE cart_id = $1", [c.cartId]);
  if (userId) await w.db.owner.query("UPDATE carts SET user_id = $2 WHERE id = $1", [c.cartId, userId]);
  await refreshCheckout(w.h.deps, c.actor, c.checkoutId);
  await setCheckoutAddress(w.h.deps, c.actor, c.checkoutId, addressBody());
  await w.card(await w.pay({ ...c, page: c.actor, quoteId: "", quoteHash: "", total: 0, credit: 0 }));
  const o = await orderFor(w.db.owner, c.checkoutId);
  if (!o) throw new Error("no order");
  return { id: o.id, cartId: c.cartId };
}
const money = (id: string) => w.one<{ captured: number; fee: number; delivery: number; credit: number; owed: number | null }>(
  `SELECT p.amount_captured_cents::int AS captured, p.application_fee_cents::int AS fee, o.delivery_fee_cents::int AS delivery, o.credit_cents AS credit, c.owed_cents AS owed
   FROM orders o JOIN payments p ON p.order_id = o.id LEFT JOIN order_credits c ON c.order_id = o.id WHERE o.id = $1`, [id]);

describe("delivery", () => {
  it("a restaurant that pays part of the delivery: taking a dish off leaves our fee, with that part and its tax, as it was", async () => {
    await w.db.owner.query("UPDATE stores SET delivery_subsidy_cents = 200, version = version + 1 WHERE id = $1", [STORE]);
    try {
      const o = await delivered(null);
      const before = await money(o.id);
      expect(before).toMatchObject({ delivery: 689, fee: 113 + 689 + 90 + 200 + 26 }); // $1.13 + courier fee + HST + subsidy + HST
      const { id } = await w.one<{ id: string }>("SELECT id FROM order_items WHERE order_id = $1", [o.id]);
      await acceptWithChanges(w.board, staff, { orderId: o.id, expectedVersion: await w.version(o.id), prepMinutes: 15, removals: [{ orderItemId: id, quantity: 1 }] });
      await w.settle();
      expect(await money(o.id)).toMatchObject({ fee: before.fee, captured: 1875 + 244 + 113 + 689 + 90 });
    } finally { await w.db.owner.query("UPDATE stores SET delivery_subsidy_cents = 0, version = version + 1 WHERE id = $1", [STORE]); }
  });

  it("a credit is covered by our fee on a delivery, so nothing is owed; collected instead gives back only the card's part", async () => {
    const mei = await w.person({ credit: 500 });
    const o = await delivered(mei);
    w.h.courier.failNext("REJECT");
    await w.accept(o.id);
    const full = 2500 + 325 + 113 + 889 + 116;
    expect(await money(o.id)).toEqual({ captured: full - 500, fee: 113 + 889 + 116 - 500, delivery: 889, credit: 500, owed: 0 });
    await chooseWithoutCourier(w.h.deps, o.id, { token: trackingToken(w.h.deps.tokenPepper, o.id, o.cartId), sessionUserId: null }, "PICKUP");
    await w.settle();
    const cash = Math.floor(((889 + 116) * (full - 500)) / full);
    expect(await w.one("SELECT amount_cents::int AS amount, refund_application_fee_cents::int AS fee, platform_credit_cents::int AS more, status FROM refunds WHERE order_id = $1", [o.id]))
      .toEqual({ amount: cash, fee: 618, more: cash - 618, status: "SUCCEEDED" });
    expect(await w.balance(mei)).toEqual([0, 0]);
  });
});
