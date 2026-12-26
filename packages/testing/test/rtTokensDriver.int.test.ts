// RT-022 for the driver's one-delivery link (specs/14 §4, 05 §5, DLV-016): the link of delivery X, over HTTP, against a
// delivery Y of the same store and a delivery Z of the sibling store. Inside, the link runs with the whole restaurant's
// database rights, so these tests look at what it can be made to answer and at every other delivery's rows afterwards.
// Not repeated here because ownDrivers.int.test.ts has it: the address closes after hand-over, a canceled order, five wrong codes.
import { acceptOrder, assignDriver, driverToken, encryptPii, trackingToken, type AssignDeps } from "@maple/core";
import { seedProfile } from "@maple/db/seed";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createTestDb, type TestDb } from "../src/index.ts";
import { deliver, drain, guestDeliveryReadyToPay, harness, orderFor, type Harness } from "./paymentsFlow.fixture.ts";
import { A, ORIGIN, PEOPLE, actorOf, rtApi, splitStores, type RtApi } from "./rtTwoStores.fixture.ts";

const id = (n: number): string => `00000000-0000-7000-8000-${String(n).padStart(12, "0")}`;
const [DRIVER, OTHER_DRIVER] = [id(991001), id(991002)];
const PATH = "/v1/driver/delivery";
const CUSTOMER_PHONE = "4165550199";
const HOUR = 60 * 60_000;

interface Job { readonly mark: string; readonly orderId: string; readonly cartId: string; readonly deliveryId: string; readonly token: string; readonly code: string; readonly shortCode: string }
interface Answer { readonly status: number; readonly text: string }
type Send = (token: string | undefined, method: "GET" | "POST", path: string, body?: unknown) => Promise<Answer>;

let db: TestDb;
let h: Harness;
let api: RtApi;
let board: AssignDeps;
let n = 2600;

beforeAll(async () => {
  db = await createTestDb();
  await seedProfile(db.owner, "dev");
  h = harness(db);
  board = { pool: h.deps.pool, clock: h.clock, tokenPepper: h.deps.tokenPepper };
  const sql = (text: string, args: unknown[]) => db.owner.query(text, args);
  await sql("UPDATE stores SET delivery_mode = 'MERCHANT_DRIVERS', version = version + 1 WHERE id = $1", [A.a1]);
  await sql(`INSERT INTO store_permits (id, store_id, kind, number, issuer, expires_on, status, submitted_by, submitted_at, reviewed_by, reviewed_at)
    VALUES (gen_random_uuid(), $1, 'DRIVER_INSURANCE', 'P1', 'Insurer', '2035-12-31', 'VERIFIED', $2, now(), $3, now())`, [A.a1, PEOPLE.owner.id, id(5)]);
  await sql("INSERT INTO delivery_zones (id, store_id, kind, mode, radius_m, merchant_delivery_fee_cents, merchant_delivery_eta_minutes) VALUES (gen_random_uuid(), $1, 'RADIUS', 'MERCHANT_DRIVERS', 5000, 399, 25)", [A.a1]);
  for (const [driver, name, phone] of [[DRIVER, "Sam", "+14165550171"], [OTHER_DRIVER, "Ana", "+14165550172"]] as const) {
    await sql("INSERT INTO store_drivers (id, store_id, display_name, phone_e164_enc, phone_hash, status, invited_by, verified_at) VALUES ($1, $2, $3, $4, $5, 'ACTIVE', $6, now())",
      [driver, A.a1, name, encryptPii(h.deps.piiKey, phone), Buffer.from(phone), PEOPLE.owner.id]);
  }
  await splitStores(db);
  api = rtApi(db, { clock: h.clock, payments: h.mock, admin: { ...h.sys, requireMfa: false }, groupPool: h.sys.pool });
});
afterAll(async () => { await db.dispose(); });
beforeEach(() => { h.clock.set("2027-01-15T17:00:00Z"); });

const versionOf = async (orderId: string): Promise<number> => (await db.owner.query<{ version: number }>("SELECT version FROM orders WHERE id = $1", [orderId])).rows[0]?.version ?? -1;

/** Gives the order to a driver and returns that driver's secret, made the way the text message makes it. */
async function assign(orderId: string, driverId = DRIVER): Promise<{ deliveryId: string; token: string }> {
  await assignDriver(board, await actorOf(db, PEOPLE.staff.id), { orderId, expectedVersion: await versionOf(orderId), driverId });
  const { rows } = await db.owner.query<{ delivery: string; assignment: string }>(
    `SELECT payload->>'delivery_id' AS delivery, payload->>'assignment_id' AS assignment FROM outbox
      WHERE topic = 'driver.notify' AND aggregate_id = $1 AND payload->>'kind' = 'LINK' ORDER BY id DESC LIMIT 1`, [orderId]);
  const row = rows[0];
  if (!row) throw new Error("no driver link was made");
  return { deliveryId: row.delivery, token: driverToken(h.deps.tokenPepper, row.delivery, row.assignment) };
}

