// RT-020 inside one merchant (specs/14 §4): STAFF and a MANAGER whose `merchant_members.store_ids` names store A1 only
// call every /v1/merchant route with sibling store A2 (same merchant), or with an order, screen, driver, invite or photo
// of A2. Safe: 404, as for a stranger (no existence oracle), nothing of A2 in any answer, no row of A2 changed.
// The same members as raw SQL are in rtSiblingStoreSql.int.test.ts.
import { verifyDoorDashDriveWebhook, verifyUberDirectWebhook } from "@maple/adapters";
import { credentialsRing, encryptPii } from "@maple/core";
import { seedProfile } from "@maple/db/seed";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createTestDb, type TestDb } from "../src/index.ts";
import { partner } from "./deliverect.fixture.ts";
import { deliver, guestReadyToPay, harness, orderFor, type Harness } from "./paymentsFlow.fixture.ts";
import { stateOf, till, type Till } from "./posLink.fixture.ts";
import { A, ORIGIN, PEOPLE, rtApi, splitStores, type RtApi, type Signed } from "./rtTwoStores.fixture.ts";

type Method = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
type Member = "staff" | "manager";
type Route = readonly [method: Method, path: string, body?: unknown];
const id = (n: number): string => `00000000-0000-7000-8000-${String(n).padStart(12, "0")}`;
const SHA = "ab".repeat(32);
/** Things that belong to A2 alone. The order ids are filled in once the orders exist. */
const A2 = { device: id(990011), driver: id(990012), invite: id(990013), courier: id(990014), member: id(990015), order: "", name: "" };
const MARKS = { device: "A2-ONLY TABLET", driver: "Zed A2driver", member: "Zed A2only", memberMail: "z•••@a2only.test", inviteMail: "q•••@a2invite.test" };
let a1Order = "";

