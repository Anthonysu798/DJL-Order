// What reaches people while an order runs: the phone call for an order nobody takes (08 §4.4), the courier company's own page on the
// customer's order page (05 §9), and the reminders before the bank's last day in a dispute (04 §8).
import { MemoryNotifier } from "@maple/adapters";
import { acceptOrder, callAboutOrder, dispatchDelivery, getOrderStatus, remindDisputes, sendMerchantNotification, trackingToken, trackOrder, updateStoreSettings, type MerchantActor, type NotifyDeps } from "@maple/core";
import { seedProfile } from "@maple/db/seed";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createTestDb, type TestDb } from "../src/index.ts";
import { BOBA_ACCOUNT, deliver, drain, guestDeliveryReadyToPay, guestReadyToPay, harness, orderFor, seedIds, type Harness } from "./paymentsFlow.fixture.ts";

const owner: MerchantActor = { userId: "00000000-0000-7000-8000-000000000003", merchantIds: ["00000000-0000-7000-8000-000000000100"], roleFor: () => "OWNER" };
let db: TestDb;
let h: Harness;
let phone: MemoryNotifier;
let notify: NotifyDeps;
const mails: string[] = [];
let n = 700;

beforeAll(async () => {
  db = await createTestDb();
  await seedProfile(db.owner, "dev");
  const base = harness(db);
  notify = {
    pool: base.sys.pool, clock: base.clock, logger: base.sys.logger, piiKey: base.deps.piiKey, tokenPepper: base.deps.tokenPepper, sender: new MemoryNotifier(), webOrigin: "https://www.maple.test",
    render: (_who, template, _locale, _channel, facts) => { mails.push(`${template} ${facts["starts_at"] ?? ""}`.trim()); return { subject: template, body: template }; },
  };
  h = { ...base, handlers: { ...base.handlers, "merchant.notify": (row) => sendMerchantNotification(notify, row), "delivery.create": (row) => dispatchDelivery({ ...base.sys, delivery: base.courier }, row),
    "order.call_store": (row) => callAboutOrder({ ...notify, sender: phone }, row) } };
  await db.owner.query("UPDATE stores SET phone_verified_at = now(), voice_escalation_enabled = true, version = version + 1 WHERE id = $1", [seedIds.bobaLab]);
  await db.owner.query("INSERT INTO capabilities (id, key, scope_kind, scope_value, enabled, reason, changed_by) VALUES (gen_random_uuid(), 'notifications.voice_calls', 'GLOBAL', '*', true, 'test', $1) ON CONFLICT (key, scope_kind, scope_value) DO UPDATE SET enabled = true", [owner.userId]);
});
beforeEach(async () => {
  phone = new MemoryNotifier(["VOICE"]);
  mails.length = 0;
  // Three orders nobody took pause a store (08 §3); these tests leave some on purpose.
  await db.owner.query("UPDATE stores SET status = 'LIVE', pause_reason = NULL, paused_until = NULL, version = version + 1 WHERE id = $1 AND status = 'PAUSED'", [seedIds.bobaLab]);
});
afterAll(async () => { await db.dispose(); });

async function placed(): Promise<{ id: string; pi: string }> {
  const c = await guestReadyToPay(h, ++n);
  await deliver(h, h.mock.simulateConfirm(c.clientSecret, "authorize"));
  const id = (await orderFor(db.owner, c.checkoutId))?.id ?? "";
  return { id, pi: (await db.owner.query("SELECT payment_intent_id AS pi FROM payments WHERE order_id = $1", [id])).rows[0].pi };
}
const accept = async (id: string) => {
  const version = (await db.owner.query("SELECT version FROM orders WHERE id = $1", [id])).rows[0].version;
  await acceptOrder(h.deps, owner, { orderId: id, expectedVersion: version, prepMinutes: 20 });
};
const afterMs = async (ms: number) => { h.clock.advance(ms); await drain(h); };

