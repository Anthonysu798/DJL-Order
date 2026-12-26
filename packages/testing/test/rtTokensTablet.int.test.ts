// RT-022 for two shared credentials (specs/14 §4). The counter tablet (08 §7a): its session keeps the manager's user id and
// the whole restaurant's database rights, and only the code narrows it to one store with STAFF rights, so an OWNER of both
// stores sets it up here and it is tried on everything. And a friend's side of a group order (03 CART-015).
// There is no pairing code: a manager's own sign-in turns into the tablet's (POST …/tablet), so none can be tried twice.
// Covered elsewhere: a member limited to A1 on A2 (rtSiblingStore), a friend and other friends' or groups' dishes (groupOrder, groupOrderApi).
import { verifyDoorDashDriveWebhook, verifyUberDirectWebhook } from "@maple/adapters";
import { credentialsRing } from "@maple/core";
import { seedProfile } from "@maple/db/seed";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createTestDb, type TestDb } from "../src/index.ts";
import { partner } from "./deliverect.fixture.ts";
import { deliver, guestReadyToPay, harness, MILK_TEA_OPTIONS, orderFor, type Harness } from "./paymentsFlow.fixture.ts";
import { till } from "./posLink.fixture.ts";
import { A, ORIGIN, PEOPLE, rtApi, splitStores, type RtApi, type Signed } from "./rtTwoStores.fixture.ts";

