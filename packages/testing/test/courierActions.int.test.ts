// What staff can do about a courier (DLV-010, 09 §4), on real Postgres with the mock courier.
import { acceptOrder, actOnException, dispatchDelivery, listExceptions, raiseStuckEffects, type AdminActor, type MerchantActor } from "@maple/core";
import { seedProfile } from "@maple/db/seed";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createTestDb, type TestDb } from "../src/index.ts";
import { deliver, drain, guestDeliveryReadyToPay, harness, orderFor, type Harness } from "./paymentsFlow.fixture.ts";

const owner: MerchantActor = { userId: "00000000-0000-7000-8000-000000000003", merchantIds: ["00000000-0000-7000-8000-000000000100"], roleFor: () => "OWNER" };
const ops: AdminActor = { userId: "00000000-0000-7000-8000-000000000006", role: "OPS", requestId: "req_test", ip: "127.0.0.1", recentAuthAt: new Date("2027-01-15T16:58:00Z") };
const reason = "store called, food is waiting";

let db: TestDb;
let h: Harness;
beforeAll(async () => {
  db = await createTestDb();
  await seedProfile(db.owner, "dev");
  h = harness(db);
  h.handlers["delivery.create"] = (row) => dispatchDelivery({ ...h.sys, delivery: h.courier }, row);
});
afterAll(async () => { await db.dispose(); });

const attempts = async (id: string) => (await db.owner.query<{ attempt: number; status: string }>("SELECT attempt, status FROM deliveries WHERE order_id = $1 ORDER BY attempt", [id])).rows;
const itemFor = async (id: string) => {
  const x = (await listExceptions({ ...h.sys, requireMfa: true }, ops, "OPEN")).exceptions.find((e) => e.order_id === id);
  if (!x) throw new Error("no item");
  return x;
};
const act = async (id: string, action: "redispatch" | "requery_delivery") => {
  const x = await itemFor(id);
  return actOnException({ ...h.sys, requireMfa: true }, ops, x.id, { action, expected_version: x.version, reason });
};

/** Accepts a delivery order while the courier company answers `error` to the request. */
async function acceptedWhile(n: number, kind: "REJECTED" | "UNKNOWN_OUTCOME"): Promise<string> {
  const c = await guestDeliveryReadyToPay(h, n);
  await deliver(h, h.mock.simulateConfirm(c.clientSecret, "authorize"));
  const o = await orderFor(db.owner, c.checkoutId);
  if (!o) throw new Error("no order");
  const v = (await db.owner.query<{ version: number }>("SELECT version FROM orders WHERE id = $1", [o.id])).rows[0]?.version ?? 0;
  const real = h.courier.create.bind(h.courier);
  h.courier.create = async () => { throw Object.assign(new Error("x"), { name: "DeliveryAdapterError", kind }); };
  try {
    await acceptOrder(h.deps, owner, { orderId: o.id, expectedVersion: v, prepMinutes: 15 });
    for (let i = 0; i < 12; i++) { await drain(h); h.clock.advance(60_000); }
  } finally { h.courier.create = real; }
  return o.id;
}

describe("asking for a courier again", () => {
  it("DLV-010: after a clear no, staff get one new courier; a second press is refused", async () => {
    const id = await acceptedWhile(801, "REJECTED");
    expect(await attempts(id)).toEqual([{ attempt: 1, status: "FAILED" }]);
    await act(id, "redispatch");
    await expect(act(id, "redispatch")).rejects.toMatchObject({ code: "DELIVERY_OUTCOME_UNKNOWN" });
    await drain(h);
    expect(await attempts(id)).toEqual([{ attempt: 1, status: "FAILED" }, { attempt: 2, status: "REQUESTED" }]);
    await expect(act(id, "redispatch")).rejects.toMatchObject({ code: "INVALID_TRANSITION" });
    expect((await db.owner.query("SELECT 1 FROM audit_log WHERE action = 'exception.redispatch' AND target_id = $1", [id])).rowCount).toBe(1);
  });
  it("DLV-010: while the first request may have worked, a new courier is refused; looking it up settles it", async () => {
    const id = await acceptedWhile(802, "UNKNOWN_OUTCOME");
    await db.owner.query("UPDATE outbox SET status = 'DEAD' WHERE aggregate_id = $1 AND topic = 'delivery.create'", [id]);
    await raiseStuckEffects(h.sys);
    const x = await itemFor(id);
    expect(x.type).toBe("DELIVERY_UNKNOWN");
    await expect(act(id, "redispatch")).rejects.toMatchObject({ code: "VALIDATION_FAILED" });
    await db.owner.query("UPDATE order_exceptions SET type = 'DELIVERY_NO_COURIER', version = version + 1 WHERE id = $1", [x.id]);
    await expect(act(id, "redispatch")).rejects.toMatchObject({ code: "DELIVERY_OUTCOME_UNKNOWN" });
    await db.owner.query("UPDATE order_exceptions SET type = 'DELIVERY_UNKNOWN', version = version + 1 WHERE id = $1", [x.id]);
    await act(id, "requery_delivery");
    await drain(h);
    expect(await attempts(id)).toEqual([{ attempt: 1, status: "REQUESTED" }]);
  });
});
