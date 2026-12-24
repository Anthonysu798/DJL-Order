// Payouts as Stripe reports them (04 §11, EC-263): events only say "look", so any order ends in the same row; a failed one
// tells the owner with Stripe's own page; no bank detail is ever kept.
import { isPayoutEvent, listPayouts, processPaymentEvent, processPayoutEvent, recheckPayouts, sendMerchantNotification, type NotifyDeps } from "@maple/core";
import { MemoryNotifier } from "@maple/adapters";
import { seedProfile } from "@maple/db/seed";
import { memoryLogger } from "@maple/observability";
import { afterAll, beforeAll, expect, it } from "vitest";
import { createTestDb, type TestDb } from "../src/index.ts";
import { BOBA_ACCOUNT, deliver, drain, harness, seedIds, type Harness } from "./paymentsFlow.fixture.ts";
import { owner } from "./posLink.fixture.ts";

const me = owner("00000000-0000-7000-8000-000000000003", "00000000-0000-7000-8000-000000000100", [seedIds.bobaLab]);
let db: TestDb;
let h: Harness;
let sender: MemoryNotifier;
beforeAll(async () => {
  db = await createTestDb();
  await seedProfile(db.owner, "dev");
  h = harness(db);
  h.handlers["webhook.process"] = (row) => (isPayoutEvent(row) ? processPayoutEvent(h.sys, row) : processPaymentEvent(h.sys, row));
  sender = new MemoryNotifier();
  const notify: NotifyDeps = {
    pool: h.sys.pool, clock: h.clock, logger: memoryLogger(), piiKey: h.deps.piiKey, tokenPepper: h.deps.tokenPepper, sender, webOrigin: "https://www.maple.test",
    render: (_who, template, _locale, channel, v) => (channel === "EMAIL" ? { subject: template, body: `${template} ${v["amount_cents"]} ${v["stripe_url"]}` } : null),
  };
  h.handlers["merchant.notify"] = (row) => sendMerchantNotification(notify, row);
});
afterAll(async () => { await db.dispose(); });

const rows = async (ref: string) => (await db.owner.query("SELECT amount_cents::int AS amount, status, arrival_on::text, failure_code FROM merchant_payouts WHERE payout_ref = $1", [ref])).rows;
const mails = (template: string) => sender.sent.filter((m) => m.body.startsWith(`${template} `));
const list = () => listPayouts({ pool: h.deps.pool, clock: h.clock, env: "ci" }, me, seedIds.bobaLab);
const payout = (id: string, status: "pending" | "in_transit" | "paid" | "failed" | "canceled", more: object = {}) => h.mock.simulatePayout(BOBA_ACCOUNT, { id, status, ...more });

it("before the first one the page says it takes a while; then the next arrival shows", async () => {
  expect(await list()).toEqual({ payouts: [], next: null, first_pending: true });
  await deliver(h, [payout("po_1", "pending", { amountCents: 48_210 })]);
  expect(await list()).toMatchObject({ next: { amount_cents: 48_210, status: "pending", arrival_on: "2027-01-17" }, first_pending: true });
});

it("events in the wrong order end in the newest state, and the first one that arrives is told once", async () => {
  const onItsWay = payout("po_1", "in_transit");
  const paid = payout("po_1", "paid");
  await deliver(h, [paid, onItsWay]);
  expect(await rows("po_1")).toEqual([{ amount: 48_210, status: "paid", arrival_on: "2027-01-17", failure_code: null }]);
  await drain(h);
  expect(mails("payout.first_paid").map((m) => m.body)).toEqual(["payout.first_paid 48210 https://dashboard.stripe.com/test/payouts"]);
  await deliver(h, [payout("po_2", "paid")]);
  await drain(h);
  expect(mails("payout.first_paid")).toHaveLength(1);
  expect(await list()).toMatchObject({ next: null, first_pending: false });
});

it("a late write of an older read never moves a payout back", async () => {
  const event = payout("po_1", "paid");
  const read = h.mock.retrievePayout.bind(h.mock);
  h.mock.retrievePayout = async (id, account) => ({ ...await read(id, account), status: "in_transit" });
  await deliver(h, [{ ...event, id: "evt_late" }]);
  h.mock.retrievePayout = read;
  expect((await rows("po_1"))[0]?.status).toBe("paid");
});

