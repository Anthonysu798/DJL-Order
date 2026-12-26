// Red team, track C (specs/14 RT-040, RT-080): Deliverect's messages at POST /v1/webhooks/deliverect/*. One secret for every
// restaurant; the message names its store by `channelLinkId`. Store B (another merchant) is linked and switched on; the
// attacker is an outsider who knows B's link id. Three ways the api can run (apps/api/src/posConfig.ts, line 55):
//   secure: DELIVERECT_WEBHOOK_SECRET set. open: no secret and MAPLE_ENV local or ci (every store is listened to).
//   hosted: no secret and any other MAPLE_ENV (only `review_only` stores are listened to).
// Without a secret the signing key is the link id inside the message, so anyone can sign. Each test states the safe
// behaviour; one that fails is a finding and stays failing.
// Already covered elsewhere and not repeated: deliverect.int.test.ts "without a good code nothing is linked", "another
// restaurant's owner can't take over a link that is in use", "only a test store may link and is listened to", "a repeat
// within ten minutes is answered and does nothing"; deliverectTickets.int.test.ts "a message for another link, an unknown
// order, an old time or a bad signature changes nothing", "S8: the same message id about another order changes nothing".
import { randomBytes, randomUUID } from "node:crypto";
import { readDeliverectHook, syntheticDeliverectMenu } from "@maple/adapters";
import { getPosLink, processPosEvents, runPosSyncs, startDeliverectLink, type SyncWaits } from "@maple/core";
import { fixedClock } from "@maple/domain";
import { seedProfile } from "@maple/db/seed";
import type { Pool } from "pg";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { createTestDb, type TestDb } from "../src/index.ts";
import { api, partner, registration, say, SECRET, type Partner } from "./deliverect.fixture.ts";
import { A, B, PEOPLE, actorOf, splitStores } from "./rtTwoStores.fixture.ts";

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

type Kind = Parameters<typeof say>[1];
type App = ReturnType<typeof api>;
const LINK_B = "61aa00000000000000000b0b";
const LOC_B = "5caa0000000000000000b0b0";
const MINUTE = 60_000;
const clock = fixedClock("2027-01-15T17:00:00Z");
const waits: SyncWaits = new Map();
let db: TestDb;
let p: Partner;
let sys: ReturnType<typeof counted>;
let rw: ReturnType<typeof counted>;
let secure: App;
let open: App;
let hosted: App;

const services = (): NonNullable<Partner["services"]["deliverect"]> => { const d = p.services.deliverect; if (!d) throw new Error("no Deliverect services"); return d; };
/** The same api without our own secret: the fixture only builds the secure one. */
const without = (testStoresOnly: boolean): App => {
  const d = services();
  return api({ ...p, services: { ...p.services, deliverect: { ...d, link: { ...d.link, testStoresOnly }, read: (kind, raw, headers) => readDeliverectHook(kind, raw, headers, { secret: null, clock }) } } }, rw.pool, clock);
};
const count = async (from: string, args: unknown[] = []): Promise<number> => (await db.owner.query<{ n: number }>(`SELECT count(*)::int AS n FROM ${from}`, args)).rows[0]?.n ?? -1;
const keptAll = () => count("inbound_webhooks WHERE provider = 'deliverect'");
interface Victim { store: string; why: string | null; busy: number; link: string }
const victim = async (): Promise<Victim | undefined> => (await db.owner.query<Victim>(
  "SELECT s.status AS store, s.pause_reason AS why, s.busy_extra_minutes AS busy, c.status AS link FROM stores s JOIN pos_connections c ON c.store_id = s.id AND c.external_location_id = $2 WHERE s.id = $1", [B.store, LINK_B])).rows[0];