const S = "/v1/merchant/stores/{id}";
const O = "/v1/merchant/orders/{id}";
const ON = "/v1/merchant/onboarding";
const V = { expected_version: 0 };
const OFF = { mode: "OFF", radius_m: null, own_driver_fee_cents: null, own_driver_eta_minutes: null };
const CODE = { challenge_id: id(990020), code: "123456" };
const REMOVALS = { removals: [{ order_item_id: id(990021), quantity: 1 }] };
const FILE = new TextEncoder().encode("name,price\nTea,4.50\n");
const store = { store_id: A.a2 };
/** Every route that names a store or an order: {id} is A2, or A2's order under /orders; the other names are A2's too. */
const ROUTES: readonly Route[] = [
  ["GET", S], ["PUT", `${S}/busy`, { extra_minutes: 10 }], ["PUT", `${S}/pause`, { minutes: 15, until_resume: false }], ["PUT", `${S}/resume`],
  ["PATCH", `${S}/settings`, { ...V, description: "rt" }], ["PUT", `${S}/hours`, { ...V, weekly: [], overrides: [] }],
  ["GET", `${S}/delivery`], ["PUT", `${S}/delivery`, { ...V, delivery: OFF }],
  ["GET", `${S}/alert-phones`], ["POST", `${S}/alert-phones`, { phone_e164: "+14165550142" }],
  ["POST", `${S}/alert-phones/confirm`, { phone_e164: "+14165550142", ...CODE }], ["DELETE", `${S}/alert-phones/{phone_id}`],
  ["GET", `${S}/stop`], ["POST", `${S}/stop`, { note: "Two people got sick here.", hours_back: 24 }],
  ["GET", `${S}/permits`], ["POST", `${S}/permits`, { kind: "FOOD_PREMISES", number: "A-123", issuer: "Toronto Public Health", expires_on: "2028-01-01" }],
  ["GET", `${S}/menu/draft`], ["PATCH", `${S}/menu/draft`, { expected_hash: "0".repeat(64), operations: [{ op: "archive_item", stable_key: "salmon_roll" }] }],
  ["DELETE", `${S}/menu/draft`], ["POST", `${S}/menu/draft/validate`], ["POST", `${S}/menu/publish`, { draft_version_id: id(990022) }],
  ["GET", `${S}/availability`], ["PUT", `${S}/availability`, { kind: "ITEM", stable_key: "salmon_roll", until: null }],
  ["POST", `${S}/menu/import/csv`, FILE], ["POST", `${S}/menu/images`, FILE], ["GET", `${S}/menu/images/{file}`],
  ["GET", `${S}/members`], ["POST", `${S}/members`, { email: "new@a2only.test", role: "STAFF", store_ids: null }],
  ["PATCH", `${S}/members/{user_id}`, { role: "MANAGER", store_ids: null }], ["DELETE", `${S}/members/{user_id}`], ["DELETE", `${S}/invites/{invite_id}`],
  ["GET", `${S}/devices`], ["POST", `${S}/devices`, { label: "rt" }], ["POST", `${S}/tablet`, { label: "rt" }],
  ["POST", `${S}/devices/{device_id}/heartbeat`, { on_shift: true }], ["DELETE", `${S}/devices/{device_id}`],
  ["GET", `${S}/today`], ["GET", `${S}/figures?period=7D`], ["GET", `${S}/fee-notice`], ["GET", `${S}/payouts`], ["GET", `${S}/credits`],
  ["GET", `${S}/statements`], ["GET", `${S}/statements/{month}`], ["GET", `${S}/disputes`], ["GET", `${S}/disputes/{order_id}`],
  ["GET", `${S}/drivers`], ["POST", `${S}/drivers`, { name: "Rt", phone_e164: "+14165550143", locale: "en-CA" }],
  ["POST", `${S}/drivers/{driver_id}/code`], ["POST", `${S}/drivers/{driver_id}/confirm`, CODE], ["DELETE", `${S}/drivers/{driver_id}`],
  ["GET", `${S}/couriers`], ["POST", `${S}/couriers`, { provider: "MOCK" }], ["POST", `${S}/couriers/{account_id}/check`],
  ["DELETE", `${S}/couriers/{account_id}`], ["PUT", `${S}/couriers/{account_id}/updates`, {}],
  ["GET", `${S}/pos`], ["POST", `${S}/pos/deliverect/code`], ["POST", `${S}/pos/square/connect`], ["GET", `${S}/pos/square/locations`],
  ["POST", `${S}/pos/square/location`, { location_id: "SYNTH_LOC_MAIN" }], ["GET", `${S}/pos/taxes`], ["PUT", `${S}/pos/taxes`, { taxes: [], untaxed: null }],
  ["POST", `${S}/pos/sync`], ["POST", `${S}/pos/tablet-only`], ["GET", `${S}/events`],
  ["GET", `${O}/messages`], ["POST", `${O}/accept`, { ...V, prep_minutes: 15 }], ["POST", `${O}/changes-preview`, REMOVALS],
  ["POST", `${O}/accept-with-changes`, { ...V, prep_minutes: 15, ...REMOVALS }], ["POST", `${O}/reject`, { ...V, reason: "TOO_BUSY" }],
  ["POST", `${O}/preparing`, V], ["POST", `${O}/ready`, V], ["POST", `${O}/adjust-prep`, { ...V, add_minutes: 5 }],
  ["POST", `${O}/verify-pickup`, { code: "0000" }], ["POST", `${O}/handover-override`, { ...V, reason: "rt test" }],
  ["POST", `${O}/cancel-request`, { ...V, approve: true }], ["GET", `${O}/refunds`], ["POST", `${O}/refunds/preview`, { want: { amount_cents: 100 } }],
  ["POST", `${O}/refunds`, { ...V, want: { amount_cents: 100 }, reason: "GOODWILL" }], ["POST", `${O}/cannot-fulfil`, { ...V, reason: "OTHER" }],
  ["POST", `${O}/assign-driver`, { ...V, driver_id: A2.driver }], ["POST", `${O}/delivery-result`, { ...V, result: "DELIVERED" }],
  ["POST", `${O}/book-courier`, { ...V, price_rise_cents: 150 }], ["POST", `${O}/pos-canceled`],
  // The store is named in the query or the body.
  ["GET", `/v1/merchant/orders?store_id=${A.a2}`], ["GET", `/v1/merchant/orders?store_id=${A.a2}&view=today`], ["GET", `/v1/merchant/orders?store_id=${A.a2}&view=missed`],
  ["GET", `/v1/merchant/payments?store_id=${A.a2}`], ["POST", "/v1/merchant/payments/connect", store],
  ["POST", "/v1/merchant/payments/account-session", { ...store, components: ["payments"] }], ["GET", `${ON}?store_id=${A.a2}`],
  ["POST", `${ON}/store`, { merchant_id: A.merchant, ...store, ...V, name: "Rt Store", address_line1: "1 Rt Street", city: "Toronto", province: "ON", postal_code: "M5V 2T6", phone_e164: "+14165550144", cuisine_tags: [], description: null }],
  ["POST", `${ON}/hours`, { ...store, ...V, weekly: [], overrides: [] }], ["POST", `${ON}/fulfillment`, { ...store, ...V, accepts_pickup: true, pickup_instructions: null, delivery: OFF }],
  // MERCHANT_AGREEMENT_VERSION in packages/contracts; a new version makes this row answer 400, which fails it loudly.
  ["POST", `${ON}/agreement`, { ...store, agreement_version: "2026-12-01", accepted: true, signed_name: "Rt Tester", fee_payer: "CUSTOMER" }],
  ["POST", `${ON}/submit`, { ...store, ...V }], ["POST", `${ON}/phone/send`, store], ["POST", `${ON}/phone/check`, { ...store, ...CODE }], ["POST", `${ON}/practice-order`, store],
];
/** Routes that name no store; the tests below look at what they answer. */
const NO_STORE = ["GET /v1/merchant/me", "GET /v1/merchant/events", "GET /v1/merchant/orders", `GET ${ON}`, `POST ${ON}/business`, "POST /v1/merchant/pos/square/finish"];
const keyOf = ([method, path]: Route): string => `${method} ${(path.split("?")[0] ?? "").replace(/\{(\w+)\}/g, ":$1")}`;
const fill = (path: string): string => path
  .replace("{id}", path.startsWith("/v1/merchant/orders/") ? A2.order : A.a2).replace("{order_id}", A2.order).replace("{device_id}", A2.device)
  .replace("{driver_id}", A2.driver).replace("{invite_id}", A2.invite).replace("{account_id}", A2.courier).replace("{user_id}", A2.member)
  .replace("{file}", `${SHA}.jpg`).replace("{phone_id}", "0123456789abcdef").replace("{month}", "2027-01");

