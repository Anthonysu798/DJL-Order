// Red team, track E (specs/14 RT-020, RT-021): code the api runs on the app_system pool. There the row rule is
// `USING (true)`, so only the hand-written WHERE keeps two restaurants apart. Merchant A has stores A1 and A2, B is a stranger.
// Each test states the safe behaviour; one that fails is a finding and stays failing.
// Already covered elsewhere and not repeated: posLink.int.test.ts and deliverect.int.test.ts "only the owner, with a recent
// sign-in, for their own restaurant" (starting a link), ownCourier.int.test.ts "strangers see nothing" (reading), rtSiblingStore
// .int.test.ts (every merchant route for A's staff on A2), adminStores.int.test.ts (a person without a role on three routes).
import { MockPaymentsAdapter, mockGeocoder } from "@maple/adapters";
import { buildApp, buildServices, loadConfig } from "@maple/app-api/testkit";
import {
  acceptOrder, askForPosSync, bindSquareLocation, connectCourier, disconnectCourier, finishSquareLink, getPosLink, getPosTaxes, getStoreCouriers, leavePos, listSquareLocations,
  recheckCourier, setCheckoutAddress, setCourierUpdates, setPosTaxes, startDeliverectLink, startSquareLink, submitToPos, withdrawTicket, type MerchantActor, type OutboxRow, type PosLinkDeps, type PosWorkDeps,
} from "@maple/core";
import { memoryLogger } from "@maple/observability";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createTestDb, type TestDb } from "../src/index.ts";
import { partner, type Partner } from "./deliverect.fixture.ts";
import { KEYS, ownCourier, staff, type OwnCourier } from "./ownCourier.fixture.ts";
import { addressBody, deliver, drain, guestDeliveryCheckout, guestReadyToPay, orderFor } from "./paymentsFlow.fixture.ts";
import { linkTill, stateOf, till, type Till } from "./posLink.fixture.ts";
import { A, B, ORIGIN, PEOPLE, actorOf, rtApi, splitStores } from "./rtTwoStores.fixture.ts";

const CONSOLE = "http://localhost:3001";
/** What these two staff pages always send. */
const QUERY: Readonly<Record<string, string>> = { "/v1/admin/capabilities/impact": "?scope_kind=GLOBAL&scope_value=*", "/v1/admin/areas/impact": "?province=ON&status=OPEN" };
const CUSTOMER_B = "cus-b-0002";
const LINKS = { a1: "5caa00000000000000000a11", b: "5caa00000000000000000b22" } as const;
/** Calls that reach a provider. The rest of an adapter only reads what it was given. */
const REMOTE: ReadonlySet<PropertyKey> = new Set(["listLocations", "listTaxes", "fetchCatalog", "validateOrder", "submitOrder", "lookupOrder", "readOrder", "cancelOrder", "exchangeCode", "refresh", "revoke"]);
let db: TestDb;
let w: OwnCourier;
let t: Till;
let p: Partner;
let link: PosLinkDeps & Till["link"];
let work: PosWorkDeps;
/** "method location" for every call that went out to Square. */
const calls: string[] = [];
const acc = { a1: "", b: "" };
const conn = { a1: "", b: "" };
let ownerA: MerchantActor;
let stranger: MerchantActor;
let forged: MerchantActor;
let n = 4000;

function watched<T extends object>(target: T): T {
  return new Proxy(target, {
    get(o, prop) {
      const value: unknown = Reflect.get(o, prop, o);
      if (typeof value !== "function") return value;
      return (...args: unknown[]): unknown => {
        const at = (args[0] as { externalLocationId?: string } | undefined)?.externalLocationId;
        if (REMOTE.has(prop)) calls.push(at ? `${String(prop)} ${at}` : String(prop));
        return Reflect.apply(value, o, args);
      };
    },
  });
}
const connOf = async (storeId: string): Promise<string> => String((await w.one("SELECT id FROM pos_connections WHERE store_id = $1", [storeId]))["id"]);

