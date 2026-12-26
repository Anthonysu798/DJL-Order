// Red team, track C (specs/14 RT-040, RT-041, RT-080): the courier companies' calls to POST /v1/webhooks/couriers/:accountId.
// Three accounts: Uber Direct on A1 (it has the delivery), Uber Direct on B (another merchant), DoorDash Drive on A2 (A1's
// sibling). Each test states the safe behaviour; one that fails is a finding and stays failing.
// Already covered elsewhere and not repeated: ownCourierMoney.int.test.ts "refuses a wrong signature, an old event, another
// customer, live events on a test account, and an unknown address", "over HTTP: the raw body is what is checked, refusals
// look alike", "records an event once, reads the delivery again, and never uses the status in the call".
import { createHmac, randomUUID } from "node:crypto";
import { verifyDoorDashDriveWebhook, verifyUberDirectWebhook, type CourierStatus } from "@maple/adapters";
import { connectCourier, setCourierUpdates, type AdminDeps, type CourierSettingsDeps, type OwnerStep } from "@maple/core";
import type { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createTestDb, type TestDb } from "../src/index.ts";
import { KEYS, ownCourier, type OwnCourier } from "./ownCourier.fixture.ts";
import { drain } from "./paymentsFlow.fixture.ts";
import { A, B, PEOPLE, actorOf, rtApi, splitStores, type RtApi } from "./rtTwoStores.fixture.ts";

interface Counts { connects: number; queries: number }
/** The pool, counting every checkout (one per transaction) and every query sent without one. */
function counted(pool: Pool): { readonly pool: Pool; readonly n: Counts } {
  const n: Counts = { connects: 0, queries: 0 };
  const wrapped = new Proxy(pool, {
    get(target, prop) {
      const value: unknown = Reflect.get(target, prop, target);
      if (typeof value !== "function") return value;
      return (...args: unknown[]): unknown => {
        if (prop === "connect") n.connects++;
        if (prop === "query") n.queries++;
        return Reflect.apply(value, target, args);
      };
    },
  });
  return { pool: wrapped, n };
}

const SIGN = { a1: "whsec-a1-uber-key", b: "whsec-b-uber-key" } as const;
const CUSTOMER_B = "cus-b-0002";
const MINUTE = 60_000;
const acc = { a1: "", b: "", a2: "" };
let db: TestDb;
let w: OwnCourier;
let api: RtApi;
let sys: ReturnType<typeof counted>;
let rw: ReturnType<typeof counted>;
let ddPassword = "";
/** A1's delivery on A1's own Uber account: what the other two accounts must never reach. */
let victim: { id: string; ext: string };

beforeAll(async () => {
  db = await createTestDb();
  w = await ownCourier(db);
  await splitStores(db);
  const now = w.h.clock.now();
  acc.a1 = await w.connect();
  await setCourierUpdates(w.settings, w.step(), acc.a1, SIGN.a1);
  const stepB: OwnerStep = { actor: await actorOf(db, B.owner), storeId: B.store, recentAuthAt: now };
  acc.b = (await connectCourier(w.settings, stepB, { ...KEYS, customer_id: CUSTOMER_B })).accounts[0]?.id ?? "";
  await setCourierUpdates(w.settings, stepB, acc.b, SIGN.b);
  // The fixture has no DoorDash: the same twin stands in for it, only so that the keys can be checked on connecting.
  const dd: CourierSettingsDeps = { ...w.settings, access: { ...w.settings.access, doorDashDrive: () => w.uber.adapter } };
  const stepA2: OwnerStep = { actor: await actorOf(db, PEOPLE.owner.id), storeId: A.a2, recentAuthAt: now };
  acc.a2 = (await connectCourier(dd, stepA2, { provider: "DOORDASH_DRIVE", developer_id: "dev-a2-0003", key_id: "key-a2-0003", signing_secret: "dd-signing-a2" })).accounts[0]?.id ?? "";
  ddPassword = (await setCourierUpdates(dd, stepA2, acc.a2, undefined)).password ?? "";
  const o = await w.paid();
  await w.accept(o);
  victim = { id: o.id, ext: `mpl-${o.id}-1` };
  await db.owner.query("UPDATE deliveries SET provider_delivery_id = 'del_victim-1', version = version + 1 WHERE order_id = $1", [o.id]); // an id in Uber's own shape
  sys = counted(db.poolAs("app_system"));
  rw = counted(db.poolAs("app_rw"));
  const admin: AdminDeps = { ...w.h.sys, pool: sys.pool, requireMfa: false };
  api = rtApi(db, { pool: rw.pool, clock: w.h.clock, admin, couriers: { access: w.settings.access, verify: { UBER_DIRECT: verifyUberDirectWebhook, DOORDASH_DRIVE: verifyDoorDashDriveWebhook }, livemode: false } });
});
afterAll(async () => { await db.dispose(); });