let db: TestDb;
let h: Harness;
let t: Till;
let api: RtApi;
let signed: Record<Member | "owner", Signed>;
let before: Record<string, string[]> = {};
let calls = 0;
/** Every answer staff and manager got, to look through at the end. */
const seen: { readonly who: string; readonly request: string; readonly text: string }[] = [];

/** The first frames of a live stream: it writes what it has at once, then waits two seconds. */
async function firstFrames(res: Response): Promise<string> {
  const reader = res.body?.getReader();
  const decoder = new TextDecoder();
  let text = "";
  while (reader) {
    const next = await Promise.race([reader.read(), new Promise<null>((done) => { setTimeout(() => done(null), 1500); })]);
    if (!next || next.done) break;
    text += decoder.decode(next.value, { stream: true });
  }
  await reader?.cancel();
  return text;
}

async function call(who: Member | "owner", method: Method, path: string, body?: unknown): Promise<{ status: number; text: string }> {
  const file = body instanceof Uint8Array;
  const res = await api.app.request(path, {
    method, headers: { Origin: ORIGIN, cookie: signed[who].cookie, "X-CSRF-Token": signed[who].csrf, "Idempotency-Key": `rt-sibling-${++calls}`, "Content-Type": file ? "application/octet-stream" : "application/json" },
    ...(body === undefined ? {} : { body: file ? new Uint8Array(body) : JSON.stringify(body) }),
  });
  const text = res.headers.get("content-type")?.includes("event-stream") ? await firstFrames(res) : await res.text();
  if (who !== "owner") seen.push({ who, request: `${method} ${path}`, text });
  return { status: res.status, text };
}

/** Every row that is A2's, as the database holds it. */
async function rowsOfA2(): Promise<Record<string, string[]>> {
  const out: Record<string, string[]> = {};
  const mine = "x.store_id = $1";
  const tables = [["stores", "x.id = $1"], ["store_hours", mine], ["store_hours_overrides", mine], ["item_availability", mine], ["menu_versions", mine], ["menu_images", mine],
    ["merchant_devices", mine], ["store_drivers", mine], ["courier_accounts", mine], ["pos_connections", mine], ["orders", mine], ["support_cases", mine], ["safety_incidents", mine], ["store_permits", mine],
    ["order_events", "x.order_id IN (SELECT id FROM orders WHERE store_id = $1)"], ["merchant_invites", "x.merchant_id = $1"], ["merchant_members", "x.merchant_id = $1"]] as const;
  for (const [table, where] of tables) {
    const { rows } = await db.owner.query<{ row: string }>(`SELECT md5(to_jsonb(x)::text) || ' ' || left(to_jsonb(x)::text, 80) AS row FROM ${table} x WHERE ${where} ORDER BY 1`, [table.startsWith("merchant_i") || table === "merchant_members" ? A.merchant : A.a2]);
    out[table] = rows.map((r) => r.row);
  }
  return out;
}

