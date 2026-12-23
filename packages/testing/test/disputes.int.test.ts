// A customer's bank takes a charge back (04 §8, 08 §9, 09 §4): who hears about it, and when the staff case closes.
import { MemoryNotifier } from "@maple/adapters";
import { acceptOrder, closeClearedExceptions, sendMerchantNotification, type MerchantActor, type NotifyDeps } from "@maple/core";
import { seedProfile } from "@maple/db/seed";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createTestDb, type TestDb } from "../src/index.ts";
import { BOBA_ACCOUNT, deliver, drain, guestReadyToPay, harness, orderFor, type Harness } from "./paymentsFlow.fixture.ts";

const owner: MerchantActor = { userId: "00000000-0000-7000-8000-000000000003", merchantIds: ["00000000-0000-7000-8000-000000000100"], roleFor: () => "OWNER" };
let db: TestDb;
let h: Harness;
let n = 900;
/** The dispute emails, as their template and facts. */
const sent: { template: string; facts: Record<string, unknown> }[] = [];
beforeEach(() => { sent.length = 0; });
beforeAll(async () => {
  db = await createTestDb();
  await seedProfile(db.owner, "dev");
  const base = harness(db);
  const notify: NotifyDeps = {
    pool: base.sys.pool, clock: base.clock, logger: base.sys.logger, piiKey: base.deps.piiKey, tokenPepper: base.deps.tokenPepper, sender: new MemoryNotifier(), webOrigin: "https://www.maple.test",
    render: (_who, template, _locale, _channel, facts) => { if (template.startsWith("payment.")) sent.push({ template, facts }); return { subject: template, body: template }; },
  };
  h = { ...base, handlers: { ...base.handlers, "merchant.notify": (row) => sendMerchantNotification(notify, row) } };
});
afterAll(async () => { await db.dispose(); });

/** A charged order and its payment id at the provider. */
async function charged(): Promise<{ id: string; code: string; pi: string }> {
  const c = await guestReadyToPay(h, ++n);
  await deliver(h, h.mock.simulateConfirm(c.clientSecret, "authorize"));
  const id = (await orderFor(db.owner, c.checkoutId))?.id ?? "";
  const version = (await db.owner.query("SELECT version FROM orders WHERE id = $1", [id])).rows[0].version;
  await acceptOrder(h.deps, owner, { orderId: id, expectedVersion: version, prepMinutes: 20 });
  await drain(h);
  const r = (await db.owner.query("SELECT o.short_code, p.payment_intent_id FROM orders o JOIN payments p ON p.order_id = o.id WHERE o.id = $1", [id])).rows[0];
  return { id, code: r.short_code, pi: r.payment_intent_id };
}
const idOf = (e: { data: { object: { id: string } } }) => e.data.object.id;
const cases = async (orderId: string) => (await db.owner.query("SELECT status, resolution_code FROM order_exceptions WHERE order_id = $1 AND type = 'DISPUTE_OPENED' ORDER BY created_at", [orderId])).rows;

describe("a disputed charge", () => {
  it("04 §8: every owner gets one email with the amount and the last day to answer, however many events arrive", async () => {
    const o = await charged();
    const opened = h.mock.simulateDispute(o.pi, BOBA_ACCOUNT, new Date("2027-01-24T23:59:59Z"));
    await deliver(h, [opened, { ...opened, id: `${opened.id}_updated`, type: "charge.dispute.updated" }]);
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({ template: "payment.disputed", facts: { code: o.code, starts_at: "2027-01-24T23:59:59.000Z" } });
    const paid = (await db.owner.query("SELECT amount_captured_cents AS c FROM payments WHERE order_id = $1", [o.id])).rows[0].c;
    expect(sent[0]?.facts["amount_cents"]).toBe(String(paid));
    expect(await cases(o.id)).toEqual([{ status: "OPEN", resolution_code: null }]);
  });

  it("without a last day from the bank, the email names none", async () => {
    const o = await charged();
    await deliver(h, [h.mock.simulateDispute(o.pi, BOBA_ACCOUNT)]);
    expect(sent[0]?.template).toBe("payment.disputed_no_date");
    expect(sent[0]?.facts).not.toHaveProperty("starts_at");
  });

  it("ADM-010: the case closes itself once the bank sides with the restaurant", async () => {
    const o = await charged();
    const opened = h.mock.simulateDispute(o.pi, BOBA_ACCOUNT);
    await deliver(h, [opened]);
    await closeClearedExceptions(h.sys);
    expect((await cases(o.id))[0]?.status).toBe("OPEN");
    await deliver(h, [h.mock.simulateDisputeDecision(idOf(opened), "won")]);
    await closeClearedExceptions(h.sys);
    expect(await cases(o.id)).toEqual([{ status: "RESOLVED", resolution_code: "AUTO_CLEARED" }]);
  });

  it("a lost dispute waits for a person, and a case they closed is not opened again by later news", async () => {
    const o = await charged();
    const opened = h.mock.simulateDispute(o.pi, BOBA_ACCOUNT);
    await deliver(h, [opened]);
    const closed = h.mock.simulateDisputeDecision(idOf(opened), "lost");
    await deliver(h, [closed]);
    await closeClearedExceptions(h.sys);
    expect((await cases(o.id))[0]?.status).toBe("OPEN");
    await db.owner.query("UPDATE order_exceptions SET status = 'RESOLVED', resolution_code = 'OTHER', resolved_at = now(), resolved_by_kind = 'SYSTEM', version = version + 1 WHERE order_id = $1", [o.id]);
    await deliver(h, [{ ...closed, id: `${closed.id}_again` }]);
    expect(await cases(o.id)).toHaveLength(1);
  });
});