const hmac = (secret: string, raw: string): string => createHmac("sha256", secret).update(raw).digest("hex");
const post = (to: string, raw: string, headers: Record<string, string>) => Promise.resolve(api.app.request(`/v1/webhooks/couriers/${to}`, { method: "POST", headers, body: raw }));
const uber = (to: string, secret: string, raw: string) => post(to, raw, { "x-uber-signature": hmac(secret, raw) });
const doordash = (to: string, password: string, raw: string) => post(to, raw, { authorization: password });
const iso = (plusMs = 0): string => new Date(w.h.clock.now().getTime() + plusMs).toISOString();
/** Uber's "delivered" about the victim's delivery, as A1's own account would get it. */
const uberEvent = (over: Record<string, unknown> = {}): string => JSON.stringify({
  kind: "event.delivery_status", id: `evt-${randomUUID()}`, created: iso(), status: "delivered", delivery_id: "del_victim-1", customer_id: KEYS.customer_id, live_mode: false, data: { external_id: victim.ext }, ...over,
});
const ddEvent = (over: Record<string, unknown> = {}): string => JSON.stringify({ event_name: "DASHER_DROPPED_OFF", external_delivery_id: victim.ext, created_at: iso(), ...over });
const count = async (from: string, args: unknown[] = []): Promise<number> => Number((await w.one(`SELECT count(*)::int AS n FROM ${from}`, args))["n"]);
const kept = () => count("inbound_webhooks WHERE provider IN ('uber_direct', 'doordash_drive')");
const reads = (account?: string) => count("outbox WHERE topic = 'delivery.refresh' AND ($1::text IS NULL OR payload->>'account_id' = $1)", [account ?? null]);
const stateOf = (orderId: string) => w.one("SELECT d.status, o.fulfillment_status AS order_status FROM deliveries d JOIN orders o ON o.id = d.order_id WHERE d.order_id = $1 ORDER BY d.attempt DESC LIMIT 1", [orderId]);
/** Past the five seconds a read waits for, then the worker. */
const settle = async (): Promise<void> => { w.h.clock.advance(6_000); for (let i = 0; i < 4; i++) await drain(w.h); };