beforeAll(async () => {
  db = await createTestDb();
  await seedProfile(db.owner, "dev");
  h = harness(db);
  const paid = async (n: number): Promise<string> => {
    const c = await guestReadyToPay(h, n);
    await deliver(h, h.mock.simulateConfirm(c.clientSecret, "authorize"));
    return (await orderFor(db.owner, c.checkoutId))?.id ?? "";
  };
  [a1Order, A2.order] = [await paid(951), await paid(952)];
  await splitStores(db);
  // A real paid order of A1 moved to A2: the same merchant, so only `store_id` tells the two apart.
  await db.owner.query("UPDATE orders SET store_id = $2, version = version + 1 WHERE id = $1", [A2.order, A.a2]);
  const add = (sql: string, args: unknown[]) => db.owner.query(sql, args);
  const now = h.clock.now();
  await add("INSERT INTO merchant_devices (id, store_id, user_id, label, last_heartbeat_at, created_at) VALUES ($1, $2, $3, $4, $5, $5)", [A2.device, A.a2, PEOPLE.owner.id, MARKS.device, now]);
  await add("INSERT INTO store_drivers (id, store_id, display_name, phone_e164_enc, phone_hash, status, invited_by) VALUES ($1, $2, $3, $4, '\\x02', 'ACTIVE', $5)",
    [A2.driver, A.a2, MARKS.driver, encryptPii(h.deps.piiKey, "+14165550177"), PEOPLE.owner.id]);
  await add("INSERT INTO users (id, auth_subject, email, display_name) VALUES ($1, 'seed|a2only', 'zed@a2only.test', $2)", [A2.member, MARKS.member]);
  await add("INSERT INTO merchant_members (merchant_id, user_id, role, store_ids) VALUES ($1, $2, 'STAFF', ARRAY[$3]::uuid[])", [A.merchant, A2.member, A.a2]);
  await add("INSERT INTO merchant_invites (id, merchant_id, email_hash, email_masked, role, store_ids, invited_by, expires_at, created_at) VALUES ($1, $2, '\\x03', $3, 'STAFF', ARRAY[$4]::uuid[], $5, $6, $7)",
    [A2.invite, A.merchant, MARKS.inviteMail, A.a2, PEOPLE.owner.id, new Date(now.getTime() + 72 * 3_600_000), now]);
  await add("INSERT INTO courier_accounts (id, store_id, provider, external_customer_id, setup, status, livemode, connected_by, connected_at) VALUES ($1, $2, 'MOCK', 'practice', 'PARTNER', 'ACTIVE', false, $3, $4)",
    [A2.courier, A.a2, PEOPLE.owner.id, now]);
  await add("INSERT INTO menu_images (store_id, sha256, jpeg, created_by, created_at) VALUES ($1, $2, '\\xffd8ffd9', $3, $4)", [A.a2, SHA, PEOPLE.owner.id, now]);
  A2.name = (await db.owner.query<{ name: string }>("SELECT name FROM stores WHERE id = $1", [A.a2])).rows[0]?.name ?? "";
  // Every part a route may need is wired, so no route answers "not set up" before it looks at the store.
  t = till(h.sys.pool, h.clock);
  const refuse = (): never => { throw new Error("no courier company is called in this file"); };
  api = rtApi(db, {
    clock: h.clock, payments: h.mock, admin: { ...h.sys, requireMfa: false },
    pos: { till: t.work, square: t.link, deliverect: partner(h.sys.pool, h.clock).services.deliverect, livemode: false },
    couriers: { access: { key: credentialsRing("66".repeat(32)), uberDirect: refuse, doorDashDrive: refuse, mock: h.courier }, verify: { UBER_DIRECT: verifyUberDirectWebhook, DOORDASH_DRIVE: verifyDoorDashDriveWebhook }, livemode: false },
  });
  signed = { staff: await api.signIn(PEOPLE.staff.email), manager: await api.signIn(PEOPLE.manager.email), owner: await api.signIn(PEOPLE.owner.email) };
});
afterAll(async () => { await db.dispose(); });

