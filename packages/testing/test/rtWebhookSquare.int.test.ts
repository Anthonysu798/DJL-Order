// Red team, track C (specs/14 RT-040, RT-080): Square's events at POST /v1/webhooks/square. One Square seller ("SELLER_X")
// is linked to two stores of two different merchants here (A1 and B), each with its own location and its own keys.
// Each test states the safe behaviour; one that fails is a finding and stays failing.
// Already covered elsewhere and not repeated: posHttp.int.test.ts "EC-103: no signature, another one, changed bytes, or
// older than 5 minutes: refused and not kept" and "keeps ids only, once, and answers a resend the same";
// webhookConflict.int.test.ts and posLink.int.test.ts "the same event id about something else is a case for staff".
import { MockPaymentsAdapter, MockPosAdapter, mockGeocoder } from "@maple/adapters";
import { buildApp, buildServices, loadConfig } from "@maple/app-api/testkit";
import { processPosEvents } from "@maple/core";
import { fixedClock } from "@maple/domain";
import { seedProfile } from "@maple/db/seed";
import { memoryLogger } from "@maple/observability";
import type { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createTestDb, type TestDb } from "../src/index.ts";
import { linkTill, PII, till, type Till } from "./posLink.fixture.ts";
import { A, B, PEOPLE, actorOf } from "./rtTwoStores.fixture.ts";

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

const SELLER = "SELLER_X";
const LOCATION = { a1: "SYNTH_LOC_MAIN", b: "SECOND" } as const;
const MINUTE = 60_000;
const clock = fixedClock("2027-01-15T17:00:00Z");
let db: TestDb;
let t: Till;
let app: ReturnType<typeof buildApp>;
let sys: ReturnType<typeof counted>;
let rw: ReturnType<typeof counted>;
/** The access tokens Square gave for A1's link; B's are the others. */
let tokensA1: string[] = [];

beforeAll(async () => {
  db = await createTestDb();
  await seedProfile(db.owner, "dev");
  sys = counted(db.poolAs("app_system"));
  rw = counted(db.poolAs("app_rw"));
  t = till(sys.pool, clock);
  t.pos.locations.push({ id: LOCATION.b, name: "Second", city: "Toronto", active: true, country: "CA", currency: "CAD" });
  await linkTill(t, await actorOf(db, PEOPLE.owner.id), A.a1, { merchant: SELLER, location: LOCATION.a1, taxes: false });
  tokensA1 = [...t.oauth.live];
  await linkTill(t, await actorOf(db, B.owner), B.store, { merchant: SELLER, location: LOCATION.b, taxes: false });
  app = buildApp({
    config: loadConfig({ MAPLE_ENV: "local" }), logger: memoryLogger("api"), ready: async () => true,
    services: buildServices({
      pool: rw.pool, clock, pepper: new Uint8Array(32).fill(7), geocoder: mockGeocoder(), sender: { sendSignInCode: async () => undefined },
      payments: new MockPaymentsAdapter(), piiKey: PII, webOrigin: "http://localhost:3000", env: "ci", pos: { till: t.work, square: t.link, deliverect: null, livemode: false },
    }),
  });
});
afterAll(async () => { await db.dispose(); });

const bytes = (body: string): Uint8Array => new TextEncoder().encode(body);
const send = (body: string, headers: Headers = MockPosAdapter.signedHeaders(bytes(body))) => Promise.resolve(app.request("/v1/webhooks/square", { method: "POST", body, headers }));
const iso = (plusMs = 0): string => new Date(clock.now().getTime() + plusMs).toISOString();
let n = 0;
/** An event as Square writes it; `over` replaces fields, and a field set to undefined is left out. */
const event = (type: string, over: Record<string, unknown> = {}): string =>
  JSON.stringify({ merchant_id: SELLER, type, event_id: `rt-${++n}`, created_at: iso(), data: { type: "x", id: "obj-1" }, ...over });
const rows = async (where = "true"): Promise<{ id: string; account: string | null; processed: boolean; error: string | null }[]> =>
  (await db.owner.query(`SELECT provider_event_id AS id, account_ref AS account, processed_at IS NOT NULL AS processed, process_error AS error FROM inbound_webhooks WHERE provider = 'square' AND ${where} ORDER BY inbound_webhooks.id`)).rows;
const stores = async (): Promise<Record<string, string>> => Object.fromEntries((await db.owner.query(
  `SELECT s.id, s.status || '/' || COALESCE(s.pause_reason, '-') || '/' || c.status || '/' || c.external_location_id AS state FROM stores s JOIN pos_connections c ON c.store_id = s.id AND c.provider = 'SQUARE' WHERE s.id = ANY($1::uuid[])`,
  [[A.a1, B.store]])).rows.map((r: { id: string; state: string }) => [r.id === A.a1 ? "a1" : "b", r.state]));