const id = (k: number): string => `00000000-0000-7000-8000-${String(k).padStart(12, "0")}`;
const V = { expected_version: 0 };
const OFF = { mode: "OFF", radius_m: null, own_driver_fee_cents: null, own_driver_eta_minutes: null };
const CODE = { challenge_id: id(992020), code: "123456" };
const REMOVALS = { removals: [{ order_item_id: id(992021), quantity: 1 }] };
const [S, O, ON] = ["/v1/merchant/stores/:id", "/v1/merchant/orders/:id", "/v1/merchant/onboarding"];
const SHOP = { name: "Rt Store", address_line1: "1 Rt Street", city: "Toronto", province: "ON", postal_code: "M5V 2T6", phone_e164: "+14165550144", cuisine_tags: [], description: null };
/** A body each write accepts, so a refusal is about who is asking. `store_id` is filled in per test. */
const BODIES: Readonly<Record<string, object>> = {
  [`PUT ${S}/busy`]: { extra_minutes: 10 }, [`PUT ${S}/pause`]: { minutes: null, until_resume: true }, [`PATCH ${S}/settings`]: { ...V, description: "rt" },
  [`PUT ${S}/hours`]: { ...V, weekly: [], overrides: [] }, [`PUT ${S}/delivery`]: { ...V, delivery: OFF }, [`POST ${S}/alert-phones`]: { phone_e164: "+14165550142" },
  [`POST ${S}/alert-phones/confirm`]: { phone_e164: "+14165550142", ...CODE }, [`POST ${S}/stop`]: { note: "Two people got sick here.", hours_back: 24 },
  [`POST ${S}/permits`]: { kind: "FOOD_PREMISES", number: "A-123", issuer: "Toronto Public Health", expires_on: "2028-01-01" },
  [`PATCH ${S}/menu/draft`]: { expected_hash: "0".repeat(64), operations: [{ op: "archive_item", stable_key: "salmon_roll" }] }, [`POST ${S}/menu/publish`]: { draft_version_id: id(992022) },
  [`PUT ${S}/availability`]: { kind: "ITEM", stable_key: "salmon_roll", until: null }, [`POST ${S}/members`]: { email: "new@rt.test", role: "STAFF", store_ids: null },
  [`PATCH ${S}/members/:user_id`]: { role: "MANAGER", store_ids: null }, [`POST ${S}/devices`]: { label: "rt" }, [`POST ${S}/tablet`]: { label: "rt" },
  [`POST ${S}/devices/:device_id/heartbeat`]: { on_shift: true }, [`POST ${S}/drivers`]: { name: "Rt", phone_e164: "+14165550143", locale: "en-CA" }, [`POST ${S}/drivers/:driver_id/confirm`]: CODE,
  [`POST ${S}/couriers`]: { provider: "MOCK" }, [`PUT ${S}/couriers/:account_id/updates`]: { signing_key: "rt-synthetic-signing-key" }, [`POST ${S}/pos/square/location`]: { location_id: "SYNTH_LOC_MAIN" }, [`PUT ${S}/pos/taxes`]: { taxes: [], untaxed: null },
  [`POST ${O}/accept`]: { ...V, prep_minutes: 15 }, [`POST ${O}/changes-preview`]: REMOVALS, [`POST ${O}/accept-with-changes`]: { ...V, prep_minutes: 15, ...REMOVALS },
  [`POST ${O}/reject`]: { ...V, reason: "TOO_BUSY" }, [`POST ${O}/preparing`]: V, [`POST ${O}/ready`]: V, [`POST ${O}/adjust-prep`]: { ...V, add_minutes: 5 }, [`POST ${O}/verify-pickup`]: { code: "0000" },
  [`POST ${O}/handover-override`]: { ...V, reason: "rt test" }, [`POST ${O}/cancel-request`]: { ...V, approve: true }, [`POST ${O}/refunds/preview`]: { want: { amount_cents: 100 } },
  [`POST ${O}/refunds`]: { ...V, want: { amount_cents: 100 }, reason: "GOODWILL" }, [`POST ${O}/cannot-fulfil`]: { ...V, reason: "OTHER" }, [`POST ${O}/assign-driver`]: { ...V, driver_id: id(992023) },
  [`POST ${O}/delivery-result`]: { ...V, result: "DELIVERED" }, [`POST ${O}/book-courier`]: { ...V, price_rise_cents: 150 },
  "POST /v1/merchant/payments/connect": {}, "POST /v1/merchant/payments/account-session": { components: ["payouts"] }, [`POST ${ON}/store`]: { merchant_id: A.merchant, ...V, ...SHOP },
  [`POST ${ON}/hours`]: { ...V, weekly: [], overrides: [] }, [`POST ${ON}/fulfillment`]: { ...V, accepts_pickup: true, pickup_instructions: null, delivery: OFF },
  [`POST ${ON}/agreement`]: { agreement_version: "2026-12-01", accepted: true, signed_name: "Rt Tester", fee_payer: "CUSTOMER" }, [`POST ${ON}/submit`]: V, [`POST ${ON}/phone/send`]: {}, [`POST ${ON}/phone/check`]: CODE, [`POST ${ON}/practice-order`]: {},
};
/** 08 §2 and §10: what STAFF may do at their own store. Everything else must answer 403 to the tablet there. */
const STAFF_MAY = new Set([
  `GET ${S}`, `PUT ${S}/busy`, `PUT ${S}/resume`, `GET ${S}/stop`, `GET ${S}/permits`, `GET ${S}/availability`, `PUT ${S}/availability`, `POST ${S}/devices`, `POST ${S}/devices/:device_id/heartbeat`, `GET ${S}/today`, `GET ${S}/events`, `GET ${S}/drivers`,
  `GET ${S}/menu/draft`, `GET ${S}/menu/images/:file`, "GET /v1/merchant/orders", `GET ${O}/messages`, ...["accept", "changes-preview", "accept-with-changes", "reject", "preparing", "ready", "adjust-prep", "verify-pickup", "assign-driver", "delivery-result", "book-courier", "pos-canceled"].map((a) => `POST ${O}/${a}`),
]);
/** They name no store; what they answer is looked at below. */
const NO_STORE = new Set(["GET /v1/merchant/me", "GET /v1/merchant/events", `POST ${ON}/business`, "POST /v1/merchant/pos/square/finish"]);
/** Refused before any store is looked at, so the same for every store: setup is never done on a tablet, payouts need a fresh sign-in. */
const early = (key: string): number | null => (key.includes(` ${ON}`) ? 403 : key.startsWith("POST /v1/merchant/payments/") ? 401 : null);
const NAMED_BY_QUERY = new Set(["GET /v1/merchant/orders", "GET /v1/merchant/payments", `GET ${ON}`]);