const UP: Victim = { store: "LIVE", why: null, busy: 0, link: "ACTIVE" };
/** Puts B back as it was, so that one finding does not hide the next. */
const restore = async (): Promise<void> => {
  await db.owner.query("UPDATE stores SET status = 'LIVE', pause_reason = NULL, paused_until = NULL, busy_extra_minutes = 0, busy_until = NULL, version = version + 1 WHERE id = $1 AND (status <> 'LIVE' OR busy_extra_minutes > 0)", [B.store]);
  await db.owner.query("UPDATE pos_connections SET status = 'ACTIVE', last_error = NULL WHERE store_id = $1 AND external_location_id = $2 AND (status <> 'ACTIVE' OR last_error IS NOT NULL)", [B.store, LINK_B]);
  clock.advance(11 * MINUTE); // past the ten minutes in which the same bytes count as a repeat
};
const sync = async (): Promise<void> => { await processPosEvents(p.work); await runPosSyncs(p.work, waits); };
/** Every kind of message about `linkId`, in Deliverect's own shapes. */
const messages = (linkId: string): readonly (readonly [Kind, unknown])[] => [
  ["busy", { accountId: "a", locationId: LOC_B, channelLinkId: linkId, status: "PAUSED" }],
  ["menu", syntheticDeliverectMenu(linkId)],
  ["sold-out", { accountId: "a", locationId: LOC_B, channelLinkId: linkId, operations: [{ action: "snooze", data: { items: [{ plu: "NDL-01", snoozeStart: clock.now().toISOString(), snoozeEnd: new Date(clock.now().getTime() + 60 * MINUTE).toISOString() }] } }] }],
  ["status", { orderId: "61bb", status: 20, channelOrderId: randomUUID(), channelLink: linkId }],
  ["register", registration("active", "", linkId, LOC_B)],
  ["register", registration("register", "DJL-AAAA-BBBB-CCCC-DDDD", linkId, LOC_B)],
  ["register", registration("inactive", "", linkId, LOC_B)],
];
/** All of them, each signed with `key`; the answers in order. */
const sayAll = async (app: App, linkId: string, key: string): Promise<number[]> => {
  const answers: number[] = [];
  for (const [kind, body] of messages(linkId)) answers.push((await say(app, kind, body, key)).status);
  return answers;
};

beforeAll(async () => {
  db = await createTestDb();
  await seedProfile(db.owner, "dev");
  await splitStores(db);
  await db.owner.query("UPDATE capabilities SET enabled = true WHERE key = 'pos.deliverect'");
  sys = counted(db.poolAs("app_system"));
  rw = counted(db.poolAs("app_rw"));
  p = partner(sys.pool, clock);
  secure = api(p, rw.pool, clock);
  open = without(false);
  hosted = without(true);
  const code = (await startDeliverectLink(services().link, await actorOf(db, B.owner), B.store, clock.now())).code;
  expect((await say(secure, "register", registration("register", code, LINK_B, LOC_B))).status).toBe(200);
  expect((await say(secure, "register", registration("active", "", LINK_B, LOC_B))).status).toBe(200);
});
afterEach(restore);
afterAll(async () => { await db.dispose(); });

// Without our secret on a developer's machine or in CI every signed message is believed, on purpose: there is no real store, and
// container.ts allows it only with dev shortcuts (local or ci, on a loopback address). apps/api/src/posConfig.test.ts holds that gate.
describe("RT-040: an outsider who knows another store's link id", () => {
  it("RT-040: the ground: B is live, linked and switched on, and is not a test store", async () => {
    expect(await victim()).toEqual(UP);
    expect(await count("stores WHERE id = $1 AND NOT review_only", [B.store])).toBe(1);
  });

  it("RT-040: with our secret set, messages signed with the link id, a guess or the wrong secret are refused on every address and change nothing", async () => {
    const before = await keptAll();
    const answers = [...await sayAll(secure, LINK_B, LINK_B), ...await sayAll(secure, LINK_B, "deliverect"), ...await sayAll(secure, LINK_B, `${SECRET} `)];
    expect(answers).toEqual(Array.from({ length: 21 }, () => 400));
    expect({ victim: await victim(), kept: await keptAll() - before }).toEqual({ victim: UP, kept: 0 });
  });

  it("RT-040: with no secret on a hosted environment, no message anyone can sign reaches a store that is not review_only", async () => {
    const answers = await sayAll(hosted, LINK_B, LINK_B);
    expect({ answers, victim: await victim() }).toEqual({ answers: [400, 400, 400, 400, 400, 400, 400], victim: UP });
  });

  it("RT-040: with the Deliverect switch off for everyone, even a correctly signed message pauses no store (the switch is the stop if the shared secret leaks)", async () => {
    await db.owner.query("UPDATE capabilities SET enabled = false WHERE key = 'pos.deliverect'");
    try {
      const busy = await say(secure, "busy", { accountId: "a", locationId: LOC_B, channelLinkId: LINK_B, status: "PAUSED" });
      const afterBusy = await victim();
      await restore();
      const left = await say(secure, "register", registration("inactive", "", LINK_B, LOC_B));
      console.info(`RT-040 measured · switch off, our secret's signature · busy ${busy.status} ${JSON.stringify(busy.body)} · inactive ${left.status}`);
      expect({ afterBusy, afterInactive: await victim() }).toEqual({ afterBusy: UP, afterInactive: UP });
    } finally { await db.owner.query("UPDATE capabilities SET enabled = true WHERE key = 'pos.deliverect'"); }
  });
});