beforeAll(async () => {
  db = await createTestDb();
  w = await ownCourier(db);
  await splitStores(db);
  await db.owner.query("UPDATE capabilities SET enabled = true WHERE key = 'pos.deliverect'");
  ownerA = await actorOf(db, PEOPLE.owner.id);
  stranger = await actorOf(db, B.owner);
  // What a wrong role lookup would produce: OWNER everywhere, but the memberships still name only merchant B.
  forged = { userId: B.owner, merchantIds: [B.merchant], roleFor: () => "OWNER" };
  acc.a1 = await w.connect();
  acc.b = (await connectCourier(w.settings, { actor: stranger, storeId: B.store, recentAuthAt: w.h.clock.now() }, { ...KEYS, customer_id: CUSTOMER_B })).accounts[0]?.id ?? "";
  t = till(w.h.sys.pool, w.h.clock);
  t.pos.locations.push({ id: "SECOND", name: "Second", city: "Toronto", active: true, country: "CA", currency: "CAD" });
  await linkTill(t, ownerA, A.a1, {});
  await linkTill(t, stranger, B.store, { merchant: "SELLER_B", location: "SECOND" });
  conn.a1 = await connOf(A.a1);
  conn.b = await connOf(B.store);
  p = partner(w.h.sys.pool, w.h.clock);
  const pos = watched(t.pos);
  link = { ...t.link, adapter: pos, oauth: watched(t.oauth) };
  work = { ...t.work, posAdapter: (x) => (x === "SQUARE" ? pos : null) };
});
afterAll(async () => { await db.dispose(); });

/** NOT_FOUND, or whatever else came of it. */
const answer = async (run: Promise<unknown>): Promise<string> => run.then(() => "DONE", (e: unknown) => (e as { code?: string }).code ?? String(e));
const TABLES = ["pos_connections", "external_mappings", "provider_credentials", "courier_accounts", "stores", "audit_log"] as const;
async function everything(): Promise<Record<string, unknown>> {
  const seen: Record<string, unknown> = {};
  for (const table of TABLES) seen[table] = (await w.one(`SELECT count(*)::int || ' ' || md5(COALESCE(string_agg(x.r, '' ORDER BY x.r), '')) AS h FROM (SELECT to_jsonb(y)::text AS r FROM ${table} y) x`))["h"];
  return seen;
}
/** What an attack got: the answer, the tables it changed, and the calls that left us for a provider. */
async function attack(run: () => Promise<unknown>): Promise<{ answer: string; changed: string[]; provider: number }> {
  const before = await everything();
  const from = calls.length + w.opened.length;
  const got = await answer(run());
  const after = await everything();
  return { answer: got, changed: TABLES.filter((x) => before[x] !== after[x]), provider: calls.length + w.opened.length - from };
}
const REFUSED = { answer: "NOT_FOUND", changed: [], provider: 0 };

type UseCase = readonly [name: string, run: (actor: MerchantActor, storeId: string) => Promise<unknown>];
const now = (): Date => w.h.clock.now();
const POS: readonly UseCase[] = [
  ["getPosLink", (a, s) => getPosLink(link, a, s)],
  ["askForPosSync", (a, s) => askForPosSync(link, a, s)],
  ["startSquareLink", (a, s) => startSquareLink(link, a, s, { recentAuthAt: now(), french: false })],
  ["listSquareLocations", (a, s) => listSquareLocations(link, a, s)],
  ["bindSquareLocation", (a, s) => bindSquareLocation(link, a, s, { locationId: "SYNTH_LOC_MAIN", recentAuthAt: now() })],
  ["getPosTaxes", (a, s) => getPosTaxes(work, a, s)],
  ["setPosTaxes", (a, s) => setPosTaxes(work, a, s, { taxes: [{ tax_id: "SYNTH_TAX_HST_FOOD", category: "EXEMPT" }], untaxed: null }, work.clock.now())],
  ["startDeliverectLink", (a, s) => { const d = p.services.deliverect?.link; if (!d) throw new Error("no Deliverect"); return startDeliverectLink(d, a, s, now()); }],
  ["leavePos", (a, s) => leavePos(link, a, s, now())],
];
const step = (actor: MerchantActor, storeId: string) => ({ actor, storeId, recentAuthAt: now() });
const COURIERS: readonly UseCase[] = [
  ["getStoreCouriers", (a, s) => getStoreCouriers(w.settings, a, s)],
  ["connectCourier", (a, s) => connectCourier(w.settings, step(a, s), { ...KEYS, client_secret: "someone-else's-secret" })],
  ["recheckCourier", (a, s) => recheckCourier(w.settings, step(a, s), acc.a1)],
  ["setCourierUpdates", (a, s) => setCourierUpdates(w.settings, step(a, s), acc.a1, "whsec-of-a-stranger")],
  ["disconnectCourier", (a, s) => disconnectCourier(w.settings, step(a, s), acc.a1)],
];