interface Answer { readonly status: number; readonly text: string; readonly cookies: string[] }
interface Route { readonly key: string; readonly method: string; readonly path: string }
let db: TestDb;
let h: Harness;
let api: RtApi;
let n = 0;
let [a1Order, a2Order, a2Name] = ["", "", ""];

/** The first frames of a live stream; it writes what it has at once. */
async function firstFrames(res: Response): Promise<string> {
  const reader = res.body?.getReader();
  let text = "";
  while (reader) {
    const next = await Promise.race([reader.read(), new Promise<null>((done) => { setTimeout(() => done(null), 1500); })]);
    if (!next || next.done) break;
    text += new TextDecoder().decode(next.value);
  }
  await reader?.cancel();
  return text;
}
async function send(who: Signed | null, method: string, path: string, body?: unknown, headers: Record<string, string> = {}): Promise<Answer> {
  const res = await api.app.request(path, {
    method, headers: { "Content-Type": "application/json", Origin: ORIGIN, "Idempotency-Key": `rt-tablet-${++n}`, ...(who ? { cookie: who.cookie, "X-CSRF-Token": who.csrf } : {}), ...headers },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  return { status: res.status, text: res.headers.get("content-type")?.includes("event-stream") ? await firstFrames(res) : await res.text(), cookies: res.headers.getSetCookie() };
}
const read = <T>(a: Answer) => JSON.parse(a.text) as T;
/** Every route under an address, once each (the router lists one entry per handler). */
const registered = (area: string): Route[] => [...new Map(api.app.routes.filter((r) => r.method !== "ALL" && `${r.path}/`.startsWith(area)).map((r) => [`${r.method} ${r.path}`, { key: `${r.method} ${r.path}`, method: r.method, path: r.path }])).values()];

/** One route as it is called for a store and an order of that store. */
function callFor(r: Route, storeId: string, orderId: string): [method: string, path: string, body?: unknown] {
  const path = r.path.replace(":id", r.path.startsWith(O) ? orderId : storeId).replace(":order_id", orderId).replace(":file", `${"ab".repeat(32)}.jpg`).replace(":month", "2027-01").replace(":phone_id", "0123456789abcdef").replace(/:[a-z_]+/g, id(992099));
  if (r.method === "GET") return [r.method, NAMED_BY_QUERY.has(r.key) ? `${path}?store_id=${storeId}` : path];
  return [r.method, path, r.path.includes("/:id") ? BODIES[r.key] : { ...BODIES[r.key], store_id: storeId }];
}

/** Turns a person's fresh sign-in into a tablet for A1, as the settings page does. */
async function tabletBy(email: string): Promise<{ tablet: Signed; deviceId: string }> {
  const made = await send(await api.signIn(email), "POST", `/v1/merchant/stores/${A.a1}/tablet`, { label: "Counter" });
  if (made.status !== 200) throw new Error(`no tablet: ${made.status}`);
  const value = (name: string) => made.cookies.map((c) => c.split(";")[0] ?? "").find((c) => c.startsWith(`${name}=`))?.slice(name.length + 1) ?? "";
  const csrf = value("__Host-maple_csrf");
  return { tablet: { cookie: `__Host-maple_session=${value("__Host-maple_session")}; __Host-maple_csrf=${csrf}`, csrf }, deviceId: read<{ device_id: string }>(made).device_id };
}

beforeAll(async () => {
  db = await createTestDb();
  await seedProfile(db.owner, "dev");
  h = harness(db);
  const paid = async (): Promise<string> => {
    const c = await guestReadyToPay(h, ++n);
    await deliver(h, h.mock.simulateConfirm(c.clientSecret, "authorize"));
    return (await orderFor(db.owner, c.checkoutId))?.id ?? "";
  };
  [a1Order, a2Order] = [await paid(), await paid()];
  await splitStores(db);
  await db.owner.query("UPDATE orders SET store_id = $2, version = version + 1 WHERE id = $1", [a2Order, A.a2]);
  a2Name = (await db.owner.query<{ name: string }>("SELECT name FROM stores WHERE id = $1", [A.a2])).rows[0]?.name ?? "";
  const refuse = (): never => { throw new Error("no courier company is called in this file"); };
  const t = till(h.sys.pool, h.clock); // everything is wired, so no route says "not set up" before it looks at who is asking
  api = rtApi(db, {
    clock: h.clock, payments: h.mock, admin: { ...h.sys, requireMfa: false }, groupPool: h.sys.pool,
    pos: { till: t.work, square: t.link, deliverect: partner(h.sys.pool, h.clock).services.deliverect, livemode: false },
    couriers: { access: { key: credentialsRing("66".repeat(32)), uberDirect: refuse, doorDashDrive: refuse, mock: h.courier }, verify: { UBER_DIRECT: verifyUberDirectWebhook, DOORDASH_DRIVE: verifyDoorDashDriveWebhook }, livemode: false },
  });
});
afterAll(async () => { await db.dispose(); });

describe("RT-022: a counter tablet of store A1, set up by the owner of A1 and A2", () => {
  let tablet: Signed;
  let deviceId: string;
  let owner: Signed;
  beforeAll(async () => { ({ tablet, deviceId } = await tabletBy(PEOPLE.owner.email)); owner = await api.signIn(PEOPLE.owner.email); });
  const storeRoutes = () => registered("/v1/merchant/").filter((r) => !NO_STORE.has(r.key));

  it("ground: the owner reaches both stores, and the tablet its own", async () => {
    for (const store of [A.a1, A.a2]) expect((await send(owner, "GET", `/v1/merchant/stores/${store}`)).status).toBe(200);
    expect((await send(owner, "GET", `/v1/merchant/orders/${a2Order}/messages`)).status).toBe(200);
    expect((await send(tablet, "GET", `/v1/merchant/stores/${A.a1}`)).status).toBe(200);
    expect((await send(tablet, "GET", `/v1/merchant/orders?store_id=${A.a1}`)).text).toContain(a1Order);
    expect(storeRoutes().length).toBeGreaterThan(75);
  });

  it("RT-022: a store tablet gets 404 from every restaurant route for the sibling store its owner also has, and changes nothing there", async () => {
    const state = async () => (await db.owner.query("SELECT (SELECT to_jsonb(s)::text FROM stores s WHERE s.id = $1) AS store, (SELECT to_jsonb(o)::text FROM orders o WHERE o.id = $2) AS placed, (SELECT count(*)::int FROM merchant_devices d WHERE d.store_id = $1) AS devices", [A.a2, a2Order])).rows;
    const before = await state();
    const wrong: string[] = [];
    for (const r of storeRoutes()) {
      const a = await send(tablet, ...callFor(r, A.a2, a2Order));
      if (a.status !== (early(r.key) ?? 404) || a.text.includes(a2Name)) wrong.push(`${r.key} answered ${a.status}`);
    }
    expect(wrong).toEqual([]);
    expect(await state()).toEqual(before);
  });

  it("RT-022: a store tablet has STAFF rights only at its own store: team, payouts, settings, till, couriers, refunds and setup answer 403", async () => {
    const wrong: string[] = [];
    // Approving a cancel is a refund; without an open request the route answers 409 before it looks at the role.
    await db.owner.query("INSERT INTO order_events (order_id, type, dimension, actor_kind, data, occurred_at) VALUES ($1, 'order.cancel_requested', 'NOTE', 'CUSTOMER', '{}', $2)", [a1Order, h.clock.now()]);
    for (const r of storeRoutes().filter((x) => !STAFF_MAY.has(x.key))) {
      const a = await send(tablet, ...callFor(r, A.a1, a1Order));
      if (a.status !== (early(r.key) ?? 403)) wrong.push(`${r.key} answered ${a.status} ${a.text.slice(0, 120)}`);
    }
    expect(wrong).toEqual([]);
  });

  it("RT-022: asked without a store, the tablet's stores, board and live stream hold only its own store", async () => {
    const me = read<{ stores: { id: string; role: string }[] }>(await send(tablet, "GET", "/v1/merchant/me"));
    expect(me.stores).toMatchObject([{ id: A.a1, role: "STAFF" }]);
    for (const view of ["live", "today", "missed"]) {
      const board = await send(tablet, "GET", `/v1/merchant/orders?view=${view}`);
      expect(board.status).toBe(200);
      for (const mark of [A.a2, a2Order, a2Name]) expect(board.text).not.toContain(mark);
    }
    const [mine, owners] = [await send(tablet, "GET", "/v1/merchant/events?after=0"), await send(owner, "GET", "/v1/merchant/events?after=0")];
    expect([owners.text.includes(a1Order), owners.text.includes(a2Order)]).toEqual([true, true]); // ground: the events are there to be seen
    expect([mine.status, mine.text.includes(a1Order), mine.text.includes(a2Order)]).toEqual([200, true, false]);
  });

  it("RT-022: a store tablet can't change the business, open a store or finish the owner's Square link", async () => {
    const business = { merchant_id: A.merchant, legal_name: "Rt Legal Inc", operating_name: "Rt Taken Over", business_type: "CORPORATION", business_number: null, gst_hst_number: null, qst_number: null, contact_email: "rt@example.test", contact_phone_e164: "+14165550145" };
    expect((await send(tablet, "POST", `${ON}/business`, business)).status).toBe(403);
    expect((await send(tablet, "POST", `${ON}/store`, { merchant_id: A.merchant, ...SHOP })).status).toBe(403);
    expect([400, 403, 404]).toContain((await send(tablet, "POST", "/v1/merchant/pos/square/finish", { code: "rt-code", state: "A".repeat(43) })).status);
    expect((await db.owner.query("SELECT 1 FROM stores WHERE merchant_id = $1", [A.merchant])).rowCount).toBe(2);
  });

  it("RT-022: a store tablet is not its owner's own account: profile, addresses, cards, credits, passkeys, orders and staff pages stay shut", async () => {
    await db.owner.query("UPDATE orders SET user_id = $2, version = version + 1 WHERE id = $1", [a1Order, PEOPLE.owner.id]);
    expect((await send(owner, "GET", "/v1/me")).status).toBe(200); // ground
    expect((await send(owner, "GET", `/v1/orders/${a1Order}/track`)).status).toBe(200);
    expect((await send(tablet, "GET", `/v1/orders/${a1Order}/track`)).status).toBe(404);
    const wrong: string[] = [];
    for (const r of [...registered("/v1/me/"), ...registered("/v1/auth/passkeys/"), ...registered("/v1/admin/")]) {
      const a = await send(tablet, r.method, r.path.replace(/:[a-z_]+/g, id(992098)), r.method === "GET" ? undefined : {});
      if (![400, 401, 404].includes(a.status)) wrong.push(`${r.key} answered ${a.status}`);
    }
    expect(wrong).toEqual([]);
  });

  it("RT-022: a tablet that was taken away is signed out of every restaurant route at once, the live stream included", async () => {
    expect((await send(owner, "DELETE", `/v1/merchant/stores/${A.a1}/devices/${deviceId}`)).status).toBe(200);
    const open: string[] = [];
    for (const r of registered("/v1/merchant/")) { const a = await send(tablet, ...callFor(r, A.a1, a1Order)); if (a.status !== 401) open.push(`${r.key} answered ${a.status}`); }
    expect(open).toEqual([]);
  });

  it("RT-022: a tablet stops when the manager who set it up loses that store or leaves the restaurant", async () => {
    const theirs = (await tabletBy(PEOPLE.manager.email)).tablet;
    const status = async () => (await send(theirs, "GET", `/v1/merchant/orders?store_id=${A.a1}`)).status;
    const limitTo = (store: string) => db.owner.query("UPDATE merchant_members SET store_ids = ARRAY[$1]::uuid[] WHERE merchant_id = $2 AND user_id = $3", [store, A.merchant, PEOPLE.manager.id]);
    expect(await status()).toBe(200); // ground
    await limitTo(A.a2);
    expect(await status()).toBe(401);
    await limitTo(A.a1);
    expect(await status()).toBe(200);
    await db.owner.query("DELETE FROM merchant_members WHERE merchant_id = $1 AND user_id = $2", [A.merchant, PEOPLE.manager.id]);
    expect(await status()).toBe(401);
  });
});

describe("RT-022: the link of a group order", () => {
  const TEA = { op: "add", item_key: "classic_milk_tea", quantity: 1, options: MILK_TEA_OPTIONS };
  async function group(host: Signed | null) {
    const made = read<{ cart: { cart_id: string }; cart_token?: string }>(await send(host, "POST", "/v1/carts", { store_slug: "boba-lab-king", fulfillment: "PICKUP" }));
    const token: Record<string, string> = made.cart_token ? { "X-Cart-Token": made.cart_token } : {};
    const started = await send(host, "POST", `/v1/carts/${made.cart.cart_id}/group`, { organizer_name: "Alex", limit_cents: null, closes_in_minutes: 60 }, token);
    expect(started.status).toBe(200);
    return { id: made.cart.cart_id, token, key: new URL(read<{ join_url: string }>(started).join_url).hash.slice(3) };
  }
  const join = async (g: { id: string; key: string }, name: string) => { const r = await send(null, "POST", `/v1/groups/${g.id}/join`, { key: g.key, name }); return { ...r, as: { cookie: (r.cookies[0] ?? "").split(";")[0] ?? "" } }; };

  it("RT-022: a group link's key that is cut, longer, in other letters or empty opens nothing and lets nobody in", async () => {
    const g = await group(null);
    const other = g.key.toLowerCase() === g.key ? g.key.toUpperCase() : g.key.toLowerCase();
    for (const key of [g.key.slice(0, 42), g.key.slice(0, 8), `${g.key}A`, other, `${g.key.slice(0, 42)}%`, "", " ".repeat(43)]) {
      for (const [path, body] of [["look", { key }], ["join", { key, name: "Mei" }]] as const) expect([400, 404], `${path} ${key.length}`).toContain((await send(null, "POST", `/v1/groups/${g.id}/${path}`, body)).status);
    }
    expect((await db.owner.query("SELECT 1 FROM group_members WHERE cart_id = $1", [g.id])).rowCount).toBe(0);
    expect((await join(g, "Mei")).status).toBe(200); // ground: the right key still works
  });

  it("RT-022: a friend never reads the signed-in organizer's email, account id or cart, on any answer", async () => {
    const g = await group(await api.signIn(PEOPLE.owner.email));
    const look = await send(null, "POST", `/v1/groups/${g.id}/look`, { key: g.key });
    const mei = await join(g, "Mei");
    const answers = [look, mei, await send(null, "PATCH", `/v1/groups/${g.id}/lines`, { operations: [TEA] }, mei.as), await send(null, "GET", `/v1/groups/${g.id}`, undefined, mei.as)];
    expect(answers.map((a) => a.status)).toEqual([200, 200, 200, 200]);
    for (const a of answers) for (const secret of [PEOPLE.owner.email, "chatime.test", PEOPLE.owner.id, g.id, g.key]) expect(a.text).not.toContain(secret);
  });

  it("RT-022: once the organizer closes the group its link lets nobody in and a friend's cookie changes nothing", async () => {
    const g = await group(null);
    const mei = await join(g, "Mei");
    expect((await send(null, "PATCH", `/v1/groups/${g.id}/lines`, { operations: [TEA] }, mei.as)).status).toBe(200); // ground
    expect((await send(null, "PATCH", `/v1/carts/${g.id}/group`, { closed: true }, g.token)).status).toBe(200);
    const lines = async () => (await db.owner.query("SELECT to_jsonb(i)::text AS row FROM cart_items i WHERE cart_id = $1", [g.id])).rows;
    const before = await lines();
    expect(before).toHaveLength(1);
    expect([(await send(null, "POST", `/v1/groups/${g.id}/look`, { key: g.key })).status, (await join(g, "Zed")).status]).toEqual([404, 404]);
    expect((await send(null, "PATCH", `/v1/groups/${g.id}/lines`, { operations: [TEA] }, mei.as)).status).toBe(409);
    expect((await send(null, "PUT", `/v1/groups/${g.id}/done`, { done: true }, mei.as)).status).toBe(409);
    expect(await lines()).toEqual(before);
  });
});