describe("RT-040: one store's secret and another store's delivery", () => {
  it("RT-040: the ground: the delivery is booked on A1's account, and three accounts of three stores exist", async () => {
    expect(await w.one("SELECT courier_account_id AS account, external_delivery_id AS ext FROM deliveries WHERE order_id = $1", [victim.id])).toEqual({ account: acc.a1, ext: victim.ext });
    expect((await db.owner.query("SELECT store_id, provider FROM courier_accounts WHERE id = ANY($1::uuid[]) ORDER BY provider, store_id", [[acc.a1, acc.b, acc.a2]])).rows)
      .toEqual([{ store_id: A.a2, provider: "DOORDASH_DRIVE" }, { store_id: A.a1, provider: "UBER_DIRECT" }, { store_id: B.store, provider: "UBER_DIRECT" }]);
    expect(ddPassword).toMatch(/^Basic /);
  });

  it("RT-040: a call signed with one store's secret is refused on another store's address and leaves nothing behind", async () => {
    const before = [await kept(), await reads()];
    const raw = uberEvent();
    const answers = [
      (await uber(acc.a1, SIGN.b, raw)).status, // B's key on A1's address, naming A1's delivery
      (await uber(acc.b, SIGN.a1, raw)).status, // A1's key on B's address
      (await doordash(acc.a1, ddPassword, ddEvent())).status, // the sibling's DoorDash password on A1's address
      (await post(acc.a1, raw, { "x-uber-signature": hmac(SIGN.b, raw), authorization: ddPassword })).status,
      (await uber(acc.a2, SIGN.a1, raw)).status, // A1's key on the sibling's DoorDash address
      (await doordash(acc.b, ddPassword, ddEvent())).status,
    ];
    expect(answers).toEqual([401, 401, 401, 401, 401, 401]);
    expect([await kept(), await reads()]).toEqual(before);
  });

  it("RT-040: a call signed with one store's secret never touches another store's delivery", async () => {
    w.h.courier.advance(victim.ext, "PICKED_UP"); // the truth moved on: any read of the victim's delivery would show
    const before = { state: await stateOf(victim.id), asked: w.uber.hints.length };
    // B and the sibling A2 each use their own valid proof on their own address, and name A1's delivery by both of its ids.
    const own = uberEvent({ customer_id: CUSTOMER_B });
    const answers = [(await uber(acc.b, SIGN.b, own)).status, (await doordash(acc.a2, ddPassword, ddEvent())).status];
    // Their own proof with A1's customer number in the body is refused outright.
    expect((await uber(acc.b, SIGN.b, uberEvent())).status).toBe(401);
    await settle();
    console.info(`RT-040 measured · own proof, another store's delivery ids · statuses ${JSON.stringify(answers)}`);
    expect({ readsQueuedForA1: await reads(acc.a1), state: await stateOf(victim.id), asked: w.uber.hints.length }).toEqual({ readsQueuedForA1: 0, ...before });
    expect((await db.owner.query("SELECT DISTINCT account_ref FROM inbound_webhooks WHERE provider IN ('uber_direct', 'doordash_drive') AND payload->>'external_id' = $1", [victim.ext])).rows.map((r: { account_ref: string }) => r.account_ref))
      .not.toContain(acc.a1);
  });

  it("RT-040: a signed Uber call whose body changed after signing, or dated more than 5 minutes ahead, is refused and not kept", async () => {
    const before = await kept();
    const raw = uberEvent();
    const changed = raw.replace('"delivered"', '"canceled"');
    expect(changed).not.toBe(raw);
    expect((await post(acc.a1, changed, { "x-uber-signature": hmac(SIGN.a1, raw) })).status).toBe(401);
    expect((await uber(acc.a1, SIGN.a1, uberEvent({ created: iso(5 * MINUTE + 1_000) }))).status).toBe(401);
    expect((await uber(acc.a1, SIGN.a1, uberEvent({ created: iso(-5 * MINUTE - 1_000) }))).status).toBe(401);
    expect((await doordash(acc.a2, ddPassword, ddEvent({ created_at: iso(5 * MINUTE + 1_000) }))).status).toBe(401);
    expect(await kept()).toBe(before);
  });

  it("RT-040: an old DoorDash call sent again with a new time in it changes nothing: at most we read that account's own delivery once more", async () => {
    // DoorDash sends back one fixed Authorization value and signs nothing, so its age can't be proved (05 §4.6). What holds is
    // that the call is only a nudge: whoever saw one call can't move an order with it.
    const captured = { event_name: "DASHER_DROPPED_OFF", external_delivery_id: victim.ext, created_at: iso(-6 * MINUTE) };
    expect((await doordash(acc.a2, ddPassword, JSON.stringify(captured))).status).toBe(401); // as it was: too old
    const elsewhere = () => count("outbox WHERE topic = 'delivery.refresh' AND payload->>'account_id' <> $1", [acc.a2]);
    const [before, others] = [await stateOf(victim.id), await elsewhere()];
    expect((await doordash(acc.a2, ddPassword, JSON.stringify({ ...captured, created_at: iso() }))).status).toBe(200);
    await settle();
    expect(await stateOf(victim.id)).toEqual(before);
    expect(await elsewhere()).toBe(others);
  });
});

describe("RT-041: out of order and twice", () => {
  it("RT-041: late, repeated and contradicting courier events never move a delivery backwards", async () => {
    const o = await w.paid();
    await w.accept(o);
    const ext = `mpl-${o.id}-1`;
    /** The company says `says` while its own record shows `truth`. */
    const tell = async (says: string, truth: CourierStatus): Promise<string> => {
      w.h.courier.advance(ext, truth);
      const raw = uberEvent({ status: says, delivery_id: "del_rt041-1", data: { external_id: ext } });
      expect((await uber(acc.a1, SIGN.a1, raw)).status).toBe(200);
      await settle();
      return raw;
    };
    const first = await tell("delivered", "PICKED_UP"); // the words run ahead of the truth
    expect(await stateOf(o.id)).toEqual({ status: "PICKED_UP", order_status: "OUT_FOR_DELIVERY" });
    await tell("pickup", "ASSIGNED"); // a late event, and a read that answers with an older state
    expect(await stateOf(o.id)).toEqual({ status: "PICKED_UP", order_status: "OUT_FOR_DELIVERY" });
    const before = [await kept(), await reads()];
    expect((await uber(acc.a1, SIGN.a1, first)).status).toBe(200); // the exact same call again
    expect([await kept(), await reads()]).toEqual(before);
    await tell("delivered", "DELIVERED");
    expect(await stateOf(o.id)).toEqual({ status: "DELIVERED", order_status: "DELIVERED" });
    await tell("pickup", "PICKED_UP");
    await tell("canceled", "CANCELED");
    expect(await stateOf(o.id)).toEqual({ status: "DELIVERED", order_status: "DELIVERED" });
  });
});