describe("RT-021: Settings on the system pool", () => {
  it("the ground: A's owner reads A1's till, taxes and courier through these very use cases, and a provider call is counted", async () => {
    expect((await getPosLink(link, ownerA, A.a1)).link).toMatchObject({ provider: "SQUARE", status: "ACTIVE" });
    const from = calls.length;
    expect((await getPosTaxes(work, ownerA, A.a1)).taxes).toHaveLength(2);
    expect(calls.slice(from)).toEqual(["listTaxes SYNTH_LOC_MAIN"]);
    expect((await getStoreCouriers(w.settings, ownerA, A.a1)).accounts.map((x) => x.id)).toEqual([acc.a1]);
    const s = await attack(() => recheckCourier(w.settings, step(ownerA, A.a1), acc.a1));
    expect([s.answer, s.provider, s.changed.includes("courier_accounts")]).toEqual(["DONE", 1, true]);
  });

  it.each([...POS, ...COURIERS])("RT-021: %s answers another merchant's owner like a store that doesn't exist", async (_name, run) => {
    expect(await attack(() => run(stranger, A.a1))).toEqual(REFUSED);
  });

  it.each([...POS, ...COURIERS])("RT-021: %s answers staff and manager of A1 the same about sibling store A2", async (_name, run) => {
    for (const who of [PEOPLE.staff.id, PEOPLE.manager.id]) {
      const actor = await actorOf(db, who);
      expect(await attack(() => run(actor, A.a2))).toEqual(REFUSED);
    }
  });

  it.each(POS)("RT-021: %s checks the store's merchant itself, so a wrong role lookup alone opens no foreign till", async (_name, run) => {
    expect(await attack(() => run(forged, A.a1))).toEqual(REFUSED);
  });

  it("RT-021: another store's courier account can't be named through one's own store", async () => {
    for (const run of COURIERS.slice(2)) expect(await attack(() => run[1](stranger, B.store)), run[0]).toEqual(REFUSED);
  });

  it.each([["the real owner of another store", () => stranger], ["an actor with a wrong role lookup", () => forged]] as const)(
    "RT-021: a Square sign-in started for A2 is never finished by %s, and Square is not asked", async (_name, who) => {
      const { authorize_url } = await startSquareLink(link, ownerA, A.a2, { recentAuthAt: now(), french: false });
      const state = stateOf(authorize_url);
      expect(await attack(() => finishSquareLink(link, who(), { state, code: t.oauth.approve(state) }))).toEqual(REFUSED); // a stolen state
      await db.owner.query("UPDATE provider_connect_states SET user_id = $1 WHERE store_id = $2 AND used_at IS NULL", [B.owner, A.a2]);
      expect(await attack(() => finishSquareLink(link, who(), { state, code: t.oauth.approve(state) }))).toEqual(REFUSED);
    });

  it.each(COURIERS)("RT-021: %s checks the store's merchant itself, so a wrong role lookup alone opens no foreign courier account", async (_name, run) => {
    expect(await attack(() => run(forged, A.a1))).toEqual(REFUSED);
  });
});