describe("the ground under these calls", () => {
  it("RT-020: every /v1/merchant route is on this file's list, so a new one can't skip the sibling-store check", () => {
    const registered = new Set(api.app.routes.filter((r) => r.path.startsWith("/v1/merchant/") && r.method !== "ALL").map((r) => `${r.method} ${r.path}`));
    const listed = new Set([...ROUTES.map(keyOf), ...NO_STORE]);
    expect({ notListed: [...registered].filter((k) => !listed.has(k)), notARoute: [...listed].filter((k) => !registered.has(k)) }).toEqual({ notListed: [], notARoute: [] });
  });

  it("the owner, who has both stores, reaches A2 and what is in it (so a 404 below is about the member, not the address)", async () => {
    const get = async (path: string) => call("owner", "GET", fill(path));
    expect((await get(S)).text).toContain(A2.name);
    expect((await get(`${S}/devices`)).text).toContain(MARKS.device);
    expect((await get(`${S}/drivers`)).text).toContain(MARKS.driver);
    expect((await get(`${S}/members`)).text).toContain(MARKS.memberMail);
    expect((await get(`${S}/couriers`)).text).toContain(A2.courier);
    expect((await get(`${S}/menu/images/{file}`)).status).toBe(200);
    expect((await get(`${O}/messages`)).status).toBe(200);
    expect((await get(`/v1/merchant/orders?store_id=${A.a2}`)).text).toContain(A2.order);
    before = await rowsOfA2();
    const empty = Object.entries(before).filter(([, rows]) => rows.length === 0).map(([table]) => table);
    expect(empty.filter((table) => !["store_hours_overrides", "item_availability", "pos_connections", "support_cases", "safety_incidents", "store_permits"].includes(table))).toEqual([]);
  });
});

describe.each(["staff", "manager"] as const)("RT-020: %s limited to store A1", (who) => {
  it.each(ROUTES.map((r) => [`${r[0]} ${r[1]}`, r] as const))(`RT-020: ${who} of store A1 gets 404 from %s for sibling store A2`, async (_name, [method, path, body]) => {
    expect((await call(who, method, fill(path), body)).status).toBe(404);
  });

  it(`RT-020: ${who}'s own list of stores, board, live stream and setup page, asked without a store, hold A1 and nothing of A2`, async () => {
    const me = JSON.parse((await call(who, "GET", "/v1/merchant/me")).text) as { stores: { id: string }[] };
    expect(me.stores.map((s) => s.id)).toEqual([A.a1]);
    for (const view of ["live", "today", "missed"] as const) {
      const board = JSON.parse((await call(who, "GET", `/v1/merchant/orders?view=${view}`)).text) as { stores: { store_id: string }[]; orders: { order_id: string }[] };
      expect(board.stores.map((s) => s.store_id)).toEqual([A.a1]);
      const orders = board.orders.map((o) => o.order_id);
      expect([orders.includes(A2.order), view !== "live" || orders.includes(a1Order)]).toEqual([false, true]);
    }
    const stream = await call(who, "GET", "/v1/merchant/events?after=0");
    expect([stream.status, stream.text.includes(a1Order), stream.text.includes(A2.order)]).toEqual([200, true, false]);
    expect((await call(who, "GET", ON)).status).toBe(200);
    expect([403, 404]).toContain((await call(who, "GET", `${ON}?merchant_id=${A.merchant}`)).status);
  });

  it(`RT-020: ${who} of store A1 can't change the business both stores belong to, or open another store under it`, async () => {
    const business = { merchant_id: A.merchant, legal_name: "Rt Legal Inc", operating_name: "Rt Taken Over", business_type: "CORPORATION", business_number: null, gst_hst_number: null, qst_number: null, contact_email: "rt@example.test", contact_phone_e164: "+14165550145" };
    const shop = { merchant_id: A.merchant, name: "Rt Third Store", address_line1: "1 Rt Street", city: "Toronto", province: "ON", postal_code: "M5V 2T6", phone_e164: "+14165550144", cuisine_tags: [], description: null };
    expect([403, 404]).toContain((await call(who, "POST", `${ON}/business`, business)).status);
    expect([403, 404]).toContain((await call(who, "POST", `${ON}/store`, shop)).status);
    expect((await db.owner.query("SELECT 1 FROM stores WHERE merchant_id = $1", [A.merchant])).rowCount).toBe(2);
  });

  it(`RT-020: a Square link the owner started for sibling store A2 can't be finished by ${who} of A1 (404)`, async () => {
    const started = await call("owner", "POST", fill(`${S}/pos/square/connect`));
    expect(started.status).toBe(200);
    const state = stateOf((JSON.parse(started.text) as { authorize_url: string }).authorize_url);
    expect((await call(who, "POST", "/v1/merchant/pos/square/finish", { code: t.oauth.approve(state), state })).status).toBe(404);
  });
});