it("EC-263: paid, then refused by the bank days later: the owner gets one email with Stripe's page and nothing about the bank", async () => {
  await deliver(h, [payout("po_1", "failed", { failureCode: "account_closed" })]);
  await deliver(h, [{ ...payout("po_1", "failed"), id: "evt_again" }]);
  await drain(h);
  expect(await rows("po_1")).toMatchObject([{ status: "failed", failure_code: "account_closed" }]);
  const sent = mails("payout.failed");
  expect(sent).toHaveLength(1);
  expect(sent[0]?.to).toBe("owner@chatime.test");
  expect(JSON.stringify((await db.owner.query("SELECT payload FROM outbox WHERE payload->>'template' LIKE 'payout.%'")).rows)).not.toMatch(/account_closed|48210/);
});

it("money Stripe takes back: negative, never 'the next payout', and its failure reads differently", async () => {
  await deliver(h, [payout("po_neg", "pending", { amountCents: -1_500 })]);
  expect((await list()).next).toBeNull();
  await deliver(h, [payout("po_neg", "failed")]);
  await drain(h);
  expect(mails("payout.debit_failed").map((m) => m.body)).toEqual(["payout.debit_failed 1500 https://dashboard.stripe.com/test/payouts"]);
});

it("an account that isn't ours, and another currency, are left alone", async () => {
  await deliver(h, [h.mock.simulatePayout("acct_mock_stranger", { id: "po_x", status: "paid" }), payout("po_usd", "paid", { currency: "usd" })]);
  expect([...await rows("po_x"), ...await rows("po_usd")]).toEqual([]);
});

it("a lost event is caught by the daily check", async () => {
  await deliver(h, [payout("po_3", "pending", { arrivalOn: "2027-01-16" })]);
  payout("po_3", "paid"); // Stripe moved on; its event never came
  expect((await recheckPayouts(h.sys)).checked).toBe(0);
  h.clock.advance(3 * 86_400_000);
  await recheckPayouts(h.sys);
  expect((await rows("po_3"))[0]?.status).toBe("paid");
  expect((await recheckPayouts(h.sys)).checked).toBe(0);
});

it("payouts that can never be read again don't block newer ones", async () => {
  const now = h.clock.now();
  await db.owner.query(`INSERT INTO merchant_payouts (id, merchant_id, stripe_account_id, payout_ref, amount_cents, status, arrival_on, livemode, created_at, updated_at)
    SELECT gen_random_uuid(), '00000000-0000-7000-8000-000000000100', $1, 'po_gone_' || n, 100, 'pending', $2::timestamptz::date - 9, false, $2::timestamptz - interval '10 days', $2::timestamptz - interval '9 days' FROM generate_series(1, 100) n`, [BOBA_ACCOUNT, now]);
  await deliver(h, [payout("po_4", "pending", { arrivalOn: now.toISOString().slice(0, 10) })]);
  payout("po_4", "paid");
  h.clock.advance(3 * 86_400_000);
  expect(await recheckPayouts(h.sys)).toMatchObject({ checked: 100, failed: 100 });
  await recheckPayouts(h.sys);
  expect((await rows("po_4"))[0]?.status).toBe("paid");
  expect((await recheckPayouts(h.sys)).checked).toBe(0); // each one is looked at once a day
  await db.owner.query("DELETE FROM merchant_payouts WHERE payout_ref LIKE 'po_gone_%'");
});

it("only the owner sees them; another restaurant's owner sees none", async () => {
  const deps = { pool: h.deps.pool, clock: h.clock, env: "ci" };
  await expect(listPayouts(deps, owner(me.userId, me.merchantIds[0] as string, [seedIds.bobaLab], "MANAGER"), seedIds.bobaLab)).rejects.toMatchObject({ code: "ROLE_NOT_ALLOWED" });
  const pho = "00000000-0000-7000-8000-000000002001";
  const other = owner("00000000-0000-7000-8000-000000000012", "00000000-0000-7000-8000-000000002000", [pho]);
  expect((await listPayouts(deps, other, pho)).payouts).toEqual([]);
  await expect(listPayouts(deps, other, seedIds.bobaLab)).rejects.toMatchObject({ code: "NOT_FOUND" });
});
