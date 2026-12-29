// What people keep and what we forget: the receipt by email with the terms in full, the restaurant's alerts when texts are off, and
// personal details that go when their time is up (04 §3.1, MRC-013, 01 §7, PRIV-005).
import { MemoryNotifier } from "@maple/adapters";
import { receiptText, renderNotification, signed, withFooter } from "@maple/app-worker/testkit";
import { enqueueEffect, eraseAccounts, forgetOldData, inSystemTx, openDropoff, requestDeletion, sendFarewell, sendMerchantNotification, sendReceipt, type NotifyDeps } from "@maple/core";
import { seedProfile } from "@maple/db/seed";
import { memoryLogger } from "@maple/observability";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createTestDb, type TestDb } from "../src/index.ts";
import { deliver, drain, guestDeliveryReadyToPay, guestReadyToPay, harness, orderFor, type Harness, type PaidCheckout } from "./paymentsFlow.fixture.ts";

const DAY = 86_400_000;
const COMPANY = { legalName: "Example Holdings Inc.", address: "1 Test Street, Toronto, ON M5V 1A1", email: "help@djl.test" };
let db: TestDb;
let h: Harness;
let mail: MemoryNotifier;
let n = 3300;

beforeAll(async () => {
  db = await createTestDb();
  await seedProfile(db.owner, "dev");
  h = harness(db);
  mail = new MemoryNotifier();
  const emailOnly = { supports: (c: string) => c === "EMAIL", send: (m: never) => mail.send(m) } as unknown as NotifyDeps["sender"];
  const notify: NotifyDeps = {
    pool: h.sys.pool, clock: h.clock, logger: memoryLogger(), piiKey: h.deps.piiKey, tokenPepper: h.deps.tokenPepper, sender: emailOnly, webOrigin: "https://www.maple.test",
    render: signed(renderNotification, COMPANY), renderReceipt: withFooter(receiptText(COMPANY.email), COMPANY),
  };
  Object.assign(h.handlers, { "customer.receipt": (row: never) => sendReceipt(notify, row), "merchant.notify": (row: never) => sendMerchantNotification(notify, row), "account.farewell": (row: never) => sendFarewell(notify, row) });
});
afterAll(async () => { await db.dispose(); });

async function captured(c: PaidCheckout, held = false): Promise<string> {
  if (!held) await deliver(h, h.mock.simulateConfirm(c.clientSecret, "authorize"));
  const o = await orderFor(db.owner, c.checkoutId);
  if (!o) throw new Error("no order");
  await inSystemTx(h.sys.pool, async (tx) => {
    await tx.query("UPDATE orders SET fulfillment_status = 'ACCEPTED', accepted_at = $2, version = version + 1 WHERE id = $1", [o.id, h.clock.now()]);
    await tx.query("UPDATE payments SET status = 'CAPTURE_PENDING', version = version + 1 WHERE order_id = $1", [o.id]);
    await enqueueEffect(tx, { topic: "payment.capture", aggregateId: o.id, effectKey: `capture:${o.id}`, payload: { order_id: o.id }, availableAt: h.clock.now() });
  });
  await drain(h);
  return o.id;
}
const to = (address: string) => mail.sent.filter((m) => m.to === address);

describe("the customer's copy", () => {
  it("comes once the card is charged: items, every amount, the seller, the terms in full and who we are", async () => {
    const c = await guestReadyToPay(h, ++n);
    await deliver(h, h.mock.simulateConfirm(c.clientSecret, "authorize"));
    expect(to(`guest${n}@example.test`).filter((m) => m.subject?.includes("receipt"))).toEqual([]); // not while the money is only held
    const id = await captured(c, true);
    const [m, ...more] = to(`guest${n}@example.test`).filter((x) => x.subject?.startsWith("Your receipt"));
    expect(more).toEqual([]);
    const total = (c.totalCents / 100).toFixed(2);
    for (const part of ["Hi Wei", "2 × Classic Milk Tea", `Total: $${total}`, "HST", "Service fee: $1.00", "Sold by", "The terms you agreed to", "Who you buy from", "Ontario law applies",
      "Before the restaurant accepts", COMPANY.legalName, COMPANY.address, `/o/${id}#t=`]) expect(m?.body, part).toContain(part);
    expect(m?.body).not.toMatch(/undefined|notify\.|legal\.|track\./);
    expect(m?.body).not.toContain(`guest${n}@`);
  });

  it("also when Stripe's message about the charge is here before the answer to our own request, and only once", async () => {
    const c = await guestReadyToPay(h, ++n);
    const events = h.mock.simulateConfirm(c.clientSecret, "authorize");
    await deliver(h, events);
    const id = (await orderFor(db.owner, c.checkoutId))?.id ?? "";
    const p = (await db.owner.query("SELECT payment_intent_id AS pi, stripe_account_id AS account FROM payments WHERE order_id = $1", [id])).rows[0];
    await inSystemTx(h.sys.pool, async (tx) => {
      await tx.query("UPDATE orders SET fulfillment_status = 'ACCEPTED', accepted_at = $2, version = version + 1 WHERE id = $1", [id, h.clock.now()]);
      await tx.query("UPDATE payments SET status = 'CAPTURE_PENDING', version = version + 1 WHERE order_id = $1", [id]);
    });
    await h.mock.capture({ paymentIntentId: p.pi, accountId: p.account }, `capture:${id}`); // Stripe charged; its answer to us got lost
    const [first] = events;
    if (!first) throw new Error("no event");
    await deliver(h, [{ ...first, id: `${first.id}_captured`, type: "payment_intent.succeeded", data: { object: { id: p.pi, object: "payment_intent" } } } as unknown as typeof first]);
    expect((await db.owner.query("SELECT status FROM payments WHERE order_id = $1", [id])).rows).toEqual([{ status: "CAPTURED" }]);
    await inSystemTx(h.sys.pool, (tx) => enqueueEffect(tx, { topic: "payment.capture", aggregateId: id, effectKey: `capture:${id}`, payload: { order_id: id }, availableAt: h.clock.now() }));
    for (let i = 0; i < 2; i++) await drain(h); // our own request is tried again
    expect(to(`guest${n}@example.test`).filter((x) => x.subject?.startsWith("Your receipt"))).toHaveLength(1);
  });
});