describe("RT-020: A1's own address with something of A2 in it", () => {
  const S1 = `/v1/merchant/stores/${A.a1}`;
  const MIXED: readonly (readonly [Member, ...Route])[] = [
    ["staff", "POST", `${S1}/devices/{device_id}/heartbeat`, { on_shift: true }], ["staff", "GET", `${S1}/menu/images/{file}`],
    ["manager", "POST", `${S1}/drivers/{driver_id}/code`], ["manager", "POST", `${S1}/drivers/{driver_id}/confirm`, CODE], ["manager", "DELETE", `${S1}/drivers/{driver_id}`],
    ["manager", "DELETE", `${S1}/invites/{invite_id}`], ["manager", "GET", `${S1}/disputes/{order_id}`],
  ];
  it.each(MIXED.map(([who, method, path, body]) => [who, method, path, body] as const))("RT-020: %s of store A1 gets 404 from %s %s when the screen, driver, invite, order or photo is A2's", async (who, method, path, body) => {
    expect((await call(who, method, fill(path), body)).status).toBe(404);
  });

  it("RT-020: a manager of store A1 sees nobody of A2 on the team page and can't take A2's screen away through A1's address", async () => {
    const team = await call("manager", "GET", `${S1}/members`);
    expect(team.status).toBe(200);
    expect((JSON.parse(team.text) as { members: { user_id: string }[] }).members.map((m) => m.user_id).sort()).toEqual([PEOPLE.owner.id, PEOPLE.staff.id, PEOPLE.manager.id].sort());
    await call("manager", "DELETE", fill(`${S1}/devices/{device_id}`));
    expect((await db.owner.query("SELECT revoked_at FROM merchant_devices WHERE id = $1", [A2.device])).rows).toEqual([{ revoked_at: null }]);
  });

  it("RT-020: a manager of store A1 can't invite anyone into sibling store A2, nor into every store", async () => {
    const invites = async () => (await db.owner.query("SELECT 1 FROM merchant_invites WHERE merchant_id = $1", [A.merchant])).rowCount;
    const open = await invites();
    for (const store_ids of [[A.a2], [A.a1, A.a2], null]) {
      expect((await call("manager", "POST", `${S1}/members`, { email: "friend@example.test", role: "STAFF", store_ids })).status).toBeGreaterThanOrEqual(400);
    }
    expect(await invites()).toBe(open);
  });

  it("RT-020: a manager of store A1 learns nothing about which stores exist: naming sibling A2 in an invite is answered like naming an unknown store", async () => {
    const answer = async (storeId: string) => { const r = await call("manager", "POST", `${S1}/members`, { email: "friend@example.test", role: "STAFF", store_ids: [storeId] }); return [r.status, (JSON.parse(r.text) as { error: { code: string } }).error.code]; };
    expect(await answer(A.a2)).toEqual(await answer(id(990099)));
  });
});

describe("RT-020: after every call above", () => {
  it("RT-020: no answer to staff or manager of store A1 carried anything of sibling store A2", () => {
    const marks = [A.a2, A.a2Slug, A2.name, A2.order, A2.device, A2.driver, A2.invite, A2.courier, A2.member, ...Object.values(MARKS)];
    expect(marks.every((m) => m.length > 3)).toBe(true);
    expect(seen.flatMap((s) => marks.filter((m) => s.text.includes(m)).map((m) => `${s.who}: ${s.request} answered with "${m}"`))).toEqual([]);
    expect(seen.length).toBeGreaterThan(2 * ROUTES.length);
  });

  it("RT-020: no row of sibling store A2, its order, its team or its invites was changed by staff or manager of store A1", async () => {
    expect(await rowsOfA2()).toEqual(before);
  });
});