describe("RT-021: a customer's courier price", () => {
  const askedOf = (from: number): unknown[] => w.opened.slice(from).map((x) => (x as { externalCustomerId: string }).externalCustomerId);
  beforeAll(async () => { acc.a1 = await w.connect(); }); // the attacks above may have ended it

  it("RT-021: a quote for one store never opens another store's courier account", async () => {
    const c = await guestDeliveryCheckout(w.h, ++n);
    const from = w.opened.length;
    await setCheckoutAddress(w.h.deps, c.actor, c.checkoutId, addressBody());
    expect(askedOf(from)).toEqual([KEYS.customer_id]);
    expect(await w.one("SELECT DISTINCT courier_account_id AS id FROM delivery_quotes WHERE cart_id = $1 AND precision = 'EXACT'", [c.cartId])).toEqual({ id: acc.a1 });
  });

  it("RT-021: an account id of another store or another merchant opens nothing", async () => {
    const own = w.h.deps.fulfillment?.ownCourier;
    const from = w.opened.length;
    expect(await own?.open(A.a1, acc.a1)).toBeTruthy();
    expect(askedOf(from)).toEqual([KEYS.customer_id]);
    for (const [store, account] of [[A.a1, acc.b], [B.store, acc.a1], [A.a2, acc.a1]] as const) expect(await own?.open(store, account)).toBeNull();
    expect(w.opened.length).toBe(from + 1);
  });

  it.each(["DRAFT", "SUSPENDED", "RETIRED"])("RT-021: a store that became %s is refused, and its courier company is not asked", async (status) => {
    const c = await guestDeliveryCheckout(w.h, ++n);
    const from = w.opened.length;
    await db.owner.query("UPDATE stores SET status = $2, version = version + 1 WHERE id = $1", [A.a1, status]);
    try {
      expect(await answer(setCheckoutAddress(w.h.deps, c.actor, c.checkoutId, addressBody()))).not.toBe("DONE");
      expect(askedOf(from)).toEqual([]);
    } finally { await db.owner.query("UPDATE stores SET status = 'LIVE', version = version + 1 WHERE id = $1", [A.a1]); }
  });
});

describe("RT-021: an order whose till link belongs to another store", () => {
  const MAPS = { SQUARE: ["VAR-TEA", "MOD-M", "MOD-S70", "MOD-ICE"], DELIVERECT: ["TEA-1", '["SIZE","SZ-M"]', '["SUGAR","S70"]', '["ICE","ICE-R"]'] } as const;
  async function maps(kind: keyof typeof MAPS): Promise<void> {
    await db.owner.query("DELETE FROM external_mappings WHERE entity <> 'TAX'");
    for (const c of [conn.a1, conn.b]) {
      await db.owner.query("INSERT INTO external_mappings (pos_connection_id, entity, stable_key, external_id) VALUES ($1, 'ITEM', 'classic_milk_tea', $2), ($1, 'MODIFIER_OPTION', 'm', $3), ($1, 'MODIFIER_OPTION', 's70', $4), ($1, 'MODIFIER_OPTION', 'regular', $5)", [c, ...MAPS[kind]]);
    }
  }
  /** Paid at A1, then pointed at `to`, then accepted by A1: the worker sends the ticket. */
  async function accepted(to: string): Promise<string> {
    const c = await guestReadyToPay(w.h, ++n);
    await deliver(w.h, w.h.mock.simulateConfirm(c.clientSecret, "authorize"));
    const o = await orderFor(db.owner, c.checkoutId);
    if (!o) throw new Error("no order");
    await db.owner.query("UPDATE orders SET pos_connection_id = $2, version = version + 1 WHERE id = $1", [o.id, to]);
    await acceptOrder(w.board, staff, { orderId: o.id, expectedVersion: await w.versionOf(o.id), prepMinutes: 15 });
    await drain(w.h);
    return o.id;
  }
  const cancel = async (id: string, deps: PosWorkDeps) => {
    await db.owner.query("UPDATE orders SET fulfillment_status = 'CANCELED', version = version + 1 WHERE id = $1", [id]);
    const row: OutboxRow = { id: "0", topic: "pos.cancel", aggregateId: id, effectKey: `pos-cancel:${id}`, payload: { order_id: id }, attempts: 1 };
    return withdrawTicket(deps, row);
  };
  beforeAll(async () => {
    // Links as they were, whatever the attacks above did.
    await db.owner.query("UPDATE pos_connections SET status = 'ACTIVE', last_error = NULL");
    w.h.clock.advance(60_000);
  });

  it("RT-021: Square: A1's own ticket goes to A1's location, and one pointing at B's link reaches no till, sent or taken back", async () => {
    await maps("SQUARE");
    w.h.handlers["pos.submit"] = (row) => submitToPos(work, row);
    let from = calls.length;
    await accepted(conn.a1);
    expect(calls.slice(from)).toEqual(["validateOrder SYNTH_LOC_MAIN", "submitOrder SYNTH_LOC_MAIN"]);
    from = calls.length;
    const id = await accepted(conn.b);
    expect(await w.one("SELECT pos_connection_id AS c FROM orders WHERE id = $1", [id])).toEqual({ c: conn.b });
    await cancel(id, work);
    expect(calls.slice(from)).toEqual([]);
  });

  describe("Deliverect, where every restaurant shares our one pair of keys", () => {
    const got = (id: string) => p.received.filter((r) => r.body["channelOrderId"] === id).map((r) => `${r.body["status"] === 100 ? "CANCEL" : "ORDER"} ${r.link}`);
    beforeAll(async () => {
      for (const k of ["a1", "b"] as const) await db.owner.query("UPDATE pos_connections SET provider = 'DELIVERECT', external_location_id = $2, credentials_secret_ref = $3 WHERE id = $1", [conn[k], LINKS[k], `deliverect:rt-${k}`]);
      await maps("DELIVERECT");
      w.h.handlers["pos.submit"] = (row) => submitToPos(p.work, row);
    });
    it("the ground: A1's own ticket goes to A1's link", async () => { expect(got(await accepted(conn.a1))).toEqual([`ORDER ${LINKS.a1}`]); });
    it("RT-021: a ticket of A1 pointing at B's link is not sent to B's kitchen", async () => { expect(got(await accepted(conn.b))).toEqual([]); });
    it("RT-021: taking back a ticket of A1 that points at B's link sends B nothing", async () => {
      const id = await accepted(conn.a1);
      await db.owner.query("UPDATE orders SET pos_connection_id = $2, version = version + 1 WHERE id = $1", [id, conn.b]);
      await cancel(id, p.work);
      expect(got(id)).toEqual([`ORDER ${LINKS.a1}`]);
    });
  });
});

