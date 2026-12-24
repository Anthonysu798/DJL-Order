// S8: the same payment event id twice. Stripe's own resend differs in its bytes and is fine; the same id describing
// something else is processed never and shown to staff once (04 §5 step 2, EC-081).
import { listExceptions, recordPaymentWebhook, type AdminActor, type AdminDeps, type InboundPaymentEvent } from "@maple/core";
import { seedProfile } from "@maple/db/seed";
import { afterAll, beforeAll, expect, it } from "vitest";
import { createTestDb, type TestDb } from "../src/index.ts";
import { BOBA_ACCOUNT, drain, harness, type Harness } from "./paymentsFlow.fixture.ts";

let db: TestDb;
let h: Harness;
beforeAll(async () => {
  db = await createTestDb();
  await seedProfile(db.owner, "dev");
  h = harness(db);
});
afterAll(async () => { await db.dispose(); });

const event = (eventId: string, change: Partial<InboundPaymentEvent> = {}): InboundPaymentEvent => ({
  provider: "stripe", eventId, type: "charge.updated", account: BOBA_ACCOUNT, objectId: "ch_1", livemode: false, rawBody: '{"pending_webhooks":2}', ...change,
});
const record = (e: InboundPaymentEvent) => recordPaymentWebhook(h.deps.pool, e, h.clock.now());
const conflicts = async (eventId: string) => (await db.owner.query("SELECT store_id, severity, details FROM order_exceptions WHERE type = 'WEBHOOK_CONFLICT' AND details->>'event_id' = $1", [eventId])).rows;
const processed = async (eventId: string) => (await db.owner.query("SELECT count(*)::int AS n FROM outbox WHERE topic = 'webhook.process' AND payload->>'event_id' = $1", [eventId])).rows[0].n;

it("a resend with other counters in its body is a plain duplicate", async () => {
  expect(await record(event("evt_same"))).toBe(true);
  for (const n of [1, 0]) expect(await record(event("evt_same", { rawBody: `{"pending_webhooks":${n}}` }))).toBe(false);
  await drain(h);
  expect(await conflicts("evt_same")).toEqual([]);
  expect(await processed("evt_same")).toBe(1);
});

it("the same id about another object, type, account or mode opens one staff item each and is never processed", async () => {
  await record(event("evt_diff"));
  const other = { objectId: "ch_2" };
  for (let i = 0; i < 3; i++) expect(await record(event("evt_diff", other))).toBe(false);
  await drain(h);
  await drain(h);
  const [x, ...more] = await conflicts("evt_diff");
  expect(more).toEqual([]);
  expect(x).toMatchObject({ severity: "P1", details: { different: "object_id", first_object: "ch_1", second_object: "ch_2" } });
  expect(x.store_id).not.toBeNull();
  for (const change of [{ type: "charge.refunded" }, { account: "acct_someone_else" }, { livemode: true }]) await record(event("evt_diff", change));
  await drain(h);
  expect((await conflicts("evt_diff")).map((r) => r.details.different).sort()).toEqual(["account", "livemode", "object_id", "type"]);
  expect(await processed("evt_diff")).toBe(1);
});

it("one that belongs to no restaurant of ours still shows in the staff list", async () => {
  await record(event("evt_ours", { provider: "stripe_v2", account: null, objectId: "acct_1" }));
  await record(event("evt_ours", { provider: "stripe_v2", account: null, objectId: "acct_2" }));
  await drain(h);
  const deps: AdminDeps = { ...h.sys, requireMfa: false };
  const actor: AdminActor = { userId: "00000000-0000-7000-8000-000000000005", role: "ADMIN", requestId: "r", ip: null, recentAuthAt: h.clock.now() };
  const { exceptions } = await listExceptions(deps, actor, "OPEN");
  expect(exceptions.find((x) => x.details["event_id"] === "evt_ours")).toMatchObject({ type: "WEBHOOK_CONFLICT", store_id: null, store_name: "DJL Order" });
});