const BOTH_UP = { a1: `LIVE/-/ACTIVE/${LOCATION.a1}`, b: `LIVE/-/ACTIVE/${LOCATION.b}` };

describe("RT-040: age", () => {
  it("RT-040: a signed Square event without created_at is refused and not kept (no age, no trust)", async () => {
    const body = event("catalog.version.updated", { event_id: "rt-no-time", created_at: undefined });
    expect(JSON.parse(body)).not.toHaveProperty("created_at");
    const res = await send(body);
    expect({ status: res.status, kept: (await rows("provider_event_id = 'rt-no-time'")).length }).toEqual({ status: 400, kept: 0 });
  });

  it("RT-040: a signed Square event dated more than 5 minutes ahead, or with a time that is not one, is refused and not kept", async () => {
    const ahead = event("catalog.version.updated", { event_id: "rt-ahead", created_at: iso(5 * MINUTE + 1_000) });
    const old = event("catalog.version.updated", { event_id: "rt-old", created_at: iso(-5 * MINUTE - 1_000) });
    const words = event("catalog.version.updated", { event_id: "rt-words", created_at: "yesterday" });
    const empty = event("catalog.version.updated", { event_id: "rt-empty", created_at: "" });
    const number = event("catalog.version.updated", { event_id: "rt-number", created_at: clock.now().getTime() });
    const answers = [];
    for (const body of [ahead, old, words, empty, number]) answers.push((await send(body)).status);
    expect({ answers, kept: (await rows("provider_event_id IN ('rt-ahead', 'rt-old', 'rt-words', 'rt-empty', 'rt-number')")).map((r) => r.id) }).toEqual({ answers: [400, 400, 400, 400, 400], kept: [] });
  });

  it("RT-040: a signed event sent again under the same id is kept once, and its signature does not fit another body", async () => {
    const body = event("order.updated", { event_id: "rt-replay" });
    const other = body.replace("obj-1", "obj-2");
    expect([(await send(body)).status, (await send(body)).status, (await send(other, MockPosAdapter.signedHeaders(bytes(body)))).status]).toEqual([200, 200, 400]);
    expect(await rows("provider_event_id = 'rt-replay'")).toHaveLength(1);
  });
});

describe("RT-040: one seller, two stores of two merchants", () => {
  it("RT-040: the ground: A1 and B belong to different merchants and are linked to the same Square seller", async () => {
    expect((await db.owner.query("SELECT s.id, s.merchant_id, c.external_merchant_id AS seller FROM stores s JOIN pos_connections c ON c.store_id = s.id WHERE c.provider = 'SQUARE' ORDER BY s.id")).rows)
      .toEqual([{ id: A.a1, merchant_id: A.merchant, seller: SELLER }, { id: B.store, merchant_id: B.merchant, seller: SELLER }]);
    expect(await stores()).toEqual(BOTH_UP);
  });

  it("RT-040: 'access revoked' for the seller ends no store while Square still accepts both stores' keys", async () => {
    expect((await send(event("oauth.authorization.revoked", { event_id: "rt-revoked-1" }))).status).toBe(200);
    await processPosEvents(t.work);
    expect(await stores()).toEqual(BOTH_UP);
    expect(await rows("provider_event_id = 'rt-revoked-1'")).toEqual([{ id: "rt-revoked-1", account: SELLER, processed: true, error: null }]);
  });

  it("RT-040: events naming the other store's location_id, an invented one or an order we never sent change neither store", async () => {
    const sent = [
      event("order.updated", { location_id: LOCATION.b, data: { type: "order", id: "sq-order-never-sent" } }),
      event("order.fulfillment.updated", { location_id: LOCATION.a1, data: { type: "order", id: "sq-order-never-sent" } }),
      event("catalog.version.updated", { location_id: LOCATION.b }),
      event("inventory.count.updated", { location_id: "LOC_OF_NOBODY" }),
      event("oauth.authorization.revoked", { location_id: LOCATION.b }),
    ];
    for (const body of sent) expect((await send(body)).status).toBe(200);
    for (let i = 0; i < 3; i++) await processPosEvents(t.work);
    expect(await stores()).toEqual(BOTH_UP);
    expect((await db.owner.query("SELECT count(*)::int AS n FROM order_events WHERE type LIKE 'pos.%'")).rows[0]).toEqual({ n: 0 });
  });

  it("RT-040: when Square refuses only A1's keys, 'access revoked' ends A1 and leaves the other merchant's store as it was", async () => {
    for (const token of tokensA1) t.oauth.live.delete(token);
    expect(t.oauth.live.size).toBeGreaterThan(0); // B's keys still work
    expect((await send(event("oauth.authorization.revoked", { event_id: "rt-revoked-2" }))).status).toBe(200);
    await processPosEvents(t.work);
    expect(await stores()).toEqual({ a1: `PAUSED/POS_DISCONNECTED/REVOKED/${LOCATION.a1}`, b: BOTH_UP.b });
  });
});