describe("RT-040: Register", () => {
  it("RT-040: Register with a wrong code is refused and writes no row, whoever pressed it", async () => {
    const before = await keptAll();
    const unknown = "61aa0000000000000000dead";
    const res = await say(secure, "register", registration("register", "DJL-AAAA-BBBB-CCCC-DDDD", unknown, LOC_B)); // signed by Deliverect: any of its customers can press Register
    expect({ status: res.status, links: await count("pos_connections WHERE external_location_id = $1", [unknown]), rows: await keptAll() - before }).toEqual({ status: 400, links: 0, rows: 0 });
  });

});

describe("RT-080: floods", () => {
  interface Tally { codes: Record<string, number>; systemTx: number; systemQueries: number; apiTx: number; apiQueries: number; rows: number; ms: number }
  const flood = async (label: string, n: number, one: (i: number) => Promise<{ status: number }>, atOnce = false): Promise<Tally> => {
    for (const c of [sys.n, rw.n]) { c.connects = 0; c.queries = 0; }
    const before = await keptAll();
    const started = Date.now();
    const statuses: number[] = [];
    if (atOnce) statuses.push(...(await Promise.all(Array.from({ length: n }, (_, i) => one(i)))).map((r) => r.status));
    else for (let i = 0; i < n; i++) statuses.push((await one(i)).status);
    const codes: Record<string, number> = {};
    for (const s of statuses) codes[s] = (codes[s] ?? 0) + 1;
    const tally = { codes, systemTx: sys.n.connects, systemQueries: sys.n.queries, apiTx: rw.n.connects, apiQueries: rw.n.queries, ms: Date.now() - started, rows: await keptAll() - before };
    console.info(`RT-080 measured · ${label} · ${JSON.stringify(tally)}`);
    return tally;
  };
  /** Database work that nobody limited: none at all, or at least two calls in three were turned away with 429. */
  const unlimitedWork = (t: Tally, n: number): number => ((t.codes["429"] ?? 0) >= (2 * n) / 3 ? 0 : t.systemTx + t.systemQueries + t.apiTx + t.apiQueries);
  /** A stranger's call about a link nobody has, signed the only way a stranger can: with that id. */
  const stranger = (app: App) => (i: number): Promise<{ status: number }> => {
    const linkId = randomBytes(12).toString("hex");
    const all = messages(linkId);
    const [kind, body] = all[i % all.length] ?? ["busy", {}];
    return say(app, kind, body, linkId);
  };
  const junk = (i: number): Promise<{ status: number }> => Promise.resolve(secure.request(`/v1/webhooks/deliverect/${["register", "menu", "status", "sold-out", "busy"][i % 5] ?? "busy"}`, {
    method: "POST", body: i % 2 ? `junk-${i}` : JSON.stringify({ channelLinkId: LINK_B, status: "PAUSED" }), headers: i % 3 ? { "x-server-authorization-hmac-sha256": "ab".repeat(32) } : {},
  }));

  it("RT-080: with our secret set, 300 calls without its signature (60 to each address) do no database work and keep nothing", async () => {
    const unsigned = await flood("secure: 300 unsigned or junk-signed, 60 per address", 300, junk);
    const selfSigned = await flood("secure: 300 signed with the link id", 300, stranger(secure));
    for (const t of [unsigned, selfSigned]) expect(t).toMatchObject({ codes: { 400: 300 }, systemTx: 0, systemQueries: 0, apiTx: 0, apiQueries: 0, rows: 0 });
  });

  it("RT-080: with no secret on a hosted environment, 300 calls anyone can sign keep no row and are limited or cost no database work", async () => {
    const t = await flood("hosted: 300 signed with the link id, unknown links, all kinds", 300, stranger(hosted));
    expect({ rows: t.rows, unlimitedWork: unlimitedWork(t, 300) <= 30 ? "little" : `${unlimitedWork(t, 300)} transactions and queries` }, JSON.stringify(t)).toEqual({ rows: 0, unlimitedWork: "little" });
  });

  it("RT-080: 20 calls at once are all answered, none with an error of ours, in every way the api can run", async () => {
    const tallies = [await flood("secure: 20 at once", 20, stranger(secure), true), await flood("hosted: 20 at once", 20, stranger(hosted), true), await flood("open: 20 at once", 20, stranger(open), true)];
    expect(tallies.flatMap((t) => Object.keys(t.codes)).every((c) => c === "400" || c === "429"), JSON.stringify(tallies)).toBe(true);
  });

  it("RT-080: a body over the limit is refused with 413 before the signature or the database is looked at (menu 8 MiB, the others 256 KiB)", async () => {
    const menu = syntheticDeliverectMenu(LINK_B).map((m) => ({ ...m, description: "x".repeat(8 * 1024 * 1024) }));
    const busy = { accountId: "a", locationId: LOC_B, channelLinkId: LINK_B, status: "PAUSED", pad: "x".repeat(256 * 1024) };
    // Both carry our real secret's signature: only their size is wrong.
    const t = await flood("secure: validly signed and too large", 2, (i) => (i === 0 ? say(secure, "menu", menu) : say(secure, "busy", busy)));
    expect({ ...t, victim: await victim() }).toMatchObject({ codes: { 413: 2 }, systemTx: 0, systemQueries: 0, rows: 0, victim: UP });
  });
});