describe("an order nobody takes", () => {
  it("rings the restaurant once, after a minute and a half, on its checked number", async () => {
    await placed();
    await afterMs(80_000);
    expect(phone.sent).toHaveLength(0);
    await afterMs(15_000);
    expect(phone.sent).toHaveLength(1);
    expect(phone.sent[0]).toMatchObject({ channel: "VOICE", to: (await db.owner.query("SELECT phone_e164 AS p FROM stores WHERE id = $1", [seedIds.bobaLab])).rows[0].p });
    await afterMs(20_000);
    expect(phone.sent).toHaveLength(1);
  });

  it("stays quiet once somebody took it, when the restaurant or DJL Order switched calls off, and for a number nobody checked", async () => {
    const taken = await placed();
    await accept(taken.id);
    await afterMs(100_000);
    const setting = async (on: boolean) => {
      const version = (await db.owner.query("SELECT version FROM stores WHERE id = $1", [seedIds.bobaLab])).rows[0].version;
      expect((await updateStoreSettings(h.deps, owner, seedIds.bobaLab, { expected_version: version, voice_escalation_enabled: on })).voice_escalation_enabled).toBe(on);
    };
    const quietWhile = async (off: () => Promise<unknown>, on: () => Promise<unknown>) => { await off(); await placed(); await afterMs(100_000); await on(); };
    await quietWhile(() => setting(false), () => setting(true));
    const sql = (text: string) => () => db.owner.query(text);
    await quietWhile(sql("UPDATE capabilities SET enabled = false WHERE key = 'notifications.voice_calls'"), sql("UPDATE capabilities SET enabled = true WHERE key = 'notifications.voice_calls'"));
    await quietWhile(sql("UPDATE stores SET phone_verified_at = NULL, version = version + 1"), sql("UPDATE stores SET phone_verified_at = now(), version = version + 1"));
    expect(phone.sent).toHaveLength(0);
  });
});

describe("the courier's own page", () => {
  it("is linked while a courier is on the job, for the customer's page only", async () => {
    const c = await guestDeliveryReadyToPay(h, ++n);
    await deliver(h, h.mock.simulateConfirm(c.clientSecret, "authorize"));
    const id = (await orderFor(db.owner, c.checkoutId))?.id ?? "";
    await accept(id);
    for (let i = 0; i < 4; i++) await drain(h);
    const link = "https://www.ubereats.com/orders/62105936";
    const proof = { token: trackingToken(h.deps.tokenPepper, id, c.cartId), sessionUserId: null };
    const at = async (status: string) => {
      await db.owner.query("UPDATE deliveries SET status = $2, tracking_url = $3, version = version + 1 WHERE order_id = $1", [id, status, link]);
      return (await trackOrder(h.deps, id, proof)).courier_url;
    };
    expect(await at("ASSIGNED")).toBe(link);
    expect(await at("PICKED_UP")).toBe(link);
    expect(JSON.stringify(await getOrderStatus(h.deps, c.actor, { cartId: c.cartId }))).not.toContain("ubereats"); // what an assistant gets
    expect(await at("DELIVERED")).toBeUndefined();
  });
});

describe("before the bank's last day", () => {
  it("04 §8: the owners hear three days and one day before, once each, and nothing after an answer", async () => {
    const o = await placed();
    await accept(o.id);
    await drain(h);
    const due = new Date(h.clock.now().getTime() + 10 * 86_400_000);
    await deliver(h, [h.mock.simulateDispute(o.pi, BOBA_ACCOUNT, due)]);
    const day = async (daysBefore: number) => { h.clock.set(new Date(due.getTime() - daysBefore * 86_400_000).toISOString()); mails.length = 0; await remindDisputes(h.sys); await remindDisputes(h.sys); await drain(h); return mails.filter((m) => m.startsWith("payment.dispute_due")); };
    expect(await day(4)).toEqual([]);
    expect(await day(2.9)).toEqual([`payment.dispute_due ${due.toISOString()}`]);
    expect(await day(2)).toEqual([]);
    await db.owner.query("UPDATE disputes SET status = 'under_review'");
    expect(await day(0.9)).toEqual([]);
    await db.owner.query("UPDATE disputes SET status = 'needs_response'");
    expect(await day(0.8)).toHaveLength(1);
    expect(await day(-1)).toEqual([]);
  });
});