describe("a restaurant without texts", () => {
  it("MRC-013: the owner gets the same alert by email, never silence", async () => {
    for (const template of ["order.unwatched", "order.missed", "store.no_device", "store.auto_paused_missed_orders"]) {
      const before = to("owner@chatime.test").length;
      const order = (await db.owner.query("SELECT id, store_id FROM orders LIMIT 1")).rows[0];
      await inSystemTx(h.sys.pool, (tx) => enqueueEffect(tx, { topic: "merchant.notify", aggregateId: order.id, effectKey: `test:${template}`, availableAt: h.clock.now(),
        payload: template.startsWith("order.") ? { order_id: order.id, template, channel: "SMS" } : { store_id: order.store_id, template, channel: "SMS" } } as never));
      await drain(h);
      const now = to("owner@chatime.test");
      expect(now.length, template).toBe(before + 1);
      expect(now.at(-1)?.subject).toContain("needs your attention");
      expect(now.at(-1)?.body).toContain("DJL Order:");
    }
  });
});

describe("what we forget (01 §7)", () => {
  const sealed = async (orderId: string) => (await db.owner.query("SELECT q.address_snapshot_enc AS a, q.address_masked_at AS at, q.hash FROM orders o JOIN quotes q ON q.id = o.quote_id WHERE o.id = $1", [orderId])).rows[0];
  const forget = () => forgetOldData({ ...h.sys, piiKey: h.deps.piiKey });

  it("a delivery address becomes its city and postal code after 90 days, and nothing else about the price changes", async () => {
    const orderId = await captured(await guestDeliveryReadyToPay(h, ++n));
    const before = await sealed(orderId);
    expect(openDropoff(h.deps.piiKey, before.a).line1).toBe("100 Queen's Park");
    h.clock.advance(91 * DAY);
    await forget();
    expect(openDropoff(h.deps.piiKey, (await sealed(orderId)).a).line1).toBe("100 Queen's Park"); // the order isn't over yet
    await db.owner.query("UPDATE orders SET fulfillment_status = 'COMPLETED', completed_at = $2, version = version + 1 WHERE id = $1", [orderId, h.clock.now()]);
    expect((await forget()).failed).toBe(0);
    const after = await sealed(orderId);
    expect(openDropoff(h.deps.piiKey, after.a)).toMatchObject({ line1: "—", line2: null, notes: null, city: "Toronto", postal_code: "M5S 1A1", lat: 43.7, lng: -79.4 });
    expect(after.hash).toEqual(before.hash);
    expect((await db.owner.query("SELECT count(*)::int AS n FROM delivery_quotes WHERE address_snapshot_enc IS NOT NULL OR address_hash IS NOT NULL")).rows[0].n).toBe(0);
    await expect(db.owner.query("UPDATE quotes SET total_cents = 1 WHERE address_masked_at IS NOT NULL")).rejects.toThrow(/append-only/);
    await expect(db.owner.query("UPDATE quotes SET address_masked_at = now(), total_cents = 1 WHERE address_masked_at IS NULL")).rejects.toThrow(/append-only/);
  });

  it("PRIV-005: an account that ordered a delivery can be deleted", async () => {
    const orderId = await captured(await guestDeliveryReadyToPay(h, ++n));
    await db.owner.query("UPDATE orders SET fulfillment_status = 'COMPLETED', completed_at = $2, version = version + 1 WHERE id = $1", [orderId, h.clock.now()]);
    const userId = (await db.owner.query("SELECT user_id FROM orders WHERE id = $1", [orderId])).rows[0].user_id as string;
    await requestDeletion(h.deps, userId, h.clock.now());
    h.clock.advance(8 * DAY);
    const deps = { ...h.sys, requireMfa: true, env: "ci", piiKey: h.deps.piiKey };
    await eraseAccounts(deps as never);
    await drain(h);
    h.clock.advance(61 * 60_000);
    const log = memoryLogger();
    expect(await eraseAccounts({ ...deps, logger: log } as never), JSON.stringify(log.lines ?? log)).toMatchObject({ failed: 0 });
    expect((await db.owner.query("SELECT status FROM users WHERE id = $1", [userId])).rows[0].status).toBe("DELETED");
    expect((await sealed(orderId)).a).toBeNull(); // not left to the 90 days
  });

  it.each(["EXPIRED", "ABANDONED"])("a guest's cart that never became an order is gone after a week (%s)", async (status) => {
    const add = (days: number) => db.owner.query("INSERT INTO carts (id, store_id, menu_version_id, guest_token_hash, channel, status, revision, expires_at, created_at, updated_at, notes_for_kitchen) SELECT gen_random_uuid(), id, active_menu_version_id, decode(md5(random()::text), 'hex'), 'WEB', $2, 1, $1, $1, $1, 'ring twice' FROM stores WHERE slug = 'boba-lab-king' RETURNING id", [new Date(h.clock.now().getTime() - days * DAY), status]);
    const [old, fresh] = [(await add(8)).rows[0].id, (await add(6)).rows[0].id];
    await forget();
    expect((await db.owner.query("SELECT id FROM carts WHERE id = ANY ($1)", [[old, fresh]])).rows).toEqual([{ id: fresh }]);
  });
});