/** A paid, accepted delivery with a driver on it. `mark` is in its unit and notes, so its address is recognisable. */
async function job(mark: string, code: string): Promise<Job> {
  const paid = await guestDeliveryReadyToPay(h, ++n, { line1: "100 Queen's Park", postal_code: "M5S 1A1", line2: `Unit ${mark}`, notes: `Buzz ${mark}` });
  await deliver(h, h.mock.simulateConfirm(paid.clientSecret, "authorize"));
  const orderId = (await orderFor(db.owner, paid.checkoutId))?.id ?? "";
  await acceptOrder(board, await actorOf(db, PEOPLE.staff.id), { orderId, expectedVersion: await versionOf(orderId), prepMinutes: 20 });
  await drain(h);
  const link = await assign(orderId);
  await db.owner.query("UPDATE orders SET dropoff_code = $2, version = version + 1 WHERE id = $1", [orderId, code]);
  const shortCode = (await db.owner.query<{ short_code: string }>("SELECT short_code FROM orders WHERE id = $1", [orderId])).rows[0]?.short_code ?? "";
  return { mark, orderId, cartId: paid.cartId, code, shortCode, ...link };
}

const send: Send = async (token, method, path, body) => {
  const res = await api.app.request(path, {
    method, headers: { "Content-Type": "application/json", Origin: ORIGIN, "Idempotency-Key": `rt-driver-${++n}`, ...(token === undefined ? {} : { "X-Driver-Token": token }) },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  return { status: res.status, text: await res.text() };
};
const view = (a: Answer) => JSON.parse(a.text) as { status: string; short_code: string; dropoff: { line2: string; phone_e164: string } | null };
/** The four calls the driver's page can make. */
const everyCall = async (token: string | undefined, code: string): Promise<Answer[]> => [
  await send(token, "GET", PATH), await send(token, "POST", `${PATH}/picked-up`),
  await send(token, "POST", `${PATH}/delivered`, { how: "CODE", code }), await send(token, "POST", `${PATH}/problem`, { kind: "SAFETY" }),
];
/** Everything the database holds about these deliveries. */
async function rowsOf(...jobs: readonly Job[]): Promise<string[]> {
  const out: string[] = [];
  for (const [table, column] of [["orders", "id"], ["deliveries", "order_id"], ["order_events", "order_id"], ["support_cases", "order_id"], ["outbox", "aggregate_id"]] as const) {
    const { rows } = await db.owner.query<{ row: string }>(`SELECT to_jsonb(x)::text AS row FROM ${table} x WHERE x.${column}::text = ANY($1::text[]) ORDER BY 1`, [jobs.map((j) => j.orderId)]);
    out.push(...rows.map((r) => `${table} ${r.row}`));
  }
  const events = await db.owner.query<{ row: string }>("SELECT to_jsonb(x)::text AS row FROM delivery_events x WHERE x.delivery_id = ANY($1::uuid[]) ORDER BY 1", [jobs.map((j) => j.deliveryId)]);
  return [...out, ...events.rows.map((r) => `delivery_events ${r.row}`)];
}
const marksOf = (j: Job): string[] => [`Unit ${j.mark}`, `Buzz ${j.mark}`, j.orderId, j.deliveryId, j.shortCode, j.cartId];

describe("RT-022: a driver link and the other deliveries of the restaurant", () => {
  let x: Job;
  let y: Job;
  let z: Job;
  let untouched: string[];
  beforeAll(async () => {
    h.clock.set("2027-01-15T17:00:00Z");
    [x, y, z] = [await job("XX1", "1111"), await job("YY2", "2222"), await job("ZZ3", "3333")];
    // Z belongs to the sibling store: same merchant, so the link's database context covers it as well.
    await db.owner.query("UPDATE orders SET store_id = $2, version = version + 1 WHERE id = $1", [z.orderId, A.a2]);
    untouched = await rowsOf(y, z);
  });

  it("ground: each of the three links opens its own delivery, and the rows compared below exist", async () => {
    for (const j of [x, y, z]) expect(view(await send(j.token, "GET", PATH))).toMatchObject({ status: "ASSIGNED", short_code: j.shortCode, dropoff: null });
    expect(new Set([x, y, z].map((j) => j.shortCode)).size).toBe(3);
    for (const table of ["orders ", "deliveries ", "order_events ", "outbox "]) expect(untouched.filter((r) => r.startsWith(table)).length, table).toBeGreaterThanOrEqual(2);
  });

  it("RT-022: before pickup no answer of a driver link holds the customer's street, unit, note or phone", async () => {
    const answers = [
      await send(x.token, "GET", PATH), await send(x.token, "POST", `${PATH}/problem`, { kind: "WRONG_ADDRESS" }),
      await send(x.token, "POST", `${PATH}/delivered`, { how: "CODE", code: x.code }), await send(x.token, "POST", `${PATH}/delivered`, { how: "LEFT_AT_DOOR" }),
      await send(x.token, "POST", `${PATH}/delivered`, { how: "NO_CODE", reason: "LEFT_SAFE_PLACE" }),
    ];
    expect(answers.map((a) => a.status).slice(0, 2)).toEqual([200, 200]);
    for (const a of answers.slice(2)) expect(a.status).toBeGreaterThanOrEqual(400);
    for (const a of answers) for (const secret of ["Queen's Park", "Unit XX1", "Buzz XX1", CUSTOMER_PHONE, "example.test"]) expect(a.text).not.toContain(secret);
  });

  it("RT-022: a driver link opens only its own delivery, whatever other delivery the address names", async () => {
    for (const other of [y, z]) {
      for (const query of [`?delivery_id=${other.deliveryId}`, `?id=${other.deliveryId}&order_id=${other.orderId}`, `?token=${other.token}`, `?store_id=${A.a2}`]) {
        const a = await send(x.token, "GET", `${PATH}${query}`);
        if (a.status === 200) expect(view(a).short_code).toBe(x.shortCode);
        else expect([400, 404]).toContain(a.status);
        for (const mark of marksOf(other)) expect(a.text).not.toContain(mark);
      }
      for (const path of [`${PATH}/${other.deliveryId}`, `${PATH}/${other.orderId}`, `/v1/driver/deliveries/${other.deliveryId}`, "/v1/driver/deliveries"]) expect((await send(x.token, "GET", path)).status, path).toBe(404);
    }
  });

  it("RT-022: a driver's button with extra keys that name another delivery is refused, and nothing happens to either", async () => {
    const before = await rowsOf(x);
    for (const other of [y, z]) {
      for (const extra of [{ delivery_id: other.deliveryId }, { order_id: other.orderId }, { store_id: A.a2 }, { driver_id: OTHER_DRIVER }, { token: other.token }]) {
        expect((await send(x.token, "POST", `${PATH}/problem`, { kind: "SAFETY", ...extra })).status).toBe(400);
        expect((await send(x.token, "POST", `${PATH}/delivered`, { how: "CODE", code: other.code, ...extra })).status).toBe(400);
        expect((await send(x.token, "POST", `${PATH}/delivered`, { how: "NO_CODE", reason: "LEFT_SAFE_PLACE", ...extra })).status).toBe(400);
      }
    }
    expect(await rowsOf(x)).toEqual(before);
  });

  it("RT-022: with the food in hand the link shows its own address only, and another customer's code does not close it", async () => {
    const picked = await send(x.token, "POST", `${PATH}/picked-up?delivery_id=${y.deliveryId}`, { delivery_id: y.deliveryId, order_id: z.orderId });
    if (picked.status !== 200) expect((await send(x.token, "POST", `${PATH}/picked-up`)).status).toBe(200);
    const page = await send(x.token, "GET", PATH);
    expect(view(page)).toMatchObject({ status: "PICKED_UP", short_code: x.shortCode, dropoff: { line2: "Unit XX1", phone_e164: `+1${CUSTOMER_PHONE}` } });
    for (const other of [y, z]) {
      const tried = await send(x.token, "POST", `${PATH}/delivered`, { how: "CODE", code: other.code });
      expect(JSON.parse(tried.text)).toMatchObject({ result: "WRONG_CODE", delivery: { status: "PICKED_UP" } });
      for (const mark of marksOf(other)) expect(page.text + picked.text + tried.text).not.toContain(mark);
    }
  });

  it("RT-022: a finished delivery's link can do nothing more, reads no address, and is dead an hour later", async () => {
    expect(JSON.parse((await send(x.token, "POST", `${PATH}/delivered`, { how: "CODE", code: x.code })).text)).toMatchObject({ result: "DELIVERED" });
    const done = await rowsOf(x);
    const after = await everyCall(x.token, x.code);
    expect(after.map((a) => a.status)).toEqual([200, 409, 200, 409]); // the page, too late, a second tap on "Delivered", too late
    for (const a of after) for (const secret of ["Queen's Park", "Unit XX1", "Buzz XX1", CUSTOMER_PHONE]) expect(a.text).not.toContain(secret);
    expect(await rowsOf(x)).toEqual(done);
    h.clock.advance(HOUR + 60_000);
    expect((await everyCall(x.token, x.code)).map((a) => a.status)).toEqual([404, 404, 404, 404]);
    expect(await rowsOf(x)).toEqual(done);
  });

  it("RT-022: after everything above, no row of the store's other delivery or of the sibling store's delivery changed", async () => {
    expect(await rowsOf(y, z)).toEqual(untouched);
  });
});

describe("RT-022: a driver link that is over", () => {
  it("RT-022: after the order went to another driver, the first driver's link does nothing on any call, also once the food is on the road", async () => {
    const j = await job("RE4", "4444");
    const next = await assign(j.orderId, OTHER_DRIVER);
    expect(next.deliveryId).toBe(j.deliveryId); // the same delivery, so only the link tells the two drivers apart
    const before = await rowsOf(j);
    expect((await everyCall(j.token, j.code)).map((a) => a.status)).toEqual([404, 404, 404, 404]);
    expect(await rowsOf(j)).toEqual(before);
    expect((await send(next.token, "POST", `${PATH}/picked-up`)).status).toBe(200);
    const late = await everyCall(j.token, j.code);
    expect(late.map((a) => a.status)).toEqual([404, 404, 404, 404]);
    for (const a of late) expect(a.text).not.toMatch(/RE4|Queen's Park|5550199/);
    expect(view(await send(next.token, "GET", PATH)).dropoff?.line2).toBe("Unit RE4"); // the second driver is not disturbed
  });

  it("RT-022: twelve hours after it was sent a link is dead on every call, even with the food never handed over", async () => {
    const j = await job("TW5", "5555");
    expect((await send(j.token, "POST", `${PATH}/picked-up`)).status).toBe(200);
    h.clock.advance(12 * HOUR - 60_000);
    expect(view(await send(j.token, "GET", PATH)).dropoff?.line2).toBe("Unit TW5"); // ground: one minute before
    h.clock.advance(60_000);
    const before = await rowsOf(j);
    const late = await everyCall(j.token, j.code);
    expect(late.map((a) => a.status)).toEqual([404, 404, 404, 404]);
    for (const a of late) expect(a.text).not.toMatch(/TW5|Queen's Park|5550199/);
    expect(await rowsOf(j)).toEqual(before);
  });
});

describe("RT-022: a driver link anywhere else", () => {
  let j: Job;
  beforeAll(async () => { h.clock.set("2027-01-15T17:00:00Z"); j = await job("EL6", "6666"); });

  it("RT-022: a driver link opens no restaurant, staff, account, cart, checkout or order route", async () => {
    expect((await send(j.token, "GET", PATH)).status).toBe(200); // ground
    const fill = (path: string) => path.replace(/:[a-z_]+/g, (name) => (path.startsWith("/v1/merchant/stores/") && name === ":id" ? A.a1 : path.startsWith("/v1/carts/") ? j.cartId : j.orderId));
    const found = api.app.routes.filter((r) => r.method !== "ALL" && /^\/v1\/(merchant|admin|me|orders|carts|checkouts|groups)(\/|$)/.test(r.path));
    const routes = [...new Map(found.map((r) => [`${r.method} ${r.path}`, r])).values()]; // the router lists a route once per handler
    expect(routes.length).toBeGreaterThan(150);
    const before = await rowsOf(j);
    const opened: string[] = [];
    for (const r of routes) {
      const path = fill(r.path);
      const headers = { "Content-Type": "application/json", Origin: ORIGIN, "Idempotency-Key": `rt-driver-${++n}`, "X-Driver-Token": j.token, "X-Tracking-Token": j.token, "X-Cart-Token": j.token,
        Authorization: `Bearer ${j.token}`, cookie: `maple_chk_${j.orderId.replaceAll("-", "")}=${j.token}; maple_grp_${j.cartId.replaceAll("-", "")}=${j.token}` };
      const res = await api.app.request(path, { method: r.method, headers, ...(r.method === "GET" ? {} : { body: "{}" }) });
      // Outside /v1/merchant an empty body or a missing query is refused (400) before anybody asks who is calling.
      const wanted = r.path.startsWith("/v1/merchant/") ? [401] : [400, 401, 404];
      if (!wanted.includes(res.status)) opened.push(`${r.method} ${r.path} answered ${res.status}`);
    }
    expect(opened).toEqual([]);
    expect(await rowsOf(j)).toEqual(before);
  });

  it("RT-022: the customer's tracking link and the driver's link of one order do not stand in for each other", async () => {
    const tracking = trackingToken(h.deps.tokenPepper, j.orderId, j.cartId);
    const track = (token: string) => Promise.resolve(api.app.request(`/v1/orders/${j.orderId}/track`, { headers: { "X-Tracking-Token": token } }));
    expect((await track(tracking)).status).toBe(200); // ground
    expect((await track(j.token)).status).toBe(404);
    for (const wrong of [tracking, tracking.split(".")[1], j.deliveryId, j.token.slice(0, 42), `${j.token}A`, undefined]) expect((await send(wrong, "GET", PATH)).status).toBe(404);
  });
});