describe("RT-020: the staff api for everybody else", () => {
  it("RT-020: every /v1/admin route answers 404 to a merchant and a customer session, and to every write from the customer site", async () => {
    const clock = w.h.clock;
    const signer = rtApi(db, { clock });
    const app = buildApp({
      config: loadConfig({ MAPLE_ENV: "local", WEB_ORIGINS: `${ORIGIN},${CONSOLE}`, ADMIN_ORIGIN: CONSOLE }), logger: memoryLogger("api"), ready: async () => true,
      services: buildServices({
        pool: db.poolAs("app_rw"), clock, pepper: new Uint8Array(32).fill(7), piiKey: new Uint8Array(32).fill(9), geocoder: mockGeocoder(), sender: { sendSignInCode: async () => undefined },
        payments: new MockPaymentsAdapter(), webOrigin: ORIGIN, adminOrigin: CONSOLE, env: "ci", admin: { ...w.h.sys, requireMfa: false },
      }),
    });
    // From the router itself: the public OpenAPI document names no staff route.
    const routes = [...new Set(app.routes.filter((r) => r.path.startsWith("/v1/admin/") && !r.path.includes("*") && r.method !== "ALL").map((r) => `${r.method} ${r.path.replace(/:(\w+)/g, "{$1}")}`))]
      .map((r) => r.split(" ") as [string, string]);
    expect(routes.length).toBeGreaterThan(40);
    const ops = await signer.signIn("ops@test.maple"); // the ground: with a role the same address answers
    expect((await app.request("/v1/admin/exceptions", { headers: { cookie: ops.cookie } })).status).toBe(200);
    const wrong: string[] = [];
    for (const email of [PEOPLE.owner.email, "customer.rt@example.test"]) {
      const who = await signer.signIn(email);
      for (const [method, path] of routes) {
        const url = `${path.replace("{province}", "ON").replace("{key}", "cart.group").replace(/\{\w+\}/g, A.a1)}${QUERY[path] ?? ""}`;
        for (const origin of method === "GET" ? [ORIGIN] : [ORIGIN, CONSOLE]) {
          const res = await app.request(url, { method, headers: { cookie: who.cookie, "X-CSRF-Token": who.csrf, Origin: origin, "Content-Type": "application/json", "Idempotency-Key": `rt-admin-${++n}` }, ...(method === "GET" ? {} : { body: "{}" }) });
          // From the console's own origin a body of the wrong shape may be refused first (400); it still reaches nothing.
          if (res.status !== 404 && !(origin === CONSOLE && res.status === 400)) wrong.push(`${email} ${origin} ${method} ${path} ${res.status}`);
        }
      }
    }
    expect(wrong).toEqual([]);
  });
});
