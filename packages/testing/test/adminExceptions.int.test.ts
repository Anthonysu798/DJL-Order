// 09 §4 exception queue: a lost capture outcome becomes PAYMENT_UNKNOWN; ops re-query the provider (never a new key),
// then resolve with a code and note. Every admin write lands in audit_log; SUPPORT reads only.
import {
  acceptOrder, actOnException, listExceptions, loadAdminRole, orderTimeline, raiseStuckEffects, sessionMayUseAdmin, type AdminActor, type AdminDeps, type MerchantActor,
} from "@maple/core";
import { seedProfile } from "@maple/db/seed";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createTestDb, type TestDb } from "../src/index.ts";
import { deliver, drain, guestReadyToPay, harness, orderFor, seedIds, type Harness } from "./paymentsFlow.fixture.ts";

const staff: MerchantActor = {
  userId: "00000000-0000-7000-8000-000000000004", merchantIds: ["00000000-0000-7000-8000-000000000100"],
  roleFor: (id) => (id === seedIds.bobaLab ? "STAFF" : null),
};
const as = (role: AdminActor["role"], n: number): AdminActor => ({ userId: `00000000-0000-7000-8000-00000000000${n}`, role, requestId: "req_test", ip: "127.0.0.1", recentAuthAt: new Date("2027-01-15T16:58:00Z") });
const ops = as("OPS", 6);
const support = as("SUPPORT", 7);

let db: TestDb;
let h: Harness;
let admin: AdminDeps;
let n = 500;

beforeAll(async () => {
  db = await createTestDb();
  await seedProfile(db.owner, "dev");
  h = harness(db);
  admin = { ...h.sys, requireMfa: true };
});
afterAll(async () => { await db.dispose(); });

/** Accept an order while the provider captures but the worker loses the outcome (handler throws → outbox UNKNOWN). */
async function lostCapture(applyAtProvider: boolean): Promise<string> {
  const c = await guestReadyToPay(h, ++n);
  await deliver(h, h.mock.simulateConfirm(c.clientSecret, "authorize"));
  const o = await orderFor(db.owner, c.checkoutId);
  if (!o) throw new Error("no order");
  const v = (await db.owner.query("SELECT version FROM orders WHERE id = $1", [o.id])).rows[0].version as number;
  const real = h.mock.capture.bind(h.mock);
  h.mock.capture = async (req, key) => {
    if (applyAtProvider) await real(req, key);
    throw new Error("connection reset");
  };
  try {
    await acceptOrder({ pool: h.deps.pool, clock: h.clock }, staff, { orderId: o.id, expectedVersion: v, prepMinutes: 15 });
    await drain(h);
  } finally {
    h.mock.capture = real;
  }
  await raiseStuckEffects(h.sys);
  return o.id;
}

const openFor = async (orderId: string) => (await listExceptions(admin, ops, "OPEN")).exceptions.find((x) => x.order_id === orderId);