describe("RT-040: a seller nobody here is linked to", () => {
  it("RT-040: a signed event for an unknown seller changes no store", async () => {
    const before = await stores();
    for (const type of ["oauth.authorization.revoked", "order.updated", "catalog.version.updated"]) expect((await send(event(type, { merchant_id: "SELLER_OF_NOBODY" }))).status).toBe(200);
    expect((await send(event("order.updated", { merchant_id: undefined }))).status).toBe(200); // names no seller at all
    await processPosEvents(t.work);
    expect(await stores()).toEqual(before);
  });

  it("RT-040: a signed event for an unknown seller is set aside for a person, not filed as handled (spec: 'quarantine for unknown account')", async () => {
    expect((await send(event("oauth.authorization.revoked", { event_id: "rt-unknown", merchant_id: "SELLER_OF_NOBODY_2" }))).status).toBe(200);
    await processPosEvents(t.work);
    const [row] = await rows("provider_event_id = 'rt-unknown'");
    const staff = (await db.owner.query("SELECT count(*)::int AS n FROM order_exceptions WHERE details::text LIKE '%rt-unknown%' OR details::text LIKE '%SELLER_OF_NOBODY_2%'")).rows[0] as { n: number };
    // Any of these would do: left unprocessed, marked with a reason, or shown to staff. Today it reads exactly like a handled event.
    expect({ kept: row !== undefined, setAside: row !== undefined && (!row.processed || row.error !== null || staff.n > 0) }).toEqual({ kept: true, setAside: true });
  });
});

describe("RT-080: floods", () => {
  interface Tally { codes: Record<string, number>; systemTx: number; systemQueries: number; apiTx: number; apiQueries: number; rows: number; ms: number }
  const flood = async (label: string, count: number, one: (i: number) => Promise<Response>, atOnce = false): Promise<Tally> => {
    for (const c of [sys.n, rw.n]) { c.connects = 0; c.queries = 0; }
    const before = (await rows()).length;
    const started = Date.now();
    const statuses: number[] = [];
    if (atOnce) statuses.push(...(await Promise.all(Array.from({ length: count }, (_, i) => one(i)))).map((r) => r.status));
    else for (let i = 0; i < count; i++) statuses.push((await one(i)).status);
    const codes: Record<string, number> = {};
    for (const s of statuses) codes[s] = (codes[s] ?? 0) + 1;
    const tally = { codes, systemTx: sys.n.connects, systemQueries: sys.n.queries, apiTx: rw.n.connects, apiQueries: rw.n.queries, ms: Date.now() - started, rows: (await rows()).length - before };
    console.info(`RT-080 measured · ${label} · ${JSON.stringify(tally)}`);
    return tally;
  };
  /** What a stranger can send: nothing, junk, a made-up signature, or a real event with a signature for other bytes. */
  const stranger = (i: number): Promise<Response> => {
    const body = i % 2 ? event("order.updated") : `junk-${i}-${"{".repeat(i % 7)}`;
    const headers = [new Headers(), new Headers({ "x-square-hmacsha256-signature": "AAAA" }), MockPosAdapter.signedHeaders(bytes(`${body} `))][i % 3] ?? new Headers();
    return send(body, headers);
  };
  const QUIET = { systemTx: 0, systemQueries: 0, apiTx: 0, apiQueries: 0, rows: 0 };

  it("RT-080: 300 unsigned or wrongly signed calls are refused without any database work, and nothing is kept", async () => {
    const got = await flood("300 calls without a valid signature", 300, stranger);
    expect(got).toMatchObject({ codes: { 400: 300 }, ...QUIET });
  });

  it("RT-080: 20 such calls at once are all refused, again without database work", async () => {
    const got = await flood("20 at once without a valid signature", 20, stranger, true);
    expect(got).toMatchObject({ codes: { 400: 20 }, ...QUIET });
  });

  it("RT-080: a body over 256 KiB is refused with 413 before its signature is checked, even a validly signed one", async () => {
    const big = event("catalog.version.updated", { event_id: "rt-big", data: { type: "x", id: "obj-1", pad: "x".repeat(256 * 1024) } });
    const withLength = MockPosAdapter.signedHeaders(bytes(big), { "content-length": String(bytes(big).length) });
    const got = await flood("validly signed, 256 KiB + a little, sent without and with a length", 2, (i) => (i === 0 ? send(big) : send(big, withLength)));
    expect(got).toMatchObject({ codes: { 413: 2 }, ...QUIET });
    expect(await rows("provider_event_id = 'rt-big'")).toEqual([]);
  });
});