// Last: it ends B's link, which the tests above need.
describe("RT-040: a link id that moves to another store", () => {
  it("RT-040: a link id registered again for a second store never gives that store the menu sent for the first", async () => {
    const second = { store: A.a2, owner: await actorOf(db, PEOPLE.owner.id), location: "5caa0000000000000000a2a2" };
    expect((await say(secure, "menu", syntheticDeliverectMenu(LINK_B))).status).toBe(200); // B's menu, from Deliverect itself
    await sync();
    expect((await say(secure, "register", registration("inactive", "", LINK_B, LOC_B))).status).toBe(200); // B leaves
    clock.advance(MINUTE);
    const code = (await startDeliverectLink(services().link, second.owner, second.store, clock.now())).code;
    expect((await say(secure, "register", registration("register", code, LINK_B, second.location))).status).toBe(200);
    expect((await say(secure, "register", registration("active", "", LINK_B, second.location))).status).toBe(200);
    const view = async () => (await getPosLink({ pool: p.work.pool, clock, providers: ["DELIVERECT"] }, second.owner, second.store)).link;
    const beforeSync = (await view())?.menu;
    await sync();
    const after = await view();
    const fromB = await count("external_mappings m JOIN pos_connections c ON c.id = m.pos_connection_id WHERE c.store_id = $1", [second.store]);
    expect({ beforeSync, afterSync: after?.menu, readAt: after?.synced_at ?? null, leftOut: after?.left_out, fromB }).toEqual({ beforeSync: "NOT_SENT", afterSync: "NOT_SENT", readAt: null, leftOut: 0, fromB: 0 });
  });
});