describe("admin exception queue (09 §4)", () => {
  it("roles: seeded roles with MFA load; an unknown user is not an admin", async () => {
    expect(await loadAdminRole(admin, ops.userId)).toBe("OPS");
    expect(await loadAdminRole(admin, "00000000-0000-7000-8000-000000000001")).toBeNull();
  });

  it("a captured-but-lost outcome: PAYMENT_UNKNOWN → re-query settles CAPTURED → resolve; audited; SUPPORT cannot act", async () => {
    const orderId = await lostCapture(true);
    const x = await openFor(orderId);
    expect(x).toMatchObject({ type: "PAYMENT_UNKNOWN", severity: "P1", status: "OPEN" });
    await raiseStuckEffects(h.sys); // idempotent: still one
    expect((await listExceptions(admin, ops, "OPEN")).exceptions.filter((e) => e.order_id === orderId)).toHaveLength(1);
    if (!x) throw new Error("no exception");

    await expect(actOnException(admin, support, x.id, { action: "requery_payment", reason: "customer called about the charge" }))
      .rejects.toMatchObject({ code: "ROLE_NOT_ALLOWED" });
    const real = h.mock.capture.bind(h.mock);
    let captureCalls = 0;
    h.mock.capture = async (req, key) => { captureCalls++; return real(req, key); };
    const r = await actOnException(admin, ops, x.id, { action: "requery_payment", reason: "worker lost the capture response" }).finally(() => { h.mock.capture = real; });
    expect(r.requery).toMatchObject({ provider_status: "succeeded", payment_status: "CAPTURED", applied: "SETTLED" });
    expect(captureCalls).toBe(0); // a re-query only reads

    await expect(actOnException(admin, ops, x.id, { action: "resolve", expected_version: 0, code: "PROVIDER_CONFIRMED", note: "Stripe shows succeeded" }))
      .rejects.toMatchObject({ code: "REVISION_CONFLICT" });
    const done = await actOnException(admin, ops, x.id, { action: "resolve", expected_version: r.exception.version, code: "PROVIDER_CONFIRMED", note: "Stripe shows succeeded" });
    expect(done.exception).toMatchObject({ status: "RESOLVED", resolution_code: "PROVIDER_CONFIRMED" });

    // A page left open must not look the payment up again, or re-arm it, once the item is closed.
    await expect(actOnException(admin, ops, x.id, { action: "requery_payment", reason: "pressed again on an old page" })).rejects.toMatchObject({ code: "VALIDATION_FAILED" });

    const t = await orderTimeline(admin, support, orderId);
    expect(t).toMatchObject({ payment_status: "CAPTURED", fulfillment_status: "ACCEPTED" });
    expect(t.events.map((e) => e.type)).toContain("payment.captured");
    expect(JSON.stringify(t)).not.toMatch(/@|\+1416|example\.test/);
    expect((await db.owner.query("SELECT exception_status FROM orders WHERE id = $1", [orderId])).rows[0].exception_status).toBe("CLEAR");
    const audit = (await db.owner.query("SELECT action, actor_id FROM audit_log WHERE target_id IN ($1, $2) ORDER BY id", [orderId, x.id])).rows;
    expect(audit.map((a) => a.action)).toEqual(["exception.requery_payment", "exception.resolve"]);
    await raiseStuckEffects(h.sys); // resolved exceptions are not raised again for the same outbox row
    expect(await openFor(orderId)).toBeUndefined();
  });

  it("the provider never got the capture: re-query re-arms the same effect key, and one capture follows", async () => {
    const orderId = await lostCapture(false);
    const x = await openFor(orderId);
    if (!x) throw new Error("no exception");
    const r = await actOnException(admin, ops, x.id, { action: "requery_payment", reason: "provider shows still authorized" });
    expect(r.requery).toMatchObject({ provider_status: "requires_capture", applied: "REARMED" });
    await drain(h);
    const p = (await db.owner.query("SELECT status FROM payments WHERE order_id = $1", [orderId])).rows[0];
    expect(p.status).toBe("CAPTURED");
    const keys = (await db.owner.query("SELECT effect_key FROM outbox WHERE aggregate_id = $1 AND topic = 'payment.capture'", [orderId])).rows;
    expect(keys).toEqual([{ effect_key: `capture:${orderId}` }]);
  });

  it("security review H2: only an ADMIN session reaches admin outside dev; money actions need a fresh sign-in", async () => {
    expect(sessionMayUseAdmin(admin, "MERCHANT")).toBe(false);
    expect(sessionMayUseAdmin(admin, "CUSTOMER")).toBe(false);
    expect(sessionMayUseAdmin(admin, "DEVICE")).toBe(false);
    expect(sessionMayUseAdmin(admin, "ADMIN")).toBe(true);
    expect(sessionMayUseAdmin({ ...admin, requireMfa: false }, "DEVICE")).toBe(false);
    expect(sessionMayUseAdmin({ ...admin, requireMfa: false }, "MERCHANT")).toBe(true);
    const orderId = await lostCapture(true);
    await raiseStuckEffects(h.sys);
    const x = await openFor(orderId);
    if (!x) throw new Error("no exception");
    const stale = { ...ops, recentAuthAt: new Date("2027-01-15T16:50:00Z") };
    const code = await actOnException(admin, stale, x.id, { action: "requery_payment", reason: "Customer says charged twice" }).then(() => "none", (e: { code?: string }) => e.code);
    expect(code).toBe("STEP_UP_REQUIRED");
  });

  it("unknown ids are 404; a non-POS exception cannot be POS-confirmed", async () => {
    await expect(orderTimeline(admin, ops, "00000000-0000-7000-8000-0000000fffff")).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(actOnException(admin, ops, "nope", { action: "assign", expected_version: 0 })).rejects.toMatchObject({ code: "NOT_FOUND" });
    const orderId = await lostCapture(true);
    const x = await openFor(orderId);
    if (!x) throw new Error("no exception");
    await expect(actOnException(admin, ops, x.id, { action: "mark_pos_confirmed", expected_version: x.version, reason: "store says ticket printed" }))
      .rejects.toMatchObject({ code: "VALIDATION_FAILED" });
  });
});