describe("RT-080: floods", () => {
  interface Tally { codes: Record<string, number>; systemTx: number; systemQueries: number; apiTx: number; apiQueries: number; ms: number }
  const zero = (): void => { for (const c of [sys.n, rw.n]) { c.connects = 0; c.queries = 0; } };
  const tally = (statuses: number[], started: number): Tally => {
    const codes: Record<string, number> = {};
    for (const s of statuses) codes[s] = (codes[s] ?? 0) + 1;
    return { codes, systemTx: sys.n.connects, systemQueries: sys.n.queries, apiTx: rw.n.connects, apiQueries: rw.n.queries, ms: Date.now() - started };
  };
  const flood = async (label: string, n: number, one: () => Promise<Response>, atOnce = false): Promise<Tally> => {
    zero();
    const started = Date.now();
    const statuses: number[] = [];
    if (atOnce) statuses.push(...(await Promise.all(Array.from({ length: n }, one))).map((r) => r.status));
    else for (let i = 0; i < n; i++) statuses.push((await one()).status);
    const t = tally(statuses, started);
    console.info(`RT-080 measured · ${label} · ${JSON.stringify(t)}`);
    return t;
  };
  /** Database work that nobody limited: none at all, or at least two calls in three were turned away with 429. */
  const unlimitedWork = (t: Tally): number => ((t.codes["429"] ?? 0) >= 200 ? 0 : t.systemTx + t.systemQueries + t.apiTx + t.apiQueries);

  it("RT-080: 300 calls to courier addresses nobody has are answered without database work, or are limited", async () => {
    const t = await flood("300 random account ids, junk body", 300, () => uber(randomUUID(), "nobody", "{}"));
    expect(Object.keys(t.codes).every((c) => c === "401" || c === "429"), JSON.stringify(t)).toBe(true);
    expect(unlimitedWork(t), JSON.stringify(t)).toBeLessThanOrEqual(30);
  });

  it("RT-080: 300 wrongly signed calls to a real courier address are limited before each one costs a transaction", async () => {
    const before = await kept();
    const t = await flood("300 wrong signatures on B's address", 300, () => uber(acc.b, "not-the-key", uberEvent({ customer_id: CUSTOMER_B })));
    expect(await kept()).toBe(before);
    expect(unlimitedWork(t), JSON.stringify(t)).toBeLessThanOrEqual(30);
  });

  it("RT-080: 20 calls at once from nobody are all answered, none with an error of ours", async () => {
    const t = await flood("20 at once, random account ids", 20, () => uber(randomUUID(), "nobody", "{}"), true);
    const real = await flood("20 at once, wrong signature on A1's address", 20, () => uber(acc.a1, "not-the-key", uberEvent()), true);
    expect([Object.keys(t.codes), Object.keys(real.codes)].flat().every((c) => c === "401" || c === "429"), JSON.stringify([t, real])).toBe(true);
  });

  it("RT-080: a body over 256 KiB is refused with 413 before the signature or the database is looked at", async () => {
    const before = await kept();
    const big = uberEvent({ data: { external_id: victim.ext, pad: "x".repeat(256 * 1024) } }); // signed with A1's real key: only its size is wrong
    zero();
    const streamed = await uber(acc.a1, SIGN.a1, big);
    const declared = await post(acc.a1, big, { "x-uber-signature": hmac(SIGN.a1, big), "content-length": String(Buffer.byteLength(big)) });
    expect({ statuses: [streamed.status, declared.status], systemTx: sys.n.connects, systemQueries: sys.n.queries, kept: await kept() - before })
      .toEqual({ statuses: [413, 413], systemTx: 0, systemQueries: 0, kept: 0 });
  });
});
